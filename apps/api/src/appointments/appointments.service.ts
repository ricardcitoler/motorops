import { tagOf } from '@motorops/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import type { AppointmentDto, AppointmentQuery, CreateAppointmentInput, UpdateAppointmentInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LiftsService } from './lifts.service.js';

const include = {
  vehicle: { select: { plate: true, vin: true, make: true, model: true } },
  customer: { select: { name: true } },
  workOrder: { select: { id: true } },
  lift: { select: { name: true } },
  employee: { select: { name: true } },
} as const;

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
    private readonly lifts: LiftsService,
  ) {}

  private get organizationId() {
    return this.auth.requireUser().organizationId;
  }

  /** Appointments overlapping [from, to). The range is limited to 31 days in the schema. */
  async list({ from, to }: AppointmentQuery) {
    const items = await this.prisma.client.appointment.findMany({
      where: { organizationId: this.organizationId, startAt: { lt: new Date(to) }, endAt: { gt: new Date(from) } },
      include,
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return items.map(toDto);
  }

  async get(id: string) {
    return toDto(await this.find(id));
  }

  // Overlaps for the same vehicle or the same lift are prevented by an exclusion constraint (409 in the filter).
  async create(input: CreateAppointmentInput) {
    const vehicle = await this.prisma.client.vehicle.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id: input.vehicleId } },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (!vehicle.customerId) throw new ConflictException('That vehicle has no customer yet: link one before booking it in');
    await this.lifts.assertAssignable(input);
    const organizationId = this.organizationId;
    return this.prisma.client.$transaction((tx) => this.insert(tx, { ...input, organizationId, customerId: vehicle.customerId! }));
  }

  /** Creates the appointment and its confirmation to the customer in the caller's transaction, which has already checked the vehicle. */
  async insert(tx: Prisma.TransactionClient, data: Prisma.AppointmentUncheckedCreateInput) {
    const created = await tx.appointment.create({ data, include });
    await this.notifications.enqueue(tx, data.organizationId, 'APPOINTMENT_CONFIRMED', created.id);
    return toDto(created);
  }

  async update(id: string, input: UpdateAppointmentInput) {
    const current = await this.find(id);
    if (current.status !== 'SCHEDULED') throw new ConflictException('Only scheduled appointments can be changed');
    if (Date.parse(input.endAt ?? current.endAt.toISOString()) <= Date.parse(input.startAt ?? current.startAt.toISOString())) {
      throw new ConflictException('The end time must be after the start time');
    }
    await this.lifts.assertAssignable(input);
    const appointment = await this.prisma.client.appointment.update({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      data: input,
      include,
    });
    return toDto(appointment);
  }

  private async find(id: string) {
    const appointment = await this.prisma.client.appointment.findUnique({
      where: { organizationId_id: { organizationId: this.organizationId, id } },
      include,
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    return appointment;
  }
}

type AppointmentRow = Awaited<ReturnType<AppointmentsService['find']>>;

const toDto = (a: AppointmentRow): AppointmentDto => ({
  id: a.id,
  vehicleId: a.vehicleId,
  ...tagOf(a.vehicle),
  vehicleLabel: `${a.vehicle.make} ${a.vehicle.model}`,
  customerId: a.customerId,
  customerName: a.customer.name,
  startAt: a.startAt.toISOString(),
  endAt: a.endAt.toISOString(),
  reason: a.reason,
  description: a.description,
  googleSync: a.googleSync,
  liftId: a.liftId,
  liftName: a.lift?.name ?? null,
  employeeId: a.employeeId,
  employeeName: a.employee?.name ?? null,
  status: a.status,
  workOrderId: a.workOrder?.id ?? null,
});
