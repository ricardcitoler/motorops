import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  invoiceCode,
  marginPct,
  CLOSED_WORK_ORDER_STATUSES,
  purchaseOrderCode,
  workOrderCode,
  type CreateProductInput,
  type IdempotentActionInput,
  type Page,
  type ProductDto,
  type ProductQuery,
  type ReservePartInput,
  type ReturnPartInput,
  type StockAdjustmentInput,
  type StockEntryInput,
  type StockMovementDto,
  type StockMovementType,
  type UpdateProductInput,
  type WorkOrderPartsDto,
  type WorkOrderStatus,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { notifyStaff } from '../staff-notices/notify-staff.js';
import { inAmount, orderOf, type SortMap } from '../database/list-query.js';
import { workOrderScope } from '../work-orders/work-order.scope.js';

type Tx = Prisma.TransactionClient;
const { Decimal } = Prisma;

/** Fit parts only with the work order approved or in progress. */
const CONSUMABLE: readonly WorkOrderStatus[] = ['APPROVED', 'IN_PROGRESS'];

const productInclude = { balance: true, supplierRef: { select: { name: true } } } as const;
/** Line received from a supplier; with an order, its line and the work order waiting for it. */
export interface PurchaseEntry {
  productId: string;
  quantity: string;
  unitCost: string;
  deliveryNoteId: string;
  purchaseOrderLineId?: string;
  workOrderId?: string | null;
}

type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

/**
 * Inventory: each stock change is an immutable movement plus an atomic UPDATE of StockBalance in the same
 * transaction. The UPDATE locks the product's row (serialises concurrent operations) and the table's CHECK
 * rejects negative available or physical stock. See docs/adr/0005.
 */
/** Sortable inventory columns (`orden` in the URL). */
const PRODUCT_SORTS: SortMap<Prisma.ProductOrderByWithRelationInput> = {
  sku: (dir) => [{ sku: dir }],
  name: (dir) => [{ name: dir }, { id: 'asc' }],
  price: (dir) => [{ sellPrice: dir }, { id: 'asc' }],
  category: (dir) => [{ category: { sort: dir, nulls: 'last' } }, { name: 'asc' }],
  supplier: (dir) => [{ supplierRef: { name: dir } }, { name: 'asc' }],
};

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get viewCost() {
    return can(this.user, 'inventory.viewCost');
  }

  // Catalogue

  async list(query: ProductQuery): Promise<Page<ProductDto>> {
    const { page, pageSize, q, lowStock, active } = query;
    const { organizationId } = this.user;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const low = lowStock ? await this.lowStockIds() : undefined;
    const where: Prisma.ProductWhereInput = {
      organizationId,
      ...(active !== undefined && { active }),
      ...(contains && { OR: [{ sku: contains }, { name: contains }, { barcode: { equals: q } }, { manufacturerRef: contains }, { brand: contains }, { model: contains }] }),
      ...(low && { id: { in: low } }),
      ...(inAmount(query) && { sellPrice: inAmount(query) }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.product.findMany({
        where,
        include: productInclude,
        orderBy: orderOf(PRODUCT_SORTS, query, [{ active: 'desc' }, { name: 'asc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.product.count({ where }),
    ]);
    return { items: items.map((p) => this.toDto(p)), total, page, pageSize };
  }

  /** Available ≤ minimum (Prisma does not compare columns with each other). */
  private async lowStockIds() {
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Product" p JOIN "StockBalance" b ON b."organizationId" = p."organizationId" AND b."productId" = p.id
      WHERE p."organizationId" = ${this.user.organizationId}::uuid AND p.active AND p."minStock" > 0
        AND b."onHand" - b.reserved <= p."minStock"`;
    return rows.map((r) => r.id);
  }

  async get(id: string): Promise<ProductDto> {
    const product = await this.prisma.client.product.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: productInclude,
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.toDto(product);
  }

  // ponytail: last 100 movements; paginate when a product has a long history.
  async movements(id: string): Promise<StockMovementDto[]> {
    const { organizationId } = this.user;
    await this.get(id);
    const rows = await this.prisma.client.stockMovement.findMany({
      // The mechanic does not see movements of work orders not assigned to them.
      where: { organizationId, productId: id, OR: [{ workOrderId: null }, { workOrder: workOrderScope(this.user) }] },
      include: { actor: { select: { name: true } }, workOrder: { select: { number: true } }, invoice: { select: { series: true, number: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    const viewInvoices = can(this.user, 'billing.view');
    return rows.map((m) => ({
      id: m.id,
      type: m.type,
      productId: m.productId,
      workOrderId: m.workOrderId,
      workOrderCode: m.workOrder ? workOrderCode(m.workOrder.number) : null,
      invoiceId: viewInvoices ? m.invoiceId : null,
      invoiceCode: viewInvoices && m.invoice ? invoiceCode(m.invoice.series, m.invoice.number) : null,
      onHandDelta: m.onHandDelta.toString(),
      reservedDelta: m.reservedDelta.toString(),
      unitCost: this.viewCost ? (m.unitCost?.toString() ?? null) : null,
      reason: m.reason,
      referenceId: m.referenceId,
      actorName: m.actor.name,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async create(input: CreateProductInput) {
    const { organizationId } = this.user;
    await this.assertSupplier(input.supplierId);
    const product = await this.prisma.client.product.create({
      data: { ...input, organizationId, balance: { create: {} } },
      include: productInclude,
    });
    return this.toDto(product);
  }

  async update(id: string, input: UpdateProductInput) {
    await this.get(id);
    await this.assertSupplier(input.supplierId);
    const product = await this.prisma.client.product.update({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      data: input,
      include: productInclude,
    });
    return this.toDto(product);
  }

  /** The usual supplier must be from the same workshop (the composite foreign key prevents it too). */
  private async assertSupplier(supplierId: string | null | undefined) {
    if (!supplierId) return;
    const exists = await this.prisma.client.supplier.count({ where: { organizationId: this.user.organizationId, id: supplierId } });
    if (!exists) throw new NotFoundException('Supplier not found');
  }

  /** Only if nothing uses it: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async remove(id: string) {
    await this.get(id);
    await this.prisma.client.product.delete({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
  }

  // Warehouse movements

  async entry(id: string, input: StockEntryInput) {
    await this.idempotent(input.idempotencyKey, 'ENTRY', async (tx) => {
      await this.applyBalance(tx, id, input.quantity, '0', input.unitCost);
      await this.movement(tx, { type: 'ENTRY', productId: id, onHandDelta: input.quantity, unitCost: input.unitCost, reason: input.reason ?? null }, input.idempotencyKey);
    });
    return this.get(id);
  }

  /** Opening balance of products just created in the same transaction (import): their balance row and, if there is stock, their entry. */
  async openingStock(tx: Tx, lines: { productId: string; quantity: string; unitCost: string }[]) {
    const { organizationId, id: actorUserId } = this.user;
    await tx.stockBalance.createMany({ data: lines.map((l) => ({ organizationId, productId: l.productId, onHand: l.quantity, avgCost: Number(l.quantity) ? l.unitCost : '0' })) });
    await tx.stockMovement.createMany({
      data: lines
        .filter((l) => Number(l.quantity))
        .map((l) => ({ organizationId, actorUserId, type: 'ENTRY' as const, productId: l.productId, onHandDelta: l.quantity, reservedDelta: '0', unitCost: l.unitCost, reason: 'Existencias al importar' })),
    });
  }

  async adjust(id: string, input: StockAdjustmentInput) {
    await this.idempotent(input.idempotencyKey, 'ADJUST', async (tx) => {
      const avgCost = await this.applyBalance(tx, id, input.quantity, '0');
      await this.movement(tx, { type: 'ADJUST', productId: id, onHandDelta: input.quantity, unitCost: avgCost, reason: input.reason }, input.idempotencyKey);
      const { organizationId, id: actorUserId } = this.user;
      await tx.auditEvent.create({
        data: { organizationId, actorUserId, action: 'stock.adjust', resourceType: 'Product', resourceId: id, reason: input.reason, after: { quantity: input.quantity } },
      });
    });
    return this.get(id);
  }

  /**
   * Goods entries from a supplier in one transaction: `run` applies its changes and calls `entry` for each line
   * received. If the line is for an open work order, what is received is reserved for it. The key goes on the first
   * movement, so a retry with the same key does nothing.
   */
  async purchaseEntries(
    key: string,
    reason: string,
    run: (tx: Tx, entry: (line: PurchaseEntry) => Promise<void>) => Promise<void>,
  ) {
    await this.idempotent(key, 'ENTRY', async (tx) => {
      let first = true;
      const waiting = new Set<string>();
      await run(tx, async ({ productId, quantity, unitCost, purchaseOrderLineId, deliveryNoteId, workOrderId }) => {
        await this.applyBalance(tx, productId, quantity, '0', unitCost);
        await this.movement(tx, { type: 'ENTRY', productId, onHandDelta: quantity, unitCost, purchaseOrderLineId, deliveryNoteId, reason }, first ? key : null);
        first = false;
        if (workOrderId && (await this.reserveReceived(tx, workOrderId, productId, quantity))) waiting.add(workOrderId);
      });
      // One per order, even if several parts arrive.
      for (const workOrderId of waiting) {
        await notifyStaff(tx, 'PARTS_ARRIVED', { organizationId: this.user.organizationId, workOrderId, actor: this.user }, { assigned: true, permission: 'workOrders.manage' });
      }
    });
  }

  /** Locks the work order so that it is not closed at the same time; if it is already closed, what is received stays free in the warehouse. */
  private async reserveReceived(tx: Tx, workOrderId: string, productId: string, quantity: string) {
    const { organizationId } = this.user;
    const [workOrder] = await tx.$queryRaw<{ status: WorkOrderStatus }[]>`
      SELECT status::text FROM "WorkOrder" WHERE "organizationId" = ${organizationId}::uuid AND id = ${workOrderId}::uuid FOR UPDATE`;
    if (!workOrder || CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) return false;
    await this.reserveIn(tx, workOrderId, productId, quantity);
    return true;
  }

  /** Reserves for the work order, within the caller's transaction, if there is any available; otherwise it touches nothing and returns false. */
  async reserveAvailable(tx: Tx, workOrderId: string, productId: string, quantity: string) {
    const free = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "StockBalance" WHERE "organizationId" = ${this.user.organizationId}::uuid AND "productId" = ${productId}::uuid
        AND "onHand" - "reserved" >= ${quantity}::numeric FOR UPDATE`;
    if (free.length) await this.reserveIn(tx, workOrderId, productId, quantity);
    return free.length > 0;
  }

  private async reserveIn(tx: Tx, workOrderId: string, productId: string, quantity: string) {
    const { organizationId } = this.user;
    await this.applyBalance(tx, productId, '0', quantity);
    const reservation = await tx.reservation.create({ data: { organizationId, workOrderId, productId, quantity } });
    await this.movement(tx, { type: 'RESERVE', productId, workOrderId, reservationId: reservation.id, reservedDelta: quantity }, null);
  }

  /**
   * Warehouse exit for a machinery intervention, in `run`'s transaction: `consume` deducts each
   * part and returns its average cost, which the intervention stores. Idempotent through the first movement's key.
   */
  async machineConsumption(
    key: string,
    reason: string,
    run: (tx: Tx, consume: (line: { productId: string; quantity: string; interventionId: string }) => Promise<string>) => Promise<void>,
  ) {
    await this.idempotent(key, 'CONSUME', async (tx) => {
      let first = true;
      await run(tx, async ({ productId, quantity, interventionId }) => {
        const avgCost = await this.applyBalance(tx, productId, `-${quantity}`, '0');
        await this.movement(tx, { type: 'CONSUME', productId, onHandDelta: `-${quantity}`, unitCost: avgCost, interventionId, reason }, first ? key : null);
        first = false;
        return avgCost;
      });
    });
  }

  /**
   * Sale with an invoice without a work order, in the transaction that issues it (it is issued only once, so it carries no key).
   * One movement per product and always in the same order, so that two simultaneous sales do not deadlock.
   */
  async invoiceSale(tx: Tx, invoiceId: string, lines: { productId: string; quantity: Prisma.Decimal }[]) {
    for (const [productId, quantity] of sumByProduct(lines)) {
      await this.assertAvailable(tx, productId, quantity, 'the invoice has');
      const avgCost = await this.applyBalance(tx, productId, quantity.neg().toString(), '0');
      await this.movement(tx, { type: 'CONSUME', productId, invoiceId, onHandDelta: quantity.neg().toString(), unitCost: avgCost }, null);
    }
  }

  /** Parts returning with a credit note, at the cost they left with and without exceeding what the original invoice sold. */
  async invoiceReturn(tx: Tx, invoiceId: string, soldWithId: string, lines: { productId: string; quantity: Prisma.Decimal }[]) {
    const { organizationId } = this.user;
    for (const [productId, negative] of sumByProduct(lines)) {
      const quantity = negative.neg();
      const sale = await tx.stockMovement.findFirst({ where: { organizationId, invoiceId: soldWithId, productId, type: 'CONSUME' } });
      const sold = sale ? sale.onHandDelta.neg() : new Decimal(0);
      if (!sale || quantity.gt(sold)) throw new ConflictException(`No more parts than were sold in the invoice can go back to the warehouse (${sold.toString()})`);
      const unitCost = sale.unitCost?.toString();
      await this.applyBalance(tx, productId, quantity.toString(), '0', unitCost);
      await this.movement(tx, { type: 'RETURN', productId, invoiceId, onHandDelta: quantity.toString(), unitCost, referenceId: sale.id }, null);
    }
  }

  /**
   * Return to the supplier of what came in with a delivery note, at its purchase cost and without exceeding what arrived.
   * `createNote` creates the return's delivery note in the same transaction; idempotent by key.
   */
  async supplierReturn(key: string, reason: string, createNote: (tx: Tx) => Promise<string>, lines: { entry: Prisma.StockMovementGetPayload<object>; quantity: string }[]) {
    await this.idempotent(key, 'SUPPLIER_RETURN', async (tx) => {
      const deliveryNoteId = await createNote(tx);
      // Always in the same order, so that two simultaneous returns do not deadlock.
      const sorted = [...lines].sort((a, b) => a.entry.productId.localeCompare(b.entry.productId));
      for (const [i, { entry, quantity }] of sorted.entries()) {
        // Locks the product's balance: what is added up afterwards no longer changes.
        await this.assertAvailable(tx, entry.productId, new Decimal(quantity), 'you want to return');
        const { _sum } = await tx.stockMovement.aggregate({ where: { referenceId: entry.id, type: 'SUPPLIER_RETURN' }, _sum: { onHandDelta: true } });
        const left = entry.onHandDelta.plus(_sum.onHandDelta ?? 0);
        if (left.lt(quantity)) throw new ConflictException(`Only ${left.toString()} of that line are left to return`);
        const unitCost = entry.unitCost?.toString();
        await this.applyBalance(tx, entry.productId, `-${quantity}`, '0', unitCost);
        await this.movement(
          tx,
          { type: 'SUPPLIER_RETURN', productId: entry.productId, onHandDelta: `-${quantity}`, unitCost, reason, referenceId: entry.id, deliveryNoteId, purchaseOrderLineId: entry.purchaseOrderLineId },
          i ? null : key,
        );
      }
    });
  }

  /** Locks the product's balance and says what is missing if there is not enough unreserved. */
  private async assertAvailable(tx: Tx, productId: string, quantity: Prisma.Decimal, wanted: string) {
    const [free] = await tx.$queryRaw<{ sku: string; available: Prisma.Decimal }[]>`
      SELECT p.sku, b."onHand" - b.reserved AS available FROM "StockBalance" b
      JOIN "Product" p ON p."organizationId" = b."organizationId" AND p.id = b."productId"
      WHERE b."organizationId" = ${this.user.organizationId}::uuid AND b."productId" = ${productId}::uuid FOR UPDATE OF b`;
    if (!free) throw new NotFoundException('Product not found');
    if (quantity.gt(free.available)) throw new ConflictException(`Not enough of ${free.sku}: ${free.available.toString()} available, ${wanted}: ${quantity.toString()}`);
  }

  // Parts of a work order

  async workOrderParts(workOrderId: string): Promise<WorkOrderPartsDto> {
    await this.findWorkOrder(workOrderId);
    const orderLines = await this.prisma.client.purchaseOrderLine.findMany({
      where: { organizationId: this.user.organizationId, workOrderId, purchaseOrder: { status: { not: 'CANCELLED' } } },
      include: { product: { select: { sku: true, name: true, unit: true } }, purchaseOrder: { omit: { pdf: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const ordered = orderLines.map((l) => ({
      id: l.id,
      ...l.product,
      quantity: l.quantity.toString(),
      received: l.received.toString(),
      purchaseOrderId: l.purchaseOrderId,
      purchaseOrderCode: purchaseOrderCode(l.purchaseOrder.number),
      purchaseOrderStatus: l.purchaseOrder.status,
      expectedAt: l.purchaseOrder.expectedAt?.toISOString() ?? null,
    }));
    const rows = await this.prisma.client.reservation.findMany({
      where: { organizationId: this.user.organizationId, workOrderId },
      include: {
        product: { select: { sku: true, name: true, unit: true, sellPrice: true } },
        movements: { where: { type: 'CONSUME' }, include: { returns: { select: { onHandDelta: true } } } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    let cost = new Decimal(0);
    const parts = rows.map((r) => {
      const consume = r.movements[0];
      let consumption = null;
      if (consume) {
        const returned = consume.returns.reduce((sum, m) => sum.plus(m.onHandDelta), new Decimal(0));
        const net = consume.onHandDelta.neg().minus(returned);
        cost = cost.plus(net.times(consume.unitCost ?? 0));
        consumption = { id: consume.id, unitCost: this.viewCost ? (consume.unitCost?.toString() ?? null) : null, returnable: net.toString() };
      }
      return {
        id: r.id,
        status: r.status,
        productId: r.productId,
        sku: r.product.sku,
        name: r.product.name,
        unit: r.product.unit,
        quantity: r.quantity.toString(),
        sellPrice: r.product.sellPrice.toFixed(2),
        consumption,
      };
    });
    return { parts, ordered, materialCost: this.viewCost ? cost.toFixed(2) : null };
  }

  async reserve(workOrderId: string, input: ReservePartInput) {
    const { organizationId } = this.user;
    const workOrder = await this.findWorkOrder(workOrderId);
    if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) throw new ConflictException('The work order is closed');
    const product = await this.prisma.client.product.findUnique({ where: { organizationId_id: { organizationId, id: input.productId } } });
    if (!product) throw new NotFoundException('Product not found');
    if (!product.active) throw new ConflictException('The product is no longer active');

    await this.idempotent(input.idempotencyKey, 'RESERVE', async (tx) => {
      await this.applyBalance(tx, product.id, '0', input.quantity);
      const reservation = await tx.reservation.create({
        data: { organizationId, workOrderId, productId: product.id, quantity: input.quantity },
      });
      await this.movement(
        tx,
        { type: 'RESERVE', productId: product.id, workOrderId, reservationId: reservation.id, reservedDelta: input.quantity },
        input.idempotencyKey,
      );
    });
    return this.workOrderParts(workOrderId);
  }

  async consume(reservationId: string, input: IdempotentActionInput) {
    const reservation = await this.findReservation(reservationId);
    await this.idempotent(input.idempotencyKey, 'CONSUME', async (tx) => {
      if (!CONSUMABLE.includes(reservation.workOrder.status)) throw new ConflictException('Parts are only fitted with the work order approved or in progress');
      await this.closeReservation(tx, reservation.id, 'CONSUMED');
      const qty = reservation.quantity.toString();
      const avgCost = await this.applyBalance(tx, reservation.productId, `-${qty}`, `-${qty}`);
      await this.movement(
        tx,
        { type: 'CONSUME', productId: reservation.productId, workOrderId: reservation.workOrderId, reservationId: reservation.id, onHandDelta: `-${qty}`, reservedDelta: `-${qty}`, unitCost: avgCost },
        input.idempotencyKey,
      );
    });
    return this.workOrderParts(reservation.workOrderId);
  }

  async release(reservationId: string, input: IdempotentActionInput) {
    const reservation = await this.findReservation(reservationId);
    await this.idempotent(input.idempotencyKey, 'RELEASE', (tx) => this.releaseOne(tx, reservation, input.idempotencyKey));
    return this.workOrderParts(reservation.workOrderId);
  }

  /** When cancelling the work order: releases all its active reservations within the status change transaction. */
  async releaseAll(tx: Tx, workOrderId: string) {
    const active = await tx.reservation.findMany({ where: { organizationId: this.user.organizationId, workOrderId, status: 'ACTIVE' } });
    for (const reservation of active) await this.releaseOne(tx, reservation, null);
  }

  private async releaseOne(tx: Tx, reservation: { id: string; productId: string; workOrderId: string; quantity: Prisma.Decimal }, key: string | null) {
    await this.closeReservation(tx, reservation.id, 'RELEASED');
    const qty = `-${reservation.quantity.toString()}`;
    await this.applyBalance(tx, reservation.productId, '0', qty);
    await this.movement(
      tx,
      { type: 'RELEASE', productId: reservation.productId, workOrderId: reservation.workOrderId, reservationId: reservation.id, reservedDelta: qty },
      key,
    );
  }

  /** Return to the warehouse of what was taken and not used, at the original consumption cost. */
  async returnPart(consumeId: string, input: ReturnPartInput) {
    const { organizationId } = this.user;
    const consume = await this.prisma.client.stockMovement.findUnique({ where: { id: consumeId } });
    if (!consume || consume.organizationId !== organizationId || consume.type !== 'CONSUME' || !consume.workOrderId) {
      throw new NotFoundException('Usage not found');
    }
    const workOrder = await this.findWorkOrder(consume.workOrderId);
    // With the work order in quality control, closed or invoiced, the material no longer changes.
    if (workOrder.status === 'QUALITY_CHECK' || CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) {
      throw new ConflictException('The work order no longer allows returns');
    }
    await this.idempotent(input.idempotencyKey, 'RETURN', async (tx) => {
      // The balance UPDATE locks the product: two simultaneous returns cannot exceed what was consumed.
      await this.applyBalance(tx, consume.productId, input.quantity, '0', consume.unitCost?.toString());
      const returned = await tx.stockMovement.aggregate({ where: { referenceId: consume.id }, _sum: { onHandDelta: true } });
      const returnable = consume.onHandDelta.neg().minus(returned._sum.onHandDelta ?? 0);
      if (returnable.lt(input.quantity)) throw new ConflictException(`Only ${returnable.toString()} of that usage are left to return`);
      await this.movement(
        tx,
        {
          type: 'RETURN',
          productId: consume.productId,
          workOrderId: consume.workOrderId,
          reservationId: consume.reservationId,
          onHandDelta: input.quantity,
          unitCost: consume.unitCost?.toString() ?? null,
          reason: input.reason ?? null,
          referenceId: consume.id,
        },
        input.idempotencyKey,
      );
    });
    return this.workOrderParts(consume.workOrderId);
  }

  // Internal pieces

  /**
   * Applies the movement only once per key: if it already exists, it does nothing and the caller returns the current state.
   * Two simultaneous requests with the same key: one inserts and the other clashes with the unique index and is treated the same.
   */
  private async idempotent(key: string, type: StockMovementType, run: (tx: Tx) => Promise<void>) {
    const { organizationId } = this.user;
    const existing = () =>
      this.prisma.client.stockMovement.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: key } } });
    const check = (found: { type: StockMovementType } | null) => {
      if (found && found.type !== type) throw new UnprocessableEntityException('That idempotency key was already used for another operation');
      return !!found;
    };
    if (check(await existing())) return;
    try {
      await this.prisma.client.$transaction(run);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && check(await existing())) return;
      throw error;
    }
  }

  /**
   * Atomic UPDATE of the balance. With `entryCost` it recomputes the weighted average cost: it comes in at that cost or, with a negative
   * quantity (return to the supplier), stops counting at that cost, unless the result were negative. Returns the resulting average cost.
   */
  private async applyBalance(tx: Tx, productId: string, onHandDelta: string, reservedDelta: string, entryCost?: string) {
    const cost = entryCost ?? null;
    const rows = await tx.$queryRaw<{ avgCost: string }[]>`
      UPDATE "StockBalance" SET
        "avgCost" = CASE
          WHEN ${cost}::numeric IS NOT NULL AND "onHand" + ${onHandDelta}::numeric > 0
            AND "onHand" * "avgCost" + ${onHandDelta}::numeric * ${cost}::numeric >= 0
          THEN ("onHand" * "avgCost" + ${onHandDelta}::numeric * ${cost}::numeric) / ("onHand" + ${onHandDelta}::numeric)
          ELSE "avgCost" END,
        "onHand" = "onHand" + ${onHandDelta}::numeric,
        "reserved" = "reserved" + ${reservedDelta}::numeric,
        "version" = "version" + 1,
        "updatedAt" = now()
      WHERE "organizationId" = ${this.user.organizationId}::uuid AND "productId" = ${productId}::uuid
      RETURNING "avgCost"::text AS "avgCost"`;
    if (!rows.length) throw new NotFoundException('Product not found');
    return rows[0].avgCost;
  }

  private movement(
    tx: Tx,
    data: Omit<Prisma.StockMovementUncheckedCreateInput, 'organizationId' | 'actorUserId' | 'onHandDelta' | 'reservedDelta'> & {
      onHandDelta?: string;
      reservedDelta?: string;
    },
    idempotencyKey: string | null,
  ) {
    return tx.stockMovement.create({
      data: {
        onHandDelta: '0',
        reservedDelta: '0',
        ...data,
        organizationId: this.user.organizationId,
        actorUserId: this.user.id,
        idempotencyKey,
      },
    });
  }

  /** Optimistic lock: only one request moves the reservation from ACTIVE to its final state. */
  private async closeReservation(tx: Tx, id: string, status: 'CONSUMED' | 'RELEASED') {
    const changed = await tx.reservation.updateMany({ where: { organizationId: this.user.organizationId, id, status: 'ACTIVE' }, data: { status } });
    if (!changed.count) throw new ConflictException('That part is no longer reserved');
  }

  private async findWorkOrder(id: string) {
    const workOrder = await this.prisma.client.workOrder.findFirst({ where: { AND: [workOrderScope(this.user), { id }] } });
    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }

  private async findReservation(id: string) {
    const reservation = await this.prisma.client.reservation.findFirst({
      where: { organizationId: this.user.organizationId, id, workOrder: workOrderScope(this.user) },
      include: { workOrder: { select: { status: true } } },
    });
    if (!reservation) throw new NotFoundException('Part not found');
    return reservation;
  }

  private toDto(p: ProductRow): ProductDto {
    const onHand = p.balance?.onHand ?? new Decimal(0);
    const reserved = p.balance?.reserved ?? new Decimal(0);
    const available = onHand.minus(reserved);
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      manufacturerRef: p.manufacturerRef,
      category: p.category,
      unit: p.unit,
      brand: p.brand,
      model: p.model,
      supplierId: p.supplierId,
      supplierName: p.supplierRef?.name ?? null,
      barcode: p.barcode,
      // Cost and margin are internal: only with inventory.viewCost, and they never travel to a customer document.
      costPrice: this.viewCost ? (p.costPrice?.toFixed(2) ?? null) : null,
      marginPct: this.viewCost ? marginPct(p.costPrice?.toFixed(2) ?? null, p.sellPrice.toFixed(2)) : null,
      sellPrice: p.sellPrice.toFixed(2),
      minStock: p.minStock.toString(),
      active: p.active,
      onHand: onHand.toString(),
      reserved: reserved.toString(),
      available: available.toString(),
      lowStock: p.active && p.minStock.gt(0) && available.lte(p.minStock),
      avgCost: this.viewCost ? (p.balance?.avgCost.toString() ?? '0') : null,
    };
  }
}

/** Adds up each product's lines, sorted by product. */
function sumByProduct(lines: { productId: string; quantity: Prisma.Decimal }[]) {
  const totals = new Map<string, Prisma.Decimal>();
  for (const { productId, quantity } of lines) totals.set(productId, (totals.get(productId) ?? new Decimal(0)).plus(quantity));
  return [...totals].sort(([a], [b]) => a.localeCompare(b));
}
