import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  CLOSED_WORK_ORDER_STATUSES,
  purchaseOrderCode,
  workOrderCode,
  type CreatePurchaseOrderInput,
  type CreateSupplierInput,
  type OrderPartInput,
  type Page,
  type ListQuery,
  type EmailPurchaseOrderInput,
  type PurchaseOrderDto,
  type PurchaseOrderLineInput,
  type PurchaseOrderQuery,
  type PurchaseOrderStatus,
  type PurchaseOrderSummaryDto,
  type ReceivePurchaseOrderInput,
  type SkipReason,
  type SupplierDto,
  type UpdatePurchaseOrderInput,
  type UpdateSupplierInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { inRange, orderOf, type SortMap } from '../database/list-query.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { DeliveryNotesService } from './delivery-notes.service.js';
import { renderPurchaseOrderPdf } from './purchase-order-pdf.js';

const { Decimal } = Prisma;

const summaryInclude = { supplier: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } } } as const;
const detailInclude = {
  supplier: { select: { name: true } },
  createdBy: { select: { name: true } },
  lines: { include: { product: { select: { sku: true, barcode: true, name: true, unit: true } }, workOrder: { select: { number: true } } }, orderBy: { createdAt: 'asc' } },
  messages: { select: { id: true, to: true, status: true, skipReason: true, sentAt: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
} as const;
const omit = { pdf: true } as const;
type SummaryRow = Prisma.PurchaseOrderGetPayload<{ include: typeof summaryInclude; omit: typeof omit }>;
type DetailRow = Prisma.PurchaseOrderGetPayload<{ include: typeof detailInclude; omit: typeof omit }>;

/**
 * Purchasing: the order is prepared as a draft, sent and received (in one or more deliveries). Each line received is
 * a stock entry at the order's cost, in the same transaction that updates what was received. See docs/adr/0007.
 */
/** Sortable supplier and order columns (`orden` in the URL). */
const SUPPLIER_SORTS: SortMap<Prisma.SupplierOrderByWithRelationInput> = {
  name: (dir) => [{ name: dir }],
  taxId: (dir) => [{ taxId: { sort: dir, nulls: 'last' } }, { name: 'asc' }],
};

const PURCHASE_SORTS: SortMap<Prisma.PurchaseOrderOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  date: (dir) => [{ createdAt: dir }, { number: dir }],
  supplier: (dir) => [{ supplier: { name: dir } }, { number: 'desc' }],
  status: (dir) => [{ status: dir }, { number: 'desc' }],
};

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly inventory: InventoryService,
    private readonly deliveryNotes: DeliveryNotesService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  // Suppliers

  async listSuppliers(query: ListQuery): Promise<Page<SupplierDto>> {
    const { page, pageSize, q } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.SupplierWhereInput = {
      organizationId: this.user.organizationId,
      ...(contains && { OR: [{ name: contains }, { taxId: contains }, { contactName: contains }] }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.supplier.findMany({
        where,
        orderBy: orderOf(SUPPLIER_SORTS, query, [{ active: 'desc' }, { name: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.supplier.count({ where }),
    ]);
    return { items: items.map(supplierDto), total, page, pageSize };
  }

  async getSupplier(id: string) {
    return supplierDto(await this.findSupplier(id));
  }

  async createSupplier(input: CreateSupplierInput) {
    return supplierDto(await this.prisma.client.supplier.create({ data: { ...input, organizationId: this.user.organizationId } }));
  }

  async updateSupplier(id: string, input: UpdateSupplierInput) {
    await this.findSupplier(id);
    const supplier = await this.prisma.client.supplier.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: input,
    });
    return supplierDto(supplier);
  }

  /** Only if nothing uses it: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async removeSupplier(id: string) {
    await this.findSupplier(id);
    await this.prisma.client.supplier.delete({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
  }

  private async findSupplier(id: string) {
    const supplier = await this.prisma.client.supplier.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  // Orders

  async list(query: PurchaseOrderQuery): Promise<Page<PurchaseOrderSummaryDto>> {
    const { page, pageSize, q, status, open, supplierId } = query;
    const where: Prisma.PurchaseOrderWhereInput = {
      organizationId: this.user.organizationId,
      ...(status && { status }),
      ...(open && { status: { in: ['SENT', 'PARTIAL'] } }),
      ...(supplierId && { supplierId }),
      ...(q && { supplier: { name: { contains: q, mode: 'insensitive' } } }),
      ...(inRange(query) && { createdAt: inRange(query) }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.purchaseOrder.findMany({
        where,
        include: summaryInclude,
        omit,
        orderBy: orderOf(PURCHASE_SORTS, query, [{ number: 'desc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.purchaseOrder.count({ where }),
    ]);
    return { items: items.map(summaryDto), total, page, pageSize };
  }

  async get(id: string): Promise<PurchaseOrderDto> {
    const order = await this.prisma.client.purchaseOrder.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: detailInclude,
      omit,
    });
    if (!order) throw new NotFoundException('Order not found');
    return detailDto(order);
  }

  /** Supplier, delivery and notes, only as a draft: once sent, it is what the supplier has. */
  async update(id: string, input: UpdatePurchaseOrderInput) {
    const { organizationId } = this.user;
    await this.get(id);
    if (input.supplierId) await this.findSupplier(input.supplierId);
    const changed = await this.prisma.client.purchaseOrder.updateMany({ where: { organizationId, id, status: 'DRAFT' }, data: input });
    if (!changed.count) throw new ConflictException('Only a draft order can be edited');
    return this.get(id);
  }

  async create(input: CreatePurchaseOrderInput) {
    await this.activeSupplier(input.supplierId);
    const order = await this.prisma.client.$transaction((tx) => this.insertOrder(tx, input));
    return this.get(order.id);
  }

  private async activeSupplier(id: string) {
    const supplier = await this.findSupplier(id);
    if (!supplier.active) throw new UnprocessableEntityException('That supplier is no longer active');
  }

  private async insertOrder(tx: Prisma.TransactionClient, input: CreatePurchaseOrderInput) {
    const { organizationId, id: createdById } = this.user;
    const { purchaseOrderSeq: number } = await tx.organization.update({
      where: { id: organizationId },
      data: { purchaseOrderSeq: { increment: 1 } },
      select: { purchaseOrderSeq: true },
    });
    return tx.purchaseOrder.create({
      data: { organizationId, number, supplierId: input.supplierId, expectedAt: input.expectedAt ?? null, notes: input.notes ?? null, createdById },
    });
  }

  /** Orders a part for a work order: it is added to its supplier's latest draft order, or opens one. */
  async orderForWorkOrder(workOrderId: string, input: OrderPartInput) {
    const { organizationId } = this.user;
    await this.openWorkOrder(workOrderId);
    const product = await this.inventory.get(input.productId);
    const supplierId = input.supplierId ?? product.supplierId;
    if (!supplierId) throw new UnprocessableEntityException('That part has no usual supplier: choose who to order it from');
    await this.activeSupplier(supplierId);
    const unitCost = input.unitCost ?? product.costPrice ?? new Decimal(product.avgCost ?? 0).toDecimalPlaces(4).toString();
    const orderId = await this.prisma.client.$transaction(async (tx) => {
      // Locks the supplier: two simultaneous requests end up in the same draft and add to the same line.
      await tx.$queryRaw`SELECT 1 FROM "Supplier" WHERE "organizationId" = ${organizationId}::uuid AND id = ${supplierId}::uuid FOR UPDATE`;
      const [draft] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "PurchaseOrder" WHERE "organizationId" = ${organizationId}::uuid AND "supplierId" = ${supplierId}::uuid AND status = 'DRAFT'
        ORDER BY number DESC LIMIT 1 FOR UPDATE`;
      const purchaseOrderId = draft?.id ?? (await this.insertOrder(tx, { supplierId })).id;
      const where = { organizationId, purchaseOrderId, productId: product.id, workOrderId };
      const added = await tx.purchaseOrderLine.updateMany({ where, data: { quantity: { increment: input.quantity } } });
      if (!added.count) await tx.purchaseOrderLine.create({ data: { ...where, quantity: input.quantity, unitCost } });
      return purchaseOrderId;
    });
    return this.get(orderId);
  }

  private async openWorkOrder(id: string) {
    const workOrder = await this.prisma.client.workOrder.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, select: { status: true } });
    if (!workOrder) throw new NotFoundException('Work order not found');
    if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) throw new ConflictException('The work order is closed');
  }

  async addLine(id: string, input: PurchaseOrderLineInput) {
    await this.requireStatus(id, ['DRAFT']);
    await this.inventory.get(input.productId);
    if (input.workOrderId) await this.openWorkOrder(input.workOrderId);
    await this.prisma.client.purchaseOrderLine.create({ data: { ...input, organizationId: this.user.organizationId, purchaseOrderId: id } });
    return this.get(id);
  }

  async removeLine(id: string, lineId: string) {
    await this.requireStatus(id, ['DRAFT']);
    const { count } = await this.prisma.client.purchaseOrderLine.deleteMany({ where: { organizationId: this.user.organizationId, purchaseOrderId: id, id: lineId } });
    if (!count) throw new NotFoundException('Line not found');
    return this.get(id);
  }

  /**
   * Adds the low-stock parts that are not in the order yet and are bought from this supplier or have no
   * supplier. Quantity up to twice the minimum, at the current average cost.
   */
  async addLowStock(id: string) {
    const order = await this.requireStatus(id, ['DRAFT']);
    const { organizationId } = this.user;
    const supplier = await this.findSupplier(order.supplierId);
    const rows = await this.prisma.client.$queryRaw<{ id: string; quantity: string; avgCost: string }[]>`
      SELECT p.id, (p."minStock" * 2 - (b."onHand" - b.reserved))::text AS quantity, b."avgCost"::text AS "avgCost"
      FROM "Product" p JOIN "StockBalance" b ON b."organizationId" = p."organizationId" AND b."productId" = p.id
      WHERE p."organizationId" = ${organizationId}::uuid AND p.active AND p."minStock" > 0
        AND b."onHand" - b.reserved <= p."minStock"
        AND (p."supplierId" IS NULL OR p."supplierId" = ${supplier.id}::uuid)
        AND NOT EXISTS (SELECT 1 FROM "PurchaseOrderLine" l WHERE l."organizationId" = p."organizationId" AND l."purchaseOrderId" = ${id}::uuid AND l."productId" = p.id)
      ORDER BY p.name`;
    if (rows.length) {
      await this.prisma.client.purchaseOrderLine.createMany({
        data: rows.map((r) => ({ organizationId, purchaseOrderId: id, productId: r.id, quantity: r.quantity, unitCost: new Decimal(r.avgCost).toDecimalPlaces(4) })),
      });
    }
    return this.get(id);
  }

  /** Treats it as sent without sending anything: it was ordered by phone or on the supplier's website. */
  async send(id: string) {
    const order = await this.requireStatus(id, ['DRAFT']);
    if (!(await this.prisma.client.purchaseOrderLine.count({ where: { organizationId: this.user.organizationId, purchaseOrderId: id } }))) {
      throw new UnprocessableEntityException('The order has no lines');
    }
    await this.move(order.id, ['DRAFT'], { status: 'SENT', sentAt: new Date() });
    return this.get(id);
  }

  /** Sends it to the supplier with its PDF (the worker sends it). An order already sent can be sent again. See docs/adr/0061. */
  async email(id: string, input: EmailPurchaseOrderInput) {
    const { organizationId } = this.user;
    await this.prisma.client.$transaction(async (tx) => {
      // Locks the order: the PDF carries the lines it is sent with.
      const [order] = await tx.$queryRaw<{ status: PurchaseOrderStatus }[]>`
        SELECT status FROM "PurchaseOrder" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      if (!order) throw new NotFoundException('Order not found');
      // A retry of the same action does not send another email.
      const dedupeKey = `PURCHASE_ORDER:${id}:${input.idempotencyKey}`;
      if (await tx.messageDelivery.count({ where: { organizationId, dedupeKey } })) return;
      if (!['DRAFT', 'SENT', 'PARTIAL'].includes(order.status)) throw new ConflictException('The order\'s status does not allow it');
      const sentAt = new Date();
      const { bytes, code, workshop, lineCount } = await this.renderPdf(tx, id, sentAt);
      if (!lineCount) throw new UnprocessableEntityException('The order has no lines');
      await tx.purchaseOrder.update({
        where: { organizationId_id: { organizationId, id } },
        data: { pdf: new Uint8Array(bytes), ...(order.status === 'DRAFT' && { status: 'SENT', sentAt }) },
      });
      await tx.messageDelivery.create({
        data: {
          organizationId,
          channel: 'EMAIL',
          type: 'PURCHASE_ORDER',
          purchaseOrderId: id,
          dedupeKey,
          to: input.to,
          subject: `Pedido ${code} de ${workshop}`,
          body: input.message,
          attachments: [{ type: 'PURCHASE_ORDER_PDF' }],
        },
      });
    });
    return this.get(id);
  }

  async pdf(id: string) {
    const { bytes, code } = await this.renderPdf(this.prisma.client, id);
    return { bytes, filename: `${code}.pdf` };
  }

  private async renderPdf(tx: Prisma.TransactionClient, id: string, sentAt?: Date) {
    const { organizationId } = this.user;
    const order = await tx.purchaseOrder.findUnique({
      where: { organizationId_id: { organizationId, id } },
      omit,
      include: {
        supplier: true,
        organization: { include: { logo: { select: { data: true } } } },
        lines: { include: { product: { select: { sku: true, name: true, brand: true, manufacturerRef: true, unit: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    // The same part ordered for the warehouse and for several work orders is a single line for the supplier.
    const lines = new Map<string, (typeof order.lines)[number]>();
    for (const l of order.lines) {
      const key = `${l.productId}:${l.unitCost}`;
      const same = lines.get(key);
      lines.set(key, same ? { ...same, quantity: same.quantity.plus(l.quantity) } : l);
    }
    const code = purchaseOrderCode(order.number);
    const bytes = await renderPurchaseOrderPdf({
      code,
      logo: order.organization.logo?.data,
      date: order.sentAt ?? sentAt ?? order.createdAt,
      expectedAt: order.expectedAt,
      timeZone: order.organization.timezone,
      buyer: order.organization,
      supplier: order.supplier,
      lines: [...lines.values()].map((l) => ({
        ...l.product,
        quantity: l.quantity.toString(),
        unitCost: l.unitCost.toString(),
        net: l.quantity.times(l.unitCost).toFixed(2),
      })),
      total: lineTotal(order.lines),
    });
    return { bytes, code, workshop: order.organization.name, lineCount: order.lines.length };
  }

  /** Only without goods received: what was received is already stock and is not undone by cancelling. */
  async cancel(id: string) {
    await this.requireStatus(id, ['DRAFT', 'SENT']);
    await this.move(id, ['DRAFT', 'SENT'], { status: 'CANCELLED' });
    return this.get(id);
  }

  async receive(id: string, input: ReceivePurchaseOrderInput) {
    const order = await this.requireStatus(id, ['SENT', 'PARTIAL', 'RECEIVED']); // fully received: only the retry of the last receipt gets through
    const { organizationId } = this.user;
    await this.inventory.purchaseEntries(input.idempotencyKey, `Pedido ${purchaseOrderCode(order.number)}`, async (tx, entry) => {
      // Locks the order: two simultaneous receipts are applied one after the other.
      const locked = await tx.$executeRaw`
        UPDATE "PurchaseOrder" SET "updatedAt" = now()
        WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid AND status IN ('SENT', 'PARTIAL')`;
      if (!locked) throw new ConflictException('The order can no longer be received');
      // The work orders waiting for these parts, before the stock (same order as when cancelling a work order, which releases its reservations).
      await tx.$queryRaw`
        SELECT 1 FROM "WorkOrder" WHERE "organizationId" = ${organizationId}::uuid
          AND id IN (SELECT "workOrderId" FROM "PurchaseOrderLine" WHERE "organizationId" = ${organizationId}::uuid AND "purchaseOrderId" = ${id}::uuid)
        ORDER BY id FOR UPDATE`;
      const deliveryNoteId = await this.deliveryNotes.forReceipt(tx, order.supplierId, input);
      for (const { lineId, quantity } of input.lines) {
        // The table's CHECK prevents receiving more than ordered (23514 → 409 in the filter).
        const [line] = await tx.$queryRaw<{ productId: string; unitCost: string; workOrderId: string | null }[]>`
          UPDATE "PurchaseOrderLine" SET received = received + ${quantity}::numeric
          WHERE "organizationId" = ${organizationId}::uuid AND "purchaseOrderId" = ${id}::uuid AND id = ${lineId}::uuid
          RETURNING "productId"::text AS "productId", "unitCost"::text AS "unitCost", "workOrderId"::text AS "workOrderId"`;
        if (!line) throw new NotFoundException('Line not found in this order');
        await entry({ ...line, quantity, purchaseOrderLineId: lineId, deliveryNoteId });
      }
      const pending = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "PurchaseOrderLine"
        WHERE "organizationId" = ${organizationId}::uuid AND "purchaseOrderId" = ${id}::uuid AND received < quantity`;
      await tx.purchaseOrder.update({
        where: { organizationId_id: { organizationId, id } },
        data: { status: pending[0].n ? 'PARTIAL' : 'RECEIVED' },
      });
    });
    return this.get(id);
  }

  private async requireStatus(id: string, allowed: PurchaseOrderStatus[]) {
    const order = await this.prisma.client.purchaseOrder.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, omit });
    if (!order) throw new NotFoundException('Order not found');
    if (!allowed.includes(order.status)) throw new ConflictException('The order\'s status does not allow it');
    return order;
  }

  /** Status change with optimistic locking: if another request changed it first, 409. */
  private async move(id: string, from: PurchaseOrderStatus[], data: Prisma.PurchaseOrderUpdateManyMutationInput) {
    const { count } = await this.prisma.client.purchaseOrder.updateMany({ where: { organizationId: this.user.organizationId, id, status: { in: from } }, data });
    if (!count) throw new ConflictException('The order changed in the meantime');
  }
}

const supplierDto = (s: Prisma.SupplierGetPayload<object>): SupplierDto => ({
  id: s.id,
  name: s.name,
  taxId: s.taxId,
  email: s.email,
  phone: s.phone,
  contactName: s.contactName,
  leadTimeDays: s.leadTimeDays,
  paymentTermsDays: s.paymentTermsDays,
  notes: s.notes,
  active: s.active,
});

const lineTotal = (lines: { quantity: Prisma.Decimal; unitCost: Prisma.Decimal }[]) =>
  lines.reduce((sum, l) => sum.plus(l.quantity.times(l.unitCost)), new Decimal(0)).toFixed(2);

const summaryDto = (o: SummaryRow | DetailRow): PurchaseOrderSummaryDto => ({
  id: o.id,
  code: purchaseOrderCode(o.number),
  status: o.status,
  supplierId: o.supplierId,
  supplierName: o.supplier.name,
  lineCount: o.lines.length,
  total: lineTotal(o.lines),
  expectedAt: o.expectedAt?.toISOString() ?? null,
  notes: o.notes,
  createdAt: o.createdAt.toISOString(),
});

const detailDto = (o: DetailRow): PurchaseOrderDto => ({
  ...summaryDto(o),
  sentAt: o.sentAt?.toISOString() ?? null,
  createdByName: o.createdBy.name,
  lines: o.lines.map((l) => ({
    id: l.id,
    productId: l.productId,
    sku: l.product.sku,
    barcode: l.product.barcode,
    name: l.product.name,
    unit: l.product.unit,
    quantity: l.quantity.toString(),
    received: l.received.toString(),
    unitCost: l.unitCost.toString(),
    workOrderId: l.workOrderId,
    workOrderCode: l.workOrder && workOrderCode(l.workOrder.number),
  })),
  emails: o.messages.map((m) => ({ id: m.id, to: m.to, status: m.status, skipReason: m.skipReason as SkipReason | null, at: (m.sentAt ?? m.createdAt).toISOString() })),
});
