import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { currentLocale, numberFormat } from "@/lib/current-locale";

/** Formats to show UTC instants in the workshop's time zone. */
export const formatDateTime = (iso: string, timeZone: string, locale: Locale = currentLocale()) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** With the weekday: to check at a glance a date someone else wrote. */
export const formatFullDateTime = (iso: string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export const formatTime = (iso: string, timeZone: string, locale: Locale = currentLocale()) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, timeStyle: "short" }).format(new Date(iso));

/** "YYYY-MM-DD" → "Thursday, 17 December 2026" (calendar date, no zone) in the interface's language. */
export const formatLongDate = (date: string, locale: Locale, options: Intl.DateTimeFormatOptions = { dateStyle: "full" }) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: "UTC", ...options }).format(new Date(`${date}T12:00:00Z`));

/** Adds days to a calendar date "YYYY-MM-DD". */
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Monday of the week of a "YYYY-MM-DD" date. */
export const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Adds months to a "YYYY-MM" month. */
export const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
};

export const formatMinutes = (minutes: number | null) => {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};

/** Instant → "YYYY-MM-DDTHH:mm" in the workshop's zone, for an <input type="datetime-local">. */
export function toLocalInput(iso: string, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const qty = numberFormat({ maximumFractionDigits: 3 });
/** The API's decimal quantity ("12.500") → "12,5 l". */
export const formatQty = (value: string, unit?: string, locale?: Locale) => `${qty.format(Number(value), locale)}${unit ? ` ${unit}` : ""}`;

export const eur = numberFormat({ style: "currency", currency: "EUR" });

const percent = numberFormat({ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Margin of a part: one decimal. */
export const formatPercent = (value: string) => percent.format(Number(value) / 100);
export const eurCost = numberFormat({ style: "currency", currency: "EUR", maximumFractionDigits: 4 });

export const formatDate = (iso: string, timeZone: string, locale: Locale = currentLocale()) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, dateStyle: "short" }).format(new Date(iso));

/** Calendar date `YYYY-MM-DD` (without time or zone: e.g. the start of a contract). */
export const formatDay = (day: string, locale?: Locale) => formatDate(`${day}T00:00:00Z`, "UTC", locale);
