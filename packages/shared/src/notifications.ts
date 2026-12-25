// Customer notifications: types, template variables, sending rules and time slot. See docs/adr/0009.
import * as z from 'zod';
import { hhmm } from './fields.js';

export const CHANNELS = ['EMAIL', 'WHATSAPP'] as const;
export type Channel = (typeof CHANNELS)[number];
/** WhatsApp Business limit for a template's body. */
export const WHATSAPP_MAX_LENGTH = 1024;

export const NOTIFICATION_LOCALES = ['es', 'ca', 'en'] as const;
export type NotificationLocale = (typeof NOTIFICATION_LOCALES)[number];
const INTL: Record<NotificationLocale, string> = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB' };

/** SERVICE: the workshop's general notices (closures, opening hours); PROMOTIONS: marketing. */
export const NOTIFICATION_CATEGORIES = ['APPOINTMENTS', 'VEHICLE_STATUS', 'QUOTES', 'BILLING', 'MAINTENANCE', 'SERVICE', 'FEEDBACK', 'PROMOTIONS'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
/** Without a stored consent, transactional messages are sent; reviews and promotions need an explicit yes. */
export const OPT_IN_CATEGORIES: readonly NotificationCategory[] = ['FEEDBACK', 'PROMOTIONS'];

export const NOTIFICATION_TRIGGERS = ['EVENT', 'OFFSET', 'BEFORE', 'AFTER', 'MANUAL'] as const;
export type NotificationTrigger = (typeof NOTIFICATION_TRIGGERS)[number];

export const CONSENT_SOURCES = ['DESK', 'TABLET_SIGNATURE', 'LINK', 'UNSUBSCRIBE', 'IMPORT'] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number];

export const DELIVERY_STATUSES = ['SCHEDULED', 'PENDING', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED', 'SKIPPED'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  SCHEDULED: 'Programado',
  PENDING: 'En cola',
  SENDING: 'Enviando',
  SENT: 'Enviado',
  DELIVERED: 'Entregado',
  READ: 'Leído',
  FAILED: 'Error',
  CANCELLED: 'Cancelado',
  SKIPPED: 'No enviado',
};

export const SKIP_REASONS = ['RULE_DISABLED', 'CUSTOMER_RULE_OFF', 'NO_CONSENT', 'NO_DESTINATION', 'CHANNEL_UNAVAILABLE', 'CONDITION_CHANGED'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

// Notification types and their variables

const COMMON_VARIABLES = {
  customerName: z.string(),
  workshopName: z.string(),
  workshopEmail: z.string(),
  workshopAddress: z.string(),
  plate: z.string(),
  vehicle: z.string(),
};

/** Variables each type allows: whatever is not here, the API rejects when saving the template. */
export const NOTIFICATION_VARIABLES = {
  INVOICE_ISSUED: z.object({ ...COMMON_VARIABLES, invoiceNumber: z.string(), invoiceTotal: z.string(), invoiceDueDate: z.string() }),
  INVOICE_OVERDUE: z.object({ ...COMMON_VARIABLES, invoiceNumber: z.string(), invoiceTotal: z.string(), invoicePending: z.string(), invoiceDueDate: z.string() }),
  QUOTE_SENT: z.object({ ...COMMON_VARIABLES, workOrderCode: z.string(), quoteVersion: z.string(), quoteTotal: z.string(), quoteValidUntil: z.string(), quoteUrl: z.string() }),
  VEHICLE_READY: z.object({ ...COMMON_VARIABLES, workOrderCode: z.string() }),
  APPOINTMENT_CONFIRMED: z.object({ ...COMMON_VARIABLES, appointmentDate: z.string(), appointmentTime: z.string(), appointmentReason: z.string() }),
  APPOINTMENT_REMINDER: z.object({ ...COMMON_VARIABLES, appointmentDate: z.string(), appointmentTime: z.string(), appointmentReason: z.string() }),
  ITV_DUE: z.object({ ...COMMON_VARIABLES, dueDate: z.string() }),
  SERVICE_DUE: z.object({ ...COMMON_VARIABLES, dueDate: z.string() }),
} as const;
export type NotificationType = keyof typeof NOTIFICATION_VARIABLES;
export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_VARIABLES) as NotificationType[];
export type NotificationVariables<T extends NotificationType = NotificationType> = z.infer<(typeof NOTIFICATION_VARIABLES)[T]>;

export const NOTIFICATION_CATEGORY: Record<NotificationType, NotificationCategory> = {
  INVOICE_ISSUED: 'BILLING',
  INVOICE_OVERDUE: 'BILLING',
  QUOTE_SENT: 'QUOTES',
  VEHICLE_READY: 'VEHICLE_STATUS',
  APPOINTMENT_CONFIRMED: 'APPOINTMENTS',
  APPOINTMENT_REMINDER: 'APPOINTMENTS',
  ITV_DUE: 'MAINTENANCE',
  SERVICE_DUE: 'MAINTENANCE',
};

/** Notifications that go out some time before a date (scheduled by the worker), not when something happens. */
export const REMINDER_TYPES: readonly NotificationType[] = ['APPOINTMENT_REMINDER', 'ITV_DUE', 'SERVICE_DUE'];

/** Notifications that go out some time after a date: also scheduled by the worker. */
export const OVERDUE_TYPES: readonly NotificationType[] = ['INVOICE_OVERDUE'];

export const variablesOf = (type: NotificationType) => Object.keys(NOTIFICATION_VARIABLES[type].shape);

// Template engine: only {{variable}}, no logic.

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;

export const templateVariables = (text: string) => [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];

/** Variables used that the type does not declare. */
export const unknownVariables = (type: NotificationType, ...texts: (string | null | undefined)[]) => {
  const known = new Set(variablesOf(type));
  return templateVariables(texts.filter(Boolean).join('\n')).filter((v) => !known.has(v));
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Replaces the variables; a missing one is left empty. `escape` is applied to each value. */
export const renderTemplate = (text: string, variables: Record<string, string>, escape: (v: string) => string = (v) => v) =>
  text.replace(PLACEHOLDER, (_, name: string) => escape(variables[name] ?? ''));

/** HTML body of the email: the template's text and the values are escaped, web addresses become links and line breaks <br>. */
export const renderHtml = (text: string, variables: Record<string, string>) =>
  renderTemplate(escapeHtml(text), variables, escapeHtml)
    .replace(/https?:\/\/[^\s<>"']*[^\s<>"'.,;:)]/g, (url) => `<a href="${url}">${url}</a>`)
    .replace(/\r?\n/g, '<br>\n');

/** Subject on a single line. */
export const renderSubject = (text: string, variables: Record<string, string>) => renderTemplate(text, variables).replace(/\s*\r?\n\s*/g, ' ').trim();

// Formats (the same as the PDF's), in the workshop's zone and the customer's language.

export const formatAmount = (value: string | number, locale: NotificationLocale = 'es', currency = 'EUR') =>
  new Intl.NumberFormat(INTL[locale], { style: 'currency', currency }).format(Number(value));
export const formatDay = (instant: Date | string, timeZone: string, locale: NotificationLocale = 'es') =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone, dateStyle: 'long' }).format(new Date(instant));
export const formatClock = (instant: Date | string, timeZone: string, locale: NotificationLocale = 'es') =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant));

// Sending decision

export interface DeliveryContext {
  /** null: sent without a rule (e.g. migrated from the old outbox). */
  ruleEnabled: boolean | null;
  /** Customer's exception for the rule; null if there is none. */
  override: boolean | null;
  category: NotificationCategory;
  /** Channels to try, in order. */
  channels: Channel[];
  /** Customer's stored consents for this category. */
  consents: Partial<Record<Channel, boolean>>;
  destinations: Partial<Record<Channel, string | null>>;
  /** Channels with a configured sender. */
  available: readonly Channel[];
  conditionValid: boolean;
}

/** `fallback`: a later channel was used because the first one failed (e.g. WhatsApp not connected). */
export type DeliveryDecision =
  | { send: true; channel: Channel; to: string; fallback?: { from: Channel; reason: SkipReason } }
  | { send: false; reason: SkipReason };

export const consentAllowed = (category: NotificationCategory, stored: boolean | undefined) => stored ?? !OPT_IN_CATEGORIES.includes(category);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Valid destination for the channel, or null. WhatsApp needs the mobile number with a prefix; without one, Spain is assumed. */
export function destinationFor(channel: Channel, contact: { email: string | null; phone: string | null }) {
  if (channel === 'EMAIL') return contact.email && EMAIL.test(contact.email.trim()) ? contact.email.trim() : null;
  const digits = contact.phone?.replace(/[\s().-]/g, '') ?? '';
  if (/^\+\d{9,15}$/.test(digits)) return digits;
  if (/^[67]\d{8}$/.test(digits)) return `+34${digits}`;
  return null;
}

/** Preferred first (if the rule has it), then main and fallback. */
export function channelOrder(primary: Channel, fallback: Channel | null, preferred: Channel | null): Channel[] {
  const rule = [primary, ...(fallback ? [fallback] : [])];
  return [...new Set([...(preferred && rule.includes(preferred) ? [preferred] : []), ...rule])];
}

/**
 * Order of the checks: rule active → customer's exception → per channel, consent and destination (if it fails,
 * the next channel) → the condition still stands. A failed channel's reason is that of the first one tried.
 */
export function decideDelivery(c: DeliveryContext): DeliveryDecision {
  if (c.override === false) return { send: false, reason: 'CUSTOMER_RULE_OFF' };
  if (c.override === null && c.ruleEnabled === false) return { send: false, reason: 'RULE_DISABLED' };
  let firstFailure: { channel: Channel; reason: SkipReason } | null = null;
  let chosen: { channel: Channel; to: string } | null = null;
  for (const channel of c.channels) {
    const to = c.destinations[channel] ?? null;
    const reason: SkipReason | null = !consentAllowed(c.category, c.consents[channel])
      ? 'NO_CONSENT'
      : !to
        ? 'NO_DESTINATION'
        : !c.available.includes(channel)
          ? 'CHANNEL_UNAVAILABLE'
          : null;
    if (!reason) {
      chosen = { channel, to: to! };
      break;
    }
    firstFailure ??= { channel, reason };
  }
  if (!chosen) return { send: false, reason: firstFailure?.reason ?? 'NO_DESTINATION' };
  if (!c.conditionValid) return { send: false, reason: 'CONDITION_CHANGED' };
  return { send: true, ...chosen, ...(firstFailure && { fallback: { from: firstFailure.channel, reason: firstFailure.reason } }) };
}

// Time slot

export interface SendWindow {
  sendFrom: string | null;
  sendUntil: string | null;
  skipWeekends: boolean;
}

const wall = (instant: Date, timeZone: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, weekend: p.weekday === 'Sat' || p.weekday === 'Sun' };
};

/** Wall time "HH:mm" of a "YYYY-MM-DD" day in `timeZone` → instant (respects clock changes). */
function atWall(day: string, time: string, timeZone: string) {
  const local = Date.parse(`${day}T${time}:00Z`);
  const offset = (t: number) => {
    const w = wall(new Date(t), timeZone);
    return Date.parse(`${w.day}T${w.time}:00Z`) - t;
  };
  const guess = local - offset(local);
  return new Date(local - offset(guess));
}

/**
 * First instant from `at` that falls within the slot (in workshop time, `sendUntil` exclusive) and, if requested,
 * on a working day. Without a slot or weekends to avoid, it returns `at`.
 */
export function nextSendSlot(at: Date, timeZone: string, w: SendWindow): Date {
  const from = w.sendFrom ?? '00:00';
  const until = w.sendUntil ?? '24:00';
  const now = wall(at, timeZone);
  if (!(w.skipWeekends && now.weekend) && now.time >= from && now.time < until) return at;
  let day = now.day;
  // Today's slot has not started yet: today itself, if the day is valid.
  if (now.time < from && !(w.skipWeekends && now.weekend)) return atWall(day, from, timeZone);
  for (let i = 0; i < 8; i++) {
    day = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const start = atWall(day, from, timeZone);
    if (!(w.skipWeekends && wall(start, timeZone).weekend)) return start;
  }
  return at;
}

// API contracts

const bool = z.union([z.boolean(), z.stringbool()]);
const optionalInt = (max: number) => z.union([z.null(), z.coerce.number().int().min(0).max(max)]).optional();
/** Name of a template in Meta: lowercase, numbers and underscore. */
const waTemplateName = z
  .string()
  .trim()
  .max(512)
  .regex(/^[a-z0-9_]*$/, 'Only lower-case letters, numbers and underscores')
  .transform((v) => v || null)
  .nullish();
const optionalString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

export const createTemplateSchema = z
  .object({
    type: z.enum(NOTIFICATION_TYPES as [NotificationType, ...NotificationType[]]),
    channel: z.enum(CHANNELS),
    locale: z.enum(NOTIFICATION_LOCALES),
    name: z.string().trim().min(1).max(100),
    subject: optionalString(200),
    body: z.string().trim().min(1).max(5000),
    waTemplateName,
  })
  .refine((t) => t.channel !== 'EMAIL' || !!t.subject, { message: 'The email needs a subject', path: ['subject'] })
  .refine((t) => t.channel !== 'WHATSAPP' || t.body.length <= WHATSAPP_MAX_LENGTH, { message: `WhatsApp allows up to ${WHATSAPP_MAX_LENGTH} characters`, path: ['body'] });
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  subject: optionalString(200),
  body: z.string().trim().min(1).max(5000).optional(),
  waTemplateName,
});
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;

export const templateQuerySchema = z.object({
  type: z.enum(NOTIFICATION_TYPES as [NotificationType, ...NotificationType[]]).optional(),
  channel: z.enum(CHANNELS).optional(),
});
export type TemplateQuery = z.infer<typeof templateQuerySchema>;

export const previewTemplateSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES as [NotificationType, ...NotificationType[]]),
  subject: z.string().max(200).nullish(),
  body: z.string().max(5000),
  customerId: z.uuid(),
});
export type PreviewTemplateInput = z.infer<typeof previewTemplateSchema>;

/** Unit a rule's time is written in; it is always stored in minutes. */
export const OFFSET_UNITS = { MINUTES: 1, HOURS: 60, DAYS: 1440 } as const;
export type OffsetUnit = keyof typeof OFFSET_UNITS;
const MAX_OFFSET = 60 * 24 * 365;
const toMinutes = <T extends { offsetMinutes?: number | null; offsetUnit?: OffsetUnit | null }>({ offsetUnit, ...rule }: T) => ({
  ...rule,
  ...(rule.offsetMinutes != null && { offsetMinutes: rule.offsetMinutes * OFFSET_UNITS[offsetUnit ?? 'MINUTES'] }),
});
const fitsYear = (r: { offsetMinutes?: number | null; offsetUnit?: OffsetUnit | null }) => (toMinutes(r).offsetMinutes ?? 0) <= MAX_OFFSET;
const TOO_LONG = { message: 'One year at most', path: ['offsetMinutes'] };

const ruleFields = z.object({
  type: z.enum(NOTIFICATION_TYPES as [NotificationType, ...NotificationType[]]),
  name: z.string().trim().min(1).max(100),
  trigger: z.enum(NOTIFICATION_TRIGGERS),
  /** Time from the event (OFFSET), before the date (BEFORE) or since it fell due (AFTER), in `offsetUnit`. */
  offsetMinutes: optionalInt(MAX_OFFSET),
  offsetUnit: z.enum(['MINUTES', 'HOURS', 'DAYS']).nullish(),
  primaryChannel: z.enum(CHANNELS),
  primaryTemplateId: z.uuid(),
  fallbackChannel: z.enum(CHANNELS).nullish(),
  fallbackTemplateId: z.uuid().nullish(),
  sendFrom: hhmm.nullish(),
  sendUntil: hhmm.nullish(),
  skipWeekends: bool,
  enabled: bool,
});

type RuleShape = Partial<Omit<z.infer<typeof ruleFields>, 'type' | 'offsetUnit'>> & { type: string };
/** Rules the per-field schema cannot see: they are checked on creating and on the result of each edit. */
export function ruleIssues(r: RuleShape): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (r.trigger === 'OFFSET' && r.offsetMinutes == null) issues.push({ path: 'offsetMinutes', message: 'Give the minutes after the event' });
  const reminder = (REMINDER_TYPES as readonly string[]).includes(r.type);
  if (r.trigger === 'BEFORE' && !r.offsetMinutes) issues.push({ path: 'offsetMinutes', message: 'Give how many minutes in advance the notice goes out' });
  if (r.trigger === 'BEFORE' && !reminder) issues.push({ path: 'trigger', message: 'Only reminders go out before a date' });
  if (reminder && r.trigger !== 'BEFORE' && r.trigger !== 'MANUAL') issues.push({ path: 'trigger', message: 'A reminder goes out before the date: choose “Before the date”' });
  const overdue = (OVERDUE_TYPES as readonly string[]).includes(r.type);
  if (r.trigger === 'AFTER' && !r.offsetMinutes) issues.push({ path: 'offsetMinutes', message: 'Give how long after the due date the notice goes out' });
  if (r.trigger === 'AFTER' && !overdue) issues.push({ path: 'trigger', message: 'Only the overdue invoice notice goes out after a date' });
  if (overdue && r.trigger !== 'AFTER' && r.trigger !== 'MANUAL') issues.push({ path: 'trigger', message: 'This notice goes out after the due date: choose “After the due date”' });
  if (!r.fallbackChannel !== !r.fallbackTemplateId) issues.push({ path: 'fallbackTemplateId', message: 'The alternative channel needs its template' });
  if (r.fallbackChannel && r.fallbackChannel === r.primaryChannel) issues.push({ path: 'fallbackChannel', message: 'The alternative channel must be a different one' });
  if (r.sendFrom && r.sendUntil && r.sendFrom >= r.sendUntil) issues.push({ path: 'sendUntil', message: 'The time slot must end after it starts' });
  return issues;
}

// Default values, only on creating: in a partial edit they would turn the notification back on.
export const createRuleSchema = ruleFields
  .extend({ skipWeekends: bool.default(false), enabled: bool.default(true) })
  .superRefine((r, ctx) => {
    for (const i of ruleIssues(r)) ctx.addIssue({ code: 'custom', message: i.message, path: [i.path] });
  })
  .refine(fitsYear, TOO_LONG)
  .transform(toMinutes);
export type CreateRuleInput = z.infer<typeof createRuleSchema>;
export const updateRuleSchema = ruleFields.omit({ type: true }).partial().refine(fitsYear, TOO_LONG).transform(toMinutes);
export type UpdateRuleInput = z.infer<typeof updateRuleSchema>;

export const consentSchema = z.object({
  channel: z.enum(CHANNELS),
  category: z.enum(NOTIFICATION_CATEGORIES),
  allowed: z.boolean(),
  source: z.enum(CONSENT_SOURCES).default('DESK'),
});
export type ConsentInput = z.infer<typeof consentSchema>;

/** null removes the exception: the customer follows the rule again. */
export const ruleOverrideSchema = z.object({ enabled: z.boolean().nullable() });
export type RuleOverrideInput = z.infer<typeof ruleOverrideSchema>;

export const deliveryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(DELIVERY_STATUSES).optional(),
  channel: z.enum(CHANNELS).optional(),
  type: z.enum(NOTIFICATION_TYPES as [NotificationType, ...NotificationType[]]).optional(),
  customerId: z.uuid().optional(),
  broadcastId: z.uuid().optional(),
});
export type DeliveryQuery = z.infer<typeof deliveryQuerySchema>;

export interface MessageTemplateDto {
  id: string;
  type: NotificationType;
  channel: Channel;
  locale: NotificationLocale;
  name: string;
  subject: string | null;
  body: string;
  version: number;
  isDefault: boolean;
  waTemplateName: string | null;
  waStatus: string | null;
  waCategory: string | null;
  updatedAt: string;
}

export interface NotificationRuleDto {
  id: string;
  type: NotificationType;
  name: string;
  trigger: NotificationTrigger;
  offsetMinutes: number | null;
  primaryChannel: Channel;
  primaryTemplateId: string;
  primaryTemplateName: string;
  fallbackChannel: Channel | null;
  fallbackTemplateId: string | null;
  fallbackTemplateName: string | null;
  sendFrom: string | null;
  sendUntil: string | null;
  skipWeekends: boolean;
  enabled: boolean;
}

export interface TemplatePreviewDto {
  subject: string | null;
  body: string;
  html: string;
  /** true if the customer has no document of that type and example data was used. */
  sample: boolean;
}

export interface ConsentDto {
  channel: Channel;
  category: NotificationCategory;
  allowed: boolean;
  /** false: nothing is stored and the default value applies. */
  stored: boolean;
  source: ConsentSource | null;
  recordedAt: string | null;
  recordedByName: string | null;
}

export interface CustomerCommunicationsDto {
  preferredChannel: Channel | null;
  locale: NotificationLocale;
  consents: ConsentDto[];
  rules: { ruleId: string; name: string; type: NotificationType; ruleEnabled: boolean; override: boolean | null }[];
}

export interface MessageDeliveryDto {
  id: string;
  channel: Channel;
  type: string;
  status: DeliveryStatus;
  skipReason: SkipReason | null;
  to: string | null;
  subject: string | null;
  body: string | null;
  customerId: string | null;
  customerName: string | null;
  ruleName: string | null;
  templateVersion: number | null;
  attempts: number;
  lastError: string | null;
  scheduledFor: string;
  sentAt: string | null;
  createdAt: string;
  invoiceId: string | null;
  quoteId: string | null;
  workOrderId: string | null;
  appointmentId: string | null;
  broadcastId: string | null;
  providerMessageId: string | null;
  /** Channel tried first and why it was not used (e.g. WhatsApp not connected). */
  fallbackFrom: Channel | null;
  fallbackReason: SkipReason | null;
}

// Broadcasts: one-off sendings to a customer segment, not linked to an event.

export const BROADCAST_TYPE = 'BROADCAST';
/** A general broadcast uses the service category; a marketing one, the promotions one (explicit consent). */
export const BROADCAST_CATEGORIES = ['SERVICE', 'PROMOTIONS'] as const satisfies readonly NotificationCategory[];
export type BroadcastCategory = (typeof BROADCAST_CATEGORIES)[number];
export const BROADCAST_SEGMENTS = ['ALL', 'OPEN_WORK_ORDER', 'RECENT', 'SELECTED'] as const;
export type BroadcastSegment = (typeof BROADCAST_SEGMENTS)[number];
/** Variables of a broadcast: those of the customer and their most recent vehicle. */
export const BROADCAST_VARIABLES = Object.keys(COMMON_VARIABLES);

export const createBroadcastSchema = z
  .object({
    category: z.enum(BROADCAST_CATEGORIES),
    subject: optionalString(200),
    body: z.string().trim().min(1).max(5000),
    channel: z.enum(CHANNELS),
    fallbackChannel: z.enum(CHANNELS).nullish(),
    scheduledFor: z.iso.datetime({ offset: true }),
    segment: z.enum(BROADCAST_SEGMENTS),
    /** RECENT: customers with some work order opened in the last N months. */
    recentMonths: optionalInt(120),
    /** SELECTED */
    customerIds: z.array(z.uuid()).max(5000).optional(),
    sendFrom: hhmm.nullish(),
    sendUntil: hhmm.nullish(),
    skipWeekends: bool.default(false),
  })
  .superRefine((b, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', message, path: [path] });
    if ((b.channel === 'EMAIL' || b.fallbackChannel === 'EMAIL') && !b.subject) issue('subject', 'The email needs a subject');
    if ((b.channel === 'WHATSAPP' || b.fallbackChannel === 'WHATSAPP') && b.body.length > WHATSAPP_MAX_LENGTH) issue('body', `WhatsApp allows up to ${WHATSAPP_MAX_LENGTH} characters`);
    if (b.fallbackChannel && b.fallbackChannel === b.channel) issue('fallbackChannel', 'The alternative channel must be a different one');
    if (b.segment === 'RECENT' && !b.recentMonths) issue('recentMonths', 'Give how many months');
    if (b.segment === 'SELECTED' && !b.customerIds?.length) issue('customerIds', 'Choose at least one customer');
    if (b.sendFrom && b.sendUntil && b.sendFrom >= b.sendUntil) issue('sendUntil', 'The time slot must end after it starts');
    const unknown = templateVariables(`${b.subject ?? ''}\n${b.body}`).filter((v) => !BROADCAST_VARIABLES.includes(v));
    if (unknown.length) issue('body', `Unknown variables: ${unknown.map((v) => `{{${v}}}`).join(', ')}`);
  });
export type CreateBroadcastInput = z.infer<typeof createBroadcastSchema>;

export interface BroadcastDto {
  id: string;
  category: BroadcastCategory;
  subject: string | null;
  body: string;
  channel: Channel;
  fallbackChannel: Channel | null;
  segment: BroadcastSegment;
  recentMonths: number | null;
  scheduledFor: string;
  sendFrom: string | null;
  sendUntil: string | null;
  skipWeekends: boolean;
  cancelledAt: string | null;
  createdByName: string | null;
  createdAt: string;
  /** Deliveries by status; `noConsent`/`noDestination` are those left out. */
  counts: { total: number; pending: number; sent: number; failed: number; cancelled: number; noConsent: number; noDestination: number; otherSkipped: number };
}

// Connection with WhatsApp Business

/** Numeric id Meta gives each WhatsApp Business phone number (it is not the phone number). Empty = disconnect. */
export const whatsappSettingsSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^(\d{5,30})?$/, 'It is a long number given by Meta, not the phone number')
    .transform((v) => v || null)
    .nullable(),
});
export type WhatsappSettingsInput = z.infer<typeof whatsappSettingsSchema>;

export interface NotificationChannelsDto {
  whatsapp: {
    /** true: the server has Meta's credentials. */
    configured: boolean;
    phoneNumberId: string | null;
    /** With both, WhatsApp is connected; even so, each template needs its name in Meta. */
    connected: boolean;
  };
}
