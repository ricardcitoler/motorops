import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  CLOSED_WORK_ORDER_STATUSES,
  dateInZone,
  overlapMs,
  workOrderCode,
  zonedToUtc,
  type AuditEventDto,
  type OverviewDto,
  type Page,
  type PageQuery,
  type ReportQuery,
  type WorkerUtilizationDto,
  type WorkOrderMarginDto,
  tagOf,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { workOrderScope } from '../work-orders/work-order.scope.js';

const { Decimal } = Prisma;
const minutes = (ms: number) => Math.round(ms / 60_000);
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

/**
 * Dashboard indicators. Denominators: logged / net attendance (null without attendance), margin / invoiced tax base
 * (null without a base). Amounts before tax.
 * ponytail: times are aggregated in memory (clock-ins and sessions of the period); move to SQL if a workshop has thousands a month.
 */
@Injectable()
export class ReportsService {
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

  async overview(q: ReportQuery): Promise<OverviewDto> {
    const { user } = this;
    const [workOrdersByStatus, appointmentsToday, bookingRequests, lowStock, billing, time, margins] = await Promise.all([
      this.workOrdersByStatus(),
      can(user, 'appointments.view') ? this.appointmentsToday() : null,
      can(user, 'appointments.manage') ? this.prisma.client.bookingRequest.count({ where: { organizationId: user.organizationId, status: 'PENDING' } }) : null,
      can(user, 'inventory.view') ? this.lowStock() : null,
      can(user, 'billing.view') ? this.billing(q) : null,
      can(user, 'time.viewAll') ? this.time(q) : null,
      // The margin uses the wage cost: only for those who can see it.
      can(user, 'employees.viewCost') ? this.margins(q) : null,
    ]);
    return { workOrdersByStatus, appointmentsToday, bookingRequests, lowStock, billing, time, margins };
  }

  private async workOrdersByStatus() {
    const rows = await this.db.workOrder.groupBy({ by: ['status'], where: workOrderScope(this.user), _count: { _all: true } });
    return rows.map((r) => ({ status: r.status, count: r._count._all }));
  }

  private async appointmentsToday() {
    const { organizationId } = this.user;
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const today = dateInZone(new Date(), timezone);
    const from = new Date(zonedToUtc(`${today}T00:00`, timezone));
    const to = new Date(from.getTime() + 36 * 3_600_000); // ponytail: the next day is trimmed below using its local date
    const rows = await this.db.appointment.findMany({
      where: { organizationId, status: { not: 'CANCELLED' }, startAt: { gte: from, lt: to } },
      select: { startAt: true },
    });
    return rows.filter((a) => dateInZone(a.startAt, timezone) === today).length;
  }

  private async lowStock() {
    const { organizationId } = this.user;
    const products = await this.db.product.findMany({
      where: { organizationId, active: true, minStock: { gt: 0 } },
      include: { balance: true },
      orderBy: { sku: 'asc' },
    });
    return products
      .map((p) => ({ p, available: (p.balance?.onHand ?? new Decimal(0)).minus(p.balance?.reserved ?? 0) }))
      .filter(({ p, available }) => available.lte(p.minStock))
      .map(({ p, available }) => ({ id: p.id, sku: p.sku, name: p.name, unit: p.unit, available: available.toString(), minStock: p.minStock.toString() }));
  }

  private async billing({ from, to }: ReportQuery) {
    const { organizationId } = this.user;
    const [period, [due]] = await Promise.all([
      this.db.invoice.aggregate({
        where: { organizationId, status: 'ISSUED', issuedAt: { gte: new Date(from), lt: new Date(to) } },
        _sum: { subtotal: true },
        _count: { _all: true },
      }),
      // In PostgreSQL: it is every invoice issued since day one, and fetching them here stopped the home page from opening when there were many. A corrected one is no longer owed.
      this.db.$queryRaw<{ amount: string; count: number }[]>`
        SELECT round(coalesce(sum(d.due), 0), 2)::text AS amount, count(*)::int AS count
        FROM (SELECT i.total
            + coalesce((SELECT sum(r.total) FROM "Invoice" r WHERE r."organizationId" = i."organizationId" AND r."rectifiesId" = i.id AND r.status = 'ISSUED'), 0)
            - coalesce((SELECT sum(p.amount) FROM "Payment" p WHERE p."organizationId" = i."organizationId" AND p."invoiceId" = i.id), 0) AS due
          FROM "Invoice" i WHERE i."organizationId" = ${organizationId}::uuid AND i.status = 'ISSUED' AND i.total > 0) d
        WHERE d.due > 0`,
    ]);
    return {
      invoicedNet: (period._sum.subtotal ?? new Decimal(0)).toFixed(2),
      invoiceCount: period._count._all,
      outstanding: due.amount,
      outstandingCount: due.count,
    };
  }

  private async time(q: ReportQuery) {
    const rows = await this.utilization(q);
    const presenceMinutes = rows.reduce((s, r) => s + r.presenceMinutes, 0);
    const workedMinutes = rows.reduce((s, r) => s + r.workedMinutes, 0);
    return { presenceMinutes, workedMinutes, ratio: ratio(workedMinutes, presenceMinutes) };
  }

  /** Work orders with an invoice issued in the period: invoiced tax base (with its credit notes) versus recorded direct cost. */
  private async margins({ from, to }: ReportQuery): Promise<WorkOrderMarginDto[]> {
    const { organizationId } = this.user;
    const invoiced = await this.db.invoice.findMany({
      where: { organizationId, status: 'ISSUED', rectifiesId: null, workOrderId: { not: null }, issuedAt: { gte: new Date(from), lt: new Date(to) } },
      select: { workOrderId: true },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    });
    const ids = invoiced.flatMap((i) => i.workOrderId ?? []);
    if (!ids.length) return [];
    const [orders, invoices, movements, sessions] = await Promise.all([
      this.db.workOrder.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, vehicle: { select: { plate: true, vin: true } } } }),
      this.db.invoice.findMany({ where: { organizationId, status: 'ISSUED', workOrderId: { in: ids } }, select: { workOrderId: true, subtotal: true } }),
      this.db.stockMovement.findMany({
        where: { organizationId, workOrderId: { in: ids }, type: { in: ['CONSUME', 'RETURN'] } },
        select: { workOrderId: true, onHandDelta: true, unitCost: true },
      }),
      this.db.workSession.findMany({
        where: { organizationId, workOrderId: { in: ids }, endedAt: { not: null } },
        select: { workOrderId: true, startedAt: true, endedAt: true, costRateSnapshot: true },
      }),
    ]);
    const sum = <T extends { workOrderId: string | null }>(rows: T[], id: string, value: (r: T) => Prisma.Decimal) =>
      rows.filter((r) => r.workOrderId === id).reduce((a, r) => a.plus(value(r)), new Decimal(0));
    const byId = new Map(orders.map((o) => [o.id, o]));
    return ids.map((id) => {
      const o = byId.get(id)!;
      const revenue = sum(invoices, id, (i) => i.subtotal);
      // Consumption: negative delta; return: positive. Cost = -Σ delta × unit cost.
      const partsCost = sum(movements, id, (m) => m.onHandDelta.times(m.unitCost ?? 0)).neg();
      const laborCost = sum(sessions, id, (s) => new Decimal(s.endedAt!.getTime() - s.startedAt.getTime()).div(3_600_000).times(s.costRateSnapshot));
      const margin = revenue.minus(partsCost).minus(laborCost);
      return {
        workOrderId: id,
        code: workOrderCode(o.number),
        ...tagOf(o.vehicle),
        revenue: revenue.toFixed(2),
        partsCost: partsCost.toFixed(2),
        laborCost: laborCost.toFixed(2),
        margin: margin.toFixed(2),
        marginPct: revenue.isZero() ? null : margin.div(revenue).toNumber(),
      };
    });
  }

  /** Net attendance, logged time, planned load and estimated/actual deviation per active employee. */
  async utilization({ from, to }: ReportQuery): Promise<WorkerUtilizationDto[]> {
    const { organizationId } = this.user;
    const now = new Date();
    const range = { from: new Date(from), to: new Date(to) };
    const inRange = (start: 'clockIn' | 'startedAt', end: 'clockOut' | 'endedAt') => ({
      [start]: { lt: range.to },
      OR: [{ [end]: null }, { [end]: { gt: range.from } }],
    });
    const [employees, attendance, sessions, assignments] = await Promise.all([
      this.db.employee.findMany({ where: { organizationId, active: true }, orderBy: { code: 'asc' } }),
      this.db.attendance.findMany({ where: { organizationId, ...inRange('clockIn', 'clockOut') }, include: { breaks: true } }),
      this.db.workSession.findMany({ where: { organizationId, ...inRange('startedAt', 'endedAt') }, include: { task: true } }),
      this.db.assignment.findMany({
        where: { organizationId, task: { status: { not: 'DONE' } }, workOrder: { status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] } } },
        include: { task: { select: { estimatedMinutes: true } } },
      }),
    ]);
    return employees.map((e) => {
      const presence = attendance
        .filter((a) => a.employeeId === e.id)
        .reduce(
          (s, a) => s + overlapMs(a.clockIn, a.clockOut, range.from, range.to, now) - a.breaks.reduce((b, br) => b + overlapMs(br.startAt, br.endAt, range.from, range.to, now), 0),
          0,
        );
      const mine = sessions.filter((s) => s.employeeId === e.id);
      const worked = mine.reduce((s, x) => s + overlapMs(x.startedAt, x.endedAt, range.from, range.to, now), 0);
      // Deviation: finished tasks with an estimate, with the employee's actual time in sessions touching the period.
      const doneTasks = new Map(mine.filter((s) => s.task?.status === 'DONE' && s.task.estimatedMinutes).map((s) => [s.task!.id, s.task!.estimatedMinutes!]));
      const actual = mine.filter((s) => s.taskId && doneTasks.has(s.taskId)).reduce((sum, s) => sum + (s.endedAt ?? now).getTime() - s.startedAt.getTime(), 0);
      const workedMinutes = minutes(worked);
      const presenceMinutes = minutes(presence);
      return {
        employeeId: e.id,
        code: e.code,
        name: e.name,
        presenceMinutes,
        workedMinutes,
        ratio: ratio(workedMinutes, presenceMinutes),
        plannedMinutes: assignments.filter((a) => a.employeeId === e.id).reduce((s, a) => s + (a.task?.estimatedMinutes ?? 0), 0),
        estimatedMinutes: [...doneTasks.values()].reduce((a, b) => a + b, 0),
        actualMinutes: minutes(actual),
      };
    });
  }

  async auditEvents({ page, pageSize }: PageQuery): Promise<Page<AuditEventDto>> {
    const where = { organizationId: this.user.organizationId };
    const [total, rows] = await Promise.all([
      this.db.auditEvent.count({ where }),
      this.db.auditEvent.findMany({
        where,
        include: { actor: { select: { name: true } } },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        at: r.at.toISOString(),
        actorName: r.actor?.name ?? null,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        reason: r.reason,
        before: r.before,
        after: r.after,
      })),
      total,
      page,
      pageSize,
    };
  }
}
