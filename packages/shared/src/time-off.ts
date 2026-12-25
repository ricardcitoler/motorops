import * as z from 'zod';
import { optionalText } from './fields.js';

// Holidays, absences and closing days (docs/adr/0073). Single days "YYYY-MM-DD", without a time or zone.

export const ABSENCE_KINDS = ['VACATION', 'LEAVE', 'SICK', 'OTHER'] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number];
export const ABSENCE_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED'] as const;
export type AbsenceStatus = (typeof ABSENCE_STATUSES)[number];

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysApart = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Every day from `from` to `to`, both included. */
export const eachDay = (from: string, to: string) => Array.from({ length: Math.max(0, daysApart(from, to) + 1) }, (_, i) => isoDay(Date.parse(from) + i * DAY));

/** Days from Monday to Friday that are not public holidays. */
export const workingDays = (from: string, to: string, holidays: ReadonlySet<string>) =>
  eachDay(from, to).filter((d) => ![0, 6].includes(new Date(d).getUTCDay()) && !holidays.has(d)).length;

/** Easter Sunday (anonymous Gregorian algorithm). */
function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const l = (32 + 2 * (b % 4) + 2 * i - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Public holidays common to all of Spain: a starting point each workshop completes with those of its region and town. */
export const nationalHolidays = (year: number) => [
  { date: `${year}-01-01`, name: 'Año Nuevo' },
  { date: `${year}-01-06`, name: 'Reyes' },
  { date: isoDay(easter(year) - 2 * DAY), name: 'Viernes Santo' },
  { date: `${year}-05-01`, name: 'Día del Trabajo' },
  { date: `${year}-08-15`, name: 'Asunción' },
  { date: `${year}-10-12`, name: 'Fiesta Nacional' },
  { date: `${year}-11-01`, name: 'Todos los Santos' },
  { date: `${year}-12-06`, name: 'Constitución' },
  { date: `${year}-12-08`, name: 'Inmaculada' },
  { date: `${year}-12-25`, name: 'Navidad' },
];

export const timeOffQuerySchema = z.object({ from: z.iso.date(), to: z.iso.date() }).refine((q) => q.to >= q.from && daysApart(q.from, q.to) <= 1100, { message: 'Three years at most' });
export type TimeOffQuery = z.infer<typeof timeOffQuerySchema>;

export const createHolidaySchema = z
  .object({
    date: z.iso.date(),
    /** Last day if the closure lasts several. */
    until: z.union([z.literal(''), z.iso.date()]).nullish(),
    name: z.string().trim().min(2).max(80),
  })
  .refine((h) => !h.until || h.until >= h.date, { message: 'The last day cannot be before the first one', path: ['until'] })
  .refine((h) => !h.until || daysApart(h.date, h.until) < 62, { message: 'Two months at most', path: ['until'] });
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;

export const nationalHolidaysSchema = z.object({ year: z.number().int().min(2020).max(2100) });
export type NationalHolidaysInput = z.infer<typeof nationalHolidaysSchema>;

export const createAbsenceSchema = z
  .object({
    /** Without it, it is the request of whoever sends it, which someone has to approve. */
    employeeId: z.uuid().optional(),
    kind: z.enum(ABSENCE_KINDS),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    note: optionalText(300),
  })
  .refine((a) => a.endDate >= a.startDate, { message: 'The last day cannot be before the first one', path: ['endDate'] })
  .refine((a) => daysApart(a.startDate, a.endDate) <= 730, { message: 'Two years at most', path: ['endDate'] });
export type CreateAbsenceInput = z.infer<typeof createAbsenceSchema>;

export const rejectAbsenceSchema = z.object({ note: optionalText(300) });
export type RejectAbsenceInput = z.infer<typeof rejectAbsenceSchema>;

export interface HolidayDto {
  id: string;
  date: string;
  name: string;
}
export interface AbsenceDto {
  id: string;
  employeeId: string;
  employeeName: string;
  /** null for whoever only needs to know they are away (the calendar). */
  kind: AbsenceKind | null;
  status: AbsenceStatus;
  startDate: string;
  endDate: string;
  note: string | null;
  decisionNote: string | null;
  /** It belongs to whoever asks. */
  mine: boolean;
}
export interface TimeOffDto {
  holidays: HolidayDto[];
  absences: AbsenceDto[];
}
