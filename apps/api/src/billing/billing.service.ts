import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  dateInZone,
  documentTotals,
  fleetContractCode,
  invoiceCode,
  lineNet,
  workOrderCode,
  interventionCode,
  type AddInvoicePartInput,
  type BillInterventionInput,
  type CreateInvoiceInput,
  type CreateLineInput,
  type CreatePaymentInput,
  type BillingChainDto,
  type InvoiceDto,
  type InvoiceQuery,
  type InvoiceSummaryDto,
  type IssueInvoiceInput,
  type LineStockInput,
  type NoChargeInput,
  type Page,
  type CustomerAccountDto,
  type InvoicePaymentStatus,
  type RectifyInvoiceInput,
  type UninvoicedJobDto,
  type UninvoicedQuery,
  type WorkOrderBillingDto,
  tagOf,
  vehicleTag,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService, toDeliveryDto } from '../notifications/notifications.service.js';
import { fromDate } from '../database/dates.js';
import { inAmount, inRange, orderOf, type SortMap } from '../database/list-query.js';
import { workOrderSearch } from '../work-orders/work-order.scope.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { DocumentLinesService, copyLine, isStockLine, laborLine, lineMoney, partLine, toLineDto, type LineData } from './document-lines.service.js';
import { quoteStatus } from './quotes.service.js';
import { renderInvoicePdf, type Party } from './invoice-pdf.js';
import { renderFacturae } from './facturae.js';
import { altaHash, generatedAt, invoiceType, issueDate, QR_BASE_TEST, qrUrl } from './verifactu.js';


const summaryInclude = {
  workOrder: { select: { number: true } },
  customer: { select: { name: true, email: true, taxId: true } },
  fleetContract: { select: { number: true } },
  intervention: { select: { number: true } },
  payments: { select: { amount: true } },
  rectifications: { select: { id: true, status: true, total: true } },
} as const satisfies Prisma.InvoiceInclude;

/** What is left to collect on invoice `i`: its total, minus what its issued credit note cancels, minus what has been collected. */
const DUE = Prisma.sql`(i.total
  + coalesce((SELECT sum(r.total) FROM "Invoice" r WHERE r."organizationId" = i."organizationId" AND r."rectifiesId" = i.id AND r.status = 'ISSUED'), 0)
  - coalesce((SELECT sum(p.amount) FROM "Payment" p WHERE p."organizationId" = i."organizationId" AND p."invoiceId" = i.id), 0))`;

const invoiceInclude = {
  ...summaryInclude,
  lines: { orderBy: { position: 'asc' } },
  payments: { include: { createdBy: { select: { name: true } } }, orderBy: [{ paidAt: 'asc' }, { id: 'asc' }] },
  messageDeliveries: { orderBy: { createdAt: 'desc' } },
  rectifies: { select: { series: true, number: true } },
  billingRecord: true,
} as const satisfies Prisma.InvoiceInclude;

/** Sortable columns of the invoice list (`orden` in the URL). */
const INVOICE_SORTS: SortMap<Prisma.InvoiceOrderByWithRelationInput> = {
  code: (dir) => [{ series: dir }, { number: { sort: dir, nulls: 'last' } }],
  date: (dir) => [{ issuedAt: { sort: dir, nulls: 'last' } }, { createdAt: dir }],
  customer: (dir) => [{ customer: { name: dir } }, { id: 'asc' }],
  total: (dir) => [{ total: dir }, { id: 'asc' }],
};

const UNINVOICED_SORTS: SortMap<Prisma.WorkOrderOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  customer: (dir) => [{ customer: { name: dir } }, { number: 'asc' }],
};

/** Billable: statuses in which the work order is already finished. */
const INVOICEABLE = ['COMPLETED', 'DELIVERED'] as const;

/**
 * Invoices and payments (quotes are in quotes.service.ts). Totals are computed with documentTotals (shared, exact integers) and stored in the
 * header to list without recomputing. See docs/adr/0006.
 */
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
    private readonly lines: DocumentLinesService,
    private readonly inventory: InventoryService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  async workOrderBilling(workOrderId: string): Promise<WorkOrderBillingDto> {
    const { organizationId } = this.user;
    const { noChargeReason } = await this.lines.findWorkOrder(workOrderId);
    const [quotes, invoices] = await Promise.all([
      this.db.quote.findMany({ where: { organizationId, workOrderId }, orderBy: { version: 'desc' } }),
      this.db.invoice.findMany({ where: { organizationId, workOrderId }, include: summaryInclude, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      quotes: quotes.map((q) => ({ id: q.id, version: q.version, status: quoteStatus(q), total: q.total.toFixed(2), createdAt: q.createdAt.toISOString() })),
      invoices: invoices.map((i) => this.toSummary(i)),
      noChargeReason,
    };
  }

  /** Finished jobs that have no invoice yet (nor a draft), from oldest to newest. */
  async uninvoiced(query: UninvoicedQuery): Promise<Page<UninvoicedJobDto>> {
    const { organizationId } = this.user;
    const { page, pageSize, q, noCharge } = query;
    const where: Prisma.WorkOrderWhereInput = {
      organizationId,
      status: { in: [...INVOICEABLE] },
      invoices: { none: { rectifiesId: null } },
      noChargeReason: noCharge ? { not: null } : null,
      ...(inRange(query) && { openedAt: inRange(query) }),
      ...workOrderSearch(q),
    };
    const [rows, total] = await Promise.all([
      this.db.workOrder.findMany({
        where,
        include: {
          vehicle: true,
          customer: { select: { name: true } },
          quotes: { where: { status: 'ACCEPTED' }, orderBy: { version: 'desc' }, take: 1, select: { total: true } },
          transitions: { where: { toStatus: 'COMPLETED' }, orderBy: { at: 'desc' }, take: 1, select: { at: true } },
        },
        orderBy: orderOf(UNINVOICED_SORTS, query, [{ openedAt: 'asc' }, { number: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.workOrder.count({ where }),
    ]);
    const items: UninvoicedJobDto[] = [];
    for (const w of rows) {
      // ponytail: one query per work order without an accepted quote, at most those on one page; in SQL if it becomes noticeable.
      const amount = w.quotes[0]?.total.toFixed(2) ?? documentTotals((await this.lines.linesFromWorkOrder(w.id)).map((l) => ({ net: String(l.net), taxRate: String(l.taxRate) }))).total;
      items.push({
        id: w.id,
        code: workOrderCode(w.number),
        customerId: w.customerId,
        customerName: w.customer.name,
        ...tagOf(w.vehicle),
        vehicleLabel: `${w.vehicle.make} ${w.vehicle.model}`,
        finishedAt: (w.transitions[0]?.at ?? w.closedAt)?.toISOString() ?? null,
        delivered: w.status === 'DELIVERED',
        total: amount,
        noChargeReason: w.noChargeReason,
      });
    }
    return { items, total, page, pageSize };
  }

  /** Marks a finished work order as not charged (with its reason) or, with null, returns it to those pending invoicing. */
  async setNoCharge(id: string, input: NoChargeInput | null): Promise<void> {
    const { organizationId } = this.user;
    await this.lines.findWorkOrder(id);
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.workOrder.updateMany({
        where: { organizationId, id, status: { in: [...INVOICEABLE] }, invoices: { none: { rectifiesId: null } } },
        data: { noChargeReason: input?.reason ?? null },
      });
      if (!count) throw new ConflictException('Only a finished work order without an invoice can be marked');
      await this.lines.audit(tx, input ? 'workOrder.noCharge' : 'workOrder.charge', 'WorkOrder', id, input ? { reason: input.reason } : {});
    });
  }

  /** `open`: issued ones with something left to collect (`DUE`). */
  private async invoiceWhere(query: InvoiceQuery): Promise<Prisma.InvoiceWhereInput> {
    const { q, status, open, fleetContractId, customerId } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const unpaid =
      open === undefined
        ? []
        : await this.db.$queryRaw<{ id: string }[]>`
            SELECT i.id FROM "Invoice" i
            WHERE i."organizationId" = ${this.user.organizationId}::uuid AND i.status = 'ISSUED' AND i.total > 0 AND ${DUE} > 0`;
    // ponytail: PostgreSQL allows 32,767 ids per query; with more unpaid invoices at once, store the amount collected on the invoice.
    const ids = unpaid.map((i) => i.id);
    return {
      organizationId: this.user.organizationId,
      ...(status && { status }),
      ...(fleetContractId && { fleetContractId }),
      ...(customerId && { customerId }),
      ...(contains && { OR: [{ customer: { name: contains } }, { series: contains }] }),
      ...(inRange(query) && { issuedAt: inRange(query) }),
      ...(inAmount(query) && { total: inAmount(query) }),
      ...(open !== undefined && { id: open ? { in: ids } : { notIn: ids } }),
    };
  }

  /** What is left to collect on all the invoices of a query, not just its page. */
  async outstanding(query: InvoiceQuery): Promise<string> {
    const rows = await this.db.invoice.findMany({ where: await this.invoiceWhere(query), include: summaryInclude });
    return rows.reduce((sum, i) => sum.plus(this.toSummary(i).balance), new Prisma.Decimal(0)).toFixed(2);
  }

  /** What a customer owes, for their record. */
  async customerAccount(customerId: string): Promise<CustomerAccountDto> {
    const { organizationId } = this.user;
    if (!(await this.db.customer.count({ where: { organizationId, id: customerId } }))) throw new NotFoundException('Customer not found');
    const [account] = await this.db.$queryRaw<CustomerAccountDto[]>`
      SELECT round(coalesce(sum(d.due), 0), 2)::text AS pending, count(*)::int AS "pendingCount",
        round(coalesce(sum(d.due) FILTER (WHERE d.late), 0), 2)::text AS overdue, (count(*) FILTER (WHERE d.late))::int AS "overdueCount"
      FROM (SELECT ${DUE} AS due, i."dueDate" < (now() AT TIME ZONE 'UTC') AS late
        FROM "Invoice" i WHERE i."organizationId" = ${organizationId}::uuid AND i."customerId" = ${customerId}::uuid AND i.status = 'ISSUED' AND i.total > 0) d
      WHERE d.due > 0`;
    return account;
  }

  async listInvoices(query: InvoiceQuery): Promise<Page<InvoiceSummaryDto>> {
    const { page, pageSize } = query;
    const where = await this.invoiceWhere(query);
    const [items, total] = await this.db.$transaction([
      this.db.invoice.findMany({
        where,
        include: summaryInclude,
        orderBy: orderOf(INVOICE_SORTS, query, [{ issuedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.invoice.count({ where }),
    ]);
    return { items: items.map((i) => this.toSummary(i)), total, page, pageSize };
  }

  async getInvoice(id: string): Promise<InvoiceDto> {
    const i = await this.db.invoice.findFirst({ where: { organizationId: this.user.organizationId, id }, include: invoiceInclude });
    if (!i) throw new NotFoundException('Invoice not found');
    return {
      ...this.toSummary(i),
      ...documentTotals(i.lines.map(lineMoney)),
      rectifiesCode: i.rectifies ? invoiceCode(i.rectifies.series, i.rectifies.number) : null,
      rectificationReason: i.rectificationReason,
      rectifiedById: i.rectifications[0]?.id ?? null,
      customerEmail: i.customer.email,
      lines: i.lines.map(toLineDto),
      payments: i.payments.map((p) => ({
        id: p.id,
        amount: p.amount.toFixed(2),
        method: p.method,
        paidAt: p.paidAt.toISOString(),
        note: p.note,
        createdByName: p.createdBy.name,
      })),
      emails: i.messageDeliveries.map((d) => toDeliveryDto(d)),
      verifactu: i.billingRecord && {
        sequence: i.billingRecord.sequence,
        invoiceType: i.billingRecord.invoiceType,
        hash: i.billingRecord.hash,
        previousHash: i.billingRecord.previousHash,
        generatedAt: i.billingRecord.generatedAt,
        qrUrl: i.billingRecord.qrUrl,
        submitted: !!i.billingRecord.submittedAt,
      },
    };
  }

  /** Recomputes all of the workshop's fingerprints in order and checks that each record chains with the previous one. */
  async verifyChain(): Promise<BillingChainDto> {
    const records = await this.db.billingRecord.findMany({
      where: { organizationId: this.user.organizationId },
      orderBy: { sequence: 'asc' },
    });
    let previous: string | null = null;
    for (const r of records) {
      const expected = altaHash({
        IDEmisorFactura: r.issuerTaxId,
        NumSerieFactura: r.invoiceNumber,
        FechaExpedicionFactura: r.issueDate,
        TipoFactura: r.invoiceType,
        CuotaTotal: r.taxTotal,
        ImporteTotal: r.total,
        Huella: r.previousHash ?? '',
        FechaHoraHusoGenRegistro: r.generatedAt,
      });
      if (r.previousHash !== previous || r.hash !== expected) {
        return { records: records.length, lastHash: records.at(-1)!.hash, brokenAt: { sequence: r.sequence, invoiceNumber: r.invoiceNumber } };
      }
      previous = r.hash;
    }
    return { records: records.length, lastHash: previous, brokenAt: null };
  }

  /** Draft from the last accepted version of the quote or, if there is none, from the work order. */
  async createInvoice(workOrderId: string) {
    const { organizationId, id: userId } = this.user;
    const workOrder = await this.lines.findWorkOrder(workOrderId);
    if (!(INVOICEABLE as readonly string[]).includes(workOrder.status)) {
      throw new ConflictException('Only a completed or delivered work order can be invoiced');
    }
    const accepted = await this.db.quote.findFirst({
      where: { organizationId, workOrderId, status: 'ACCEPTED' },
      include: { lines: { orderBy: { position: 'asc' } } },
      orderBy: { version: 'desc' },
    });
    const lines = accepted ? accepted.lines.map(copyLine) : await this.lines.linesFromWorkOrder(workOrderId);
    const id = await this.db.$transaction(async (tx) => {
      // Partial unique index: one ordinary invoice per work order (409 if it already exists).
      const invoice = await tx.invoice.create({
        data: { organizationId, workOrderId, customerId: workOrder.customerId, series: 'F', createdByUserId: userId },
      });
      await this.lines.replaceLines(tx, { invoiceId: invoice.id }, lines);
      if (workOrder.noChargeReason) await tx.workOrder.update({ where: { organizationId_id: { organizationId, id: workOrderId } }, data: { noChargeReason: null } });
      return invoice.id;
    });
    return this.getInvoice(id);
  }

  /** Manual invoice, without a work order (counter sale, one-off service): empty draft for that customer. */
  async createManualInvoice({ customerId }: CreateInvoiceInput) {
    const { organizationId, id: userId } = this.user;
    const customer = await this.db.customer.findUnique({ where: { organizationId_id: { organizationId, id: customerId } }, select: { id: true } });
    if (!customer) throw new NotFoundException('Customer not found');
    const { id } = await this.db.invoice.create({ data: { organizationId, customerId, series: 'F', createdByUserId: userId } });
    return this.getInvoice(id);
  }

  /** Charging the customer for a closed fleet job: draft with the labour and parts of the job sheet. */
  async createInterventionInvoice(interventionId: string, { customerId }: BillInterventionInput) {
    const { organizationId, id: createdByUserId } = this.user;
    const [org, intervention, customer] = await Promise.all([
      this.db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
      this.db.machineIntervention.findUnique({
        where: { organizationId_id: { organizationId, id: interventionId } },
        include: { machine: true, parts: { include: { product: true }, orderBy: { product: { sku: 'asc' } } } },
      }),
      this.db.customer.count({ where: { organizationId, id: customerId } }),
    ]);
    if (!intervention) throw new NotFoundException('Job not found');
    if (!customer) throw new NotFoundException('Customer not found');
    if (intervention.status !== 'DONE') throw new ConflictException('Close the job first: what has been done is what gets invoiced');
    const { machine, minutes, parts } = intervention;
    const lines: LineData[] = [
      ...(minutes ? [laborLine(org, { description: `Mano de obra · ${machine.code} ${machine.make} ${machine.model}: ${intervention.fault}`.slice(0, 300), estimatedMinutes: minutes })] : []),
      // Without a product: they already left the warehouse when the job was closed and must not be deducted again on issue.
      ...parts.map((p) => ({ ...partLine(org, p.product, p.quantity), productId: null })),
    ];
    const id = await this.db.$transaction(async (tx) => {
      // Partial unique index: one ordinary invoice per intervention (409 if it already exists).
      const invoice = await tx.invoice.create({ data: { organizationId, customerId, interventionId, series: 'F', createdByUserId } });
      await this.lines.replaceLines(tx, { invoiceId: invoice.id }, lines);
      return invoice.id;
    });
    return this.getInvoice(id);
  }

  /** An ordinary invoice adds and a credit note subtracts: a refund is only made by correcting. */
  private async draftForLine(id: string, input: CreateLineInput) {
    const draft = await this.draftInvoice(id);
    if (input.quantity.startsWith('-') !== Boolean(draft.rectifiesId)) {
      throw new UnprocessableEntityException(
        draft.rectifiesId ? 'Quantities are negative in a corrective invoice' : 'The quantity must be positive',
      );
    }
  }

  async updateInvoiceLine(id: string, lineId: string, input: CreateLineInput) {
    await this.draftForLine(id, input);
    await this.db.$transaction(async (tx) => this.lines.updateLine(tx, { invoiceId: id }, lineId, input));
    return this.getInvoice(id);
  }

  async addInvoiceLine(id: string, input: CreateLineInput) {
    await this.draftForLine(id, input);
    await this.db.$transaction(async (tx) => this.lines.addLine(tx, { invoiceId: id }, input));
    return this.getInvoice(id);
  }

  /** Warehouse part: only without a work order, because those of a work order are added and deducted in the order itself. */
  async addInvoicePart(id: string, { productId, quantity, discountPct }: AddInvoicePartInput) {
    const { organizationId } = this.user;
    const draft = await this.draftInvoice(id);
    if (draft.workOrderId) throw new ConflictException('Parts of a work order are added in the work order');
    if (draft.rectifiesId) throw new ConflictException('A corrective invoice only corrects the lines of its own invoice');
    const product = await this.db.product.findUnique({ where: { organizationId_id: { organizationId, id: productId } } });
    if (!product) throw new NotFoundException('Product not found');
    if (!product.active) throw new ConflictException('The product is no longer active');
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const line = partLine(org, product, new Prisma.Decimal(quantity));
    const net = lineNet(quantity, product.sellPrice.toString(), discountPct);
    await this.db.$transaction((tx) => this.lines.appendLines(tx, { invoiceId: id }, [{ ...line, discountPct, net }]));
    return this.getInvoice(id);
  }

  /** In a credit note draft: whether or not that line's part returns to the warehouse. */
  async setLineStock(id: string, lineId: string, { returnsToStock }: LineStockInput) {
    const draft = await this.draftInvoice(id);
    if (!draft.rectifiesId || draft.workOrderId) throw new ConflictException('It can only be chosen in the corrective invoice of an invoice without a work order');
    const updated = await this.db.documentLine.updateMany({
      where: { organizationId: this.user.organizationId, invoiceId: id, id: lineId, kind: 'PART', productId: { not: null } },
      data: { returnsToStock },
    });
    if (!updated.count) throw new NotFoundException('Line not found');
    return this.getInvoice(id);
  }

  async deleteInvoiceLine(id: string, lineId: string) {
    await this.draftInvoice(id);
    await this.db.$transaction(async (tx) => this.lines.deleteLine(tx, { invoiceId: id }, lineId));
    return this.getInvoice(id);
  }

  async deleteDraft(id: string) {
    await this.draftInvoice(id);
    await this.db.$transaction(async (tx) => {
      const deleted = await tx.invoice.deleteMany({ where: { organizationId: this.user.organizationId, id, status: 'DRAFT' } });
      if (!deleted.count) throw new ConflictException('The invoice is no longer a draft');
      await this.lines.audit(tx, 'invoice.deleteDraft', 'Invoice', id);
    });
  }

  /**
   * Issue: consecutive number per series and year (atomic UPDATE of the counter, which locks the series until the commit),
   * copies of issuer and customer, stored PDF and, if requested, an email in the outbox. All or nothing.
   */
  async issue(id: string, input: IssueInvoiceInput) {
    const { organizationId, id: userId } = this.user;
    const draft = await this.draftInvoice(id);
    const [org, customer, workOrder, lines, rectifies, contract, intervention] = await Promise.all([
      this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, include: { logo: true } }),
      this.db.customer.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id: draft.customerId } } }),
      draft.workOrderId
        ? this.db.workOrder.findUniqueOrThrow({
            where: { organizationId_id: { organizationId, id: draft.workOrderId } },
            select: { number: true, status: true, vehicle: { select: { plate: true, vin: true, make: true, model: true } } },
          })
        : null,
      this.db.documentLine.findMany({ where: { organizationId, invoiceId: id }, orderBy: { position: 'asc' } }),
      draft.rectifiesId ? this.db.invoice.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id: draft.rectifiesId } } }) : null,
      draft.fleetContractId
        ? this.db.fleetContract.findUniqueOrThrow({
            where: { organizationId_id: { organizationId, id: draft.fleetContractId } },
            select: { number: true, machine: { select: { code: true, make: true, model: true } } },
          })
        : null,
      draft.interventionId
        ? this.db.machineIntervention.findUniqueOrThrow({
            where: { organizationId_id: { organizationId, id: draft.interventionId } },
            select: { number: true, machine: { select: { code: true, make: true, model: true } } },
          })
        : null,
    ]);
    if (!lines.length) throw new ConflictException('The invoice has no lines');
    // The credit note of a cancelled work order can be issued; an ordinary invoice, only with the work order finished.
    if (workOrder && !draft.rectifiesId && !(INVOICEABLE as readonly string[]).includes(workOrder.status)) {
      throw new ConflictException('Only a completed or delivered work order can be invoiced');
    }
    if (input.sendEmail && !customer.email) throw new ConflictException('The customer has no email');
    if (!org.taxId) throw new ConflictException('The workshop\'s tax ID is missing: without it the VeriFactu record cannot be created');

    const issuedAt = new Date();
    const dueDate = new Date(issuedAt.getTime() + org.paymentTermsDays * 86_400_000);
    const series = `${draft.series}${dateInZone(issuedAt, org.timezone).slice(0, 4)}`;
    const issuer: Party = { name: org.name, legalName: org.legalName, taxId: org.taxId, address: org.address, email: org.email };
    const recipient: Party = { name: customer.name, taxId: customer.taxId, address: customer.billingAddress, email: customer.email };
    const totals = documentTotals(lines.map(lineMoney));

    await this.db.$transaction(async (tx) => {
      // Locks the invoice and checks that the lines read are the ones there are: a line added, changed or deleted at the same time
      // would make the total and the PDF differ from what was issued.
      await tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const current = await tx.documentLine.findMany({ where: { organizationId, invoiceId: id }, orderBy: { position: 'asc' } });
      if (JSON.stringify(current.map(toLineDto)) !== JSON.stringify(lines.map(toLineDto))) {
        throw new ConflictException('The invoice has changed in the meantime; issue it again');
      }
      // Without a work order, the invoice is what moves the stock; with one, the order already did so when fitting each part.
      if (!draft.workOrderId) {
        const parts = lines.filter(isStockLine);
        if (draft.rectifiesId) await this.inventory.invoiceReturn(tx, id, draft.rectifiesId, parts.filter((l) => l.returnsToStock));
        else await this.inventory.invoiceSale(tx, id, parts);
      }
      const [{ lastNumber }] = await tx.$queryRaw<{ lastNumber: number }[]>`
        INSERT INTO "InvoiceSeries" ("id", "organizationId", "code", "lastNumber")
        VALUES (gen_random_uuid(), ${organizationId}::uuid, ${series}, 1)
        ON CONFLICT ("organizationId", "code") DO UPDATE SET "lastNumber" = "InvoiceSeries"."lastNumber" + 1
        RETURNING "lastNumber"`;
      const code = invoiceCode(series, lastNumber);
      const fecha = issueDate(issuedAt, org.timezone);
      const qr = qrUrl(process.env.VERIFACTU_QR_BASE ?? QR_BASE_TEST, org.taxId!, code, fecha, totals.total);
      const pdf = await renderInvoicePdf({
        qrUrl: qr,
        logo: org.logo?.data,
        code,
        issuedAt,
        dueDate,
        timeZone: org.timezone,
        issuer,
        recipient,
        reference: workOrder
          ? `${workOrderCode(workOrder.number)} · ${vehicleTag(workOrder.vehicle)} ${workOrder.vehicle.make} ${workOrder.vehicle.model}`
          : contract
            ? `${fleetContractCode(contract.number)} · ${contract.machine.code} ${contract.machine.make} ${contract.machine.model}`
            : intervention
              ? `${interventionCode(intervention.number)} · ${intervention.machine.code} ${intervention.machine.make} ${intervention.machine.model}`
              : '',
        rectifies: rectifies ? { code: invoiceCode(rectifies.series, rectifies.number), reason: draft.rectificationReason ?? '' } : null,
        lines: lines.map((l) => ({ ...toLineDto(l) })),
      });
      // If another request issued it while we waited for the series, this changes nothing and everything is rolled back (no gaps).
      const changed = await tx.invoice.updateMany({
        where: { organizationId, id, status: 'DRAFT' },
        data: {
          status: 'ISSUED',
          series,
          number: lastNumber,
          issuedAt,
          dueDate,
          issuer: { ...issuer },
          recipient: { ...recipient },
          pdf: new Uint8Array(pdf),
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          issuedByUserId: userId,
        },
      });
      if (!changed.count) throw new ConflictException('The invoice has already been issued');
      // Chained VeriFactu record: the workshop lock orders simultaneous issues; the unique indexes
      // (sequence and previous fingerprint) also prevent two records after the same one.
      await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const last = await tx.billingRecord.findFirst({ where: { organizationId }, orderBy: { sequence: 'desc' }, select: { sequence: true, hash: true } });
      const fields = {
        IDEmisorFactura: org.taxId!,
        NumSerieFactura: code,
        FechaExpedicionFactura: fecha,
        TipoFactura: invoiceType(!!draft.rectifiesId, customer.taxId),
        CuotaTotal: totals.taxTotal,
        ImporteTotal: totals.total,
        Huella: last?.hash ?? '',
        FechaHoraHusoGenRegistro: generatedAt(issuedAt, org.timezone),
      };
      await tx.billingRecord.create({
        data: {
          organizationId,
          invoiceId: id,
          sequence: (last?.sequence ?? 0) + 1,
          issuerTaxId: fields.IDEmisorFactura,
          invoiceNumber: code,
          issueDate: fecha,
          invoiceType: fields.TipoFactura,
          taxTotal: fields.CuotaTotal,
          total: fields.ImporteTotal,
          previousHash: last?.hash ?? null,
          hash: altaHash(fields),
          generatedAt: fields.FechaHoraHusoGenRegistro,
          qrUrl: qr,
        },
      });
      await this.lines.audit(tx, 'invoice.issue', 'Invoice', id, { after: { code, total: totals.total, sendEmail: input.sendEmail } });
      // Notification with the PDF (outbox): the worker checks rules, consents and destination when sending.
      if (input.sendEmail) await this.notifications.enqueue(tx, organizationId, 'INVOICE_ISSUED', id);
    });
    return this.getInvoice(id);
  }

  async pdf(id: string) {
    const invoice = await this.db.invoice.findFirst({
      where: { organizationId: this.user.organizationId, id },
      select: { status: true, pdf: true, series: true, number: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (!invoice.pdf) throw new ConflictException('A draft has no PDF: issue it first');
    return { bytes: invoice.pdf, filename: `${invoiceCode(invoice.series, invoice.number)}.pdf` };
  }

  /** Facturae 3.2.2 electronic invoice (unsigned) of an issued invoice, with its data frozen on issue. */
  async facturae(id: string) {
    const { organizationId } = this.user;
    const i = await this.db.invoice.findFirst({
      where: { organizationId, id },
      include: { lines: { orderBy: { position: 'asc' } }, rectifies: { select: { series: true, number: true, issuedAt: true } }, organization: { select: { timezone: true } } },
    });
    if (!i) throw new NotFoundException('Invoice not found');
    if (i.status !== 'ISSUED' || !i.issuedAt || !i.number) throw new ConflictException('A draft has no electronic invoice: issue it first');
    const tz = i.organization.timezone;
    const xml = renderFacturae({
      series: i.series,
      number: String(i.number),
      issueDate: dateInZone(i.issuedAt, tz),
      issuer: i.issuer as unknown as Party,
      recipient: i.recipient as unknown as Party,
      rectifies:
        i.rectifies && i.rectifies.issuedAt
          ? { series: i.rectifies.series, number: String(i.rectifies.number), issueDate: dateInZone(i.rectifies.issuedAt, tz), reason: i.rectificationReason ?? '' }
          : null,
      lines: i.lines.map(toLineDto),
    });
    return { xml, filename: `${invoiceCode(i.series, i.number)}.xml` };
  }

  /** Credit note: R series draft with the lines in negative; it is reviewed and issued like any invoice. */
  async rectify(id: string, input: RectifyInvoiceInput) {
    const { organizationId, id: userId } = this.user;
    const original = await this.db.invoice.findFirst({ where: { organizationId, id }, include: { lines: { orderBy: { position: 'asc' } } } });
    if (!original) throw new NotFoundException('Invoice not found');
    if (original.status !== 'ISSUED') throw new ConflictException('Only an issued invoice can be corrected');
    if (original.rectifiesId) throw new ConflictException('A corrective invoice cannot be corrected: issue another invoice');
    const newId = await this.db.$transaction(async (tx) => {
      // Partial unique index: one credit note per invoice (409 if it already exists).
      const invoice = await tx.invoice.create({
        data: {
          organizationId,
          workOrderId: original.workOrderId,
          fleetContractId: original.fleetContractId,
          interventionId: original.interventionId,
          periodStart: original.periodStart,
          periodEnd: original.periodEnd,
          customerId: original.customerId,
          series: 'R',
          rectifiesId: original.id,
          rectificationReason: input.reason,
          createdByUserId: userId,
        },
      });
      await this.lines.replaceLines(
        tx,
        { invoiceId: invoice.id },
        original.lines.map((l) => ({
          ...copyLine(l),
          quantity: l.quantity.neg(),
          net: l.net.neg(),
          returnsToStock: input.returnsToStock && !original.workOrderId && isStockLine(l),
        })),
      );
      await this.lines.audit(tx, 'invoice.rectify', 'Invoice', original.id, { reason: input.reason, after: { rectificationId: invoice.id } });
      return invoice.id;
    });
    return this.getInvoice(newId);
  }

  /** Partial payments: the invoice row is locked so that two simultaneous payments do not exceed the total. */
  async addPayment(id: string, input: CreatePaymentInput) {
    const { organizationId, id: userId } = this.user;
    const replay = () => this.db.payment.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } } });
    if (await replay()) return this.getInvoice(id);
    try {
      await this.db.$transaction(async (tx) => {
        // First the lock and then what is left: in a single query, the amount collected would be read before waiting for the other payment.
        const [invoice] = await tx.$queryRaw<{ status: string }[]>`
          SELECT "status"::text FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid FOR UPDATE`;
        if (!invoice) throw new NotFoundException('Invoice not found');
        if (invoice.status !== 'ISSUED') throw new ConflictException('Only issued invoices can be paid');
        const [{ due }] = await tx.$queryRaw<{ due: string }[]>`
          SELECT greatest(${DUE}, 0)::text AS due FROM "Invoice" i WHERE i."organizationId" = ${organizationId}::uuid AND i.id = ${id}::uuid`;
        const balance = new Prisma.Decimal(due);
        if (balance.lt(input.amount)) throw new ConflictException(`The payment exceeds the outstanding balance (${balance.toFixed(2)} €)`);
        await tx.payment.create({
          data: {
            organizationId,
            invoiceId: id,
            amount: input.amount,
            method: input.method,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
            note: input.note ?? null,
            idempotencyKey: input.idempotencyKey,
            createdByUserId: userId,
          },
        });
        await this.lines.audit(tx, 'payment.create', 'Invoice', id, { after: { amount: input.amount, method: input.method } });
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && (await replay()))) throw error;
    }
    return this.getInvoice(id);
  }

  private async draftInvoice(id: string) {
    const invoice = await this.db.invoice.findFirst({ where: { organizationId: this.user.organizationId, id } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status !== 'DRAFT') throw new ConflictException('An issued invoice cannot be edited: correct it with another one');
    return invoice;
  }

  private toSummary(i: Prisma.InvoiceGetPayload<{ include: typeof summaryInclude }>): InvoiceSummaryDto {
    const paid = i.payments.reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));
    // What the issued credit note cancels is no longer owed; anything overpaid is refunded separately, it is not a negative balance.
    const rectified = i.rectifications.reduce((sum, r) => (r.status === 'ISSUED' ? sum.plus(r.total) : sum), new Prisma.Decimal(0));
    const balance = rectified.isZero() ? i.total.minus(paid) : Prisma.Decimal.max(0, i.total.plus(rectified).minus(paid));
    let paymentStatus: InvoicePaymentStatus | null = null;
    if (i.status === 'ISSUED') paymentStatus = balance.gt(0) ? (paid.gt(0) ? 'PARTIAL' : 'PENDING') : paid.lt(i.total) ? 'RECTIFIED' : 'PAID';
    return {
      id: i.id,
      code: invoiceCode(i.series, i.number),
      status: i.status,
      series: i.series,
      issuedAt: i.issuedAt?.toISOString() ?? null,
      dueDate: i.dueDate?.toISOString() ?? null,
      workOrderId: i.workOrderId,
      workOrderCode: i.workOrder && workOrderCode(i.workOrder.number),
      installment:
        i.fleetContractId && i.fleetContract && i.periodStart && i.periodEnd
          ? { contractId: i.fleetContractId, contractCode: fleetContractCode(i.fleetContract.number), start: fromDate(i.periodStart), end: fromDate(i.periodEnd) }
          : null,
      intervention: i.interventionId && i.intervention ? { id: i.interventionId, code: interventionCode(i.intervention.number) } : null,
      customerName: i.customer.name,
      // Issued: the tax ID it was issued with, even if the record has changed.
      customerTaxId: (i.recipient as unknown as Party | null)?.taxId ?? i.customer.taxId,
      subtotal: i.subtotal.toFixed(2),
      taxTotal: i.taxTotal.toFixed(2),
      total: i.total.toFixed(2),
      paid: paid.toFixed(2),
      balance: balance.toFixed(2),
      paymentStatus,
      rectifiesId: i.rectifiesId,
    };
  }
}
