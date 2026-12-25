import type { Prisma } from '@motorops/db';
import {
  appointmentVariables,
  commonVariables,
  dueVariables,
  formatAmount,
  formatClock,
  formatDay,
  invoiceVariables,
  localeOf,
  pendingAmount,
  workOrderCode,
  type NotificationType,
  type NotificationVariables,
} from '@motorops/shared';

type Db = Prisma.TransactionClient;

/** What a notification needs from the database: customer, links to the entity and variables already formatted. */
export interface BuiltNotification {
  customerId: string;
  vehicleId: string | null;
  links: { invoiceId?: string; quoteId?: string; workOrderId?: string; appointmentId?: string };
  variables: Record<string, string>;
  attachments: { type: 'INVOICE_PDF' }[] | null;
}

type Org = { name: string; email: string | null; address: string | null; timezone: string; currency: string };
type Customer = { id: string; name: string; locale: string };
type Vehicle = { id: string; plate: string | null; vin: string | null; make: string; model: string } | null;

const orgSelect = { name: true, email: true, address: true, timezone: true, currency: true } as const;
const vehicleSelect = { id: true, plate: true, vin: true, make: true, model: true } as const;

/** The customer's link to their quote. */
export const quoteUrl = (token: string) => `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/presupuesto/${token}`;
/** Whoever has the link decides as if they were the customer: in the history and the preview, which more roles can see, it goes without the code. */
export const hideQuoteToken = (text: string) => text.replace(/(\/presupuesto\/)[A-Za-z0-9_-]{43,64}/g, '$1…');

async function buildAppointment(db: Db, organizationId: string, id: string) {
  const a = await db.appointment.findUnique({
    where: { organizationId_id: { organizationId, id } },
    include: { organization: { select: orgSelect }, customer: true, vehicle: { select: vehicleSelect } },
  });
  if (!a) return null;
  return {
    customerId: a.customerId,
    vehicleId: a.vehicleId,
    links: { appointmentId: a.id },
    attachments: null,
    variables: appointmentVariables(a.organization, a.customer, a.vehicle, a),
  };
}

const buildDue = (field: 'itvDueDate' | 'nextServiceDate') => async (db: Db, organizationId: string, id: string) => {
  const v = await db.vehicle.findUnique({ where: { organizationId_id: { organizationId, id } }, include: { organization: { select: orgSelect }, customer: true } });
  const dueDate = v?.[field];
  if (!v?.customer || !dueDate) return null;
  return { customerId: v.customer.id, vehicleId: v.id, links: {}, attachments: null, variables: dueVariables(v.organization, v.customer, v, dueDate) };
};

async function buildInvoice(db: Db, organizationId: string, id: string) {
  const i = await db.invoice.findUnique({
    where: { organizationId_id: { organizationId, id } },
    include: { organization: { select: orgSelect }, customer: true, payments: { select: { amount: true } }, workOrder: { select: { vehicle: { select: vehicleSelect } } } },
  });
  if (!i) return null;
  return {
    customerId: i.customerId,
    vehicleId: i.workOrder?.vehicle.id ?? null,
    links: { invoiceId: i.id, workOrderId: i.workOrderId ?? undefined },
    attachments: [{ type: 'INVOICE_PDF' as const }],
    variables: {
      ...invoiceVariables(i.organization, i.customer, i.workOrder?.vehicle ?? null, i),
      invoicePending: formatAmount(pendingAmount(i), localeOf(i.customer.locale), i.organization.currency),
    },
  };
}

/** One builder per type: gets from the database the variables declared in NOTIFICATION_VARIABLES. null if the entity does not exist. */
const BUILDERS: { [T in NotificationType]: (db: Db, organizationId: string, id: string) => Promise<(BuiltNotification & { variables: NotificationVariables<T> }) | null> } = {
  INVOICE_ISSUED: buildInvoice,
  INVOICE_OVERDUE: buildInvoice,
  async QUOTE_SENT(db, organizationId, id) {
    const q = await db.quote.findUnique({
      where: { organizationId_id: { organizationId, id } },
      include: { organization: { select: orgSelect }, workOrder: { select: { number: true, customer: true, vehicle: { select: vehicleSelect } } } },
    });
    if (!q) return null;
    const { customer, vehicle } = q.workOrder;
    const locale = localeOf(customer.locale);
    return {
      customerId: customer.id,
      vehicleId: vehicle.id,
      links: { quoteId: q.id, workOrderId: q.workOrderId },
      attachments: null,
      variables: {
        ...commonVariables(q.organization, customer, vehicle),
        workOrderCode: workOrderCode(q.workOrder.number),
        quoteVersion: `v${q.version}`,
        quoteTotal: formatAmount(q.total.toFixed(2), locale, q.organization.currency),
        quoteValidUntil: q.validUntil ? formatDay(q.validUntil, q.organization.timezone, locale) : '',
        quoteUrl: q.publicToken ? quoteUrl(q.publicToken) : '',
      },
    };
  },
  async VEHICLE_READY(db, organizationId, id) {
    const w = await db.workOrder.findUnique({
      where: { organizationId_id: { organizationId, id } },
      include: { organization: { select: orgSelect }, customer: true, vehicle: { select: vehicleSelect } },
    });
    if (!w) return null;
    return {
      customerId: w.customerId,
      vehicleId: w.vehicleId,
      links: { workOrderId: w.id },
      attachments: null,
      variables: { ...commonVariables(w.organization, w.customer, w.vehicle), workOrderCode: workOrderCode(w.number) },
    };
  },
  APPOINTMENT_CONFIRMED: buildAppointment,
  APPOINTMENT_REMINDER: buildAppointment,
  ITV_DUE: buildDue('itvDueDate'),
  SERVICE_DUE: buildDue('nextServiceDate'),
};

export const buildNotification = (db: Db, organizationId: string, type: NotificationType, entityId: string): Promise<BuiltNotification | null> =>
  BUILDERS[type](db, organizationId, entityId);

/** The customer's latest document of each type, for the preview with real data. */
export async function latestEntity(db: Db, organizationId: string, type: NotificationType, customerId: string) {
  const pick = (row: { id: string } | null) => row?.id ?? null;
  switch (type) {
    case 'INVOICE_ISSUED':
    case 'INVOICE_OVERDUE':
      return pick(await db.invoice.findFirst({ where: { organizationId, customerId, status: 'ISSUED' }, orderBy: { issuedAt: 'desc' }, select: { id: true } }));
    case 'QUOTE_SENT':
      return pick(await db.quote.findFirst({ where: { organizationId, workOrder: { customerId } }, orderBy: { createdAt: 'desc' }, select: { id: true } }));
    case 'VEHICLE_READY':
      return pick(await db.workOrder.findFirst({ where: { organizationId, customerId }, orderBy: { openedAt: 'desc' }, select: { id: true } }));
    case 'ITV_DUE':
      return pick(await db.vehicle.findFirst({ where: { organizationId, customerId, itvDueDate: { not: null } }, orderBy: { itvDueDate: 'desc' }, select: { id: true } }));
    case 'SERVICE_DUE':
      return pick(await db.vehicle.findFirst({ where: { organizationId, customerId, nextServiceDate: { not: null } }, orderBy: { nextServiceDate: 'desc' }, select: { id: true } }));
    case 'APPOINTMENT_CONFIRMED':
    case 'APPOINTMENT_REMINDER':
      return pick(await db.appointment.findFirst({ where: { organizationId, customerId }, orderBy: { startAt: 'desc' }, select: { id: true } }));
  }
}

/** Sample data when the customer has no document of that type yet. */
export function sampleVariables(org: Org, customer: Customer, vehicle: Vehicle): Record<string, string> {
  const locale = localeOf(customer.locale);
  const soon = new Date(Date.now() + 7 * 86_400_000);
  return {
    ...commonVariables(org, customer, vehicle ?? { id: '', plate: '1234ABC', vin: null, make: 'Seat', model: 'León' }),
    invoiceNumber: 'F2026-00042',
    invoiceTotal: formatAmount('242.00', locale, org.currency),
    invoicePending: formatAmount('242.00', locale, org.currency),
    invoiceDueDate: formatDay(soon, org.timezone, locale),
    workOrderCode: workOrderCode(42),
    quoteVersion: 'v1',
    quoteTotal: formatAmount('380.15', locale, org.currency),
    quoteValidUntil: formatDay(soon, org.timezone, locale),
    appointmentDate: formatDay(soon, org.timezone, locale),
    appointmentTime: formatClock(soon, org.timezone, locale),
    appointmentReason: 'Revisión anual',
    quoteUrl: quoteUrl('ejemplo'),
    dueDate: formatDay(soon, org.timezone, locale),
  };
}

export { orgSelect, vehicleSelect };
