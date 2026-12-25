import { dateInZone, type ListQuery } from '@motorops/shared';

/** `YYYY-MM-DD` ↔ `date` column (midnight UTC). */
export const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
export const fromDate = (d: Date) => d.toISOString().slice(0, 10);

/** Like `inRange`, for a `date` column: the query's instants become workshop days again. */
export const inDayRange = ({ from, to }: Pick<ListQuery, 'from' | 'to'>, timeZone: string) =>
  from || to ? { ...(from && { gte: toDate(dateInZone(from, timeZone)) }), ...(to && { lt: toDate(dateInZone(to, timeZone)) }) } : undefined;
