import type { ListQuery, SortDir } from '@motorops/shared';

/** Columns a screen allows sorting by: name in the URL → Prisma `orderBy`. */
export type SortMap<T> = Record<string, (dir: SortDir) => T[]>;

/** The requested order, if the screen allows it; otherwise, the usual one. */
export const orderOf = <T>(map: SortMap<T>, { sort, dir }: ListQuery, fallback: T[]): T[] => (sort && map[sort] ? map[sort](dir) : fallback);

/** Date range: `to` is exclusive, because the web app sends the next day at 00:00 in the workshop's time zone. */
export const inRange = ({ from, to }: ListQuery) =>
  from || to ? { ...(from && { gte: new Date(from) }), ...(to && { lt: new Date(to) }) } : undefined;

/** Amount range: `min` alone is ≥, `max` alone is ≤, both equal is "=". */
export const inAmount = ({ min, max }: ListQuery) =>
  min !== undefined || max !== undefined ? { ...(min !== undefined && { gte: min }), ...(max !== undefined && { lte: max }) } : undefined;
