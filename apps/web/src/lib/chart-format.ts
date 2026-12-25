/** Format of the charts' figures; used by the charts (client) and the page (server). */
import type { MetricUnit } from "@motorops/shared";
import type { Locale } from "@/i18n/config";
import { numberFormat } from "@/lib/current-locale";

export type ChartUnit = "eur" | "count" | "hours" | "days" | "percent";
/** The catalogue's minutes are shown in hours. */
export const chartUnit = (unit: MetricUnit): ChartUnit => (unit === "minutes" ? "hours" : unit);

const eur = numberFormat({ style: "currency", currency: "EUR" });
const eurRound = numberFormat({ style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const eurCompact = numberFormat({ style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
const num = numberFormat({ maximumFractionDigits: 1 });
const percent = numberFormat({ style: "percent", maximumFractionDigits: 1 });

/** Exact value (tooltip and table). Hours arrive in minutes; null means there is no data. */
export function formatValue(value: number | null, unit: ChartUnit, locale?: Locale) {
  if (value === null) return "—";
  if (unit === "eur") return eur.format(value, locale);
  if (unit === "hours") return `${num.format(value / 60, locale)} h`;
  // "d" works for "día", "dia" and "day": every language of the interface.
  if (unit === "days") return `${num.format(value, locale)} d`;
  if (unit === "percent") return percent.format(value / 100, locale);
  return num.format(value, locale);
}

/** Axis value: round and compact from 10,000. */
export function formatTick(value: number, unit: ChartUnit, locale?: Locale) {
  if (unit === "eur") return value >= 10_000 ? eurCompact.format(value, locale) : eurRound.format(value, locale);
  if (unit === "hours") return `${num.format(value / 60, locale)} h`;
  // "d" works for "día", "dia" and "day": every language of the interface.
  if (unit === "days") return `${num.format(value, locale)} d`;
  if (unit === "percent") return percent.format(value / 100, locale);
  return num.format(value, locale);
}

