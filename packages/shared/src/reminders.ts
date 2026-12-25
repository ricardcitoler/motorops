import { vehicleTag } from './vehicles.js';
import { invoiceCode, sumMoney } from './billing.js';
import {
  formatAmount,
  formatClock,
  formatDay,
  NOTIFICATION_LOCALES,
  type NotificationLocale,
  type NotificationType,
  type NotificationVariables,
} from './notifications.js';

// Variables and keys of the notifications computed both by the API (when the event happens) and by the worker (reminders).

export type VariableOrg = { name: string; email: string | null; address: string | null; timezone: string };
export type VariableVehicle = { plate: string | null; vin: string | null; make: string; model: string } | null;

export const localeOf = (locale: string): NotificationLocale =>
  (NOTIFICATION_LOCALES as readonly string[]).includes(locale) ? (locale as NotificationLocale) : 'es';

/** Variables common to all notifications (and those of a broadcast). */
export const commonVariables = (org: VariableOrg, customer: { name: string }, vehicle: VariableVehicle) => ({
  customerName: customer.name,
  workshopName: org.name,
  workshopEmail: org.email ?? '',
  workshopAddress: org.address ?? org.name,
  plate: vehicle ? vehicleTag(vehicle) : '',
  vehicle: vehicle ? `${vehicle.make} ${vehicle.model}` : '',
});

export const appointmentVariables = (
  org: VariableOrg,
  customer: { name: string; locale: string },
  vehicle: VariableVehicle,
  a: { startAt: Date; reason: string },
): NotificationVariables<'APPOINTMENT_CONFIRMED'> => ({
  ...commonVariables(org, customer, vehicle),
  appointmentDate: formatDay(a.startAt, org.timezone, localeOf(customer.locale)),
  appointmentTime: formatClock(a.startAt, org.timezone, localeOf(customer.locale)),
  appointmentReason: a.reason,
});

/** `dueDate` is a calendar date (UTC midnight in Prisma): it is formatted in UTC so as not to change day. */
export const dueVariables = (
  org: VariableOrg,
  customer: { name: string; locale: string },
  vehicle: VariableVehicle,
  dueDate: Date,
): NotificationVariables<'ITV_DUE'> => ({
  ...commonVariables(org, customer, vehicle),
  dueDate: formatDay(dueDate, 'UTC', localeOf(customer.locale)),
});

/** What is left to collect of an invoice, exact. */
export const pendingAmount = (i: { total: { toFixed(digits: number): string }; payments: { amount: { toFixed(digits: number): string } }[] }) =>
  sumMoney([i.total.toFixed(2), ...i.payments.map((p) => `-${p.amount.toFixed(2)}`)]);

export const invoiceVariables = (
  org: VariableOrg & { currency: string },
  customer: { name: string; locale: string },
  vehicle: VariableVehicle,
  i: { series: string; number: number | null; dueDate: Date | null; total: { toFixed(digits: number): string } },
): NotificationVariables<'INVOICE_ISSUED'> => ({
  ...commonVariables(org, customer, vehicle),
  invoiceNumber: invoiceCode(i.series, i.number),
  invoiceTotal: formatAmount(i.total.toFixed(2), localeOf(customer.locale), org.currency),
  invoiceDueDate: i.dueDate ? formatDay(i.dueDate, org.timezone, localeOf(customer.locale)) : '',
});

/** It includes the date reminded of: if the appointment or MOT changes day, the old notification is no longer valid and another is created. */
export const reminderKey = (type: NotificationType, entityId: string, target: Date, ruleId: string) => `${type}:${entityId}:${target.toISOString()}:${ruleId}`;

/**
 * Range of dates a rule has to remind of now: from its notice to that of the next rule closer
 * to the date (or the date itself). That way, with notices at 30 and 7 days, an MOT recorded 5 days ahead only gets the 7-day one.
 */
export function reminderRange(now: Date, offsetMinutes: number, otherOffsets: number[]) {
  const next = Math.max(0, ...otherOffsets.filter((o) => o < offsetMinutes));
  return { after: new Date(now.getTime() + next * 60_000), until: new Date(now.getTime() + offsetMinutes * 60_000) };
}

/** Days after it was due during which it is still notified: covers a worker outage without claiming all the old ones at once on enabling the rule. */
const OVERDUE_GRACE_MINUTES = 7 * 1440;

/**
 * Due dates an AFTER rule has to claim now: from when its term is met until that of the next rule,
 * with a maximum of seven days. That way, with notices at 3 and 15 days, each invoice gets one at each term and never both together.
 */
export function overdueRange(now: Date, offsetMinutes: number, otherOffsets: number[]) {
  const next = Math.min(offsetMinutes + OVERDUE_GRACE_MINUTES, ...otherOffsets.filter((o) => o > offsetMinutes));
  return { after: new Date(now.getTime() - next * 60_000), until: new Date(now.getTime() - offsetMinutes * 60_000) };
}

// WhatsApp (Meta): named parameters only allow lowercase and underscore.

export const whatsappParameter = (variable: string) => variable.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
