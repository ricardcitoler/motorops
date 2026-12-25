import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import { can, CLOSED_WORK_ORDER_STATUSES, dateInZone, machineOfferCode, purchaseOrderCode, serviceDue, tagOf, TODAY_LIMIT, vehicleTag, workOrderCode, zonedToUtc, type TodayDto, type TodayOrder } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { olderFinished, workOrderScope } from '../work-orders/work-order.scope.js';

/** A work order in progress that nobody touches for this long is stalled, even if nobody said so. A weekend does not reach it. */
const IDLE_MS = 4 * 86_400_000;

const orderSelect = {
  id: true,
  number: true,
  status: true,
  promisedAt: true,
  holdReason: true,
  vehicle: { select: { plate: true, vin: true, make: true, model: true } },
  customer: { select: { name: true, phone: true } },
  assignments: { select: { employee: { select: { name: true } } }, orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }] },
  transitions: { select: { at: true, reason: true }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 1 },
} as const satisfies Prisma.WorkOrderSelect;
type Row = Prisma.WorkOrderGetPayload<{ select: typeof orderSelect }>;

/** Days in advance the periodic review is flagged: it leaves time to call the customer. */
const CHECK_DAYS = 15;

/** What is due today in the workshop: deliveries, calls, parts arriving and stalled jobs. */
@Injectable()
export class TodayService {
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

  async today(): Promise<TodayDto> {
    const { user } = this;
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: user.organizationId }, select: { timezone: true } });
    const now = new Date();
    const day = dateInZone(now, timezone);
    const start = new Date(zonedToUtc(`${day}T00:00`, timezone));
    const tomorrow = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const end = new Date(zonedToUtc(`${tomorrow}T00:00`, timezone));
    const [deliveries, stalled, calls, arrivals, machines, offers] = await Promise.all([
      this.deliveries(end),
      this.stalled(now),
      can(user, 'workOrders.viewAll') && can(user, 'customers.view') ? this.calls(start) : null,
      can(user, 'purchases.view') ? this.arrivals(start, end) : null,
      can(user, 'fleet.view') ? this.machines(day) : null,
      can(user, 'offers.view') ? this.offers(day) : null,
    ]);
    return { ...deliveries, stalled, calls, arrivals, machines, offers };
  }

  private async orders(where: Prisma.WorkOrderWhereInput, orderBy: Prisma.WorkOrderOrderByWithRelationInput[]) {
    const scoped = { AND: [workOrderScope(this.user), where] };
    const [rows, total] = await Promise.all([
      this.db.workOrder.findMany({ where: scoped, select: orderSelect, orderBy, take: TODAY_LIMIT }),
      this.db.workOrder.count({ where: scoped }),
    ]);
    return { rows, total };
  }

  private async offers(day: string): Promise<NonNullable<TodayDto['offers']>> {
    const where = { organizationId: this.user.organizationId, status: { in: ['DRAFT', 'SENT'] }, nextContactOn: { lte: new Date(`${day}T00:00:00Z`) } } satisfies Prisma.MachineOfferWhereInput;
    const [rows, total] = await Promise.all([
      this.db.machineOffer.findMany({
        where,
        select: { id: true, number: true, nextContactOn: true, customer: { select: { name: true, phone: true } }, lines: { select: { model: { select: { brand: true, model: true } } }, orderBy: { position: 'asc' } } },
        orderBy: [{ nextContactOn: 'asc' }, { number: 'asc' }],
        take: TODAY_LIMIT,
      }),
      this.db.machineOffer.count({ where }),
    ]);
    return {
      total,
      items: rows.map((o) => ({
        id: o.id,
        code: machineOfferCode(o.number),
        customerName: o.customer.name,
        phone: o.customer.phone,
        machines: [...new Set(o.lines.map((l) => `${l.model.brand} ${l.model.model}`))],
        nextContactOn: o.nextContactOn!.toISOString().slice(0, 10),
      })),
    };
  }

  private async deliveries(end: Date): Promise<Pick<TodayDto, 'deliveries' | 'olderFinished'>> {
    const older = await this.db.workOrder.count({ where: { AND: [workOrderScope(this.user), olderFinished()] } });
    const { rows, total } = await this.orders(
      { OR: [{ status: 'COMPLETED', NOT: olderFinished() }, { status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] }, promisedAt: { lt: end } }] },
      [{ promisedAt: { sort: 'asc', nulls: 'last' } }, { openedAt: 'asc' }, { id: 'asc' }],
    );
    // First what is still to be finished; what is only waiting to be collected goes after.
    return { olderFinished: older, deliveries: { items: rows.map(toOrder).sort((a, b) => Number(a.status === 'COMPLETED') - Number(b.status === 'COMPLETED')), total } };
  }

  private async stalled(now: Date): Promise<TodayDto['stalled']> {
    const cutoff = new Date(now.getTime() - IDLE_MS);
    const { rows, total } = await this.orders(
      {
        OR: [
          { status: 'ON_HOLD' },
          {
            status: 'IN_PROGRESS',
            transitions: { none: { at: { gte: cutoff } } },
            workSessions: { none: { OR: [{ endedAt: null }, { endedAt: { gte: cutoff } }] } },
          },
        ],
      },
      [{ openedAt: 'asc' }, { id: 'asc' }],
    );
    return {
      total,
      items: rows.map((w) => ({
        ...toOrder(w),
        holdReason: w.holdReason,
        note: w.status === 'ON_HOLD' ? (w.transitions[0]?.reason ?? null) : null,
        since: (w.transitions[0]?.at ?? now).toISOString(),
      })),
    };
  }

  private async calls(start: Date): Promise<NonNullable<TodayDto['calls']>> {
    const { organizationId } = this.user;
    const bookingWhere = { organizationId, status: 'PENDING' } as const;
    const quoteWhere = { organizationId, status: 'SENT', sentAt: { lt: start }, workOrder: { status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] } } } satisfies Prisma.QuoteWhereInput;
    // Ready and with no notification under way or sent: the customer does not know.
    const readyWhere = { status: 'COMPLETED', messageDeliveries: { none: { type: 'VEHICLE_READY', status: { notIn: ['FAILED', 'CANCELLED', 'SKIPPED'] } } } } satisfies Prisma.WorkOrderWhereInput;
    const bookings = can(this.user, 'appointments.manage');
    const quotes = can(this.user, 'billing.view');
    const [asked, askedTotal, sent, sentTotal, ready] = await Promise.all([
      bookings ? this.db.bookingRequest.findMany({ where: bookingWhere, orderBy: { createdAt: 'asc' }, take: TODAY_LIMIT }) : [],
      bookings ? this.db.bookingRequest.count({ where: bookingWhere }) : 0,
      quotes ? this.db.quote.findMany({ where: quoteWhere, select: { id: true, sentAt: true, workOrder: { select: orderSelect } }, orderBy: { sentAt: 'asc' }, take: TODAY_LIMIT }) : [],
      quotes ? this.db.quote.count({ where: quoteWhere }) : 0,
      this.orders(readyWhere, [{ openedAt: 'asc' }, { id: 'asc' }]),
    ]);
    const ofOrder = (w: Row) => ({ name: w.customer.name, phone: w.customer.phone, ...tagOf(w.vehicle), code: workOrderCode(w.number), workOrderId: w.id });
    return {
      total: askedTotal + sentTotal + ready.total,
      items: [
        ...asked.map((b) => ({ id: b.id, kind: 'BOOKING' as const, name: b.name, phone: b.phone, plate: b.plate, serial: null, code: null, workOrderId: null, since: b.createdAt.toISOString() })),
        ...sent.map((q) => ({ id: q.id, kind: 'QUOTE' as const, ...ofOrder(q.workOrder), since: q.sentAt!.toISOString() })),
        ...ready.rows.map((w) => ({ id: w.id, kind: 'READY' as const, ...ofOrder(w), since: w.transitions[0]!.at.toISOString() })),
      ].slice(0, TODAY_LIMIT),
    };
  }

  /** Maintenance already due (by date or by hours) or nearly so, and returned machines nobody has looked at. */
  private async machines(day: string): Promise<NonNullable<TodayDto['machines']>> {
    const { organizationId } = this.user;
    const machine = { select: { id: true, code: true, make: true, model: true, hourMeter: true } } as const;
    const soon = new Date(Date.parse(`${day}T00:00:00Z`) + CHECK_DAYS * 86_400_000);
    const last = { where: { closedAt: { not: null } }, orderBy: { number: 'desc' }, take: 1, select: { id: true } } as const;
    const [checks, returns, services, review] = await Promise.all([
      this.db.machineReview.findMany({
        where: { organizationId, nextDueOn: { lte: soon }, OR: [{ vehicleId: { not: null } }, { machine: { status: { notIn: ['SOLD', 'RETIRED'] } } }] },
        select: { id: true, nextDueOn: true, machine: { select: { ...machine.select, reviews: last } }, vehicle: { select: { id: true, plate: true, vin: true, make: true, model: true, reviews: last } } },
        orderBy: [{ nextDueOn: 'asc' }, { number: 'asc' }],
      }),
      can(this.user, 'fleet.viewContracts')
        ? this.db.fleetContract.findMany({
            where: { organizationId, status: 'ACTIVE', endDate: { lt: new Date(`${day}T00:00:00Z`) } },
            select: { id: true, endDate: true, customer: { select: { name: true } }, machine },
            orderBy: [{ endDate: 'asc' }, { number: 'asc' }],
          })
        : [],
      // ponytail: the hours of all the planned ones are compared here; with thousands of machines, in SQL.
      this.db.machineIntervention.findMany({
        where: { organizationId, kind: 'MAINTENANCE', status: 'PLANNED', OR: [{ plannedFor: { lte: new Date(`${day}T00:00:00Z`) } }, { dueHours: { not: null } }] },
        select: { id: true, plannedFor: true, dueHours: true, machine },
        orderBy: [{ plannedFor: { sort: 'asc', nulls: 'last' } }, { number: 'asc' }],
      }),
      this.db.machine.findMany({ where: { organizationId, status: 'REVIEW' }, ...machine, orderBy: { code: 'asc' } }),
    ]);
    const base = (m: Omit<(typeof review)[number], 'reviews'>) => ({ machineId: m.id, vehicleId: null, code: m.code, name: `${m.make} ${m.model}`, hourMeter: m.hourMeter, interventionId: null, plannedFor: null, dueHours: null, contract: null });
    const due = services.flatMap((s) => {
      const plannedFor = s.plannedFor && s.plannedFor.toISOString().slice(0, 10);
      const state = serviceDue({ plannedFor, dueHours: s.dueHours }, s.machine.hourMeter, day);
      return state || plannedFor === day ? [{ kind: 'SERVICE' as const, ...base(s.machine), interventionId: s.id, plannedFor, dueHours: s.dueHours, overdue: state === 'OVERDUE' }] : [];
    });
    const items = [
      ...returns.map((c) => ({ kind: 'RETURN' as const, ...base(c.machine), overdue: true, contract: { id: c.id, customerName: c.customer.name, endDate: c.endDate!.toISOString().slice(0, 10) } })),
      ...due.sort((a, b) => Number(b.overdue) - Number(a.overdue)),
      // Only what each machine's last sheet said counts.
      ...checks
        .filter((c) => (c.machine ?? c.vehicle)!.reviews[0]?.id === c.id)
        .map((c) => {
          const plannedFor = c.nextDueOn!.toISOString().slice(0, 10);
          const v = c.vehicle;
          const of = c.machine ? base(c.machine) : { ...base({ id: '', code: vehicleTag(v!), make: v!.make, model: v!.model, hourMeter: null }), machineId: null, vehicleId: v!.id };
          return { ...of, kind: 'CHECK' as const, plannedFor, overdue: plannedFor < day };
        }),
      ...review.map((m) => ({ kind: 'REVIEW' as const, ...base(m), overdue: false })),
    ];
    return { items: items.slice(0, TODAY_LIMIT), total: items.length };
  }

  private async arrivals(start: Date, end: Date): Promise<NonNullable<TodayDto['arrivals']>> {
    const where = { organizationId: this.user.organizationId, status: { in: ['SENT', 'PARTIAL'] }, expectedAt: { lt: end } } satisfies Prisma.PurchaseOrderWhereInput;
    const [rows, total] = await Promise.all([
      this.db.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { name: true } },
          lines: { include: { product: { select: { name: true } }, workOrder: { select: { id: true, number: true, vehicle: { select: { plate: true, vin: true } } } } }, orderBy: { createdAt: 'asc' } },
        },
        orderBy: [{ expectedAt: 'asc' }, { id: 'asc' }],
        take: TODAY_LIMIT,
      }),
      this.db.purchaseOrder.count({ where }),
    ]);
    return {
      total,
      items: rows.map((p) => {
        const missing = p.lines.filter((l) => l.received.lt(l.quantity));
        const orders = new Map(missing.flatMap((l) => (l.workOrder ? [[l.workOrder.id, { id: l.workOrder.id, code: workOrderCode(l.workOrder.number), ...tagOf(l.workOrder.vehicle) }] as const] : [])));
        return {
          id: p.id,
          code: purchaseOrderCode(p.number),
          supplierName: p.supplier.name,
          expectedAt: p.expectedAt!.toISOString(),
          late: p.expectedAt! < start,
          products: [...new Set(missing.map((l) => l.product.name))],
          workOrders: [...orders.values()],
        };
      }),
    };
  }
}

const toOrder = (w: Row): TodayOrder => ({
  id: w.id,
  code: workOrderCode(w.number),
  status: w.status,
  ...tagOf(w.vehicle),
  vehicleLabel: `${w.vehicle.make} ${w.vehicle.model}`,
  customerName: w.customer.name,
  promisedAt: w.promisedAt?.toISOString() ?? null,
  late: !!w.promisedAt && w.promisedAt < new Date() && !CLOSED_WORK_ORDER_STATUSES.includes(w.status),
  team: [...new Set(w.assignments.map((a) => a.employee.name))],
});
