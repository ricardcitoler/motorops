import type { Prisma, PrismaClient } from '@motorops/db';
import { appointmentVariables, dueVariables, formatAmount, invoiceVariables, localeOf, overdueRange, pendingAmount, reminderKey, reminderRange, type NotificationType } from '@motorops/shared';

type Db = Pick<PrismaClient, 'notificationRule' | 'appointment' | 'vehicle' | 'invoice' | 'messageDelivery'>;

const orgSelect = { name: true, email: true, address: true, timezone: true, currency: true } as const;
const people = { customer: { select: { name: true, locale: true } } } as const;
const DUE_FIELD = { ITV_DUE: 'itvDueDate', SERVICE_DUE: 'nextServiceDate' } as const;

/**
 * Reminders (BEFORE rules, and AFTER for overdue invoices): creates in the outbox the ones due to be sent. It can be repeated at will: the
 * dedupeKey carries the date reminded of, so each rule notifies once per date. The time slot, consent, channel and whether the
 * date still stands are checked when sending, as with any other notification.
 * ponytail: it reads each rule's date range again on every pass; with thousands of workshops, store how far it looked.
 */
export async function planReminders(prisma: Db, now = new Date()) {
  const rules = await prisma.notificationRule.findMany({
    where: { trigger: { in: ['BEFORE', 'AFTER'] }, offsetMinutes: { gt: 0 } },
    include: { organization: { select: orgSelect }, overrides: { where: { enabled: true }, select: { customerId: true } } },
  });
  let created = 0;
  for (const rule of rules) {
    // Disabled: only for customers who have it enabled on purpose.
    if (!rule.enabled && !rule.overrides.length) continue;
    const { organizationId, organization: org } = rule;
    const offset = rule.offsetMinutes!;
    const siblings = rules.filter((r) => r.enabled && r.organizationId === organizationId && r.type === rule.type).map((r) => r.offsetMinutes!);
    const { after, until } = (rule.trigger === 'AFTER' ? overdueRange : reminderRange)(now, offset, siblings);
    const range = { gt: after, lte: until };
    const customerId = rule.enabled ? { not: null } : { in: rule.overrides.map((o) => o.customerId) };
    const type = rule.type as NotificationType;
    const base = { organizationId, channel: rule.primaryChannel, type, ruleId: rule.id, templateId: rule.primaryTemplateId, scheduledFor: now, status: 'PENDING' as const };

    let data: Prisma.MessageDeliveryCreateManyInput[] = [];
    if (type === 'APPOINTMENT_REMINDER') {
      const rows = await prisma.appointment.findMany({
        where: { organizationId, status: 'SCHEDULED', startAt: range, ...(!rule.enabled && { customerId: { in: rule.overrides.map((o) => o.customerId) } }) },
        include: { ...people, vehicle: { select: { plate: true, vin: true, make: true, model: true } } },
      });
      data = rows
        // Made with less notice than the reminder's: they already have the recent confirmation.
        .filter((a) => a.createdAt.getTime() <= a.startAt.getTime() - offset * 60_000)
        .map((a) => ({
          ...base,
          customerId: a.customerId,
          vehicleId: a.vehicleId,
          appointmentId: a.id,
          dedupeKey: reminderKey(type, a.id, a.startAt, rule.id),
          variables: appointmentVariables(org, a.customer, a.vehicle, a),
        }));
    } else if (type === 'ITV_DUE' || type === 'SERVICE_DUE') {
      const field = DUE_FIELD[type];
      const rows = await prisma.vehicle.findMany({ where: { organizationId, customerId, [field]: range }, include: people });
      data = rows.map((v) => ({
        ...base,
        customerId: v.customerId,
        vehicleId: v.id,
        dedupeKey: reminderKey(type, v.id, v[field]!, rule.id),
        variables: dueVariables(org, v.customer!, v, v[field]!),
      }));
    } else if (type === 'INVOICE_OVERDUE') {
      const rows = await prisma.invoice.findMany({
        // With a credit note, even as a draft, the amount is under review: it is not claimed.
        where: { organizationId, status: 'ISSUED', dueDate: range, rectifiesId: null, rectifications: { none: {} }, ...(!rule.enabled && { customerId: { in: rule.overrides.map((o) => o.customerId) } }) },
        select: {
          id: true, customerId: true, workOrderId: true, series: true, number: true, dueDate: true, total: true, ...people,
          payments: { select: { amount: true } },
          workOrder: { select: { vehicle: { select: { id: true, plate: true, vin: true, make: true, model: true } } } },
        },
      });
      data = rows
        .map((i) => ({ i, pending: pendingAmount(i) }))
        .filter(({ pending }) => Number(pending) > 0)
        .map(({ i, pending }) => ({
          ...base,
          customerId: i.customerId,
          vehicleId: i.workOrder?.vehicle.id ?? null,
          workOrderId: i.workOrderId,
          invoiceId: i.id,
          attachments: [{ type: 'INVOICE_PDF' }],
          dedupeKey: reminderKey(type, i.id, i.dueDate!, rule.id),
          variables: { ...invoiceVariables(org, i.customer, i.workOrder?.vehicle ?? null, i), invoicePending: formatAmount(pending, localeOf(i.customer.locale), org.currency) },
        }));
    }
    if (data.length) created += (await prisma.messageDelivery.createMany({ data, skipDuplicates: true })).count;
  }
  return created;
}
