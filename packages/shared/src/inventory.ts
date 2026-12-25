import * as z from 'zod';
import { moneySchema } from './employees.js';
import { listQuerySchema } from './pagination.js';
import { idempotencyKey } from './fields.js';
import { workOrderCode } from './work-orders.js';
import { type PurchaseOrderStatus } from './purchasing.js';

// Inventory

/** Positive decimal quantity (up to 3 decimals): litres, metres or units. */
export const quantitySchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,9}(\.\d{1,3})?$/, 'Invalid quantity'))
  .refine((v) => Number(v) > 0, 'The quantity must be more than 0');

/** Unit cost: up to 4 decimals. */
export const unitCostSchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,8}(\.\d{1,4})?$/, 'Invalid cost'));


export const normalizeSku = (sku: string) => sku.toUpperCase().replace(/\s/g, '');

/** Margin over the purchase price: (sale - purchase) / purchase, in % with one decimal. */
export function marginPct(cost: string | null | undefined, sell: string): string | null {
  const c = Number(cost);
  if (!cost || !Number.isFinite(c) || c <= 0) return null;
  return (((Number(sell) - c) / c) * 100).toFixed(1);
}

export const createProductSchema = z.object({
  sku: z.string().trim().min(1).max(40).transform(normalizeSku),
  name: z.string().trim().min(1).max(160),
  manufacturerRef: z.string().trim().max(80).nullish(),
  category: z.string().trim().max(60).nullish(),
  // Without .default(): editing (partial) would reset them when omitted. The database sets the default values.
  unit: z.string().trim().min(1).max(10).optional(),
  brand: z.string().trim().max(80).nullish(),
  model: z.string().trim().max(80).nullish(),
  supplierId: z.uuid().nullish(),
  barcode: z.string().trim().max(40).nullish(),
  costPrice: moneySchema.nullish(),
  sellPrice: moneySchema,
  minStock: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^\d{1,9}(\.\d{1,3})?$/)).optional(),
  active: z.boolean().optional(),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema.partial();
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productQuerySchema = listQuerySchema.extend({
  lowStock: z.stringbool().optional(),
  active: z.stringbool().optional(),
});
export type ProductQuery = z.infer<typeof productQuerySchema>;

export const stockEntrySchema = z.object({ quantity: quantitySchema, unitCost: unitCostSchema, reason: z.string().trim().max(200).nullish(), idempotencyKey });
export type StockEntryInput = z.infer<typeof stockEntrySchema>;

export const stockAdjustmentSchema = z.object({
  /** Signed: positive adds, negative subtracts. */
  quantity: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.string().trim().regex(/^-?\d{1,9}(\.\d{1,3})?$/, 'Invalid quantity'))
    .refine((v) => Number(v) !== 0, 'The quantity cannot be 0'),
  reason: z.string().trim().min(3).max(200),
  idempotencyKey,
});
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;

export const reservePartSchema = z.object({ productId: z.uuid(), quantity: quantitySchema, idempotencyKey });
export type ReservePartInput = z.infer<typeof reservePartSchema>;

export const idempotentActionSchema = z.object({ idempotencyKey });
export type IdempotentActionInput = z.infer<typeof idempotentActionSchema>;

export const returnPartSchema = z.object({ quantity: quantitySchema, reason: z.string().trim().max(200).nullish(), idempotencyKey });
export type ReturnPartInput = z.infer<typeof returnPartSchema>;

export const STOCK_MOVEMENT_TYPES = ['ENTRY', 'ADJUST', 'RESERVE', 'RELEASE', 'CONSUME', 'RETURN', 'SUPPLIER_RETURN'] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];
export const STOCK_MOVEMENT_LABELS: Record<StockMovementType, string> = {
  ENTRY: 'Entrada',
  ADJUST: 'Ajuste',
  RESERVE: 'Reserva',
  RELEASE: 'Liberación',
  CONSUME: 'Consumo',
  RETURN: 'Devolución',
  SUPPLIER_RETURN: 'Devolución al proveedor',
};

export const RESERVATION_STATUSES = ['ACTIVE', 'CONSUMED', 'RELEASED'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  ACTIVE: 'Reservado',
  CONSUMED: 'Montado',
  RELEASED: 'Liberado',
};

/** The same code read in two ways: a 12-digit UPC-A is an EAN-13 with a leading zero, and each reader gives one or the other. */
export function barcodeVariants(code: string): string[] {
  if (/^0\d{12}$/.test(code)) return [code, code.slice(1)];
  return /^\d{12}$/.test(code) ? [code, `0${code}`] : [code];
}

export interface ProductDto {
  id: string;
  sku: string;
  name: string;
  manufacturerRef: string | null;
  category: string | null;
  unit: string;
  brand: string | null;
  model: string | null;
  supplierId: string | null;
  supplierName: string | null;
  barcode: string | null;
  /** Reference purchase price; null if the role does not see costs. It never appears in the customer's documents. */
  costPrice: string | null;
  /** Margin over the purchase price in %, with one decimal; null if the cost is missing or the role does not see it. */
  marginPct: string | null;
  sellPrice: string;
  minStock: string;
  active: boolean;
  onHand: string;
  reserved: string;
  available: string;
  lowStock: boolean;
  /** Weighted average cost; null if the role does not see costs. */
  avgCost: string | null;
}

export interface StockMovementDto {
  id: string;
  type: StockMovementType;
  productId: string;
  workOrderId: string | null;
  workOrderCode: string | null;
  /** Invoice without a work order that sold the part, or its credit note; null if the role does not see invoicing. */
  invoiceId: string | null;
  invoiceCode: string | null;
  onHandDelta: string;
  reservedDelta: string;
  /** null if the role does not see costs. */
  unitCost: string | null;
  reason: string | null;
  referenceId: string | null;
  actorName: string;
  createdAt: string;
}

export interface WorkOrderPartDto {
  /** Reservation the line comes from. */
  id: string;
  status: ReservationStatus;
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: string;
  sellPrice: string;
  /** Consumption, to return: id, historical cost and quantity still returnable. */
  consumption: { id: string; unitCost: string | null; returnable: string } | null;
}

/** Part ordered from a supplier for the work order. */
export interface WorkOrderOrderedPartDto {
  id: string;
  sku: string;
  name: string;
  unit: string;
  quantity: string;
  received: string;
  purchaseOrderId: string;
  purchaseOrderCode: string;
  purchaseOrderStatus: PurchaseOrderStatus;
  expectedAt: string | null;
}

export interface WorkOrderPartsDto {
  parts: WorkOrderPartDto[];
  /** Ordered for this work order, including those already received (not the cancelled ones). */
  ordered: WorkOrderOrderedPartDto[];
  /** Cost of the materials consumed (net of returns) at the cost of the time; null if the role does not see costs. */
  materialCost: string | null;
}
