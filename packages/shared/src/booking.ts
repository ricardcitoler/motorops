import * as z from 'zod';
import { dateInZone, zonedToUtc } from './dates.js';
import { hhmm, isoInstant, optionalText } from './fields.js';
import { NOTIFICATION_LOCALES, type NotificationLocale } from './notifications.js';
import { normalizePlate } from './vehicles.js';

// Online booking (docs/adr/0031)

export const BOOKING_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const optionalTime = z
  .union([z.literal(''), hhmm])
  .transform((v) => v || null)
  .nullish()
  .transform((v) => v ?? null);

export const bookingSettingsSchema = z
  .object({
    enabled: z.stringbool().or(z.boolean()),
    slug: z.string().trim().toLowerCase().min(3).max(60).regex(BOOKING_SLUG, 'Only unaccented letters, numbers and hyphens'),
    slotMinutes: z.coerce.number().int().min(15).max(480),
    morningFrom: hhmm,
    morningUntil: hhmm,
    afternoonFrom: optionalTime,
    afternoonUntil: optionalTime,
    weekDays: z.coerce.number().int().min(5).max(7),
    noticeHours: z.coerce.number().int().min(0).max(336),
    maxDays: z.coerce.number().int().min(1).max(60),
  })
  .superRefine((s, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (s.morningUntil <= s.morningFrom) issue('morningUntil', 'It must be after the start');
    if (!s.afternoonFrom !== !s.afternoonUntil) issue(s.afternoonFrom ? 'afternoonUntil' : 'afternoonFrom', 'Give both afternoon times or neither');
    if (s.afternoonFrom && s.afternoonFrom < s.morningUntil) issue('afternoonFrom', 'The afternoon starts after the morning');
    if (s.afternoonFrom && s.afternoonUntil && s.afternoonUntil <= s.afternoonFrom) issue('afternoonUntil', 'It must be after the start');
  });
export type BookingSettingsInput = z.infer<typeof bookingSettingsSchema>;

export interface BookingSettingsDto extends BookingSettingsInput {
  /** Address of the customer's page. */
  url: string;
  /** Without lifts in use there are no times to offer. */
  activeLifts: number;
}

/** What the customer fills in. */
export const publicBookingSchema = z.object({
  startAt: isoInstant,
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[\d\s().-]{9,20}$/, 'Invalid phone number'),
  email: z.email().max(180),
  plate: z.string().trim().min(1).max(15).transform(normalizePlate).pipe(z.string().regex(/^[A-Z0-9]{2,12}$/, 'Invalid number plate')),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(3).max(500),
  locale: z.enum(NOTIFICATION_LOCALES).default('es'),
  /** Trap for bots: a person does not see this field. */
  website: z.string().max(200).nullish(),
});
export type PublicBookingInput = z.infer<typeof publicBookingSchema>;

/** Free times only: neither how many lifts there are nor who takes up the rest. */
export interface PublicBookingPageDto {
  workshop: { name: string; address: string | null; email: string | null; timezone: string; logo: string | null };
  slotMinutes: number;
  days: { date: string; slots: string[] }[];
}

/** The front desk confirms, with another time if needed, and chooses the customer when the vehicle has none yet. */
export const confirmBookingSchema = z
  .object({
    startAt: isoInstant,
    endAt: isoInstant,
    reason: z.string().trim().min(1).max(500),
    liftId: z.uuid().nullish(),
    employeeId: z.uuid().nullish(),
    customerId: z.uuid().nullish(),
  })
  .refine((b) => Date.parse(b.endAt) > Date.parse(b.startAt), { message: 'The end time must be after the start time', path: ['endAt'] });
export type ConfirmBookingInput = z.infer<typeof confirmBookingSchema>;
export const rejectBookingSchema = z.object({ note: optionalText(500) });
export type RejectBookingInput = z.infer<typeof rejectBookingSchema>;

export interface BookingRequestDto {
  id: string;
  startAt: string;
  endAt: string;
  name: string;
  phone: string;
  email: string;
  locale: NotificationLocale;
  plate: string;
  make: string;
  model: string;
  reason: string;
  createdAt: string;
  /** The vehicle already registered with that plate and its owner: it may not be the person asking for the appointment. */
  vehicle: { id: string; label: string; customerId: string | null; customerName: string | null } | null;
  /** Customer with the same email or phone. */
  matchingCustomer: { id: string; name: string } | null;
  freeLift: { id: string; name: string } | null;
}

export interface Busy {
  startAt: Date;
  endAt: Date;
  /** null: it takes up any lift (unassigned appointment or pending request). */
  liftId: string | null;
}

/** Is any lift left in [start, end)? Whatever has no lift assigned takes one off. */
export function hasFreeLift(start: Date, end: Date, lifts: string[], busy: Busy[]) {
  const overlapping = busy.filter((b) => b.startAt < end && b.endAt > start);
  const taken = new Set(overlapping.map((b) => b.liftId).filter((id) => id && lifts.includes(id)));
  return lifts.length - taken.size - overlapping.filter((b) => !b.liftId).length > 0;
}

/** Times on offer, per day, in the workshop's zone and with the minimum notice required. */
export function bookingDays(
  s: Pick<BookingSettingsInput, 'slotMinutes' | 'morningFrom' | 'morningUntil' | 'afternoonFrom' | 'afternoonUntil' | 'weekDays' | 'noticeHours' | 'maxDays'>,
  timeZone: string,
  now: Date,
  lifts: string[],
  busy: Busy[],
  /** Days the workshop closes. */
  closed: ReadonlySet<string> = new Set(),
): { date: string; slots: string[] }[] {
  const earliest = now.getTime() + s.noticeHours * 3_600_000;
  const today = Date.parse(`${dateInZone(now, timeZone)}T00:00:00Z`);
  const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const ranges = [[s.morningFrom, s.morningUntil], ...(s.afternoonFrom && s.afternoonUntil ? [[s.afternoonFrom, s.afternoonUntil]] : [])].map((r) => r.map(minutesOf));
  const days: { date: string; slots: string[] }[] = [];
  for (let i = 0; i <= s.maxDays; i++) {
    const day = new Date(today + i * 86_400_000);
    if ((day.getUTCDay() || 7) > s.weekDays) continue;
    const date = day.toISOString().slice(0, 10);
    if (closed.has(date)) continue;
    const slots: string[] = [];
    for (const [from, until] of ranges) {
      for (let m = from; m + s.slotMinutes <= until; m += s.slotMinutes) {
        const start = new Date(zonedToUtc(`${date}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, timeZone));
        const end = new Date(start.getTime() + s.slotMinutes * 60_000);
        if (start.getTime() >= earliest && hasFreeLift(start, end, lifts, busy)) slots.push(start.toISOString());
      }
    }
    if (slots.length) days.push({ date, slots });
  }
  return days;
}
