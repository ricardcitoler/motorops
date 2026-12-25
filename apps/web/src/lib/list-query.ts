import "server-only";
import { zonedToUtc } from "@motorops/shared";
import { addDays } from "@/lib/format";

/** The list parameters shared by every table (see `listParsers`). */
export interface ListParams {
  q: string;
  page: number;
  orden: string | null;
  dir: "asc" | "desc";
  desde: string | null;
  hasta: string | null;
  min: number | null;
  max: number | null;
}

/**
 * URL parameters → API query. The chosen day becomes instants with the workshop's
 * zone, and `to` is the next day at 00:00 because the API compares it with `<`.
 */
export function listQuery({ q, page, orden, dir, desde, hasta, min, max }: ListParams, timeZone: string, extra: Record<string, string> = {}) {
  return new URLSearchParams({
    ...(q && { q }),
    page: String(page),
    ...(orden && { sort: orden, dir }),
    ...(desde && { from: zonedToUtc(`${desde}T00:00`, timeZone) }),
    ...(hasta && { to: zonedToUtc(`${addDays(hasta, 1)}T00:00`, timeZone) }),
    ...(min !== null && { min: String(min) }),
    ...(max !== null && { max: String(max) }),
    ...extra,
  }).toString();
}
