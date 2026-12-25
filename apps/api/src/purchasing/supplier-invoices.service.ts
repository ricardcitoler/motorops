import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  dateInZone,
  DEFAULT_SUPPLIER_TERMS_DAYS,
  deliveryNoteCode,
  sumMoney,
  taxOf,
  type CreateSupplierInvoiceInput,
  type CreateSupplierPaymentInput,
  type Page,
  type PayablesSummaryDto,
  type SupplierInvoiceDto,
  type SupplierInvoiceLineInput,
  type SupplierInvoiceQuery,
  type SupplierInvoiceSummaryDto,
  type UpdateSupplierInvoiceInput,
} from '@motorops/shared';
import { fromDate, inDayRange, toDate } from '../database/dates.js';
import { inAmount, orderOf, type SortMap } from '../database/list-query.js';
import { PrismaService } from '../database/prisma.service.js';
import { deliveryNoteTotal } from './delivery-notes.service.js';

type Tx = Prisma.TransactionClient;

const summaryInclude = { supplier: { select: { name: true } } } as const;
const detailInclude = {
  ...summaryInclude,
  createdBy: { select: { name: true } },
  lines: {
    include: { deliveryNote: { select: { id: true, number: true, returnOfId: true, movements: { select: { onHandDelta: true, unitCost: true } } } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  payments: { include: { createdBy: { select: { name: true } } }, orderBy: [{ paidAt: 'asc' }, { id: 'asc' }] },
} as const satisfies Prisma.SupplierInvoiceInclude;

const SORTS: SortMap<Prisma.SupplierInvoiceOrderByWithRelationInput> = {
  number: (dir) => [{ number: dir }, { id: 'asc' }],
  supplier: (dir) => [{ supplier: { name: dir } }, { issueDate: 'desc' }],
  date: (dir) => [{ issueDate: dir }, { id: 'asc' }],
  dueDate: (dir) => [{ dueDate: dir }, { id: 'asc' }],
  total: (dir) => [{ total: dir }, { id: 'asc' }],
};

/**
 * Invoices received from suppliers and their payments. The draft is put together from the delivery notes it bills; registering it
 * closes it and makes it an account payable. Paying here only records it: no money moves. See docs/adr/0014.
 */
@Injectable()
export class SupplierInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  private async today() {
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { timezone: true } });
    return { timezone, today: dateInZone(new Date(), timezone) };
  }

  /** Registered with something left to pay. */
  private get unpaid() {
    return { status: 'POSTED', paid: { lt: this.db.supplierInvoice.fields.total } } satisfies Prisma.SupplierInvoiceWhereInput;
  }

  async list(query: SupplierInvoiceQuery): Promise<Page<SupplierInvoiceSummaryDto>> {
    const { page, pageSize, q, supplierId, status, pending } = query;
    const contains = { contains: q, mode: 'insensitive' as const };
    const { timezone, today } = await this.today();
    const where: Prisma.SupplierInvoiceWhereInput = {
      organizationId: this.user.organizationId,
      ...(supplierId && { supplierId }),
      ...(status && { status }),
      ...(pending && this.unpaid),
      ...(q && { OR: [{ number: contains }, { supplier: { name: contains } }] }),
      ...(inDayRange(query, timezone) && { issueDate: inDayRange(query, timezone) }),
      ...(inAmount(query) && { total: inAmount(query) }),
    };
    const [items, total] = await this.db.$transaction([
      this.db.supplierInvoice.findMany({
        where,
        include: summaryInclude,
        // What is outstanding, by due date: what has to be paid first goes at the top.
        orderBy: orderOf(SORTS, query, pending ? [{ dueDate: 'asc' }, { id: 'asc' }] : [{ issueDate: 'desc' }, { createdAt: 'desc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.supplierInvoice.count({ where }),
    ]);
    return { items: items.map((i) => summaryDto(i, today)), total, page, pageSize };
  }

  async summary(): Promise<PayablesSummaryDto> {
    const { organizationId } = this.user;
    const { today } = await this.today();
    const unpaid = { organizationId, ...this.unpaid };
    const [pending, overdue, uninvoicedNotes] = await Promise.all([
      this.db.supplierInvoice.aggregate({ where: unpaid, _sum: { total: true, paid: true } }),
      this.db.supplierInvoice.aggregate({ where: { ...unpaid, dueDate: { lt: toDate(today) } }, _sum: { total: true, paid: true }, _count: true }),
      this.db.deliveryNote.count({ where: { organizationId, invoiceLine: null } }),
    ]);
    const left = ({ _sum: s }: { _sum: { total: Prisma.Decimal | null; paid: Prisma.Decimal | null } }) => new Prisma.Decimal(s.total ?? 0).minus(s.paid ?? 0).toFixed(2);
    return { pending: left(pending), overdue: left(overdue), overdueCount: overdue._count, uninvoicedNotes };
  }

  async get(id: string): Promise<SupplierInvoiceDto> {
    const [i, { today }] = await Promise.all([
      this.db.supplierInvoice.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, include: detailInclude }),
      this.today(),
    ]);
    if (!i) throw new NotFoundException('Invoice not found');
    return {
      ...summaryDto(i, today),
      createdByName: i.createdBy.name,
      lines: i.lines.map((l) => ({
        id: l.id,
        concept: l.concept,
        base: l.base.toFixed(2),
        taxRate: l.taxRate.toString(),
        tax: l.tax.toFixed(2),
        deliveryNote: l.deliveryNote && { id: l.deliveryNote.id, code: deliveryNoteCode(l.deliveryNote.number, !!l.deliveryNote.returnOfId), total: deliveryNoteTotal(l.deliveryNote.movements) },
      })),
      payments: i.payments.map((p) => ({
        id: p.id,
        amount: p.amount.toFixed(2),
        method: p.method,
        paidAt: p.paidAt.toISOString(),
        note: p.note,
        createdByName: p.createdBy.name,
      })),
    };
  }

  async create({ supplierId, ...input }: CreateSupplierInvoiceInput) {
    const { organizationId, id: createdById } = this.user;
    const supplier = await this.db.supplier.findUnique({ where: { organizationId_id: { organizationId, id: supplierId } } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    const { id } = await this.db.supplierInvoice.create({ data: { ...header(input, supplier.paymentTermsDays), organizationId, supplierId, createdById } });
    return this.get(id);
  }

  async update(id: string, input: UpdateSupplierInvoiceInput) {
    await this.change(id, async (tx, { organizationId, supplierId }) => {
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id: supplierId } } });
      await tx.supplierInvoice.update({ where: { organizationId_id: { organizationId, id } }, data: header(input, supplier.paymentTermsDays) });
    });
    return this.get(id);
  }

  async remove(id: string) {
    await this.change(id, async (tx, { organizationId }) => {
      await tx.supplierInvoice.delete({ where: { organizationId_id: { organizationId, id } } });
      await this.audit(tx, 'supplierInvoice.deleteDraft', id);
    });
  }

  async addLine(id: string, input: SupplierInvoiceLineInput) {
    await this.change(id, async (tx, { organizationId }) => {
      await tx.supplierInvoiceLine.create({ data: { ...line(input), organizationId, supplierInvoiceId: id } });
      await this.storeTotals(tx, id);
    });
    return this.get(id);
  }

  async updateLine(id: string, lineId: string, input: SupplierInvoiceLineInput) {
    await this.change(id, async (tx, { organizationId }) => {
      const { count } = await tx.supplierInvoiceLine.updateMany({ where: { organizationId, supplierInvoiceId: id, id: lineId }, data: line(input) });
      if (!count) throw new NotFoundException('Line not found');
      await this.storeTotals(tx, id);
    });
    return this.get(id);
  }

  /** Removing a delivery note's line leaves it pending invoicing again. */
  async removeLine(id: string, lineId: string) {
    await this.change(id, async (tx, { organizationId }) => {
      const { count } = await tx.supplierInvoiceLine.deleteMany({ where: { organizationId, supplierInvoiceId: id, id: lineId } });
      if (!count) throw new NotFoundException('Line not found');
      await this.storeTotals(tx, id);
    });
    return this.get(id);
  }

  /** Adds a delivery note as a line, for what was received and with the workshop's standard VAT; it is then adjusted to the invoice. */
  async attach(id: string, deliveryNoteId: string) {
    await this.change(id, async (tx, { organizationId, supplierId }) => {
      // Locks the delivery note: a receipt being added to it gets in before or is rejected, but is not left out.
      await tx.$queryRaw`SELECT 1 FROM "DeliveryNote" WHERE "organizationId" = ${organizationId}::uuid AND id = ${deliveryNoteId}::uuid FOR UPDATE`;
      const note = await tx.deliveryNote.findUnique({
        where: { organizationId_id: { organizationId, id: deliveryNoteId } },
        include: { movements: { select: { onHandDelta: true, unitCost: true } } },
      });
      if (!note) throw new NotFoundException('Delivery note not found');
      if (note.supplierId !== supplierId) throw new UnprocessableEntityException('That delivery note is from another supplier');
      const { defaultTaxRate } = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultTaxRate: true } });
      const data = line({ concept: `${note.returnOfId ? 'Devolución' : 'Albarán'} ${note.reference ?? deliveryNoteCode(note.number, !!note.returnOfId)}`, base: deliveryNoteTotal(note.movements), taxRate: defaultTaxRate.toFixed(2) });
      // Unique index: a delivery note is on a single invoice (409).
      await tx.supplierInvoiceLine.create({ data: { ...data, organizationId, supplierInvoiceId: id, deliveryNoteId } });
      await this.storeTotals(tx, id);
    });
    return this.get(id);
  }

  /** Draft → registered: it can no longer be changed and becomes payable. */
  async post(id: string) {
    await this.change(id, async (tx, { organizationId, number }) => {
      const { total } = await tx.supplierInvoice.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id } } });
      // ponytail: a standalone credit (negative total) is not registered; it goes as a negative line on the next invoice.
      if (total.lte(0)) throw new UnprocessableEntityException('The invoice has nothing to pay');
      await tx.supplierInvoice.update({ where: { organizationId_id: { organizationId, id } }, data: { status: 'POSTED' } });
      await this.audit(tx, 'supplierInvoice.post', id, { number, total: total.toFixed(2) });
    });
    return this.get(id);
  }

  /** Back to draft to correct it; only if it has no payments. */
  async reopen(id: string) {
    await this.get(id);
    const { organizationId } = this.user;
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.supplierInvoice.updateMany({ where: { organizationId, id, status: 'POSTED', paid: 0 }, data: { status: 'DRAFT' } });
      if (!count) throw new ConflictException('Only a recorded invoice without payments can be reopened');
      await this.audit(tx, 'supplierInvoice.reopen', id);
    });
    return this.get(id);
  }

  /** Partial payments: the invoice row is locked so that two at the same time do not exceed the total. */
  async addPayment(id: string, input: CreateSupplierPaymentInput) {
    const { organizationId, id: createdById } = this.user;
    const replay = async () => {
      const found = await this.db.supplierPayment.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } } });
      if (found && found.supplierInvoiceId !== id) throw new UnprocessableEntityException('That idempotency key was already used for another operation');
      return !!found;
    };
    if (await replay()) return this.get(id);
    try {
      await this.db.$transaction(async (tx) => {
        const invoice = await this.lock(tx, id);
        if (invoice.status !== 'POSTED') throw new ConflictException('Record the invoice before entering its payment');
        const balance = new Prisma.Decimal(invoice.total).minus(invoice.paid);
        if (balance.lt(input.amount)) throw new ConflictException(`The payment exceeds what is outstanding (${balance.toFixed(2)} €)`);
        await tx.supplierPayment.create({
          data: {
            organizationId,
            supplierInvoiceId: id,
            amount: input.amount,
            method: input.method,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
            note: input.note,
            idempotencyKey: input.idempotencyKey,
            createdById,
          },
        });
        await tx.supplierInvoice.update({ where: { organizationId_id: { organizationId, id } }, data: { paid: { increment: input.amount } } });
        await this.audit(tx, 'supplierPayment.create', id, { amount: input.amount, method: input.method });
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && (await replay()))) throw error;
    }
    return this.get(id);
  }

  private async lock(tx: Tx, id: string) {
    const [invoice] = await tx.$queryRaw<{ status: string; supplierId: string; number: string; total: string; paid: string }[]>`
      SELECT status::text, "supplierId"::text AS "supplierId", number, total::text, paid::text
      FROM "SupplierInvoice" WHERE "organizationId" = ${this.user.organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  /** Changes a draft with the invoice locked: nobody registers it or touches its lines at the same time. */
  private async change(id: string, run: (tx: Tx, invoice: { organizationId: string; supplierId: string; number: string }) => Promise<void>) {
    await this.db.$transaction(async (tx) => {
      const { status, supplierId, number } = await this.lock(tx, id);
      if (status !== 'DRAFT') throw new ConflictException('The invoice is already recorded: reopen it to change it');
      await run(tx, { organizationId: this.user.organizationId, supplierId, number });
    });
  }

  private async storeTotals(tx: Tx, id: string) {
    const { organizationId } = this.user;
    const lines = await tx.supplierInvoiceLine.findMany({ where: { organizationId, supplierInvoiceId: id } });
    const subtotal = sumMoney(lines.map((l) => l.base.toFixed(2)));
    const taxTotal = sumMoney(lines.map((l) => l.tax.toFixed(2)));
    await tx.supplierInvoice.update({ where: { organizationId_id: { organizationId, id } }, data: { subtotal, taxTotal, total: sumMoney([subtotal, taxTotal]) } });
  }

  private audit(tx: Tx, action: string, resourceId: string, after?: Prisma.InputJsonValue) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'SupplierInvoice', resourceId, after } });
  }
}

const header = ({ number, issueDate, dueDate, notes }: UpdateSupplierInvoiceInput, termsDays: number | null) => ({
  number,
  notes,
  issueDate: toDate(issueDate),
  dueDate: dueDate ? toDate(dueDate) : new Date(toDate(issueDate).getTime() + (termsDays ?? DEFAULT_SUPPLIER_TERMS_DAYS) * 86_400_000),
});

const line = ({ concept, base, taxRate, tax }: SupplierInvoiceLineInput) => ({ concept, base, taxRate, tax: tax ?? taxOf(base, taxRate) });

function summaryDto(i: Prisma.SupplierInvoiceGetPayload<{ include: typeof summaryInclude }>, today: string): SupplierInvoiceSummaryDto {
  const balance = i.total.minus(i.paid);
  const posted = i.status === 'POSTED';
  return {
    id: i.id,
    number: i.number,
    supplierId: i.supplierId,
    supplierName: i.supplier.name,
    status: i.status,
    issueDate: fromDate(i.issueDate),
    dueDate: fromDate(i.dueDate),
    notes: i.notes,
    subtotal: i.subtotal.toFixed(2),
    taxTotal: i.taxTotal.toFixed(2),
    total: i.total.toFixed(2),
    paid: i.paid.toFixed(2),
    balance: balance.toFixed(2),
    paymentStatus: posted ? (balance.lte(0) ? 'PAID' : i.paid.gt(0) ? 'PARTIAL' : 'PENDING') : null,
    overdue: posted && balance.gt(0) && fromDate(i.dueDate) < today,
  };
}
