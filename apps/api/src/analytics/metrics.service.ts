import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  analyticsBuckets,
  can,
  datasetDef,
  MAX_SERIES,
  OTHER,
  TIME,
  visibleMetrics,
  WEEKDAYS,
  type MetricKey,
  type MetricPeriod,
  type MetricQuery,
  type MetricResultDto,
  type Permission,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { workOrderScopeSql } from '../work-orders/work-order.scope.js';
import { METRIC_SOURCES, type MetricSource } from './metric-sources.js';

const { sql, empty, join } = Prisma;
type Row = { g: string; s: string; gl: string | null; sl: string | null; v: string | null };

/** Queries against the data catalogue: the same door for dashboards, the builder and the assistant. */
@Injectable()
export class MetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  catalog() {
    return visibleMetrics((p) => can(this.user, p));
  }

  /** Permissions of the dataset, the measure and every dimension used. */
  allowed({ dataset, measure, groupBy, splitBy, filters }: MetricQuery) {
    const { permissions, measures, dimensions } = datasetDef(dataset);
    const used = [groupBy, splitBy, ...filters.map((f) => f.dimension)].filter((d) => d !== null && d !== TIME) as string[];
    const open = (d?: { permission?: Permission }) => !!d && (!d.permission || can(this.user, d.permission));
    // Only the permissions of what is used are checked: the assistant records which ones each answer needed.
    return permissions.every((p) => can(this.user, p)) && open(measures[measure]) && used.every((d) => open(dimensions[d]));
  }

  async query(q: MetricQuery, period: MetricPeriod): Promise<MetricResultDto> {
    if (!this.allowed(q)) throw new ForbiddenException('Your role cannot see that data');
    const { organizationId } = this.user;
    const { timezone } = await this.prisma.client.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    return this.run(q, period, timezone);
  }

  private async run(q: MetricQuery, period: MetricPeriod, timezone: string): Promise<MetricResultDto> {
    const def = datasetDef(q.dataset);
    const measure = def.measures[q.measure];
    const source: MetricSource = METRIC_SOURCES[q.dataset];
    // Workshop wall-clock time: the bucket and the weekday are the workshop's.
    const local = source.at && sql`(${source.at} AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})`;
    const dimension = (name: string) => (name === 'weekday' ? { key: sql`extract(isodow FROM ${local!})::int::text` } : source.dimensions[name]);
    const key = (name: string | null) =>
      name === null ? sql`''` : name === TIME ? sql`to_char(date_trunc(${period.bucket}, ${local!}), 'YYYY-MM-DD')` : sql`coalesce(${dimension(name).key}, '')`;
    const label = (name: string | null) => {
      const l = name !== null && name !== TIME ? dimension(name).label : undefined;
      return l ? sql`max(${l})` : sql`NULL::text`;
    };
    const rounded = sql`round((${source.measures[q.measure]})::numeric, 2)`;
    const value = measure.unit === 'eur' ? sql`${rounded}::text` : sql`trim_scale(${rounded})::text`;

    const from = Date.parse(period.from);
    const to = Date.parse(period.to);
    const instant = (t: number) => sql`(${new Date(t).toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
    const where = (start: number, end: number) =>
      join(
        [
          sql`t."organizationId" = ${this.user.organizationId}::uuid`,
          source.where,
          source.at && sql`${source.at} >= ${instant(start)} AND ${source.at} < ${instant(end)}`,
          source.workOrders && workOrderScopeSql(this.user),
          ...q.filters.map((f) => sql`${key(f.dimension)} = ${f.value}`),
        ].filter((w): w is Prisma.Sql => !!w),
        ' AND ',
      );
    const rows = (select: { group: string | null; split: string | null; splitKey?: Prisma.Sql; extra?: Prisma.Sql; range?: [number, number]; order?: Prisma.Sql }) =>
      this.prisma.client.$queryRaw<Row[]>`
        SELECT ${key(select.group)} AS g, ${select.splitKey ?? key(select.split)} AS s, ${label(select.group)} AS gl, ${label(select.split)} AS sl, ${value} AS v
        FROM ${source.from} WHERE ${where(...(select.range ?? [from, to]))} ${select.extra ?? empty}
        GROUP BY 1, 2 ${select.order ?? empty}`;
    const biggest = (n: number) => sql`ORDER BY ${rounded} DESC NULLS LAST, 1, 2 LIMIT ${n}`;

    const filterLabels = await Promise.all(
      q.filters.map(async (f) => {
        const name = dimension(f.dimension).label;
        if (!name) return null;
        // Without dates: the name appears even if there is nothing in the period.
        const [found] = await this.prisma.client.$queryRaw<{ name: string }[]>`
          SELECT ${name} AS name FROM ${source.from} WHERE t."organizationId" = ${this.user.organizationId}::uuid AND ${key(f.dimension)} = ${f.value} LIMIT 1`;
        return found?.name ?? null;
      }),
    );
    const base = { unit: measure.unit, bucket: q.groupBy === TIME ? period.bucket : null, filterLabels };
    if (q.groupBy === null) {
      const [current, previous] = await Promise.all([rows({ group: null, split: null }), source.at ? rows({ group: null, split: null, range: [2 * from - to, from] }) : []]);
      // Without rows, a sum is zero; an average does not exist.
      const figure = (r: Row[]) => r[0]?.v ?? (measure.additive === false ? null : '0');
      const total = figure(current);
      return { ...base, groups: [], series: [], total, previous: source.at ? figure(previous) : null, truncated: false };
    }

    let groups: MetricKey[];
    let truncated = false;
    let grouped: Row[] | null = null;
    if (q.groupBy === TIME) groups = analyticsBuckets(period.from, period.to, period.bucket, timezone).map((b) => ({ key: b.key, label: null }));
    else if (q.groupBy === 'weekday') groups = WEEKDAYS.map((d) => ({ key: d, label: null }));
    else {
      grouped = await rows({ group: q.groupBy, split: null, order: biggest(q.limit + 1) });
      truncated = grouped.length > q.limit;
      grouped = grouped.slice(0, q.limit);
      groups = grouped.map((r) => ({ key: r.g, label: r.gl }));
    }

    let series: MetricKey[] = [{ key: '', label: null }];
    if (q.splitBy === null) grouped ??= await rows({ group: q.groupBy, split: null });
    else {
      const top = await rows({ group: null, split: q.splitBy, order: biggest(MAX_SERIES + 1) });
      const shown = top.slice(0, MAX_SERIES);
      // Fixed-value ones keep their own order, so their colour does not depend on which comes first.
      const order = def.dimensions[q.splitBy].values;
      if (order) shown.sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s));
      series = shown.map((r) => ({ key: r.s, label: r.sl }));
      const keys = series.map((s) => s.key);
      grouped = groups.length
        ? await rows({
            group: q.groupBy,
            split: q.splitBy,
            splitKey: top.length > MAX_SERIES ? sql`CASE WHEN ${key(q.splitBy)} IN (${join(keys)}) THEN ${key(q.splitBy)} ELSE ${OTHER} END` : undefined,
            extra: q.groupBy === TIME ? undefined : sql`AND ${key(q.groupBy)} IN (${join(groups.map((g) => g.key))})`,
          })
        : [];
      if (top.length > MAX_SERIES) series.push({ key: OTHER, label: null });
    }
    const values = new Map(grouped.map((r) => [`${r.g}\n${r.s}`, r.v]));
    const missing = measure.additive === false ? null : '0';
    return {
      ...base,
      groups,
      series: series.map((s) => ({ ...s, values: groups.map((g) => values.get(`${g.key}\n${s.key}`) ?? missing) })),
      total: null,
      previous: null,
      truncated,
    };
  }
}
