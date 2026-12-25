import * as z from 'zod';
import { idempotencyKey, optionalText } from './fields.js';
import type { DeliveryStatus, SkipReason } from './notifications.js';
import { quantitySchema, unitCostSchema } from './inventory.js';
import { deliveryNoteFields } from './payables.js';
import { listQuerySchema } from './pagination.js';

// Purchasing

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1).max(160),
  taxId: optionalText(20),
  email: optionalText(160).pipe(z.email().nullish()),
  phone: optionalText(30),
  contactName: optionalText(120),
  leadTimeDays: z.coerce.number().int().min(0).max(365).nullish(),
  /** Days to pay its invoices; without it, 30. */
  paymentTermsDays: z.coerce.number().int().min(0).max(365).nullish(),
  notes: optionalText(1000),
  active: z.boolean().optional(),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export const updateSupplierSchema = createSupplierSchema.partial();
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export interface SupplierDto {
  id: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  contactName: string | null;
  leadTimeDays: number | null;
  paymentTermsDays: number | null;
  notes: string | null;
  active: boolean;
}

export const PURCHASE_ORDER_STATUSES = ['DRAFT', 'SENT', 'PARTIAL', 'RECEIVED', 'CANCELLED'] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];
export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Borrador',
  SENT: 'Enviado',
  PARTIAL: 'Recibido en parte',
  RECEIVED: 'Recibido',
  CANCELLED: 'Anulado',
};
/** Orders still waiting for goods. */
export const OPEN_PURCHASE_ORDER_STATUSES: readonly PurchaseOrderStatus[] = ['SENT', 'PARTIAL'];

export const purchaseOrderCode = (n: number) => `PC-${String(n).padStart(5, '0')}`;

export const createPurchaseOrderSchema = z.object({
  supplierId: z.uuid(),
  expectedAt: z.iso.datetime().nullish(),
  notes: optionalText(1000),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export const updatePurchaseOrderSchema = createPurchaseOrderSchema.partial();
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

/** Sends the order to the supplier with its PDF; as a draft, it also marks it as sent. */
export const emailPurchaseOrderSchema = z.object({
  to: z.string().trim().max(160).pipe(z.email()),
  message: z.string().trim().min(1).max(4000),
  idempotencyKey,
});
export type EmailPurchaseOrderInput = z.infer<typeof emailPurchaseOrderSchema>;

/** `workOrderId`: work order waiting for the part; on receipt it is reserved for it. */
export const purchaseOrderLineSchema = z.object({ productId: z.uuid(), quantity: quantitySchema, unitCost: unitCostSchema, workOrderId: z.uuid().nullish() });
export type PurchaseOrderLineInput = z.infer<typeof purchaseOrderLineSchema>;

/** Ordering a part from the work order: it goes to its supplier's draft order (or to a new one). */
export const orderPartSchema = z.object({
  productId: z.uuid(),
  quantity: quantitySchema,
  /** By default, the part's usual supplier. */
  supplierId: z.uuid().nullish(),
  /** By default, the catalogue's purchase price or, if there is none, the average cost. */
  unitCost: unitCostSchema.nullish(),
});
export type OrderPartInput = z.infer<typeof orderPartSchema>;

export const receivePurchaseOrderSchema = deliveryNoteFields.extend({
  lines: z.array(z.object({ lineId: z.uuid(), quantity: quantitySchema })).min(1).max(200),
  idempotencyKey,
});
export type ReceivePurchaseOrderInput = z.infer<typeof receivePurchaseOrderSchema>;

export const purchaseOrderQuerySchema = listQuerySchema.extend({
  status: z.enum(PURCHASE_ORDER_STATUSES).optional(),
  open: z.stringbool().optional(),
  supplierId: z.uuid().optional(),
});
export type PurchaseOrderQuery = z.infer<typeof purchaseOrderQuerySchema>;

export interface PurchaseOrderSummaryDto {
  id: string;
  code: string;
  status: PurchaseOrderStatus;
  supplierId: string;
  supplierName: string;
  lineCount: number;
  /** Sum of quantity × cost, without VAT. */
  total: string;
  expectedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface PurchaseOrderLineDto {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  unit: string;
  quantity: string;
  received: string;
  unitCost: string;
  workOrderId: string | null;
  workOrderCode: string | null;
}

export interface PurchaseOrderDto extends PurchaseOrderSummaryDto {
  sentAt: string | null;
  createdByName: string;
  lines: PurchaseOrderLineDto[];
  /** Sendings by email to the supplier, latest first. */
  emails: { id: string; to: string | null; status: DeliveryStatus; skipReason: SkipReason | null; at: string }[];
}
