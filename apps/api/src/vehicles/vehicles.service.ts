import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import { normalizePlate, vehicleIssue, type CreateVehicleInput, type Page, type UpdateVehicleInput, type VehicleDto, type VehicleQuery } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { orderOf, type SortMap } from '../database/list-query.js';

const include = { customer: { select: { name: true } } } as const;

/** Sortable vehicle columns (`orden` in the URL). */
const VEHICLE_SORTS: SortMap<Prisma.VehicleOrderByWithRelationInput> = {
  plate: (dir) => [{ plate: { sort: dir, nulls: 'last' } }, { vin: dir }],
  model: (dir) => [{ make: dir }, { model: dir }],
  customer: (dir) => [{ customer: { name: dir } }, { plate: 'asc' }],
  year: (dir) => [{ year: { sort: dir, nulls: 'last' } }, { plate: 'asc' }],
};

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get organizationId() {
    return this.auth.requireUser().organizationId;
  }

  async list(query: VehicleQuery): Promise<Page<VehicleDto>> {
    const { page, pageSize, q, customerId, kind } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where = {
      organizationId: this.organizationId,
      ...(customerId && { customerId }),
      ...(kind && { kind }),
      ...(q && {
        OR: [
          { plate: { contains: normalizePlate(q) } },
          { vin: { contains: q.toUpperCase() } },
          { make: contains },
          { model: contains },
        ],
      }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.vehicle.findMany({
        where,
        include,
        orderBy: orderOf(VEHICLE_SORTS, query, [{ plate: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.vehicle.count({ where }),
    ]);
    return { items: items.map(toDto), total, page, pageSize };
  }

  async get(id: string) {
    return toDto(await this.find(id));
  }

  async create(input: CreateVehicleInput) {
    // Without a customer it stays "unassigned": the web app flags it and it is linked from the customer's record.
    const customerId = input.customerId ?? null;
    if (customerId) await this.assertCustomer(customerId);
    const vehicle = await this.prisma.client.vehicle.create({
      data: { ...withDates(input), customerId, organizationId: this.organizationId },
      include,
    });
    return toDto(vehicle);
  }

  async update(id: string, input: UpdateVehicleInput) {
    const current = await this.find(id);
    // When editing only part of it, the plate, VIN and kind must still match what is already stored.
    if (input.kind !== undefined || input.plate !== undefined || input.vin !== undefined) {
      const { kind = current.kind, plate = current.plate, vin = current.vin } = input;
      const issue = vehicleIssue({ kind, plate, vin });
      if (issue) throw new BadRequestException(issue.message);
    }
    if (input.customerId) await this.assertCustomer(input.customerId);
    const vehicle = await this.prisma.client.vehicle.update({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      data: withDates(input),
      include,
    });
    return toDto(vehicle);
  }

  // The composite FK already prevents it in the database; this gives a clear 404 instead of an FK error.
  private async assertCustomer(customerId: string) {
    const exists = await this.prisma.client.customer.count({
      where: { organizationId: this.organizationId, id: customerId },
    });
    if (!exists) throw new NotFoundException('Customer not found');
  }

  /** Only if nothing uses it: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async remove(id: string) {
    await this.find(id);
    await this.prisma.client.vehicle.delete({ where: { organizationId_id: { organizationId: this.organizationId, id } } });
  }

  private async find(id: string) {
    const vehicle = await this.prisma.client.vehicle.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      include,
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return vehicle;
  }
}

/** "YYYY-MM-DD" → midnight UTC, which is how Prisma stores a calendar date. */
const day = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00Z`) : v === undefined ? undefined : null);
const withDates = <T extends UpdateVehicleInput>(input: T) => ({ ...input, itvDueDate: day(input.itvDueDate), nextServiceDate: day(input.nextServiceDate) });
const toDay = (v: Date | null) => v?.toISOString().slice(0, 10) ?? null;

type VehicleRow = Awaited<ReturnType<VehiclesService['find']>>;

const toDto = (v: VehicleRow): VehicleDto => ({
  id: v.id,
  customerId: v.customerId,
  customerName: v.customer?.name ?? null,
  kind: v.kind,
  plate: v.plate,
  vin: v.vin,
  make: v.make,
  model: v.model,
  year: v.year,
  odometer: v.odometer,
  itvDueDate: toDay(v.itvDueDate),
  nextServiceDate: toDay(v.nextServiceDate),
  createdAt: v.createdAt.toISOString(),
  updatedAt: v.updatedAt.toISOString(),
});
