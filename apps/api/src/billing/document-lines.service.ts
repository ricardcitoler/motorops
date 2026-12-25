import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import { documentTotals, lineNet, type CreateLineInput, type DocumentLineDto } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

type Tx = Prisma.TransactionClient;
export type LineData = Omit<Prisma.DocumentLineCreateManyInput, 'organizationId' | 'quoteId' | 'invoiceId' | 'position'>;
type Parent = { quoteId: string } | { invoiceId: string };

/** What quotes and invoices share: their lines, the header totals, the work order they come from and the audit. */
@Injectable()
export class DocumentLinesService {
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

  /** Records the actor in the audit log, within the same transaction. */
  audit(
    tx: Prisma.TransactionClient,
    action: string,
    resourceType: string,
    resourceId: string,
    extra: { reason?: string; after?: Prisma.InputJsonValue } = {},
    { organizationId, id: actorUserId }: { organizationId: string; id: string | null } = this.user,
  ) {
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType, resourceId, ...extra } });
  }

  async linesFromWorkOrder(workOrderId: string, db: Tx = this.db): Promise<LineData[]> {
    const { organizationId } = this.user;
    // One after another: within a transaction they share a connection.
    const org = await db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const tasks = await db.workTask.findMany({ where: { organizationId, workOrderId, billable: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const reservations = await db.reservation.findMany({
      where: { organizationId, workOrderId, status: { not: 'RELEASED' } },
      include: { product: true, movements: { where: { type: 'CONSUME' }, include: { returns: { select: { onHandDelta: true } } } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const lines: LineData[] = tasks.map((t) => laborLine(org, t));
    for (const r of reservations) {
      const consume = r.movements[0];
      const quantity = consume
        ? consume.onHandDelta.neg().minus(consume.returns.reduce((sum, m) => sum.plus(m.onHandDelta), new Prisma.Decimal(0)))
        : r.quantity;
      if (quantity.lte(0)) continue;
      lines.push(partLine(org, r.product, quantity));
    }
    return lines;
  }

  async replaceLines(tx: Tx, parent: Parent, lines: LineData[]) {
    const { organizationId } = this.user;
    await tx.documentLine.deleteMany({ where: { organizationId, ...parent } });
    if (lines.length) {
      await tx.documentLine.createMany({ data: lines.map((l, position) => ({ ...l, ...parent, organizationId, position })) });
    }
    await this.storeTotals(tx, parent);
  }

  /** Adds already computed lines after the existing ones. */
  async appendLines(tx: Tx, parent: Parent, lines: LineData[]) {
    const { organizationId } = this.user;
    const last = await tx.documentLine.aggregate({ where: { organizationId, ...parent }, _max: { position: true } });
    const from = (last._max.position ?? -1) + 1;
    await tx.documentLine.createMany({ data: lines.map((l, i) => ({ ...l, ...parent, organizationId, position: from + i })) });
    await this.storeTotals(tx, parent);
  }

  async addLine(tx: Tx, parent: Parent, input: CreateLineInput) {
    const { organizationId } = this.user;
    const taxRate = input.taxRate ?? (await tx.organization.findUniqueOrThrow({ where: { id: organizationId } })).defaultTaxRate.toString();
    const last = await tx.documentLine.aggregate({ where: { organizationId, ...parent }, _max: { position: true } });
    await tx.documentLine.create({
      data: {
        ...parent,
        organizationId,
        position: (last._max.position ?? -1) + 1,
        kind: input.kind,
        description: input.description,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        discountPct: input.discountPct,
        taxRate,
        net: lineNet(input.quantity, input.unitPrice, input.discountPct),
      },
    });
    await this.storeTotals(tx, parent);
  }

  /** Without VAT in the request, keeps the line's own. */
  async updateLine(tx: Tx, parent: Parent, lineId: string, { kind, description, quantity, unitPrice, discountPct, taxRate }: CreateLineInput) {
    const updated = await tx.documentLine.updateMany({
      where: { organizationId: this.user.organizationId, id: lineId, ...parent },
      data: { kind, description, quantity, unitPrice, discountPct, taxRate, net: lineNet(quantity, unitPrice, discountPct) },
    });
    if (!updated.count) throw new NotFoundException('Line not found');
    await this.storeTotals(tx, parent);
  }

  async deleteLine(tx: Tx, parent: Parent, lineId: string) {
    const deleted = await tx.documentLine.deleteMany({ where: { organizationId: this.user.organizationId, id: lineId, ...parent } });
    if (!deleted.count) throw new NotFoundException('Line not found');
    await this.storeTotals(tx, parent);
  }

  private async storeTotals(tx: Tx, parent: Parent) {
    const { organizationId } = this.user;
    const lines = await tx.documentLine.findMany({ where: { organizationId, ...parent } });
    const { subtotal, taxTotal, total } = documentTotals(lines.map(lineMoney));
    const data = { subtotal, taxTotal, total };
    if ('quoteId' in parent) await tx.quote.update({ where: { organizationId_id: { organizationId, id: parent.quoteId } }, data });
    else await tx.invoice.update({ where: { organizationId_id: { organizationId, id: parent.invoiceId } }, data });
  }

  async findWorkOrder(id: string) {
    const workOrder = await this.db.workOrder.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }
}

type Rates = { laborRate: Prisma.Decimal; defaultTaxRate: Prisma.Decimal };

/** Labour of a task: estimated hours with 3 decimals; without an estimate, 1 h to be adjusted by hand. */
export function laborLine(org: Rates, task: { id?: string; description: string; estimatedMinutes: number | null }): LineData {
  const quantity = task.estimatedMinutes ? new Prisma.Decimal(task.estimatedMinutes).div(60).toDecimalPlaces(3) : new Prisma.Decimal(1);
  return { kind: 'LABOR', description: task.description, quantity, unitPrice: org.laborRate, taxRate: org.defaultTaxRate, net: lineNet(quantity.toString(), org.laborRate.toString()), taskId: task.id };
}

export function partLine(org: Rates, product: { id: string; sku: string; name: string; sellPrice: Prisma.Decimal }, quantity: Prisma.Decimal): LineData {
  return {
    kind: 'PART',
    description: `${product.sku} ${product.name}`,
    quantity,
    unitPrice: product.sellPrice,
    taxRate: org.defaultTaxRate,
    net: lineNet(quantity.toString(), product.sellPrice.toString()),
    productId: product.id,
  };
}

type LineRow = Prisma.DocumentLineGetPayload<object>;

export const lineMoney = (l: LineRow) => ({ net: l.net.toFixed(2), taxRate: l.taxRate.toFixed(2) });

export function toLineDto(l: LineRow): DocumentLineDto {
  return {
    id: l.id,
    kind: l.kind,
    description: l.description,
    quantity: l.quantity.toString(),
    unitPrice: l.unitPrice.toFixed(2),
    discountPct: l.discountPct.toString(),
    taxRate: l.taxRate.toString(),
    net: l.net.toFixed(2),
    fromStock: isStockLine(l),
    returnsToStock: l.returnsToStock,
  };
}

/** Line of a part chosen from the warehouse (and not rewritten afterwards as something else). */
export const isStockLine = (l: LineRow): l is LineRow & { productId: string } => l.kind === 'PART' && l.productId !== null;

export function copyLine(l: LineRow): LineData {
  const { kind, description, quantity, unitPrice, discountPct, taxRate, net, taskId, productId } = l;
  return { kind, description, quantity, unitPrice, discountPct, taxRate, net, taskId, productId };
}
