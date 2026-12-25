// Analytics: series per period (week or month, in the workshop's zone) for the charts section.
import * as z from 'zod';
import { type PaymentMethod } from './billing.js';
import { dateInZone, zonedToUtc } from './dates.js';

export const ANALYTICS_BUCKETS = ['week', 'month'] as const;
export type AnalyticsBucket = (typeof ANALYTICS_BUCKETS)[number];

export const analyticsQuerySchema = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    bucket: z.enum(ANALYTICS_BUCKETS).default('month'),
  })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 400 * 86_400_000, {
    message: 'A little over a year at most',
  });
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

/** A bucket of the axis: `key` is its first local day ("YYYY-MM-DD"); `from`/`to` are UTC instants (`to` exclusive). */
export interface AnalyticsBucketRange {
  key: string;
  from: string;
  to: string;
}

export const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const shiftMonthStart = (date: string, months: number) => {
  const [y, m] = date.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 10);
};
/** Monday of a calendar date's week. */
export const weekStart = (date: string) => shiftDate(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/**
 * Buckets covering [from, to) in the workshop's zone. The first starts on the Monday or 1st that contains `from`, so
 * it may begin before the range; data is only counted within [from, to).
 */
export function analyticsBuckets(from: string, to: string, bucket: AnalyticsBucket, timeZone: string): AnalyticsBucketRange[] {
  const first = bucket === 'week' ? weekStart(dateInZone(from, timeZone)) : monthStart(dateInZone(from, timeZone));
  const next = (d: string) => (bucket === 'week' ? shiftDate(d, 7) : shiftMonthStart(d, 1));
  const end = Date.parse(to);
  const out: AnalyticsBucketRange[] = [];
  for (let key = first; Date.parse(zonedToUtc(`${key}T00:00`, timeZone)) < end && out.length < 60; key = next(key)) {
    out.push({ key, from: zonedToUtc(`${key}T00:00`, timeZone), to: zonedToUtc(`${next(key)}T00:00`, timeZone) });
  }
  return out;
}

/** Value of the period and of the previous period of the same length (for the change). Amounts as decimal strings. */
export interface Compared<T extends string | number> {
  current: T;
  previous: T;
}

export interface NamedAmount {
  id: string;
  name: string;
  amount: string;
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface AnalyticsRevenueDto {
  /** Tax base per bucket and line type (credit notes subtract). */
  byBucket: { labor: string; parts: string; other: string }[];
  invoicedNet: Compared<string>;
  invoiceCount: Compared<number>;
  /** Average tax base per ordinary invoice issued in the period. */
  averageTicket: string | null;
  /** Payments recorded in the period, total and by payment method. */
  collected: string;
  collectedByMethod: { method: PaymentMethod; amount: string }[];
  topCustomers: NamedAmount[];
}

export interface AnalyticsPurchasesDto {
  /** Cost of the goods received per bucket (stock entries from orders). */
  byBucket: string[];
  received: Compared<string>;
  ordersSent: number;
  topSuppliers: NamedAmount[];
  /** Parts added to the catalogue per bucket. */
  newProductsByBucket: number[];
}

export interface AnalyticsCustomersDto {
  /** Customers with a work order opened in the bucket: first one in their history (new) or with earlier ones (returning). */
  newByBucket: number[];
  returningByBucket: number[];
  /** Customer records created. */
  created: Compared<number>;
  /** Distinct customers with a work order opened in the period and, of those, the ones who had come before. */
  active: number;
  returning: number;
}

export interface AnalyticsVehiclesDto {
  newByBucket: number[];
  created: Compared<number>;
  /** Distinct vehicles that came into the workshop (work order opened) in the period. */
  serviced: number;
  topMakes: NamedCount[];
  /** Age (years since registration) of the vehicles served; unknown = without a year. */
  byAge: { band: '0-4' | '5-9' | '10-14' | '15+' | 'unknown'; count: number }[];
}

export interface AnalyticsWorkOrdersDto {
  openedByBucket: number[];
  closedByBucket: number[];
  opened: Compared<number>;
  closed: Compared<number>;
  /** Average days between opening and closing of the work orders closed in the period. */
  averageLeadDays: number | null;
  quotes: { sent: number; accepted: number; rejected: number };
}

export interface AnalyticsEmployeeDto {
  employeeId: string;
  code: string;
  name: string;
  presenceMinutes: number;
  workedMinutes: number;
  /** Tasks the employee closed as finished in the period. */
  tasksDone: number;
}

export interface AnalyticsEmployeesDto {
  workedByBucket: number[];
  rows: AnalyticsEmployeeDto[];
}

/** Each block is null if the role cannot see it. */
export interface AnalyticsDto {
  bucket: AnalyticsBucket;
  buckets: AnalyticsBucketRange[];
  revenue: AnalyticsRevenueDto | null;
  purchases: AnalyticsPurchasesDto | null;
  customers: AnalyticsCustomersDto | null;
  vehicles: AnalyticsVehiclesDto | null;
  workOrders: AnalyticsWorkOrdersDto;
  employees: AnalyticsEmployeesDto | null;
}
