import type { PrismaClient } from '@motorops/db';
import { templateParameters } from './whatsapp.js';
import {
  channelOrder,
  decideDelivery,
  destinationFor,
  formatAmount,
  localeOf,
  machineOfferCode,
  NOTIFICATION_CATEGORY,
  nextSendSlot,
  pendingAmount,
  purchaseOrderCode,
  reminderKey,
  renderHtml,
  renderSubject,
  renderTemplate,
  type Channel,
  type NotificationType,
} from '@motorops/shared';

/** Attempts per delivery (the database counts them, so they survive restarts). After the last one, it stays in FAILED and visible. */
export const MAX_ATTEMPTS = 5;

export interface OutgoingMessage {
  to: string;
  subject: string | null;
  text: string;
  html: string;
  replyTo: string | null;
  attachments: { filename: string; content: Buffer; contentType: string }[];
  /** WhatsApp only: the template approved by Meta and its parameters. */
  whatsapp?: { phoneNumberId: string; templateName: string; locale: string; parameters: { type: string; parameter_name: string; text: string }[] };
}

/** One sender per channel: SMTP and, if the server has Meta's credentials, WhatsApp. */
export interface ChannelSender {
  channel: Channel;
  send(message: OutgoingMessage): Promise<{ messageId: string }>;
}

type Db = Pick<PrismaClient, 'messageDelivery' | 'messageTemplate' | 'customerChannelConsent' | 'customerRuleOverride'>;

const deliveryInclude = {
  organization: { select: { name: true, email: true, timezone: true, currency: true, whatsappPhoneNumberId: true } },
  customer: { select: { email: true, phone: true, preferredChannel: true, locale: true } },
  rule: { include: { primaryTemplate: true, fallbackTemplate: true } },
  template: true,
  invoice: { select: { status: true, pdf: true, series: true, number: true, total: true, payments: { select: { amount: true } }, rectifications: { select: { id: true } } } },
  quote: { select: { status: true, validUntil: true } },
  workOrder: { select: { status: true } },
  appointment: { select: { id: true, status: true, startAt: true } },
  vehicle: { select: { id: true, customerId: true, itvDueDate: true, nextServiceDate: true } },
  broadcast: true,
  purchaseOrder: { select: { status: true, number: true, pdf: true } },
  machineOffer: { select: { status: true, number: true, pdf: true } },
} as const;

type Condition = {
  type: string;
  dedupeKey: string;
  ruleId: string | null;
  customerId: string | null;
  invoice: ({ status: string; rectifications: { id: string }[] } & Parameters<typeof pendingAmount>[0]) | null;
  quote: { status: string; validUntil: Date | null } | null;
  workOrder: { status: string } | null;
  appointment: { id: string; status: string; startAt: Date } | null;
  vehicle: { id: string; customerId: string | null; itvDueDate: Date | null; nextServiceDate: Date | null } | null;
  purchaseOrder?: { status: string } | null;
  machineOffer?: { status: string } | null;
};

/** Does the notification still make sense? A quote already decided, a cancelled appointment or a changed date are not notified. */
export function conditionHolds(d: Condition, now: Date) {
  // The reminder's key carries the date it was created with.
  const sameDate = (id: string, date: Date) => d.dedupeKey === reminderKey(d.type as NotificationType, id, date, d.ruleId ?? '');
  const due = (date: Date | null | undefined) =>
    !!date && d.vehicle!.customerId === d.customerId && sameDate(d.vehicle!.id, date) && date.getTime() + 86_400_000 > now.getTime();
  switch (d.type) {
    case 'INVOICE_ISSUED':
      return !d.invoice || d.invoice.status === 'ISSUED';
    case 'INVOICE_OVERDUE':
      return d.invoice?.status === 'ISSUED' && !d.invoice.rectifications.length && Number(pendingAmount(d.invoice)) > 0;
    case 'QUOTE_SENT':
      return d.quote?.status === 'SENT' && (!d.quote.validUntil || d.quote.validUntil > now);
    case 'VEHICLE_READY':
      return d.workOrder?.status === 'COMPLETED';
    case 'APPOINTMENT_CONFIRMED':
      return d.appointment?.status === 'SCHEDULED' && d.appointment.startAt > now;
    case 'APPOINTMENT_REMINDER':
      return d.appointment?.status === 'SCHEDULED' && d.appointment.startAt > now && sameDate(d.appointment.id, d.appointment.startAt);
    case 'ITV_DUE':
      return due(d.vehicle?.itvDueDate);
    case 'SERVICE_DUE':
      return due(d.vehicle?.nextServiceDate);
    case 'PURCHASE_ORDER':
      return d.purchaseOrder?.status !== 'CANCELLED';
    case 'MACHINE_OFFER':
      return d.machineOffer?.status === 'SENT';
    default:
      return true;
  }
}

/**
 * Sends a notification from the outbox: checks rule, exception, consent, destination and condition (decideDelivery),
 * fills in the template and sends it through the chosen channel. SENT, FAILED or SKIPPED are not processed again.
 * A failure before the last attempt throws the error so that BullMQ retries with backoff.
 * Residual risk (SMTP is not idempotent): if the process dies between the sending and the UPDATE to SENT, the retry
 * may duplicate the email. See docs/adr/0006 and 0009.
 */
export async function deliver(prisma: Db, senders: ChannelSender[], id: string, now = new Date()) {
  const claimed = await prisma.messageDelivery.updateMany({
    where: { id, status: { in: ['PENDING', 'SCHEDULED', 'SENDING'] }, scheduledFor: { lte: now } },
    data: { status: 'SENDING', attempts: { increment: 1 } },
  });
  if (!claimed.count) return 'skipped' as const;
  const d = await prisma.messageDelivery.findUniqueOrThrow({ where: { id }, include: deliveryInclude });
  const type = d.type as NotificationType;
  const category = d.broadcast?.category ?? NOTIFICATION_CATEGORY[type] ?? 'BILLING';
  // A broadcast chooses channels like a rule: main, fallback and the customer's preferred one.
  const route = d.rule ?? (d.broadcast && { primaryChannel: d.broadcast.channel, fallbackChannel: d.broadcast.fallbackChannel });
  const [override, consents] = await Promise.all([
    d.ruleId && d.customerId
      ? prisma.customerRuleOverride.findUnique({
          where: { organizationId_customerId_ruleId: { organizationId: d.organizationId, customerId: d.customerId, ruleId: d.ruleId } },
        })
      : null,
    d.customerId ? prisma.customerChannelConsent.findMany({ where: { organizationId: d.organizationId, customerId: d.customerId, category } }) : [],
  ]);
  const channels = route ? channelOrder(route.primaryChannel, route.fallbackChannel, d.customer?.preferredChannel ?? null) : [d.channel];
  const locale = d.customer?.locale ?? 'es';
  // Template of each channel; if it is in a language other than the customer's, the default one in theirs. A broadcast has
  // no template: its text is in the broadcast itself, with the same variables.
  const templateOf = async (channel: Channel) => {
    if (d.broadcast) return null;
    const own = d.rule ? (channel === d.rule.primaryChannel ? d.rule.primaryTemplate : d.rule.fallbackTemplate) : d.template;
    if (own?.locale === locale) return own;
    return (await prisma.messageTemplate.findFirst({ where: { organizationId: d.organizationId, type: d.type, channel, locale, isDefault: true } })) ?? own;
  };
  const templates = new Map(await Promise.all(channels.map(async (c) => [c, await templateOf(c)] as const)));
  // WhatsApp is only valid with the workshop's number connected and a template with a name in Meta; otherwise it goes out through the fallback.
  const { whatsappPhoneNumberId } = d.organization;
  const available = senders.map((s) => s.channel).filter((c) => c !== 'WHATSAPP' || (whatsappPhoneNumberId && templates.get(c)?.waTemplateName));
  const decision = decideDelivery({
    ruleEnabled: d.rule?.enabled ?? null,
    override: override?.enabled ?? null,
    category,
    channels,
    consents: Object.fromEntries(consents.map((c) => [c.channel, c.allowed])),
    destinations: d.customer
      ? { EMAIL: destinationFor('EMAIL', d.customer), WHATSAPP: destinationFor('WHATSAPP', d.customer) }
      : { [d.channel]: d.to },
    available,
    conditionValid: conditionHolds(d, now),
  });
  if (!decision.send) {
    await prisma.messageDelivery.update({ where: { id }, data: { status: 'SKIPPED', skipReason: decision.reason } });
    return `not-sent:${decision.reason}` as const;
  }

  const template = templates.get(decision.channel) ?? null;
  const source = d.broadcast ?? template;
  const variables = { ...((d.variables ?? {}) as Record<string, string>) };
  // A partial payment since it was scheduled changes what is claimed.
  if (type === 'INVOICE_OVERDUE' && d.invoice) variables.invoicePending = formatAmount(pendingAmount(d.invoice), localeOf(locale), d.organization.currency);
  const subject = source?.subject ? renderSubject(source.subject, variables) : d.subject;
  const text = source ? renderTemplate(source.body, variables) : (d.body ?? '');
  const rendered = {
    channel: decision.channel,
    to: decision.to,
    subject,
    body: text,
    templateId: d.broadcast ? null : (template?.id ?? null),
    templateVersion: d.broadcast ? null : (template?.version ?? null),
    fallbackFrom: decision.fallback?.from ?? null,
    fallbackReason: decision.fallback?.reason ?? null,
  };
  const wants = (kind: string) => Array.isArray(d.attachments) && d.attachments.some((a) => (a as { type?: string })?.type === kind);
  const file =
    wants('INVOICE_PDF') && d.invoice?.pdf
      ? { name: `${d.invoice.series}-${String(d.invoice.number).padStart(5, '0')}`, pdf: d.invoice.pdf }
      : wants('PURCHASE_ORDER_PDF') && d.purchaseOrder?.pdf
        ? { name: purchaseOrderCode(d.purchaseOrder.number), pdf: d.purchaseOrder.pdf }
        : wants('MACHINE_OFFER_PDF') && d.machineOffer?.pdf
          ? { name: machineOfferCode(d.machineOffer.number), pdf: d.machineOffer.pdf }
          : null;

  try {
    const info = await senders.find((s) => s.channel === decision.channel)!.send({
      to: decision.to,
      subject,
      text,
      html: renderHtml(source?.body ?? text, variables),
      replyTo: d.organization.email,
      attachments: file ? [{ filename: `${file.name}.pdf`, content: Buffer.from(file.pdf), contentType: 'application/pdf' }] : [],
      ...(decision.channel === 'WHATSAPP' && whatsappPhoneNumberId && template?.waTemplateName
        ? { whatsapp: { phoneNumberId: whatsappPhoneNumberId, templateName: template.waTemplateName, locale: template.locale, parameters: templateParameters(template.body, variables) } }
        : {}),
    });
    await prisma.messageDelivery.update({
      where: { id },
      data: { ...rendered, status: 'SENT', sentAt: new Date(), providerMessageId: info.messageId, lastError: null },
    });
    return 'sent' as const;
  } catch (error) {
    const lastError = error instanceof Error ? error.message.slice(0, 500) : String(error);
    const final = d.attempts >= MAX_ATTEMPTS;
    await prisma.messageDelivery.update({ where: { id }, data: { ...rendered, lastError, ...(final && { status: 'FAILED' as const }) } });
    if (final) return 'failed' as const;
    throw error;
  }
}

/**
 * Outbox relay: queues the due notifications. Those outside their rule's time slot are rescheduled to the
 * next valid slot instead of being sent. The jobId avoids queueing the same attempt twice.
 */
export async function sweep(prisma: Pick<PrismaClient, 'messageDelivery'>, enqueue: (id: string, jobId: string) => Promise<unknown>, now = new Date()) {
  const window = { select: { sendFrom: true, sendUntil: true, skipWeekends: true } } as const;
  const due = await prisma.messageDelivery.findMany({
    where: { status: { in: ['PENDING', 'SCHEDULED'] }, scheduledFor: { lte: now } },
    include: { rule: window, broadcast: window, organization: { select: { timezone: true } } },
    orderBy: { scheduledFor: 'asc' },
    take: 50,
  });
  let queued = 0;
  for (const d of due) {
    const w = d.rule ?? d.broadcast;
    const slot = w ? nextSendSlot(now, d.organization.timezone, w) : now;
    if (slot > now) {
      await prisma.messageDelivery.update({ where: { id: d.id }, data: { status: 'SCHEDULED', scheduledFor: slot } });
      continue;
    }
    await enqueue(d.id, `${d.id}-${d.updatedAt.getTime()}`);
    queued++;
  }
  return queued;
}
