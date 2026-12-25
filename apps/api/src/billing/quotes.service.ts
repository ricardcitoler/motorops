import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  CLOSED_WORK_ORDER_STATUSES,
  documentTotals,
  lineNet,
  localeOf,
  workOrderCode,
  type AcceptQuoteInput,
  type CreateLineInput,
  type PublicAcceptQuoteInput,
  type PublicQuoteDto,
  type PublicRejectQuoteInput,
  type QuoteDto,
  type RejectQuoteInput,
  type SkipReason,
  type WorkOrderStatus,
  tagOf,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { notifyStaff } from '../staff-notices/notify-staff.js';
import { quoteUrl } from '../notifications/builders.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { inspectionItemsInclude, toInspectionItem } from '../work-orders/inspection.mapper.js';
import { copyLine, DocumentLinesService, lineMoney, toLineDto } from './document-lines.service.js';

const sumByProduct = (rows: { productId: string; quantity: Prisma.Decimal }[]) => {
  const sums = new Map<string, Prisma.Decimal>();
  for (const { productId, quantity } of rows) sums.set(productId, (sums.get(productId) ?? new Prisma.Decimal(0)).plus(quantity));
  return sums;
};

const quoteInclude = {
  lines: { orderBy: { position: 'asc' } },
  workOrder: { select: { number: true, status: true, customer: { select: { id: true, name: true } }, vehicle: { select: { plate: true, vin: true } } } },
  messageDeliveries: { where: { type: 'QUOTE_SENT' }, orderBy: { createdAt: 'desc' }, take: 10 },
  createdBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
} as const satisfies Prisma.QuoteInclude;

/** Who decides: someone from the workshop or, without a user, the customer from their link (`ip` is kept as evidence). */
type Decider = { organizationId: string; id: string | null; ip?: string };

/** Condition for a quote the customer can decide on their own: it is the last sent version and the work order is still open. */
const decidableByCustomer = (version: number): Prisma.QuoteWhereInput => ({
  workOrder: { status: { notIn: ['CANCELLED', 'DELIVERED'] }, quotes: { none: { version: { gt: version }, status: { not: 'DRAFT' } } } },
});

/** Quotes of a work order: versions, lines, sending and the customer's decision. See docs/adr/0006. */
@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
    private readonly lines: DocumentLinesService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  /** New version generated from the work order: chargeable tasks (estimated hours × rate) and parts not released. */
  async createQuote(workOrderId: string) {
    const workOrder = await this.lines.findWorkOrder(workOrderId);
    if (workOrder.status === 'CANCELLED' || workOrder.status === 'DELIVERED') throw new ConflictException('The work order is closed');
    const id = await this.db.$transaction((tx) => this.newVersion(tx, workOrderId));
    return this.getQuote(id);
  }

  private async newVersion(tx: Prisma.TransactionClient, workOrderId: string) {
    const { organizationId, id: createdByUserId } = this.user;
    const last = await tx.quote.findFirst({ where: { organizationId, workOrderId }, orderBy: { version: 'desc' }, include: { lines: { orderBy: { position: 'asc' } } } });
    const lines = await this.lines.linesFromWorkOrder(workOrderId, tx);
    // What was quoted beyond what was reserved (missing in the warehouse) is only in the quote: it passes on to the new version.
    const reserved = sumByProduct(await tx.reservation.findMany({ where: { organizationId, workOrderId }, select: { productId: true, quantity: true } }));
    for (const l of last?.lines ?? []) {
      if (l.kind !== 'PART' || !l.productId) continue;
      const covered = Prisma.Decimal.min(reserved.get(l.productId) ?? 0, l.quantity);
      reserved.set(l.productId, (reserved.get(l.productId) ?? new Prisma.Decimal(0)).minus(covered));
      const quantity = l.quantity.minus(covered);
      if (quantity.gt(0)) lines.push({ ...copyLine(l), quantity, net: lineNet(quantity.toString(), l.unitPrice.toString(), l.discountPct.toString()) });
    }
    // Two simultaneous creations clash on (work order, version) and one gets 409.
    const quote = await tx.quote.create({ data: { organizationId, workOrderId, version: (last?.version ?? 0) + 1, createdByUserId } });
    await this.lines.replaceLines(tx, { quoteId: quote.id }, lines);
    return quote.id;
  }

  /** The draft being worked on (the last version, if not sent yet) or a new version. */
  async openDraft(tx: Prisma.TransactionClient, workOrderId: string) {
    const last = await tx.quote.findFirst({ where: { organizationId: this.user.organizationId, workOrderId }, orderBy: { version: 'desc' }, select: { id: true, status: true } });
    return last?.status === 'DRAFT' ? last.id : this.newVersion(tx, workOrderId);
  }

  /** Parts on the lines that are neither reserved nor ordered for the work order: they have to be obtained before starting. */
  private async missingParts(q: { organizationId: string; workOrderId: string; status: string; workOrder: { status: WorkOrderStatus }; lines: { productId: string | null; description: string; quantity: Prisma.Decimal }[] }) {
    const parts = q.lines.filter((l) => l.productId);
    if (!parts.length || q.status === 'REJECTED' || CLOSED_WORK_ORDER_STATUSES.includes(q.workOrder.status)) return [];
    const { organizationId, workOrderId } = q;
    const [reserved, ordered] = await Promise.all([
      this.db.reservation.findMany({ where: { organizationId, workOrderId, status: { not: 'RELEASED' } }, select: { productId: true, quantity: true } }),
      this.db.purchaseOrderLine.findMany({ where: { organizationId, workOrderId, purchaseOrder: { status: { not: 'CANCELLED' } } }, select: { productId: true, quantity: true, received: true } }),
    ]);
    // What has already been received from an order is counted in its reservation.
    const covered = sumByProduct([...reserved, ...ordered.map((o) => ({ productId: o.productId, quantity: o.quantity.minus(o.received) }))]);
    const needed = sumByProduct(parts.map((l) => ({ productId: l.productId!, quantity: l.quantity })));
    const short = [...needed].filter(([id, quantity]) => quantity.gt(covered.get(id) ?? 0)).map(([id]) => id);
    return short.map((id) => parts.find((l) => l.productId === id)!.description);
  }

  async getQuote(id: string): Promise<QuoteDto> {
    const q = await this.db.quote.findFirst({ where: { organizationId: this.user.organizationId, id }, include: quoteInclude });
    if (!q) throw new NotFoundException('Quote not found');
    const status = quoteStatus(q);
    const manage = can(this.user, 'quotes.manage');
    return {
      id: q.id,
      workOrderId: q.workOrderId,
      workOrderCode: workOrderCode(q.workOrder.number),
      customerId: q.workOrder.customer.id,
      customerName: q.workOrder.customer.name,
      ...tagOf(q.workOrder.vehicle),
      version: q.version,
      status,
      validUntil: q.validUntil?.toISOString() ?? null,
      sentAt: q.sentAt?.toISOString() ?? null,
      decidedAt: q.decidedAt?.toISOString() ?? null,
      acceptedByName: q.acceptedByName,
      decisionNote: q.decisionNote,
      decidedByName: q.decidedBy?.name ?? null,
      createdByName: q.createdBy.name,
      createdAt: q.createdAt.toISOString(),
      publicUrl: q.publicToken && manage ? quoteUrl(q.publicToken) : null,
      recipient: manage && (status === 'DRAFT' || status === 'SENT') ? await this.notifications.recipient('QUOTE_SENT', q.workOrder.customer.id) : null,
      deliveries: q.messageDeliveries.map((d) => ({
        id: d.id,
        channel: d.channel,
        to: d.to,
        status: d.status,
        skipReason: d.skipReason as SkipReason | null,
        at: (d.sentAt ?? d.createdAt).toISOString(),
      })),
      lines: q.lines.map(toLineDto),
      missingParts: await this.missingParts(q),
      ...documentTotals(q.lines.map(lineMoney)),
    };
  }

  async addQuoteLine(id: string, input: CreateLineInput) {
    const quote = await this.draftQuote(id);
    // Discounts go in discountPct; a negative quantity only makes sense in a credit note.
    if (input.quantity.startsWith('-')) throw new UnprocessableEntityException('The quantity must be positive');
    await this.db.$transaction(async (tx) => this.lines.addLine(tx, { quoteId: quote.id }, input));
    return this.getQuote(id);
  }

  async deleteQuoteLine(id: string, lineId: string) {
    const quote = await this.draftQuote(id);
    await this.db.$transaction(async (tx) => this.lines.deleteLine(tx, { quoteId: quote.id }, lineId));
    return this.getQuote(id);
  }

  async updateQuoteLine(id: string, lineId: string, input: CreateLineInput) {
    const quote = await this.draftQuote(id);
    if (input.quantity.startsWith('-')) throw new UnprocessableEntityException('The quantity must be positive');
    await this.db.$transaction(async (tx) => this.lines.updateLine(tx, { quoteId: quote.id }, lineId, input));
    return this.getQuote(id);
  }

  /** Sends the quote to the customer. If it was already sent and is still valid, it is sent again (it was marked by hand, never arrived or was lost). */
  async sendQuote(id: string) {
    const quote = await this.findQuote(id);
    if (quote.status === 'SENT') await this.resend(quote);
    else await this.markSent(id, true);
    return this.getQuote(id);
  }

  /** Treats it as sent without sending anything: it was handed over on paper, by phone or by copying the link. */
  async markQuoteSent(id: string) {
    await this.markSent(id, false);
    return this.getQuote(id);
  }

  private async resend({ id, version }: { id: string; version: number }) {
    const { organizationId } = this.user;
    await this.db.$transaction(async (tx) => {
      // Locks the quote: two quick presses do not send two.
      await tx.$queryRaw`SELECT id FROM "Quote" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      if (!(await tx.quote.count({ where: { ...decidableByCustomer(version), organizationId, id, status: 'SENT', validUntil: { gte: new Date() } } }))) {
        throw new ConflictException('Only the latest version can be sent again, while it is valid and the work order is still open');
      }
      const previous = await tx.messageDelivery.findMany({ where: { organizationId, quoteId: id, type: 'QUOTE_SENT' }, select: { status: true, rule: { select: { trigger: true } } } });
      if (previous.some((d) => ['PENDING', 'SCHEDULED', 'SENDING'].includes(d.status) && d.rule?.trigger !== 'OFFSET')) throw new ConflictException('It is already being sent');
      await this.notifications.enqueue(tx, organizationId, 'QUOTE_SENT', id, previous.length);
    });
  }

  private async markSent(id: string, notify: boolean) {
    const { organizationId } = this.user;
    const quote = await this.draftQuote(id);
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    if (!(await this.db.documentLine.count({ where: { organizationId, quoteId: quote.id } }))) {
      throw new ConflictException('The quote has no lines');
    }
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      const changed = await tx.quote.updateMany({
        where: { organizationId, id, status: 'DRAFT' },
        data: { status: 'SENT', sentAt: now, validUntil: new Date(now.getTime() + org.quoteValidityDays * 86_400_000), publicToken: randomBytes(32).toString('base64url') },
      });
      if (!changed.count) throw new ConflictException('The quote has changed in the meantime');
      // Notification to the customer in the same transaction (outbox): if sending the quote is rolled back, so is the notification.
      if (notify) await this.notifications.enqueue(tx, organizationId, 'QUOTE_SENT', id);
    });
  }

  /**
   * Records the acceptance (who, when, how and which version) and, if the work order is awaiting approval, approves it in the same
   * transaction. The other open versions are rejected as superseded.
   */
  async acceptQuote(id: string, input: AcceptQuoteInput) {
    await this.accept(this.user, await this.findQuote(id), input);
    return this.getQuote(id);
  }

  private async accept(by: Decider, quote: { id: string; version: number; workOrderId: string }, input: AcceptQuoteInput, extra: Prisma.QuoteWhereInput = {}) {
    const { organizationId, id: userId } = by;
    const { id } = quote;
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      const changed = await tx.quote.updateMany({
        where: { ...extra, organizationId, id, status: 'SENT', validUntil: { gte: now } },
        data: { status: 'ACCEPTED', decidedAt: now, acceptedByName: input.acceptedByName, decisionNote: input.note, decidedByUserId: userId },
      });
      if (!changed.count) throw new ConflictException('Only a quote that has been sent and is still valid can be accepted');
      await this.lines.audit(tx, 'quote.accept', 'Quote', id, { after: { version: quote.version, acceptedByName: input.acceptedByName, note: input.note, ...(by.ip && { ip: by.ip }) } }, by);
      await tx.quote.updateMany({
        where: { organizationId, workOrderId: quote.workOrderId, id: { not: id }, status: { in: ['DRAFT', 'SENT'] } },
        data: { status: 'REJECTED', decidedAt: now, decisionNote: `Sustituido por la versión ${quote.version}`, decidedByUserId: userId },
      });
      const approved = await tx.workOrder.updateMany({
        where: { organizationId, id: quote.workOrderId, status: 'PENDING_APPROVAL' },
        data: { status: 'APPROVED' },
      });
      if (approved.count) {
        await tx.workTask.updateMany({
          where: { organizationId, workOrderId: quote.workOrderId, billable: true, approvedAt: null },
          data: { approvedAt: now },
        });
        await tx.workOrderTransition.create({
          data: {
            organizationId,
            workOrderId: quote.workOrderId,
            fromStatus: 'PENDING_APPROVAL',
            toStatus: 'APPROVED',
            reason: `Presupuesto v${quote.version} aceptado por ${input.acceptedByName}`,
            actorUserId: userId,
            at: now,
          },
        });
      }
      const event = { organizationId, workOrderId: quote.workOrderId, actor: by.id ? this.user : null, who: input.acceptedByName };
      // What the front desk records, the front desk already knows; what the customer decides from their link, it does not.
      if (!by.id) await notifyStaff(tx, 'QUOTE_ACCEPTED', event, { permission: 'quotes.manage' });
      if (approved.count) await notifyStaff(tx, 'WORK_APPROVED', event, { assigned: true });
    });
  }

  async rejectQuote(id: string, input: RejectQuoteInput) {
    await this.reject(this.user, await this.findQuote(id), input, { status: { in: ['DRAFT', 'SENT'] } });
    return this.getQuote(id);
  }

  private async reject(by: Decider, { id, workOrderId }: { id: string; workOrderId: string }, input: RejectQuoteInput, extra: Prisma.QuoteWhereInput) {
    const { organizationId, id: userId } = by;
    await this.db.$transaction(async (tx) => {
      const changed = await tx.quote.updateMany({
        where: { ...extra, organizationId, id },
        data: { status: 'REJECTED', decidedAt: new Date(), decisionNote: input.note, decidedByUserId: userId },
      });
      if (!changed.count) throw new ConflictException('That quote has already been decided or has expired');
      await this.lines.audit(tx, 'quote.reject', 'Quote', id, { reason: input.note, ...(by.ip && { after: { ip: by.ip } }) }, by);
      if (!by.id) {
        const { customer } = await tx.workOrder.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id: workOrderId } }, select: { customer: { select: { name: true } } } });
        await notifyStaff(tx, 'QUOTE_REJECTED', { organizationId, workOrderId, actor: null, who: customer.name }, { permission: 'quotes.manage' });
      }
    });
  }

  // Customer link (without a session): nothing from here down uses `this.user`.

  async getPublicQuote(token: string): Promise<PublicQuoteDto> {
    const q = await this.findPublicQuote(token);
    const { organization: org, workOrder } = q;
    const status = quoteStatus(q);
    const superseded = workOrder.quotes.some((x) => x.version > q.version);
    return {
      workshop: { name: org.name, email: org.email, address: org.address, timezone: org.timezone, currency: org.currency, logo: org.logo?.updatedAt.getTime().toString() ?? null },
      locale: localeOf(workOrder.customer.locale),
      customerName: workOrder.customer.name,
      ...tagOf(workOrder.vehicle),
      vehicle: `${workOrder.vehicle.make} ${workOrder.vehicle.model}`,
      workOrderCode: workOrderCode(workOrder.number),
      version: q.version,
      status,
      superseded,
      canDecide: status === 'SENT' && !superseded && workOrder.status !== 'CANCELLED' && workOrder.status !== 'DELIVERED',
      validUntil: q.validUntil?.toISOString() ?? null,
      decidedAt: q.decidedAt?.toISOString() ?? null,
      acceptedByName: q.acceptedByName,
      inspection: workOrder.inspection?.finishedAt
        ? {
            finishedAt: workOrder.inspection.finishedAt.toISOString(),
            // What was left unchecked is not shown.
            items: workOrder.inspection.items.filter((i) => i.result).map(toInspectionItem),
          }
        : null,
      lines: q.lines.map((l) => {
        const { description, quantity, unitPrice, discountPct, taxRate, net } = toLineDto(l);
        return { description, quantity, unitPrice, discountPct, taxRate, net };
      }),
      ...documentTotals(q.lines.map(lineMoney)),
    };
  }

  async publicLogo(token: string) {
    const quote = await this.db.quote.findUnique({ where: { publicToken: token, ...openLink() }, select: { organization: { select: { logo: true } } } });
    if (!quote?.organization.logo) throw new NotFoundException('The workshop has no logo');
    return quote.organization.logo;
  }

  /** Photo of the inspection sheet, and only of it: the work order's other photos are internal. */
  async publicPhoto(token: string, id: string) {
    const photo = await this.db.attachment.findFirst({
      where: {
        id,
        inspectionItem: { result: { not: null }, inspection: { finishedAt: { not: null } } },
        workOrder: { quotes: { some: { publicToken: token, ...openLink() } } },
      },
      select: { data: true, mimeType: true },
    });
    if (!photo) throw new NotFoundException('Photo not found');
    return photo;
  }

  async acceptPublicQuote(token: string, { name }: PublicAcceptQuoteInput, ip: string) {
    const q = await this.findPublicQuote(token);
    const by = { organizationId: q.organizationId, id: null, ip };
    await this.accept(by, q, { acceptedByName: name, note: 'Aceptado por el cliente desde su enlace' }, decidableByCustomer(q.version));
    return this.getPublicQuote(token);
  }

  async rejectPublicQuote(token: string, { note }: PublicRejectQuoteInput, ip: string) {
    const q = await this.findPublicQuote(token);
    const by = { organizationId: q.organizationId, id: null, ip };
    await this.reject(by, q, { note: note ? `Rechazado por el cliente desde su enlace: ${note}` : 'Rechazado por el cliente desde su enlace' }, {
      ...decidableByCustomer(q.version),
      status: 'SENT',
      validUntil: { gte: new Date() },
    });
    return this.getPublicQuote(token);
  }

  private async findPublicQuote(token: string) {
    const quote = await this.db.quote.findUnique({
      where: { publicToken: token, ...openLink() },
      include: {
        lines: { orderBy: { position: 'asc' } },
        organization: { select: { name: true, email: true, address: true, timezone: true, currency: true, logo: { select: { updatedAt: true } } } },
        workOrder: {
          select: {
            number: true,
            status: true,
            customer: { select: { name: true, locale: true } },
            vehicle: { select: { plate: true, vin: true, make: true, model: true } },
            quotes: { where: { status: { not: 'DRAFT' } }, select: { version: true } },
            inspection: { select: { finishedAt: true, items: inspectionItemsInclude } },
          },
        },
      },
    });
    if (!quote) throw new NotFoundException('Quote not found');
    return quote;
  }

  private async findQuote(id: string) {
    const quote = await this.db.quote.findFirst({ where: { organizationId: this.user.organizationId, id } });
    if (!quote) throw new NotFoundException('Quote not found');
    return quote;
  }

  private async draftQuote(id: string) {
    const quote = await this.findQuote(id);
    if (quote.status !== 'DRAFT') throw new ConflictException('Only a draft quote can be edited: create a new version');
    return quote;
  }
}

/**
 * The customer's link stops opening 90 days after the quote expires or is answered: it carries their name, their vehicle and
 * their prices, and links stay in emails and phones that change hands. The workshop still sees it on its page.
 */
const LINK_DAYS = 90;
function openLink() {
  const since = new Date(Date.now() - LINK_DAYS * 86_400_000);
  return { OR: [{ validUntil: { gte: since } }, { decidedAt: { gte: since } }] } satisfies Prisma.QuoteWhereInput;
}

export function quoteStatus(q: { status: QuoteDto['status']; validUntil: Date | null }): QuoteDto['status'] {
  return q.status === 'SENT' && q.validUntil && q.validUntil < new Date() ? 'EXPIRED' : q.status;
}
