import * as z from 'zod';
import { documentTotals, PAYMENT_METHODS, type PaymentMethod, type PaymentStatus } from './billing.js';
import { moneySchema } from './employees.js';
import { idempotencyKey, isoInstant, optionalText } from './fields.js';
import { dateOnlySchema } from './fleet.js';
import { quantitySchema, unitCostSchema } from './inventory.js';
import { listQuerySchema } from './pagination.js';

// Supplier delivery notes and invoices (see docs/adr/0014-*)

/** AC, what arrives; DV, what is returned. They share numbering. */
export const deliveryNoteCode = (n: number, isReturn = false) => `${isReturn ? 'DV' : 'AC'}-${String(n).padStart(5, '0')}`;

/** Data on the supplier's paper; also part of receiving an order. */
export const deliveryNoteFields = z.object({
  /** Number of the supplier's delivery note. */
  reference: optionalText(60),
  /** Day it arrived; by default, today in the workshop's zone. */
  receivedOn: dateOnlySchema.nullish(),
  notes: optionalText(1000),
});

/** Goods arriving without an order: the delivery note is recorded with its lines and enters the warehouse. */
export const createDeliveryNoteSchema = deliveryNoteFields.extend({
  supplierId: z.uuid(),
  lines: z.array(z.object({ productId: z.uuid(), quantity: quantitySchema, unitCost: unitCostSchema })).min(1).max(200),
  idempotencyKey,
});
export type CreateDeliveryNoteInput = z.infer<typeof createDeliveryNoteSchema>;

/** The lines are already stock: only the paper's data is corrected. */
export const updateDeliveryNoteSchema = z.object({ reference: optionalText(60), receivedOn: dateOnlySchema.optional(), notes: optionalText(1000) });
export type UpdateDeliveryNoteInput = z.infer<typeof updateDeliveryNoteSchema>;

/** Returning to the supplier part of what arrived with a delivery note. `movementId` is that delivery note's line. */
export const createSupplierReturnSchema = z.object({
  lines: z.array(z.object({ movementId: z.uuid(), quantity: quantitySchema })).min(1).max(200),
  /** Why it is returned; it appears in the document that goes with the goods. */
  reason: z.string().trim().min(3).max(500),
  /** Return or credit number given by the supplier. */
  reference: optionalText(60),
  returnedOn: dateOnlySchema.nullish(),
  idempotencyKey,
});
export type CreateSupplierReturnInput = z.infer<typeof createSupplierReturnSchema>;

export const deliveryNoteQuerySchema = listQuerySchema.extend({
  supplierId: z.uuid().optional(),
  purchaseOrderId: z.uuid().optional(),
  /** Only those not on any invoice yet. */
  uninvoiced: z.stringbool().optional(),
});
export type DeliveryNoteQuery = z.infer<typeof deliveryNoteQuerySchema>;

export interface DeliveryNoteSummaryDto {
  id: string;
  code: string;
  reference: string | null;
  supplierId: string;
  supplierName: string;
  receivedOn: string;
  notes: string | null;
  lineCount: number;
  /** Sum of quantity × cost, without VAT. */
  total: string;
  invoice: { id: string; number: string } | null;
  /** If it is a return, the delivery note it arrived with. Its quantities and amount are negative. */
  returnOf: { id: string; code: string } | null;
}

export interface DeliveryNoteDto extends DeliveryNoteSummaryDto {
  createdByName: string;
  createdAt: string;
  lines: {
    id: string;
    productId: string;
    sku: string;
    name: string;
    unit: string;
    quantity: string;
    unitCost: string;
    purchaseOrder: { id: string; code: string } | null;
    /** What can still be returned to the supplier from this line. */
    returnable: string;
  }[];
  returns: { id: string; code: string }[];
}

/** Payment term of a supplier without its own. */
export const DEFAULT_SUPPLIER_TERMS_DAYS = 30;

const supplierInvoiceFields = z.object({
  /** The supplier's invoice number. */
  number: z.string().trim().min(1).max(60),
  issueDate: dateOnlySchema,
  /** By default, the invoice date plus the supplier's payment term. */
  dueDate: dateOnlySchema.nullish(),
  notes: optionalText(1000),
});
const datesInOrder = (i: { issueDate?: string; dueDate?: string | null }) => !i.issueDate || !i.dueDate || i.dueDate >= i.issueDate;
const datesError = { message: 'The due date cannot be before the invoice', path: ['dueDate'] };

export const createSupplierInvoiceSchema = supplierInvoiceFields.extend({ supplierId: z.uuid() }).refine(datesInOrder, datesError);
export type CreateSupplierInvoiceInput = z.infer<typeof createSupplierInvoiceSchema>;
export const updateSupplierInvoiceSchema = supplierInvoiceFields.refine(datesInOrder, datesError);
export type UpdateSupplierInvoiceInput = z.infer<typeof updateSupplierInvoiceSchema>;

/** Signed: a discount or credit within the invoice subtracts. */
const signedMoney = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^-?\d{1,8}(\.\d{1,2})?$/, 'Invalid amount'));
const taxRate = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/, 'Invalid percentage'))
  .refine((v) => Number(v) <= 100, '100% at most');

/** Tax amount computed from a base, rounded to cents. */
export const taxOf = (base: string, rate: string) => documentTotals([{ net: base, taxRate: rate }]).taxTotal;

export const supplierInvoiceLineSchema = z
  .object({
    concept: z.string().trim().min(1).max(200),
    base: signedMoney,
    taxRate,
    /** Tax amount stated on the invoice; without it, it is computed. A €1 difference is allowed for the supplier's rounding. */
    tax: signedMoney.nullish(),
  })
  .refine((l) => !l.tax || Math.abs(Number(l.tax) - Number(taxOf(l.base, l.taxRate))) <= 1, { message: 'The tax does not match that net amount and VAT rate', path: ['tax'] });
export type SupplierInvoiceLineInput = z.infer<typeof supplierInvoiceLineSchema>;

export const attachDeliveryNoteSchema = z.object({ deliveryNoteId: z.uuid() });
export type AttachDeliveryNoteInput = z.infer<typeof attachDeliveryNoteSchema>;

export const createSupplierPaymentSchema = z.object({
  amount: moneySchema.refine((v) => Number(v) > 0, 'The amount must be more than 0'),
  method: z.enum(PAYMENT_METHODS),
  paidAt: isoInstant.optional(),
  note: optionalText(200),
  idempotencyKey,
});
export type CreateSupplierPaymentInput = z.infer<typeof createSupplierPaymentSchema>;

export const SUPPLIER_INVOICE_STATUSES = ['DRAFT', 'POSTED'] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const supplierInvoiceQuerySchema = listQuerySchema.extend({
  supplierId: z.uuid().optional(),
  status: z.enum(SUPPLIER_INVOICE_STATUSES).optional(),
  /** Registered ones with something left to pay. */
  pending: z.stringbool().optional(),
});
export type SupplierInvoiceQuery = z.infer<typeof supplierInvoiceQuerySchema>;

export interface SupplierInvoiceSummaryDto {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  status: SupplierInvoiceStatus;
  issueDate: string;
  dueDate: string;
  notes: string | null;
  subtotal: string;
  taxTotal: string;
  total: string;
  paid: string;
  balance: string;
  /** null on drafts. */
  paymentStatus: PaymentStatus | null;
  overdue: boolean;
}

export interface SupplierInvoiceDto extends SupplierInvoiceSummaryDto {
  createdByName: string;
  lines: {
    id: string;
    concept: string;
    base: string;
    taxRate: string;
    tax: string;
    /** `total`: what was received with that delivery note, to compare it with what was invoiced. */
    deliveryNote: { id: string; code: string; total: string } | null;
  }[];
  payments: { id: string; amount: string; method: PaymentMethod; paidAt: string; note: string | null; createdByName: string }[];
}

/** Accounts payable: what is pending, what is overdue and what was received but not invoiced yet. */
export interface PayablesSummaryDto {
  pending: string;
  overdue: string;
  overdueCount: number;
  uninvoicedNotes: number;
}
