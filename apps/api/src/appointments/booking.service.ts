import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  bookingDays,
  can,
  formatClock,
  formatDay,
  localeOf,
  type AppointmentDto,
  type BookingRequestDto,
  type BookingSettingsDto,
  type BookingSettingsInput,
  type Busy,
  type ConfirmBookingInput,
  type PublicBookingInput,
  type PublicBookingPageDto,
  type RejectBookingInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { notifyStaff } from '../staff-notices/notify-staff.js';
import { AppointmentsService } from './appointments.service.js';
import { LiftsService } from './lifts.service.js';

type Tx = Prisma.TransactionClient;

const LIVE = ['SCHEDULED', 'ARRIVED'] as const satisfies Prisma.EnumAppointmentStatusFilter['in'];
/** With this many unanswered, the page stops accepting: either nobody looks at them or someone is abusing it. */
const MAX_PENDING = 100;

const DEFAULTS = {
  enabled: false,
  slotMinutes: 60,
  morningFrom: '09:00',
  morningUntil: '13:00',
  afternoonFrom: '15:00',
  afternoonUntil: '18:00',
  weekDays: 5,
  noticeHours: 24,
  maxDays: 30,
} as const;

const slugOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]+/g, (s) => (/^[\u0300-\u036f]+$/.test(s) ? '' : '-'))
    .toLowerCase()
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');

/** Online booking: free slots, customer requests and their confirmation at the front desk. See docs/adr/0031. */
@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly appointments: AppointmentsService,
    private readonly lifts: LiftsService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  // Settings

  async settings(): Promise<BookingSettingsDto> {
    const { organizationId } = this.auth.requireUser();
    const [row, org, activeLifts] = await Promise.all([
      this.db.bookingSettings.findUnique({ where: { organizationId } }),
      this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } }),
      this.db.lift.count({ where: { organizationId, active: true } }),
    ]);
    const s = row ?? { ...DEFAULTS, slug: slugOf(org.name) };
    return { ...pickSettings(s), url: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/cita/${s.slug}`, activeLifts };
  }

  async saveSettings(input: BookingSettingsInput): Promise<BookingSettingsDto> {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    await this.db.$transaction(async (tx) => {
      const before = await tx.bookingSettings.findUnique({ where: { organizationId } });
      await tx.bookingSettings.upsert({ where: { organizationId }, create: { ...input, organizationId }, update: input });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId, action: 'booking.settings', resourceType: 'Organization', resourceId: organizationId, ...(before && { before: { ...pickSettings(before) } }), after: { ...input } },
      });
    });
    return this.settings();
  }

  // Public page

  async publicPage(slug: string): Promise<PublicBookingPageDto> {
    const s = await this.enabledSettings(slug);
    const { name, address, email, timezone, logo } = s.organization;
    return {
      workshop: { name, address, email, timezone, logo: logo ? String(logo.updatedAt.getTime()) : null },
      slotMinutes: s.slotMinutes,
      days: await this.freeDays(this.db, s),
    };
  }

  async publicLogo(slug: string) {
    const s = await this.enabledSettings(slug);
    const logo = await this.db.organizationLogo.findUnique({ where: { organizationId: s.organizationId } });
    if (!logo) throw new NotFoundException('The workshop has no logo');
    return logo;
  }

  /** Stores the request. The response does not reveal whether the plate, phone or email are already known. */
  async request(slug: string, { website, startAt, ...input }: PublicBookingInput) {
    const s = await this.enabledSettings(slug);
    const { organizationId } = s;
    const start = new Date(startAt);
    const end = new Date(start.getTime() + s.slotMinutes * 60_000);
    const answer = { startAt: start.toISOString(), endAt: end.toISOString() };
    // A bot has filled in the hidden field: it gets the same answer and nothing is stored.
    if (website) return answer;
    await this.db.$transaction(async (tx) => {
      // One at a time per workshop: two simultaneous customers cannot take the last slot.
      await tx.$queryRaw`SELECT 1 FROM "BookingSettings" WHERE "organizationId" = ${organizationId}::uuid FOR UPDATE`;
      const pending = { organizationId, status: 'PENDING', startAt: { gt: new Date() } } as const;
      // Resent (double click, reload): it is already stored.
      if (await tx.bookingRequest.count({ where: { ...pending, startAt: start, plate: input.plate, email: input.email } })) return;
      if ((await tx.bookingRequest.count({ where: pending })) >= MAX_PENDING) throw new ConflictException('We cannot take any more requests right now: please call us');
      const free = await this.freeDays(tx, s);
      if (!free.some((d) => d.slots.includes(answer.startAt))) throw new ConflictException('That time is no longer free: choose another one');
      await tx.bookingRequest.create({ data: { ...input, organizationId, startAt: start, endAt: end } });
      await notifyStaff(tx, 'BOOKING_REQUESTED', { organizationId, actor: null, who: input.name, tag: input.plate }, { permission: 'appointments.manage' });
    });
    return answer;
  }

  // Front desk

  async pending(): Promise<BookingRequestDto[]> {
    const { organizationId } = this.auth.requireUser();
    const rows = await this.db.bookingRequest.findMany({ where: { organizationId, status: 'PENDING' }, orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }], take: MAX_PENDING });
    if (!rows.length) return [];
    const [vehicles, customers] = await Promise.all([
      this.db.vehicle.findMany({
        where: { organizationId, plate: { in: rows.map((r) => r.plate) } },
        select: { id: true, plate: true, make: true, model: true, customerId: true, customer: { select: { name: true } } },
      }),
      this.db.customer.findMany({
        where: { organizationId, OR: [{ email: { in: rows.map((r) => r.email), mode: 'insensitive' } }, { phone: { in: rows.map((r) => r.phone) } }] },
        select: { id: true, name: true, email: true, phone: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return Promise.all(
      rows.map(async (r) => {
        const v = vehicles.find((x) => x.plate === r.plate);
        const c = customers.find((x) => x.email?.toLowerCase() === r.email.toLowerCase()) ?? customers.find((x) => x.phone === r.phone);
        const { id, name, phone, email, plate, make, model, reason } = r;
        return {
          id, name, phone, email, plate, make, model, reason,
          locale: localeOf(r.locale),
          startAt: r.startAt.toISOString(),
          endAt: r.endAt.toISOString(),
          createdAt: r.createdAt.toISOString(),
          vehicle: v ? { id: v.id, label: `${v.make} ${v.model}`, customerId: v.customerId, customerName: v.customer?.name ?? null } : null,
          matchingCustomer: c ? { id: c.id, name: c.name } : null,
          freeLift: await this.freeLift(this.db, organizationId, r.startAt, r.endAt),
        };
      }),
    );
  }

  /**
   * Creates the appointment and, if missing, the vehicle and the customer, all or nothing. An owned vehicle keeps its owner: typing someone
   * else's plate on the page neither changes whose it is nor shows anything to whoever typed it.
   */
  async confirm(id: string, input: ConfirmBookingInput): Promise<AppointmentDto> {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    await this.lifts.assertAssignable(input);
    return this.db.$transaction(async (tx) => {
      const r = await this.decide(tx, id, 'CONFIRMED');
      let vehicle = await tx.vehicle.findUnique({ where: { organizationId_plate: { organizationId, plate: r.plate } } });
      let customerId = vehicle?.customerId ?? null;
      if (!customerId) {
        customerId = await this.customerFor(tx, r, input.customerId ?? null);
        if (!can(user, 'vehicles.manage')) throw new ForbiddenException('Your role cannot add vehicles: ask reception to confirm the appointment');
        vehicle = vehicle
          ? await tx.vehicle.update({ where: { organizationId_id: { organizationId, id: vehicle.id } }, data: { customerId } })
          : await tx.vehicle.create({ data: { organizationId, customerId, plate: r.plate, make: r.make, model: r.model } });
      }
      const start = new Date(input.startAt);
      const end = new Date(input.endAt);
      const liftId = input.liftId ?? (await this.freeLift(tx, organizationId, start, end))?.id ?? null;
      const appointment = await this.appointments.insert(tx, {
        organizationId, customerId, vehicleId: vehicle!.id, startAt: start, endAt: end, reason: input.reason, liftId, employeeId: input.employeeId ?? null,
      });
      await this.audit(tx, 'booking.confirm', id, { appointmentId: appointment.id });
      return appointment;
    });
  }

  /** Rejects it and tells whoever asked by email, who is not a customer yet: the text is already written in the delivery. */
  async reject(id: string, { note }: RejectBookingInput) {
    const { organizationId } = this.auth.requireUser();
    await this.db.$transaction(async (tx) => {
      const r = await this.decide(tx, id, 'REJECTED', note ?? null);
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, timezone: true } });
      await tx.messageDelivery.create({
        data: { organizationId, channel: 'EMAIL', type: 'BOOKING_REJECTED', to: r.email, dedupeKey: `BOOKING_REJECTED:${id}`, ...rejection(r, org, note ?? null) },
      });
      await this.audit(tx, 'booking.reject', id, { note: note ?? null });
    });
  }

  // Internal pieces

  private async enabledSettings(slug: string) {
    const s = await this.db.bookingSettings.findUnique({
      where: { slug },
      include: { organization: { select: { name: true, address: true, email: true, timezone: true, logo: { select: { updatedAt: true } } } } },
    });
    if (!s?.enabled) throw new NotFoundException('Page not found');
    return s;
  }

  private async freeDays(db: Tx, s: Awaited<ReturnType<BookingService['enabledSettings']>>) {
    const { organizationId } = s;
    const now = new Date();
    const range = { startAt: { lt: new Date(now.getTime() + (s.maxDays + 2) * 86_400_000) }, endAt: { gt: now } };
    const select = { startAt: true, endAt: true } as const;
    const [lifts, appointments, requests, holidays] = await Promise.all([
      db.lift.findMany({ where: { organizationId, active: true }, select: { id: true } }),
      db.appointment.findMany({ where: { organizationId, status: { in: [...LIVE] }, ...range }, select: { ...select, liftId: true } }),
      db.bookingRequest.findMany({ where: { organizationId, status: 'PENDING', ...range }, select }),
      db.holiday.findMany({ where: { organizationId, date: { gte: new Date(now.getTime() - 2 * 86_400_000), lte: range.startAt.lt } }, select: { date: true } }),
    ]);
    const busy: Busy[] = [...appointments, ...requests.map((r) => ({ ...r, liftId: null }))];
    return bookingDays(s, s.organization.timezone, now, lifts.map((l) => l.id), busy, new Set(holidays.map((h) => h.date.toISOString().slice(0, 10))));
  }

  private freeLift(db: Tx, organizationId: string, start: Date, end: Date) {
    return db.lift.findFirst({
      where: { organizationId, active: true, appointments: { none: { status: { in: [...LIVE] }, startAt: { lt: end }, endAt: { gt: start } } } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Goes from pending to decided only once, even if two people press at the same time. */
  private async decide(tx: Tx, id: string, status: 'CONFIRMED' | 'REJECTED', decisionNote: string | null = null) {
    const { organizationId } = this.auth.requireUser();
    const key = { organizationId_id: { organizationId, id } };
    const changed = await tx.bookingRequest.updateMany({ where: { organizationId, id, status: 'PENDING' }, data: { status, decidedAt: new Date(), decisionNote } });
    const request = await tx.bookingRequest.findUnique({ where: key });
    if (!request) throw new NotFoundException('Request not found');
    if (!changed.count) throw new ConflictException('That request has already been answered');
    return request;
  }

  private async customerFor(tx: Tx, r: { name: string; phone: string; email: string; locale: string }, customerId: string | null) {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    if (customerId) {
      const customer = await tx.customer.findUnique({ where: { organizationId_id: { organizationId, id: customerId } }, select: { id: true } });
      if (!customer) throw new NotFoundException('Customer not found');
      return customer.id;
    }
    if (!can(user, 'customers.manage')) throw new ForbiddenException('Your role cannot add customers: choose one or ask reception to confirm the appointment');
    const { name, phone, email, locale } = r;
    return (await tx.customer.create({ data: { organizationId, name, phone, email, locale } })).id;
  }

  private audit(tx: Tx, action: string, resourceId: string, after: Prisma.InputJsonObject) {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'BookingRequest', resourceId, after } });
  }
}

const pickSettings = ({ enabled, slug, slotMinutes, morningFrom, morningUntil, afternoonFrom, afternoonUntil, weekDays, noticeHours, maxDays }: BookingSettingsInput): BookingSettingsInput => ({
  enabled, slug, slotMinutes, morningFrom, morningUntil, afternoonFrom, afternoonUntil, weekDays, noticeHours, maxDays,
});

function rejection(r: { name: string; locale: string; startAt: Date }, org: { name: string; timezone: string }, note: string | null) {
  const locale = localeOf(r.locale);
  const day = formatDay(r.startAt, org.timezone, locale);
  const time = formatClock(r.startAt, org.timezone, locale);
  const extra = note ? `${note}\n\n` : '';
  if (locale === 'en')
    return { subject: `We cannot see you on ${day}`, body: `Hello ${r.name},\n\nWe cannot see you on ${day} at ${time}, as you had requested.\n\n${extra}Reply to this email and we will find another day.\n\n${org.name}` };
  return locale === 'ca'
    ? { subject: `No et podem donar hora el ${day}`, body: `Hola, ${r.name}:\n\nNo et podem atendre el ${day} a les ${time}, com havies demanat.\n\n${extra}Respon aquest correu i busquem un altre dia.\n\n${org.name}` }
    : { subject: `No podemos darte hora el ${day}`, body: `Hola, ${r.name}:\n\nNo podemos atenderte el ${day} a las ${time}, como habías pedido.\n\n${extra}Contesta a este correo y buscamos otro día.\n\n${org.name}` };
}
