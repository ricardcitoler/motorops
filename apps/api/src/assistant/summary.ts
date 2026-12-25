import {
  dateInZone,
  shiftDate,
  shiftMonthStart,
  TIME,
  type MetricPeriod,
  APPOINTMENT_STATUS_LABELS,
  LINE_KIND_LABELS,
  OTHER,
  PAYMENT_METHOD_LABELS,
  PRIORITY_LABELS,
  QUOTE_STATUS_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type MetricKey,
  type MetricQuery,
  type MetricResultDto,
  type MetricUnit,
} from '@motorops/shared';

const WEEKDAY_LABELS = { 1: 'lunes', 2: 'martes', 3: 'miércoles', 4: 'jueves', 5: 'viernes', 6: 'sábado', 7: 'domingo' };
/** Names of the fixed values; those not listed come out with their code. */
const VALUES: Record<string, Record<string, string>> = {
  weekday: WEEKDAY_LABELS,
  method: PAYMENT_METHOD_LABELS,
  priority: PRIORITY_LABELS,
  'workOrders.status': WORK_ORDER_STATUS_LABELS,
  'appointments.status': APPOINTMENT_STATUS_LABELS,
  'quotes.status': QUOTE_STATUS_LABELS,
  'invoiceLines.kind': LINE_KIND_LABELS,
};

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const num = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });
function amount(value: string | null, unit: MetricUnit) {
  if (value === null) return 'sin datos';
  const n = Number(value); // only to show it
  if (unit === 'eur') return eur.format(n);
  if (unit === 'minutes') return `${num.format(n / 60)} h`;
  return `${num.format(n)}${{ count: '', days: ' días', percent: ' %' }[unit]}`;
}

const longDate = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00Z`));
/** The days of a period, to state them as they are. */
export function daysOf({ from, to }: Pick<MetricPeriod, 'from' | 'to'>, timezone: string, locale: 'es' | 'en' = 'es') {
  const [start, end] = [dateInZone(from, timezone), dateInZone(new Date(Date.parse(to) - 1), timezone)];
  if (locale === 'en') return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).formatRange(new Date(start), new Date(end));
  const full = { day: 'numeric', month: 'long', year: 'numeric' } as const;
  if (start === end) return longDate(end, full);
  const first = start.slice(0, 7) === end.slice(0, 7) ? { day: 'numeric' as const } : start.slice(0, 4) === end.slice(0, 4) ? { day: 'numeric' as const, month: 'long' as const } : full;
  return `del ${longDate(start, first)} al ${longDate(end, full)}`;
}

/** The days a bucket covers, without leaving the period: with only the Monday, the model made up the end of the week. */
function bucketName(key: string, period: MetricPeriod, timezone: string) {
  const month = period.bucket === 'month';
  const next = month ? shiftMonthStart(key, 1) : shiftDate(key, 7);
  const [first, last] = [dateInZone(period.from, timezone), dateInZone(new Date(Date.parse(period.to) - 1), timezone)];
  const start = key < first ? first : key;
  const end = shiftDate(next, -1) > last ? last : shiftDate(next, -1);
  if (month && start === key && end === shiftDate(next, -1)) return longDate(key, { month: 'long', year: 'numeric' });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `Del ${longDate(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} al ${longDate(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/**
 * The result of a query in sentences with its units and names. Small models get lost in the structure the
 * chart needs: they copied the minutes and the codes, or said there was no data.
 */
export function summarize(query: MetricQuery, result: MetricResultDto, period: MetricPeriod, timezone: string): string[] {
  const name = ({ key, label }: MetricKey, dimension: string | null) => {
    if (key === OTHER) return 'Otros';
    if (!key) return 'Sin dato';
    if (dimension === TIME) return bucketName(key, period, timezone);
    return label ?? (dimension && (VALUES[`${query.dataset}.${dimension}`] ?? VALUES[dimension])?.[key]) ?? key;
  };
  const total = `Total del periodo: ${amount(result.total, result.unit)}`;
  if (query.groupBy === null) return [total, ...(result.previous === null ? [] : [`Periodo anterior de la misma duración: ${amount(result.previous, result.unit)}`])];
  const split = query.splitBy !== null;
  return [
    ...result.groups.map((g, i) => `${name(g, query.groupBy)}: ${result.series.map((s) => (split ? `${name(s, query.splitBy)} ` : '') + amount(s.values[i], result.unit)).join('; ')}`),
    // When grouped, the total only comes when it can be added up.
    ...(result.total === null ? [] : [total]),
    ...(result.truncated ? ['Hay más grupos: solo salen los mayores.'] : []),
  ];
}
