import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  CONTRACT_TRANSITIONS,
  dateInZone,
  expectedTotal,
  fleetContractCode,
  interventionCode,
  periodFor,
  type CancelContractInput,
  type CloseContractInput,
  type ContractDto,
  type ContractQuery,
  type ContractStatus,
  type CreateContractInput,
  type CreateMachineInput,
  type MachineDto,
  type MachineWhereabouts,
  type MachineQuery,
  type Page,
  type UpdateContractInput,
  type UpdateMachineInput,
  serviceDue,
  freeWindow,
  isBooked,
  type AvailabilityQuery,
  type MachineAvailabilityDto,
  type MachineBooking,
  type HourReadingInput,
} from '@motorops/shared';
import { fromDate, toDate } from '../database/dates.js';
import { PrismaService } from '../database/prisma.service.js';
import { renderContractPdf } from './contract-pdf.js';
import { orderOf, type SortMap } from '../database/list-query.js';

type Tx = Prisma.TransactionClient;

const optDate = (day: string | null | undefined) => (day === undefined ? undefined : day === null ? null : toDate(day));

const MACHINE_SORTS: SortMap<Prisma.MachineOrderByWithRelationInput> = {
  code: (dir) => [{ code: dir }],
  model: (dir) => [{ make: dir }, { model: dir }],
  category: (dir) => [{ category: dir }, { code: 'asc' }],
  status: (dir) => [{ status: dir }, { code: 'asc' }],
  hourMeter: (dir) => [{ hourMeter: { sort: dir, nulls: 'last' } }, { code: 'asc' }],
};

const CONTRACT_SORTS: SortMap<Prisma.FleetContractOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  machine: (dir) => [{ machine: { code: dir } }, { number: 'desc' }],
  customer: (dir) => [{ customer: { name: dir } }, { number: 'desc' }],
  startDate: (dir) => [{ startDate: dir }, { number: 'desc' }],
  endDate: (dir) => [{ endDate: { sort: dir, nulls: 'last' } }, { number: 'desc' }],
  amount: (dir) => [{ amount: dir }, { number: 'desc' }],
};

/** Unclosed interventions: they tell where the machine is and which maintenance is due. */
const OPEN_INTERVENTIONS = {
  where: { status: { in: ['PLANNED', 'IN_PROGRESS'] as const } },
  select: { id: true, number: true, kind: true, status: true, plannedFor: true, dueHours: true, place: true, placeDetail: true },
  orderBy: [{ plannedFor: { sort: 'asc', nulls: 'last' } }, { number: 'asc' }],
} satisfies Prisma.Machine$interventionsArgs;

const ACTIVE_CONTRACT = {
  where: { status: 'ACTIVE' as const },
  take: 1,
  select: { id: true, number: true, type: true, customerId: true, endDate: true, customer: { select: { name: true } } },
};
const contractInclude = { machine: { select: { code: true, make: true, model: true } }, customer: { select: { name: true } } } as const;

/** Fields of an active contract that can still be changed: what was agreed (amounts, customer, start) no longer can. */
const ACTIVE_EDITABLE = new Set(['endDate', 'notes', 'billingFrom']);

@Injectable()
export class FleetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  // Machines

  async listMachines(query: MachineQuery): Promise<Page<MachineDto>> {
    const { page, pageSize, q, category, status } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.MachineWhereInput = {
      organizationId: this.user.organizationId,
      ...(category && { category }),
      ...(status && { status }),
      ...(q && { OR: [{ code: contains }, { make: contains }, { model: contains }, { serialNumber: contains }] }),
    };
    const [items, total] = await this.db.$transaction([
      this.db.machine.findMany({
        where,
        include: { contracts: ACTIVE_CONTRACT, interventions: OPEN_INTERVENTIONS },
        orderBy: orderOf(MACHINE_SORTS, query, [{ code: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.machine.count({ where }),
    ]);
    const today = await this.dayFromToday(0);
    return { items: items.map((m) => this.machineDto(m, today)), total, page, pageSize };
  }

  async getMachine(id: string) {
    const [machine, today] = await Promise.all([this.findMachine(id), this.dayFromToday(0)]);
    return this.machineDto(machine, today);
  }

  async createMachine(input: CreateMachineInput) {
    const machine = await this.db.machine.create({
      data: { ...input, acquisitionDate: optDate(input.acquisitionDate), organizationId: this.user.organizationId },
      include: { contracts: ACTIVE_CONTRACT, interventions: OPEN_INTERVENTIONS },
    });
    return this.machineDto(machine, await this.dayFromToday(0));
  }

  async updateMachine(id: string, input: UpdateMachineInput) {
    const current = await this.findMachine(id);
    // ON_CONTRACT and SOLD only change with the contract: activating, closing or cancelling it.
    if (input.status && input.status !== current.status && (current.status === 'ON_CONTRACT' || current.status === 'SOLD')) {
      throw new ConflictException(current.status === 'SOLD' ? 'The machine is sold' : 'The machine has an active contract: close it before changing its status');
    }
    const machine = await this.db.machine.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: { ...input, acquisitionDate: optDate(input.acquisitionDate) },
      include: { contracts: ACTIVE_CONTRACT, interventions: OPEN_INTERVENTIONS },
    });
    return this.machineDto(machine, await this.dayFromToday(0));
  }

  /** Meter reading, by whoever works on the machine. It only goes up: a replaced meter is corrected by editing the record. */
  async readHours(id: string, { hourMeter }: HourReadingInput) {
    const { count } = await this.db.machine.updateMany({
      where: { organizationId: this.user.organizationId, id, OR: [{ hourMeter: null }, { hourMeter: { lte: hourMeter } }] },
      data: { hourMeter },
    });
    const machine = await this.getMachine(id);
    if (!count) throw new ConflictException(`The machine already read ${machine.hourMeter} h: check the reading`);
    return machine;
  }

  /** Only without contracts: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async removeMachine(id: string) {
    await this.findMachine(id);
    await this.db.machine.delete({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
  }

  private async findMachine(id: string) {
    const machine = await this.db.machine.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: { contracts: ACTIVE_CONTRACT, interventions: OPEN_INTERVENTIONS },
    });
    if (!machine) throw new NotFoundException('Machine not found');
    return machine;
  }

  private machineDto(m: Awaited<ReturnType<FleetService['findMachine']>>, today: string): MachineDto {
    const c = m.contracts[0];
    const showCost = can(this.user, 'fleet.viewCost');
    // Where it is: being worked on away from the workshop, with the contract's customer, in the workshop or in the warehouse.
    const working = m.interventions.find((i) => i.status === 'IN_PROGRESS');
    // The one already due; otherwise, the one coming first by date.
    const services = m.interventions
      .filter((i) => i.kind === 'MAINTENANCE' && i.status === 'PLANNED')
      .map((i) => ({ id: i.id, code: interventionCode(i.number), plannedFor: i.plannedFor ? fromDate(i.plannedFor) : null, dueHours: i.dueHours }))
      .map((i) => ({ ...i, due: serviceDue(i, m.hourMeter, today) }));
    const service = services.find((i) => i.due === 'OVERDUE') ?? services.find((i) => i.due) ?? services[0] ?? null;
    const whereabouts: MachineWhereabouts = working
      ? working.place === 'WORKSHOP'
        ? { kind: 'WORKSHOP', detail: null }
        : { kind: 'FIELD', detail: working.placeDetail }
      : m.status === 'SOLD'
        ? { kind: 'SOLD', detail: null }
        : m.status === 'RETIRED'
          ? { kind: 'RETIRED', detail: null }
          : c
            ? { kind: 'CUSTOMER', customerId: c.customerId, customerName: c.customer.name, contractCode: fleetContractCode(c.number), detail: null }
            : m.status === 'MAINTENANCE'
              ? { kind: 'WORKSHOP', detail: null }
              : { kind: 'WAREHOUSE', detail: null };
    return {
      id: m.id,
      code: m.code,
      category: m.category,
      make: m.make,
      model: m.model,
      serialNumber: m.serialNumber,
      year: m.year,
      powerSource: m.powerSource,
      capacityKg: m.capacityKg,
      hourMeter: m.hourMeter,
      acquisitionDate: m.acquisitionDate ? fromDate(m.acquisitionDate) : null,
      acquisitionCost: showCost ? (m.acquisitionCost?.toFixed(2) ?? null) : null,
      dailyRate: m.dailyRate?.toFixed(2) ?? null,
      monthlyRate: m.monthlyRate?.toFixed(2) ?? null,
      notes: m.notes,
      status: m.status,
      currentContract: c
        ? { id: c.id, code: fleetContractCode(c.number), type: c.type, customerId: c.customerId, customerName: c.customer.name, endDate: c.endDate ? fromDate(c.endDate) : null }
        : null,
      whereabouts,
      nextService: service,
      openInterventions: m.interventions.length,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    };
  }

  /**
   * Which machines become free and when, according to their draft and active contracts (the ones PostgreSQL does not let overlap).
   * A machine that should have come back and has not does not count as free on any day.
   */
  async availability({ category, from, to }: AvailabilityQuery): Promise<MachineAvailabilityDto[]> {
    const today = await this.dayFromToday(0);
    const showContracts = can(this.user, 'fleet.viewContracts');
    // ponytail: the whole fleet in one response; paginate if a workshop goes beyond a few hundred machines.
    const machines = await this.db.machine.findMany({
      where: { organizationId: this.user.organizationId, status: { notIn: ['SOLD', 'RETIRED'] }, ...(category && { category }) },
      select: {
        id: true, code: true, make: true, model: true, category: true, status: true,
        contracts: {
          where: { status: { in: ['DRAFT', 'ACTIVE'] } },
          select: { id: true, number: true, status: true, startDate: true, endDate: true, customer: { select: { name: true } } },
          orderBy: { startDate: 'asc' },
        },
      },
      orderBy: { code: 'asc' },
    });
    const start = from && from > today ? from : today;
    return machines
      .map((m) => {
        const bookings = m.contracts.map((c): MachineBooking => {
          const endDate = c.endDate && fromDate(c.endDate);
          const late = c.status === 'ACTIVE' && !!endDate && endDate < today;
          return {
            startDate: fromDate(c.startDate),
            endDate: late ? null : endDate,
            late,
            contract: showContracts ? { id: c.id, code: fleetContractCode(c.number), customerName: c.customer.name, endDate } : null,
          };
        });
        return { machineId: m.id, code: m.code, name: `${m.make} ${m.model}`, category: m.category, status: m.status, ...freeWindow(bookings, start), bookings };
      })
      .filter((m) => !(from || to) || !isBooked(m.bookings, start, to && to > start ? to : start));
  }

  // Contracts

  async listContracts(query: ContractQuery): Promise<Page<ContractDto>> {
    const { page, pageSize, q, machineId, customerId, type, status, endingWithinDays } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const code = q ? /^(?:CF-?)?0*(\d{1,9})$/i.exec(q.trim()) : null;
    const where: Prisma.FleetContractWhereInput = {
      organizationId: this.user.organizationId,
      ...(machineId && { machineId }),
      ...(customerId && { customerId }),
      ...(type && { type }),
      ...(status && { status }),
      ...(endingWithinDays !== undefined && {
        status: 'ACTIVE',
        endDate: { not: null, lte: toDate(await this.dayFromToday(endingWithinDays)) },
      }),
      ...(q && {
        OR: [
          ...(code ? [{ number: Number(code[1]) }] : []),
          { machine: { code: contains } },
          { machine: { make: contains } },
          { machine: { model: contains } },
          { customer: { name: contains } },
          { financeCompany: contains },
        ],
      }),
    };
    const [items, total] = await this.db.$transaction([
      this.db.fleetContract.findMany({
        where,
        include: contractInclude,
        orderBy: orderOf(CONTRACT_SORTS, query, [{ number: 'desc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.fleetContract.count({ where }),
    ]);
    return { items: items.map(contractDto), total, page, pageSize };
  }

  async getContract(id: string) {
    return contractDto(await this.findContract(id));
  }

  async createContract(input: CreateContractInput) {
    const { organizationId, id: createdById } = this.user;
    const machine = await this.findMachine(input.machineId);
    if (machine.status === 'SOLD' || machine.status === 'RETIRED') {
      throw new UnprocessableEntityException(machine.status === 'SOLD' ? 'The machine is sold' : 'The machine is retired');
    }
    await this.assertCustomer(input.customerId);
    const { machineId, customerId, type, startDate, endDate, billingPeriod, billingFrom, ...rest } = input;
    const created = await this.db.$transaction(async (tx) => {
      const { fleetContractSeq: number } = await tx.organization.update({
        where: { id: organizationId },
        data: { fleetContractSeq: { increment: 1 } },
        select: { fleetContractSeq: true },
      });
      return tx.fleetContract.create({
        data: {
          ...rest,
          organizationId,
          number,
          machineId,
          customerId,
          type,
          startDate: toDate(startDate),
          endDate: optDate(endDate),
          billingFrom: optDate(billingFrom),
          billingPeriod: periodFor(type, billingPeriod),
          createdById,
        },
      });
    });
    return this.getContract(created.id);
  }

  async updateContract(id: string, input: UpdateContractInput) {
    const current = await this.findContract(id);
    if (current.status === 'CLOSED' || current.status === 'CANCELLED') throw new ConflictException('The contract is closed: it can no longer be changed');
    const changed = Object.entries(input).filter(([, v]) => v !== undefined).map(([k]) => k);
    if (current.status === 'ACTIVE' && changed.some((k) => !ACTIVE_EDITABLE.has(k))) {
      throw new ConflictException('While the contract is active, only the end date, the invoicing start and the notes can be changed');
    }
    const next = {
      type: current.type,
      startDate: input.startDate ?? fromDate(current.startDate),
      endDate: input.endDate !== undefined ? input.endDate : current.endDate && fromDate(current.endDate),
      residualValue: input.residualValue !== undefined ? input.residualValue : current.residualValue?.toFixed(2),
    };
    if (next.endDate && next.endDate < next.startDate) throw new UnprocessableEntityException('The end date cannot be before the start date');
    if ((next.type === 'RENTING' || next.type === 'LEASING') && !next.endDate) throw new UnprocessableEntityException('Contract hire and leasing need an end date');
    if (next.type === 'SALE' && next.endDate) throw new UnprocessableEntityException('A sale has no end date');
    if (next.type !== 'LEASING' && next.residualValue) throw new UnprocessableEntityException('The residual value only applies to leasing');
    if (input.customerId) await this.assertCustomer(input.customerId);

    const { startDate, endDate, billingPeriod, billingFrom, ...rest } = input;
    await this.db.fleetContract.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: {
        ...rest,
        startDate: startDate ? toDate(startDate) : undefined,
        endDate: optDate(endDate),
        billingFrom: optDate(billingFrom),
        ...(billingPeriod !== undefined && { billingPeriod: periodFor(current.type, billingPeriod) }),
      },
    });
    return this.getContract(id);
  }

  /** Draft → active: the machine becomes "on contract" (or "sold") in the same transaction. */
  async activate(id: string) {
    const contract = await this.findContract(id);
    this.assertAction(contract.status, 'activate');
    await this.db.$transaction(async (tx) => {
      const machine = await this.lockMachine(tx, contract.machineId);
      if (machine.status !== 'AVAILABLE') {
        throw new ConflictException(
          machine.status === 'ON_CONTRACT'
            ? 'The machine already has another active contract'
            : machine.status === 'REVIEW'
              ? 'The machine has not been checked since its last return: mark it as available first'
              : 'The machine is not available: set it as available first',
        );
      }
      await tx.machine.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id: machine.id } },
        data: { status: contract.type === 'SALE' ? 'SOLD' : 'ON_CONTRACT' },
      });
      await tx.fleetContract.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id } },
        data: { status: 'ACTIVE', activatedAt: new Date(), hourMeterStart: contract.hourMeterStart ?? machine.hourMeter },
      });
      await this.audit(tx, 'fleetContract.activate', id, { after: { status: 'ACTIVE' } });
    });
    return this.getContract(id);
  }

  /**
   * Active → closed: the actual end becomes the last day (today by default) and the machine is left to be
   * checked, with the hour meter reading on return. A closed sale stays sold.
   */
  async close(id: string, input: CloseContractInput) {
    const contract = await this.findContract(id);
    this.assertAction(contract.status, 'close');
    const isSale = contract.type === 'SALE';
    const endDate = isSale ? null : (input.endDate ?? (await this.dayFromToday(0)));
    if (endDate && endDate < fromDate(contract.startDate)) throw new UnprocessableEntityException('The end date cannot be before the start date');
    // Without hours when closing, those on the return sheet apply.
    const returned = await this.db.fleetHandover.findFirst({ where: { organizationId: this.user.organizationId, contractId: id, kind: 'RETURN' }, select: { hourMeter: true } });
    const hourMeterEnd = input.hourMeterEnd ?? returned?.hourMeter ?? null;
    if (hourMeterEnd !== null && contract.hourMeterStart !== null && hourMeterEnd < contract.hourMeterStart) {
      throw new UnprocessableEntityException(`The hour meter cannot go below ${contract.hourMeterStart} h`);
    }
    await this.db.$transaction(async (tx) => {
      await this.lockMachine(tx, contract.machineId);
      await tx.fleetContract.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id } },
        data: { status: 'CLOSED', closedAt: new Date(), ...(endDate && { endDate: toDate(endDate) }), hourMeterEnd },
      });
      if (!isSale) {
        await tx.machine.update({
          where: { organizationId_id: { organizationId: this.user.organizationId, id: contract.machineId } },
          data: { status: 'REVIEW', ...(hourMeterEnd !== null && { hourMeter: hourMeterEnd }) },
        });
      }
      await this.audit(tx, 'fleetContract.close', id, { after: { status: 'CLOSED', endDate, hourMeterEnd } });
    });
    return this.getContract(id);
  }

  /** Cancelling a draft or undoing an active contract (the machine becomes available again). With a reason. */
  async cancel(id: string, input: CancelContractInput) {
    const contract = await this.findContract(id);
    this.assertAction(contract.status, 'cancel');
    await this.db.$transaction(async (tx) => {
      await this.lockMachine(tx, contract.machineId);
      await tx.fleetContract.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id } },
        data: { status: 'CANCELLED', closedAt: new Date() },
      });
      if (contract.status === 'ACTIVE') {
        await tx.machine.update({
          where: { organizationId_id: { organizationId: this.user.organizationId, id: contract.machineId } },
          data: { status: 'AVAILABLE' },
        });
      }
      await this.audit(tx, 'fleetContract.cancel', id, { before: { status: contract.status }, after: { status: 'CANCELLED' }, reason: input.reason });
    });
    return this.getContract(id);
  }

  /** Contract PDF, generated on request with the current data (draft and cancelled ones carry a watermark). */
  async contractPdf(id: string) {
    const { organizationId } = this.user;
    const c = await this.db.fleetContract.findUnique({
      where: { organizationId_id: { organizationId, id } },
      include: { machine: true, customer: true, organization: { include: { logo: true } } },
    });
    if (!c) throw new NotFoundException('Contract not found');
    const o = c.organization;
    const code = fleetContractCode(c.number);
    const bytes = await renderContractPdf({
      logo: o.logo?.data,
      code,
      type: c.type,
      status: c.status,
      issuer: { name: o.legalName || o.name, taxId: o.taxId, address: o.address, email: o.email },
      customer: { name: c.customer.name, taxId: c.customer.taxId, address: c.customer.billingAddress, email: c.customer.email, phone: c.customer.phone },
      machine: c.machine,
      startDate: fromDate(c.startDate),
      endDate: c.endDate ? fromDate(c.endDate) : null,
      amount: c.amount.toFixed(2),
      billingPeriod: c.billingPeriod,
      deposit: c.deposit?.toFixed(2) ?? null,
      residualValue: c.residualValue?.toFixed(2) ?? null,
      financeCompany: c.financeCompany,
      includesMaintenance: c.includesMaintenance,
      hourMeterStart: c.hourMeterStart,
      hourMeterEnd: c.hourMeterEnd,
      notes: c.notes,
      today: dateInZone(new Date(), o.timezone),
    });
    return { bytes, filename: `${code}.pdf` };
  }

  private assertAction(status: ContractStatus, action: 'activate' | 'close' | 'cancel') {
    if (!CONTRACT_TRANSITIONS[status].includes(action)) throw new ConflictException('The contract does not allow that action in its current status');
  }

  /** Locks the machine row: two simultaneous activations cannot leave it on two contracts. */
  private async lockMachine(tx: Tx, machineId: string) {
    const [machine] = await tx.$queryRaw<{ id: string; status: string; hourMeter: number | null }[]>`
      SELECT id, status::text, "hourMeter" FROM "Machine" WHERE "organizationId" = ${this.user.organizationId}::uuid AND id = ${machineId}::uuid FOR UPDATE`;
    if (!machine) throw new NotFoundException('Machine not found');
    return machine;
  }

  /** Today + n days, as a calendar date in the workshop's time zone. */
  private async dayFromToday(days: number) {
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { timezone: true } });
    return dateInZone(new Date(Date.now() + days * 86_400_000), timezone);
  }

  private async assertCustomer(customerId: string) {
    const exists = await this.db.customer.count({ where: { organizationId: this.user.organizationId, id: customerId } });
    if (!exists) throw new NotFoundException('Customer not found');
  }

  private async findContract(id: string) {
    const contract = await this.db.fleetContract.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: contractInclude,
    });
    if (!contract) throw new NotFoundException('Contract not found');
    return contract;
  }

  private audit(tx: Tx, action: string, resourceId: string, extra: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue; reason?: string } = {}) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'FleetContract', resourceId, ...extra } });
  }
}

type ContractRow = Prisma.FleetContractGetPayload<{ include: typeof contractInclude }>;

function contractDto(c: ContractRow): ContractDto {
  const startDate = fromDate(c.startDate);
  const endDate = c.endDate ? fromDate(c.endDate) : null;
  const amount = c.amount.toFixed(2);
  return {
    id: c.id,
    code: fleetContractCode(c.number),
    machineId: c.machineId,
    machineCode: c.machine.code,
    machineLabel: `${c.machine.make} ${c.machine.model}`,
    customerId: c.customerId,
    customerName: c.customer.name,
    type: c.type,
    status: c.status,
    startDate,
    endDate,
    amount,
    billingPeriod: c.billingPeriod,
    deposit: c.deposit?.toFixed(2) ?? null,
    residualValue: c.residualValue?.toFixed(2) ?? null,
    financeCompany: c.financeCompany,
    includesMaintenance: c.includesMaintenance,
    billingFrom: c.billingFrom ? fromDate(c.billingFrom) : null,
    hourMeterStart: c.hourMeterStart,
    hourMeterEnd: c.hourMeterEnd,
    notes: c.notes,
    expectedTotal: expectedTotal({ amount, billingPeriod: c.billingPeriod, startDate, endDate }),
    activatedAt: c.activatedAt?.toISOString() ?? null,
    closedAt: c.closedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}
