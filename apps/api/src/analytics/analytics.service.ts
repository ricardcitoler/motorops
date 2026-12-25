import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  analyticsBuckets,
  can,
  dateInZone,
  overlapMs,
  PAYMENT_METHODS,
  type AnalyticsBucketRange,
  type AnalyticsCustomersDto,
  type AnalyticsDto,
  type AnalyticsEmployeesDto,
  type AnalyticsPurchasesDto,
  type AnalyticsQuery,
  type AnalyticsRevenueDto,
  type AnalyticsVehiclesDto,
  type AnalyticsWorkOrdersDto,
  type NamedAmount,
  type NamedCount,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

const { sql } = Prisma;
const zero = () => new Prisma.Decimal(0);
const TOP = 8;

type Range = { from: Date; to: Date };
const within = ({ from, to }: Range) => ({ gte: from, lt: to });

/** Prisma stores instants as `timestamp` in UTC. */
const instant = (t: Date | string) => sql`(${new Date(t).toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
const during = (at: Prisma.Sql, { from, to }: Range) => sql`${at} >= ${instant(from)} AND ${at} < ${instant(to)}`;
/** Bucket of an instant, counted from 1; 0 if it is before the first one. */
const bucketOf = (buckets: AnalyticsBucketRange[], at: Prisma.Sql) => sql`width_bucket(${at}, ARRAY[${Prisma.join(buckets.map((b) => instant(b.from)))}])`;
const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

/** One value per bucket, including those with no rows. */
function fill<R extends { bucket: number }, T>(buckets: AnalyticsBucketRange[], rows: R[], value: (row: R) => T, empty: () => T): T[] {
  const byBucket = new Map(rows.map((r) => [r.bucket, r]));
  return buckets.map((_, i) => (byBucket.has(i + 1) ? value(byBucket.get(i + 1)!) : empty()));
}

/**
 * Series for the charts section. Each block is trimmed by the permission of its data and aggregated by bucket (week or month)
 * in the workshop's time zone; the "previous" figures are from the period of the same length right before `from`.
 * Everything is summed in PostgreSQL: fetching a year's invoices stops working once there are tens of thousands.
 * ponytail: only times per employee are summed in memory (a few thousand clock-ins a year); move them to SQL if the workforce grows a lot.
 */
@Injectable()
export class AnalyticsService {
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

  async get(q: AnalyticsQuery): Promise<AnalyticsDto> {
    const { organizationId } = this.user;
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const range = { from: new Date(q.from), to: new Date(q.to) };
    const previous = { from: new Date(2 * range.from.getTime() - range.to.getTime()), to: range.from };
    const buckets = analyticsBuckets(q.from, q.to, q.bucket, timezone);
    const ctx = { range, previous, buckets, timezone };
    const [revenue, purchases, customers, vehicles, workOrders, employees] = await Promise.all([
      can(this.user, 'billing.view') ? this.revenue(ctx) : null,
      can(this.user, 'purchases.view') ? this.purchases(ctx) : null,
      can(this.user, 'customers.view') ? this.customers(ctx) : null,
      can(this.user, 'vehicles.view') ? this.vehicles(ctx) : null,
      this.workOrders(ctx),
      can(this.user, 'time.viewAll') && can(this.user, 'employees.view') ? this.employees(ctx) : null,
    ]);
    return { bucket: q.bucket, buckets, revenue, purchases, customers, vehicles, workOrders, employees };
  }

  private async revenue({ range, previous, buckets }: Ctx): Promise<AnalyticsRevenueDto> {
    const { organizationId } = this.user;
    const issued = (r: Range) => sql`i."organizationId" = ${organizationId}::uuid AND i.status = 'ISSUED' AND ${during(sql`i."issuedAt"`, r)}`;
    const [lines, [now], [before], payments, topCustomers] = await Promise.all([
      this.db.$queryRaw<{ bucket: number; labor: string; parts: string; other: string }[]>`
        SELECT ${bucketOf(buckets, sql`i."issuedAt"`)} AS bucket,
          round(coalesce(sum(l.net) FILTER (WHERE l.kind = 'LABOR'), 0), 2)::text AS labor,
          round(coalesce(sum(l.net) FILTER (WHERE l.kind = 'PART'), 0), 2)::text AS parts,
          round(coalesce(sum(l.net) FILTER (WHERE l.kind NOT IN ('LABOR', 'PART')), 0), 2)::text AS other
        FROM "Invoice" i JOIN "DocumentLine" l ON l."organizationId" = i."organizationId" AND l."invoiceId" = i.id
        WHERE ${issued(range)} GROUP BY 1`,
      this.db.$queryRaw<{ net: string; count: number; ticket: string | null }[]>`
        SELECT round(coalesce(sum(i.subtotal), 0), 2)::text AS net, count(*)::int AS count,
          round(avg(i.subtotal) FILTER (WHERE i."rectifiesId" IS NULL), 2)::text AS ticket
        FROM "Invoice" i WHERE ${issued(range)}`,
      this.db.$queryRaw<{ net: string; count: number }[]>`
        SELECT round(coalesce(sum(i.subtotal), 0), 2)::text AS net, count(*)::int AS count FROM "Invoice" i WHERE ${issued(previous)}`,
      this.db.payment.groupBy({ by: ['method'], where: { organizationId, paidAt: within(range) }, _sum: { amount: true } }),
      this.db.$queryRaw<NamedAmount[]>`
        SELECT c.id::text AS id, c.name, round(sum(i.subtotal), 2)::text AS amount
        FROM "Invoice" i JOIN "Customer" c ON c."organizationId" = i."organizationId" AND c.id = i."customerId"
        WHERE ${issued(range)} GROUP BY c.id, c.name HAVING sum(i.subtotal) > 0 ORDER BY sum(i.subtotal) DESC, c.name LIMIT ${TOP}`,
    ]);
    const collected = new Map(payments.map((p) => [p.method, p._sum.amount ?? zero()]));
    return {
      byBucket: fill(buckets, lines, ({ labor, parts, other }) => ({ labor, parts, other }), () => ({ labor: '0.00', parts: '0.00', other: '0.00' })),
      invoicedNet: { current: now.net, previous: before.net },
      invoiceCount: { current: now.count, previous: before.count },
      averageTicket: now.ticket,
      collected: [...collected.values()].reduce((s, a) => s.plus(a), zero()).toFixed(2),
      collectedByMethod: PAYMENT_METHODS.map((method) => ({ method, amount: (collected.get(method) ?? zero()).toFixed(2) })),
      topCustomers,
    };
  }

  private async purchases({ range, previous, buckets }: Ctx): Promise<AnalyticsPurchasesDto> {
    const { organizationId } = this.user;
    const cost = sql`round(coalesce(sum(m."onHandDelta" * coalesce(m."unitCost", 0)), 0), 2)::text`;
    const entries = (r: Range) =>
      sql`m."organizationId" = ${organizationId}::uuid AND m.type IN ('ENTRY', 'SUPPLIER_RETURN') AND m."purchaseOrderLineId" IS NOT NULL AND ${during(sql`m."createdAt"`, r)}`;
    const [received, [now], [before], ordersSent, topSuppliers, newProductsByBucket] = await Promise.all([
      this.db.$queryRaw<{ bucket: number; cost: string }[]>`
        SELECT ${bucketOf(buckets, sql`m."createdAt"`)} AS bucket, ${cost} AS cost FROM "StockMovement" m WHERE ${entries(range)} GROUP BY 1`,
      this.db.$queryRaw<{ cost: string }[]>`SELECT ${cost} AS cost FROM "StockMovement" m WHERE ${entries(range)}`,
      this.db.$queryRaw<{ cost: string }[]>`SELECT ${cost} AS cost FROM "StockMovement" m WHERE ${entries(previous)}`,
      this.db.purchaseOrder.count({ where: { organizationId, sentAt: within(range) } }),
      this.db.$queryRaw<NamedAmount[]>`
        SELECT s.id::text AS id, s.name, ${cost} AS amount
        FROM "StockMovement" m
          JOIN "PurchaseOrderLine" l ON l."organizationId" = m."organizationId" AND l.id = m."purchaseOrderLineId"
          JOIN "PurchaseOrder" o ON o."organizationId" = l."organizationId" AND o.id = l."purchaseOrderId"
          JOIN "Supplier" s ON s."organizationId" = o."organizationId" AND s.id = o."supplierId"
        WHERE ${entries(range)} GROUP BY s.id, s.name
        HAVING sum(m."onHandDelta" * coalesce(m."unitCost", 0)) > 0
        ORDER BY sum(m."onHandDelta" * coalesce(m."unitCost", 0)) DESC, s.name LIMIT ${TOP}`,
      this.countBy(buckets, range, sql`"Product" t`, sql`t."createdAt"`),
    ]);
    return {
      byBucket: fill(buckets, received, (r) => r.cost, () => '0.00'),
      received: { current: now.cost, previous: before.cost },
      ordersSent,
      topSuppliers,
      newProductsByBucket,
    };
  }

  private async customers({ range, previous, buckets }: Ctx): Promise<AnalyticsCustomersDto> {
    const { organizationId } = this.user;
    // `first`: the first work order in their history, even if it predates the period.
    const visits = sql`
      SELECT o."customerId", o."openedAt", f.first
      FROM "WorkOrder" o JOIN (SELECT "customerId", min("openedAt") AS first FROM "WorkOrder" WHERE "organizationId" = ${organizationId}::uuid GROUP BY 1) f
        ON f."customerId" = o."customerId"
      WHERE o."organizationId" = ${organizationId}::uuid AND ${during(sql`o."openedAt"`, range)}`;
    const [byBucket, [totals], created, createdBefore] = await Promise.all([
      // A customer whose first job falls in a bucket and who returns in the same bucket counts as new.
      this.db.$queryRaw<{ bucket: number; fresh: number; back: number }[]>`
        SELECT v.bucket, count(DISTINCT v."customerId") FILTER (WHERE v.bucket = v.first)::int AS fresh,
          count(DISTINCT v."customerId") FILTER (WHERE v.bucket <> v.first)::int AS back
        FROM (SELECT "customerId", ${bucketOf(buckets, sql`"openedAt"`)} AS bucket, ${bucketOf(buckets, sql`first`)} AS first FROM (${visits}) x) v GROUP BY 1`,
      this.db.$queryRaw<{ active: number; back: number }[]>`
        SELECT count(*)::int AS active, count(*) FILTER (WHERE c.first < ${instant(range.from)} OR c.orders > 1)::int AS back
        FROM (SELECT "customerId", min(first) AS first, count(*) AS orders FROM (${visits}) x GROUP BY 1) c`,
      this.db.customer.count({ where: { organizationId, createdAt: within(range) } }),
      this.db.customer.count({ where: { organizationId, createdAt: within(previous) } }),
    ]);
    return {
      newByBucket: fill(buckets, byBucket, (r) => r.fresh, () => 0),
      returningByBucket: fill(buckets, byBucket, (r) => r.back, () => 0),
      created: { current: created, previous: createdBefore },
      active: totals.active,
      returning: totals.back,
    };
  }

  private async vehicles({ range, previous, buckets, timezone }: Ctx): Promise<AnalyticsVehiclesDto> {
    const { organizationId } = this.user;
    const year = Number(dateInZone(range.to, timezone).slice(0, 4));
    const serviced = sql`"Vehicle" v WHERE v."organizationId" = ${organizationId}::uuid AND EXISTS (
      SELECT 1 FROM "WorkOrder" o WHERE o."organizationId" = v."organizationId" AND o."vehicleId" = v.id AND ${during(sql`o."openedAt"`, range)})`;
    const [newByBucket, createdBefore, topMakes, ages] = await Promise.all([
      this.countBy(buckets, range, sql`"Vehicle" t`, sql`t."createdAt"`),
      this.db.vehicle.count({ where: { organizationId, createdAt: within(previous) } }),
      this.db.$queryRaw<NamedCount[]>`SELECT upper(trim(v.make)) AS name, count(*)::int AS count FROM ${serviced} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${TOP}`,
      this.db.$queryRaw<{ band: string; count: number }[]>`
        SELECT CASE WHEN v.year IS NULL THEN 'unknown' WHEN ${year}::int - v.year < 5 THEN '0-4' WHEN ${year}::int - v.year < 10 THEN '5-9'
          WHEN ${year}::int - v.year < 15 THEN '10-14' ELSE '15+' END AS band, count(*)::int AS count
        FROM ${serviced} GROUP BY 1`,
    ]);
    const bands = ['0-4', '5-9', '10-14', '15+', 'unknown'] as const;
    return {
      newByBucket,
      created: { current: total(newByBucket), previous: createdBefore },
      serviced: total(ages.map((a) => a.count)),
      topMakes,
      byAge: bands.map((band) => ({ band, count: ages.find((a) => a.band === band)?.count ?? 0 })),
    };
  }

  private async workOrders({ range, previous, buckets }: Ctx): Promise<AnalyticsWorkOrdersDto> {
    const { organizationId } = this.user;
    // Turnaround: only finished work orders (cancelled ones also close, but they are not work done).
    const done = sql`"WorkOrder" t`;
    const notCancelled = sql`t.status <> 'CANCELLED'`;
    const [openedByBucket, closedByBucket, [lead], openedBefore, closedBefore, quotes] = await Promise.all([
      this.countBy(buckets, range, sql`"WorkOrder" t`, sql`t."openedAt"`),
      this.countBy(buckets, range, done, sql`t."closedAt"`, notCancelled),
      this.db.$queryRaw<{ days: number | null }[]>`
        SELECT (avg(extract(epoch FROM t."closedAt" - t."openedAt")) / 86400)::float8 AS days
        FROM ${done} WHERE t."organizationId" = ${organizationId}::uuid AND ${notCancelled} AND ${during(sql`t."closedAt"`, range)}`,
      this.db.workOrder.count({ where: { organizationId, openedAt: within(previous) } }),
      this.db.workOrder.count({ where: { organizationId, closedAt: within(previous) } }),
      this.db.quote.groupBy({ by: ['status'], where: { organizationId, sentAt: within(range) }, _count: { _all: true } }),
    ]);
    const quote = (s: string) => quotes.find((r) => r.status === s)?._count._all ?? 0;
    return {
      openedByBucket,
      closedByBucket,
      opened: { current: total(openedByBucket), previous: openedBefore },
      closed: { current: total(closedByBucket), previous: closedBefore },
      averageLeadDays: lead.days,
      quotes: { sent: quotes.reduce((s, r) => s + r._count._all, 0), accepted: quote('ACCEPTED'), rejected: quote('REJECTED') },
    };
  }

  /** Rows of the period per bucket. `from` names the table `t`. */
  private async countBy(buckets: AnalyticsBucketRange[], range: Range, from: Prisma.Sql, at: Prisma.Sql, where = sql`true`) {
    const rows = await this.db.$queryRaw<{ bucket: number; count: number }[]>`
      SELECT ${bucketOf(buckets, at)} AS bucket, count(*)::int AS count FROM ${from}
      WHERE t."organizationId" = ${this.user.organizationId}::uuid AND ${where} AND ${during(at, range)} GROUP BY 1`;
    return fill(buckets, rows, (r) => r.count, () => 0);
  }

  private async employees({ range, buckets }: Ctx): Promise<AnalyticsEmployeesDto> {
    const { organizationId } = this.user;
    const now = new Date();
    const overlapping = (start: 'clockIn' | 'startedAt', end: 'clockOut' | 'endedAt') => ({
      [start]: { lt: range.to },
      OR: [{ [end]: null }, { [end]: { gt: range.from } }],
    });
    const [employees, attendance, sessions] = await Promise.all([
      this.db.employee.findMany({ where: { organizationId, active: true }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } }),
      this.db.attendance.findMany({ where: { organizationId, ...overlapping('clockIn', 'clockOut') }, include: { breaks: true } }),
      this.db.workSession.findMany({
        where: { organizationId, ...overlapping('startedAt', 'endedAt') },
        select: { employeeId: true, startedAt: true, endedAt: true, closingReason: true },
      }),
    ]);
    const minutes = (ms: number) => Math.round(ms / 60_000);
    const workedByBucket = buckets.map((b) => minutes(sessions.reduce((s, x) => s + overlapMs(x.startedAt, x.endedAt, b.from, b.to, now), 0)));
    const rows = employees.map((e) => {
      const presence = attendance
        .filter((a) => a.employeeId === e.id)
        .reduce(
          (s, a) =>
            s +
            overlapMs(a.clockIn, a.clockOut, range.from, range.to, now) -
            a.breaks.reduce((b, br) => b + overlapMs(br.startAt, br.endAt, range.from, range.to, now), 0),
          0,
        );
      const mine = sessions.filter((s) => s.employeeId === e.id);
      return {
        employeeId: e.id,
        code: e.code,
        name: e.name,
        presenceMinutes: minutes(presence),
        workedMinutes: minutes(mine.reduce((s, x) => s + overlapMs(x.startedAt, x.endedAt, range.from, range.to, now), 0)),
        tasksDone: mine.filter((s) => s.closingReason === 'TASK_DONE' && s.endedAt! >= range.from && s.endedAt! < range.to).length,
      };
    });
    return { workedByBucket, rows };
  }
}

type Ctx = { range: Range; previous: Range; buckets: AnalyticsBucketRange[]; timezone: string };
