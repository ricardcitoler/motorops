import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  CLOSED_WORK_ORDER_STATUSES,
  COURTESY_STATES,
  workOrderCode,
  type CourtesyLoanDto,
  type CourtesyLoanQuery,
  type CourtesyState,
  type CourtesySummaryDto,
  type CourtesyVehicleDto,
  type CourtesyVehicleQuery,
  type CreateCourtesyLoanInput,
  type CreateCourtesyVehicleInput,
  type Page,
  type ReturnCourtesyLoanInput,
  type UpdateCourtesyLoanInput,
  type UpdateCourtesyVehicleInput,
  normalizePlate,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { inRange, orderOf, type SortMap } from '../database/list-query.js';

/** Margin for clocks out of sync: a departure or return "now" may arrive a few minutes early. */
const CLOCK_SKEW_MS = 5 * 60_000;

const loanInclude = {
  vehicle: { select: { plate: true, make: true, model: true } },
  customer: { select: { name: true } },
  workOrder: { select: { number: true } },
  openedBy: { select: { name: true } },
  closedBy: { select: { name: true } },
} as const;

const vehicleInclude = {
  loans: { where: { returnedAt: null }, take: 1, include: loanInclude },
} as const;

const OPEN = { returnedAt: null };

/** Filter of each visible status: "on loan" overrides the stored status. */
const STATE_WHERE: Record<CourtesyState, Prisma.CourtesyVehicleWhereInput> = {
  AVAILABLE: { status: 'ACTIVE', loans: { none: OPEN } },
  ON_LOAN: { loans: { some: OPEN } },
  MAINTENANCE: { status: 'MAINTENANCE', loans: { none: OPEN } },
  RETIRED: { status: 'RETIRED', loans: { none: OPEN } },
};

const VEHICLE_SORTS: SortMap<Prisma.CourtesyVehicleOrderByWithRelationInput> = {
  plate: (dir) => [{ plate: dir }],
  model: (dir) => [{ make: dir }, { model: dir }, { plate: 'asc' }],
  odometer: (dir) => [{ odometer: dir }, { plate: 'asc' }],
};

const LOAN_SORTS: SortMap<Prisma.CourtesyLoanOrderByWithRelationInput> = {
  startAt: (dir) => [{ startAt: dir }],
  expectedReturnAt: (dir) => [{ expectedReturnAt: { sort: dir, nulls: 'last' } }, { startAt: 'desc' }],
  returnedAt: (dir) => [{ returnedAt: { sort: dir, nulls: 'first' } }, { startAt: 'desc' }],
  customer: (dir) => [{ customer: { name: dir } }, { startAt: 'desc' }],
  plate: (dir) => [{ vehicle: { plate: dir } }, { startAt: 'desc' }],
};

@Injectable()
export class CourtesyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get organizationId() {
    return this.user.organizationId;
  }

  // Cars

  async list(query: CourtesyVehicleQuery): Promise<Page<CourtesyVehicleDto>> {
    const { page, pageSize, q, state } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.CourtesyVehicleWhereInput = {
      organizationId: this.organizationId,
      ...(state ? STATE_WHERE[state] : { status: { not: 'RETIRED' } }),
      ...(q && {
        OR: [
          { plate: { contains: normalizePlate(q) } },
          { vin: { contains: q.toUpperCase() } },
          { make: contains },
          { model: contains },
          // Who has it: searching by the customer driving it.
          { loans: { some: { ...OPEN, customer: { name: contains } } } },
        ],
      }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.courtesyVehicle.findMany({
        where,
        include: vehicleInclude,
        orderBy: orderOf(VEHICLE_SORTS, query, [{ plate: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.courtesyVehicle.count({ where }),
    ]);
    return { items: items.map(vehicleDto), total, page, pageSize };
  }

  async summary(): Promise<CourtesySummaryDto> {
    // ponytail: a workshop's courtesy fleet fits in memory; count in SQL if it reaches thousands.
    const vehicles = await this.prisma.client.courtesyVehicle.findMany({
      where: { organizationId: this.organizationId },
      select: { status: true, loans: { where: OPEN, take: 1, select: { expectedReturnAt: true } } },
    });
    const states = Object.fromEntries(COURTESY_STATES.map((s) => [s, 0])) as Record<CourtesyState, number>;
    let overdue = 0;
    const now = Date.now();
    for (const v of vehicles) {
      const loan = v.loans[0];
      states[stateOf(v.status, !!loan)]++;
      if (loan?.expectedReturnAt && loan.expectedReturnAt.getTime() < now) overdue++;
    }
    return { states, overdue };
  }

  async get(id: string) {
    return vehicleDto(await this.find(id));
  }

  async create(input: CreateCourtesyVehicleInput) {
    const vehicle = await this.prisma.client.courtesyVehicle.create({
      data: { ...input, notes: input.notes ?? null, organizationId: this.organizationId },
      include: vehicleInclude,
    });
    return vehicleDto(vehicle);
  }

  async update(id: string, input: UpdateCourtesyVehicleInput) {
    const current = await this.find(id);
    if (input.status && input.status !== 'ACTIVE' && current.loans.length) {
      throw new ConflictException('That car is on loan: collect it before sending it to the workshop or retiring it');
    }
    const vehicle = await this.prisma.client.courtesyVehicle.update({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      data: input,
      include: vehicleInclude,
    });
    return vehicleDto(vehicle);
  }

  /** Only if it was never lent: with history, it is retired (the Restrict FK prevents it and the filter gives 409). */
  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.courtesyVehicle.delete({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
  }

  private async find(id: string) {
    const vehicle = await this.prisma.client.courtesyVehicle.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      include: vehicleInclude,
    });
    if (!vehicle) throw new NotFoundException('Courtesy car not found');
    return vehicle;
  }

  // Loans

  async loans(query: CourtesyLoanQuery): Promise<Page<CourtesyLoanDto>> {
    const { page, pageSize, q, courtesyVehicleId, customerId, workOrderId, open } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.CourtesyLoanWhereInput = {
      organizationId: this.organizationId,
      ...(courtesyVehicleId && { courtesyVehicleId }),
      ...(customerId && { customerId }),
      ...(workOrderId && { workOrderId }),
      ...(open !== undefined && { returnedAt: open ? null : { not: null } }),
      ...(inRange(query) && { startAt: inRange(query) }),
      ...(q && { OR: [{ customer: { name: contains } }, { vehicle: { plate: { contains: normalizePlate(q) } } }] }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.courtesyLoan.findMany({
        where,
        include: loanInclude,
        orderBy: orderOf(LOAN_SORTS, query, [{ startAt: 'desc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.courtesyLoan.count({ where }),
    ]);
    return { items: items.map(loanDto), total, page, pageSize };
  }

  async lend(input: CreateCourtesyLoanInput) {
    const { organizationId, id: openedById } = this.user;
    const vehicle = await this.find(input.courtesyVehicleId);
    if (vehicle.status === 'MAINTENANCE') throw new ConflictException('That car is in the workshop: it cannot be lent');
    if (vehicle.status === 'RETIRED') throw new ConflictException('That car is retired');
    if (vehicle.loans.length) throw new ConflictException(`That car is already on loan to ${vehicle.loans[0].customer.name}`);

    let customerId = input.customerId ?? null;
    if (input.workOrderId) {
      const workOrder = await this.prisma.client.workOrder.findUnique({
        where: { organizationId_id: { organizationId, id: input.workOrderId } },
        select: { customerId: true, status: true },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
      if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status) && workOrder.status !== 'COMPLETED') {
        throw new ConflictException('That work order is already closed');
      }
      if (customerId && customerId !== workOrder.customerId) {
        throw new UnprocessableEntityException('The customer is not the owner of that work order');
      }
      customerId = workOrder.customerId;
    }
    if (!customerId) throw new UnprocessableEntityException('Give the customer or the work order');
    const customer = await this.prisma.client.customer.count({ where: { organizationId, id: customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    const startAt = input.startAt ? new Date(input.startAt) : new Date();
    if (startAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw new UnprocessableEntityException('The departure cannot be in the future');
    const expectedReturnAt = input.expectedReturnAt ? new Date(input.expectedReturnAt) : null;
    if (expectedReturnAt && expectedReturnAt <= startAt) throw new UnprocessableEntityException('The planned return has to be after the departure');
    const startOdometer = input.startOdometer ?? vehicle.odometer;
    if (startOdometer < vehicle.odometer) {
      throw new UnprocessableEntityException(`The car already has ${vehicle.odometer} km on record: the departure reading cannot be lower`);
    }

    // The database EXCLUDE prevents two simultaneous loans even if two requests arrive together (23P01 → 409).
    const loan = await this.prisma.client.$transaction(async (tx) => {
      if (startOdometer > vehicle.odometer) {
        await tx.courtesyVehicle.update({ where: { organizationId_id: { organizationId, id: vehicle.id } }, data: { odometer: startOdometer } });
      }
      return tx.courtesyLoan.create({
        data: {
          organizationId,
          courtesyVehicleId: vehicle.id,
          customerId,
          workOrderId: input.workOrderId ?? null,
          startAt,
          expectedReturnAt,
          startOdometer,
          startFuel: input.startFuel,
          notes: input.notes ?? null,
          openedById,
        },
        include: loanInclude,
      });
    });
    return loanDto(loan);
  }

  async updateLoan(id: string, input: UpdateCourtesyLoanInput) {
    const loan = await this.findLoan(id);
    if (loan.returnedAt) throw new ConflictException('That loan is already closed');
    const expectedReturnAt = input.expectedReturnAt === undefined ? undefined : input.expectedReturnAt ? new Date(input.expectedReturnAt) : null;
    if (expectedReturnAt && expectedReturnAt <= loan.startAt) throw new UnprocessableEntityException('The planned return has to be after the departure');
    const updated = await this.prisma.client.courtesyLoan.update({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      data: { expectedReturnAt, notes: input.notes },
      include: loanInclude,
    });
    return loanDto(updated);
  }

  /** Taking the car back: closes the loan and carries the return mileage to the car, in one transaction. */
  async giveBack(id: string, input: ReturnCourtesyLoanInput) {
    const { organizationId, id: closedById } = this.user;
    const loan = await this.findLoan(id);
    if (loan.returnedAt) throw new ConflictException('That car has already been returned');
    const returnedAt = input.returnedAt ? new Date(input.returnedAt) : new Date();
    if (returnedAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw new UnprocessableEntityException('The return cannot be in the future');
    if (returnedAt <= loan.startAt) throw new UnprocessableEntityException('The return has to be after the departure');
    if (input.endOdometer < loan.startOdometer) {
      throw new UnprocessableEntityException(`It left with ${loan.startOdometer} km: the return reading cannot be lower`);
    }
    const closed = await this.prisma.client.$transaction(async (tx) => {
      // Only if still open: two simultaneous returns close it only once.
      const { count } = await tx.courtesyLoan.updateMany({
        where: { organizationId, id, returnedAt: null },
        data: { returnedAt, endOdometer: input.endOdometer, endFuel: input.endFuel, returnNotes: input.returnNotes ?? null, closedById },
      });
      if (!count) throw new ConflictException('That car has already been returned');
      await tx.courtesyVehicle.updateMany({
        where: { organizationId, id: loan.courtesyVehicleId, odometer: { lt: input.endOdometer } },
        data: { odometer: input.endOdometer },
      });
      return tx.courtesyLoan.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id } }, include: loanInclude });
    });
    return loanDto(closed);
  }

  private async findLoan(id: string) {
    const loan = await this.prisma.client.courtesyLoan.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      include: loanInclude,
    });
    if (!loan) throw new NotFoundException('Loan not found');
    return loan;
  }
}

const stateOf = (status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED', onLoan: boolean): CourtesyState =>
  onLoan ? 'ON_LOAN' : status === 'ACTIVE' ? 'AVAILABLE' : status;

type LoanRow = Prisma.CourtesyLoanGetPayload<{ include: typeof loanInclude }>;
type VehicleRow = Prisma.CourtesyVehicleGetPayload<{ include: typeof vehicleInclude }>;

const loanDto = (l: LoanRow): CourtesyLoanDto => ({
  id: l.id,
  courtesyVehicleId: l.courtesyVehicleId,
  plate: l.vehicle.plate,
  make: l.vehicle.make,
  model: l.vehicle.model,
  customerId: l.customerId,
  customerName: l.customer.name,
  workOrderId: l.workOrderId,
  workOrderCode: l.workOrder ? workOrderCode(l.workOrder.number) : null,
  startAt: l.startAt.toISOString(),
  expectedReturnAt: l.expectedReturnAt?.toISOString() ?? null,
  returnedAt: l.returnedAt?.toISOString() ?? null,
  startOdometer: l.startOdometer,
  endOdometer: l.endOdometer,
  startFuel: l.startFuel,
  endFuel: l.endFuel,
  notes: l.notes,
  returnNotes: l.returnNotes,
  openedByName: l.openedBy.name,
  closedByName: l.closedBy?.name ?? null,
  overdue: !l.returnedAt && !!l.expectedReturnAt && l.expectedReturnAt.getTime() < Date.now(),
});

const vehicleDto = (v: VehicleRow): CourtesyVehicleDto => ({
  id: v.id,
  plate: v.plate,
  vin: v.vin,
  make: v.make,
  model: v.model,
  year: v.year,
  fuelType: v.fuelType,
  odometer: v.odometer,
  status: v.status,
  state: stateOf(v.status, v.loans.length > 0),
  notes: v.notes,
  currentLoan: v.loans[0] ? loanDto(v.loans[0]) : null,
  createdAt: v.createdAt.toISOString(),
  updatedAt: v.updatedAt.toISOString(),
});
