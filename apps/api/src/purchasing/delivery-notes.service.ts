import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  dateInZone,
  deliveryNoteCode,
  purchaseOrderCode,
  type CreateDeliveryNoteInput,
  type CreateSupplierReturnInput,
  type DeliveryNoteDto,
  type DeliveryNoteQuery,
  type DeliveryNoteSummaryDto,
  type Page,
  type UpdateDeliveryNoteInput,
} from '@motorops/shared';
import { fromDate, inDayRange, toDate } from '../database/dates.js';
import { orderOf, type SortMap } from '../database/list-query.js';
import { PrismaService } from '../database/prisma.service.js';
import { renderPurchaseOrderPdf } from './purchase-order-pdf.js';
import { InventoryService } from '../inventory/inventory.service.js';

type Tx = Prisma.TransactionClient;

const summaryInclude = {
  supplier: { select: { name: true } },
  // Only entries and returns to the supplier have a delivery note.
  movements: { select: { onHandDelta: true, unitCost: true } },
  returnOf: { select: { id: true, number: true } },
  invoiceLine: { select: { invoice: { select: { id: true, number: true } } } },
} as const satisfies Prisma.DeliveryNoteInclude;
const detailInclude = {
  ...summaryInclude,
  createdBy: { select: { name: true } },
  returns: { select: { id: true, number: true }, orderBy: { number: 'asc' as const } },
  movements: {
    include: {
      returns: { select: { onHandDelta: true } },
      product: { select: { sku: true, name: true, unit: true } },
      purchaseOrderLine: { select: { purchaseOrder: { select: { id: true, number: true } } } },
    },
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.DeliveryNoteInclude;

const SORTS: SortMap<Prisma.DeliveryNoteOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  date: (dir) => [{ receivedOn: dir }, { number: dir }],
  supplier: (dir) => [{ supplier: { name: dir } }, { number: 'desc' }],
};

/** Amount of a delivery note: what came in with it (or went out, negative), at its cost. */
export const deliveryNoteTotal = (movements: { onHandDelta: Prisma.Decimal; unitCost: Prisma.Decimal | null }[]) =>
  movements.reduce((sum, m) => sum.plus(m.onHandDelta.times(m.unitCost ?? 0)), new Prisma.Decimal(0)).toFixed(2);

/**
 * Supplier delivery notes: each order receipt creates its own, and goods arriving without an order are recorded
 * with their lines. The lines are the stock entries, which are not edited. See docs/adr/0014.
 */
@Injectable()
export class DeliveryNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly inventory: InventoryService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  async list(query: DeliveryNoteQuery): Promise<Page<DeliveryNoteSummaryDto>> {
    const { organizationId } = this.user;
    const { page, pageSize, q, supplierId, purchaseOrderId, uninvoiced } = query;
    const contains = { contains: q, mode: 'insensitive' as const };
    const code = q ? /^(?:(?:AC|DV)-?)?0*(\d{1,9})$/i.exec(q) : null;
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    const where: Prisma.DeliveryNoteWhereInput = {
      organizationId,
      ...(supplierId && { supplierId }),
      ...(purchaseOrderId && { movements: { some: { purchaseOrderLine: { purchaseOrderId } } } }),
      ...(uninvoiced && { invoiceLine: null }),
      ...(q && { OR: [...(code ? [{ number: Number(code[1]) }] : []), { reference: contains }, { supplier: { name: contains } }] }),
      ...(inDayRange(query, timezone) && { receivedOn: inDayRange(query, timezone) }),
    };
    const [items, total] = await this.db.$transaction([
      this.db.deliveryNote.findMany({
        where,
        include: summaryInclude,
        orderBy: orderOf(SORTS, query, [{ receivedOn: 'desc' }, { number: 'desc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.deliveryNote.count({ where }),
    ]);
    return { items: items.map(summaryDto), total, page, pageSize };
  }

  async get(id: string): Promise<DeliveryNoteDto> {
    const note = await this.db.deliveryNote.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, include: detailInclude });
    if (!note) throw new NotFoundException('Delivery note not found');
    return {
      ...summaryDto(note),
      createdByName: note.createdBy.name,
      createdAt: note.createdAt.toISOString(),
      lines: note.movements.map((m) => ({
        id: m.id,
        productId: m.productId,
        ...m.product,
        quantity: m.onHandDelta.toString(),
        unitCost: (m.unitCost ?? new Prisma.Decimal(0)).toString(),
        purchaseOrder: m.purchaseOrderLine && { id: m.purchaseOrderLine.purchaseOrder.id, code: purchaseOrderCode(m.purchaseOrderLine.purchaseOrder.number) },
        returnable: note.returnOfId ? '0' : m.returns.reduce((left, r) => left.plus(r.onHandDelta), m.onHandDelta).toString(),
      })),
      returns: note.returns.map((r) => ({ id: r.id, code: deliveryNoteCode(r.number, true) })),
    };
  }

  /** Returning to the supplier: a new, negative delivery note, pending until they credit it on an invoice. */
  async createReturn(id: string, input: CreateSupplierReturnInput) {
    const { organizationId } = this.user;
    const note = await this.db.deliveryNote.findUnique({ where: { organizationId_id: { organizationId, id } }, include: { movements: true } });
    if (!note) throw new NotFoundException('Delivery note not found');
    if (note.returnOfId) throw new UnprocessableEntityException('That delivery note is already a return');
    const lines = input.lines.map(({ movementId, quantity }) => {
      const entry = note.movements.find((m) => m.id === movementId);
      if (!entry) throw new NotFoundException('Line not found');
      return { entry, quantity };
    });
    const data = { reference: input.reference, receivedOn: input.returnedOn, notes: input.reason };
    await this.inventory.supplierReturn(input.idempotencyKey, input.reason, (tx) => this.insert(tx, note.supplierId, data, id), lines);
    const first = await this.db.stockMovement.findUniqueOrThrow({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } } });
    return this.get(first.deliveryNoteId!);
  }

  /** Document that goes with the returned goods. */
  async returnPdf(id: string) {
    const { organizationId } = this.user;
    const note = await this.db.deliveryNote.findUnique({
      where: { organizationId_id: { organizationId, id } },
      include: {
        supplier: true,
        returnOf: { select: { number: true, reference: true } },
        organization: { include: { logo: { select: { data: true } } } },
        movements: { include: { product: { select: { sku: true, name: true, brand: true, manufacturerRef: true, unit: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    if (!note?.returnOf) throw new NotFoundException('Return not found');
    const code = deliveryNoteCode(note.number, true);
    const bytes = await renderPurchaseOrderPdf({
      code,
      logo: note.organization.logo?.data,
      date: note.receivedOn,
      expectedAt: null,
      // `receivedOn` is a day, stored at 00:00 UTC.
      timeZone: 'UTC',
      buyer: note.organization,
      supplier: note.supplier,
      lines: note.movements.map((m) => ({
        ...m.product,
        quantity: m.onHandDelta.neg().toString(),
        unitCost: (m.unitCost ?? new Prisma.Decimal(0)).toString(),
        net: m.onHandDelta.neg().times(m.unitCost ?? 0).toFixed(2),
      })),
      total: deliveryNoteTotal(note.movements).replace('-', ''),
      returned: { note: note.returnOf.reference ?? deliveryNoteCode(note.returnOf.number), reason: note.notes ?? '', reference: note.reference },
    });
    return { bytes, filename: `${code}.pdf` };
  }

  /** Goods without an order: delivery note and stock entries in the same transaction, idempotent by key. */
  async create(input: CreateDeliveryNoteInput) {
    const { organizationId } = this.user;
    const supplier = await this.db.supplier.findUnique({ where: { organizationId_id: { organizationId, id: input.supplierId } } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    if (!supplier.active) throw new UnprocessableEntityException('That supplier is no longer active');
    await this.inventory.purchaseEntries(input.idempotencyKey, input.reference ? `Albarán ${input.reference}` : `Albarán de ${supplier.name}`, async (tx, entry) => {
      const deliveryNoteId = await this.insert(tx, supplier.id, input);
      for (const line of input.lines) await entry({ ...line, deliveryNoteId });
    });
    const first = await this.db.stockMovement.findUniqueOrThrow({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } } });
    if (!first.deliveryNoteId) throw new UnprocessableEntityException('That idempotency key was already used for another operation');
    return this.get(first.deliveryNoteId);
  }

  async update(id: string, { receivedOn, ...input }: UpdateDeliveryNoteInput) {
    await this.get(id);
    await this.db.deliveryNote.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: { ...input, ...(receivedOn && { receivedOn: toDate(receivedOn) }) },
    });
    return this.get(id);
  }

  /**
   * Delivery note of a receipt. A single delivery note may cover several orders: if one already exists with that number and supplier,
   * what is received is added to it (unless it is already on an invoice).
   */
  async forReceipt(tx: Tx, supplierId: string, input: Pick<CreateDeliveryNoteInput, 'reference' | 'receivedOn' | 'notes'>) {
    const { organizationId } = this.user;
    if (input.reference) {
      const [existing] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "DeliveryNote" WHERE "organizationId" = ${organizationId}::uuid AND "supplierId" = ${supplierId}::uuid AND reference = ${input.reference} AND "returnOfId" IS NULL FOR UPDATE`;
      if (existing) {
        if (await tx.supplierInvoiceLine.count({ where: { organizationId, deliveryNoteId: existing.id } })) {
          throw new ConflictException('That delivery note is already in a supplier invoice: check the number');
        }
        return existing.id;
      }
    }
    return this.insert(tx, supplierId, input);
  }

  private async insert(tx: Tx, supplierId: string, { reference, receivedOn, notes }: Pick<CreateDeliveryNoteInput, 'reference' | 'receivedOn' | 'notes'>, returnOfId?: string) {
    const { organizationId, id: createdById } = this.user;
    const { deliveryNoteSeq: number, timezone } = await tx.organization.update({
      where: { id: organizationId },
      data: { deliveryNoteSeq: { increment: 1 } },
      select: { deliveryNoteSeq: true, timezone: true },
    });
    const note = await tx.deliveryNote.create({
      data: { organizationId, number, supplierId, reference, receivedOn: toDate(receivedOn ?? dateInZone(new Date(), timezone)), notes, createdById, returnOfId },
    });
    return note.id;
  }
}

const summaryDto = (n: Prisma.DeliveryNoteGetPayload<{ include: typeof summaryInclude }>): DeliveryNoteSummaryDto => ({
  id: n.id,
  code: deliveryNoteCode(n.number, !!n.returnOfId),
  reference: n.reference,
  supplierId: n.supplierId,
  supplierName: n.supplier.name,
  receivedOn: fromDate(n.receivedOn),
  notes: n.notes,
  lineCount: n.movements.length,
  total: deliveryNoteTotal(n.movements),
  invoice: n.invoiceLine?.invoice ?? null,
  returnOf: n.returnOf && { id: n.returnOf.id, code: deliveryNoteCode(n.returnOf.number) },
});
