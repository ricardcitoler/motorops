import * as z from 'zod';
import { moneySchema } from './employees.js';
import { idempotencyKey } from './fields.js';
import { type InspectionItemDto } from './inspections.js';
import { quantitySchema } from './inventory.js';
import { listQuerySchema } from './pagination.js';
import { workOrderCode } from './work-orders.js';
import { type Channel, type DeliveryStatus, type MessageDeliveryDto, type SkipReason } from './notifications.js';

// Invoicing

/**
 * Exact amounts with integers (BigInt), never float. Rounding policy (see docs/adr/0006):
 * - Line: net = quantity × price × (1 − discount %), rounded to cents (half away from zero).
 * - Document: the base of each VAT rate is the sum of its nets; the tax amount is rounded per rate.
 * - Total = bases + tax amounts.
 */
function toUnits(value: string, decimals: number): bigint {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error(`Invalid amount: ${value}`);
  const [, sign, int, frac = ''] = match;
  if (frac.length > decimals && /[1-9]/.test(frac.slice(decimals))) throw new Error(`Too many decimals: ${value}`);
  const units = BigInt(int + frac.slice(0, decimals).padEnd(decimals, '0'));
  return sign ? -units : units;
}

function fromUnits(units: bigint, decimals: number): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(decimals + 1, '0');
  const result = decimals ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits;
  return negative ? `-${result}` : result;
}

/** Integer division rounding half away from zero. */
function divRound(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (2n * (r < 0n ? -r : r) >= d) return q + (n < 0n ? -1n : 1n);
  return q;
}

export function lineNet(quantity: string, unitPrice: string, discountPct = '0'): string {
  // Scales: quantity 10^3, price 10^2, (100 − discount) 10^2 in %, that is 10^4 → product in 10^9; cents 10^2.
  const units = toUnits(quantity, 3) * toUnits(unitPrice, 2) * (10000n - toUnits(discountPct, 2));
  return fromUnits(divRound(units, 10n ** 7n), 2);
}

export interface TaxBreakdown {
  rate: string;
  base: string;
  tax: string;
}

export function documentTotals(lines: { net: string; taxRate: string }[]) {
  const bases = new Map<string, bigint>();
  for (const line of lines) {
    const rate = fromUnits(toUnits(line.taxRate, 2), 2);
    bases.set(rate, (bases.get(rate) ?? 0n) + toUnits(line.net, 2));
  }
  let subtotal = 0n;
  let taxTotal = 0n;
  const taxes: TaxBreakdown[] = [];
  for (const [rate, base] of [...bases].sort(([a], [b]) => Number(a) - Number(b))) {
    const tax = divRound(base * toUnits(rate, 2), 10000n);
    subtotal += base;
    taxTotal += tax;
    taxes.push({ rate, base: fromUnits(base, 2), tax: fromUnits(tax, 2) });
  }
  return { subtotal: fromUnits(subtotal, 2), taxTotal: fromUnits(taxTotal, 2), total: fromUnits(subtotal + taxTotal, 2), taxes };
}

/** Sum of amounts with 2 decimals, exact. */
export const sumMoney = (values: string[]) => fromUnits(values.reduce((sum, v) => sum + toUnits(v, 2), 0n), 2);

/** Merges VAT breakdowns already computed: one entry per rate, without recomputing tax amounts. */
export function sumTaxes(taxes: TaxBreakdown[]): TaxBreakdown[] {
  const rates = [...new Set(taxes.map((x) => x.rate))].sort((a, b) => Number(a) - Number(b));
  return rates.map((rate) => {
    const same = taxes.filter((x) => x.rate === rate);
    return { rate, base: sumMoney(same.map((x) => x.base)), tax: sumMoney(same.map((x) => x.tax)) };
  });
}

export const LINE_KINDS = ['LABOR', 'PART', 'OTHER'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export const LINE_KIND_LABELS: Record<LineKind, string> = { LABOR: 'Mano de obra', PART: 'Recambio', OTHER: 'Otro' };

const percentSchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/, 'Invalid percentage'))
  .refine((v) => Number(v) <= 100, '100% at most');

export const createLineSchema = z.object({
  kind: z.enum(LINE_KINDS),
  description: z.string().trim().min(1).max(200),
  /** Signed: credit notes subtract. */
  quantity: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.string().trim().regex(/^-?\d{1,9}(\.\d{1,3})?$/, 'Invalid quantity'))
    .refine((v) => Number(v) !== 0, 'The quantity cannot be 0'),
  unitPrice: moneySchema,
  discountPct: percentSchema.default('0'),
  taxRate: percentSchema.optional(),
})
  // A line above one billion would overflow the amounts (DECIMAL(12,2)).
  .refine((l) => Math.abs(Number(l.quantity) * Number(l.unitPrice)) < 1e9, { message: 'Amount too high', path: ['unitPrice'] });
export type CreateLineInput = z.infer<typeof createLineSchema>;

/** Invoice made by hand, without a work order: it starts as a draft and lines are added later. */
export const createInvoiceSchema = z.object({ customerId: z.uuid() });
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

/** Warehouse part on an invoice without a work order: price and text come from its record and it is deducted on issuing. */
export const addInvoicePartSchema = z.object({ productId: z.uuid(), quantity: quantitySchema, discountPct: percentSchema.default('0') });
export type AddInvoicePartInput = z.infer<typeof addInvoicePartSchema>;

export const lineStockSchema = z.object({ returnsToStock: z.boolean() });
export type LineStockInput = z.infer<typeof lineStockSchema>;

export const acceptQuoteSchema = z.object({
  /** Who accepts on the customer's side, as they state it. */
  acceptedByName: z.string().trim().min(2).max(120),
  /** How it was accepted: at the front desk, by phone, signed on paper no.… */
  note: z.string().trim().min(3).max(500),
});
export type AcceptQuoteInput = z.infer<typeof acceptQuoteSchema>;

export const rejectQuoteSchema = z.object({ note: z.string().trim().min(3).max(500) });
export type RejectQuoteInput = z.infer<typeof rejectQuoteSchema>;

/** Customer's decision from their link, without a session. */
export const publicAcceptQuoteSchema = z.object({ name: z.string().trim().min(2).max(120) });
export type PublicAcceptQuoteInput = z.infer<typeof publicAcceptQuoteSchema>;
export const publicRejectQuoteSchema = z.object({ note: z.string().trim().max(400).nullish() });
export type PublicRejectQuoteInput = z.infer<typeof publicRejectQuoteSchema>;
/** 32 bytes in base64url, or 64 hexadecimal digits in those sent before the link existed. */
export const QUOTE_TOKEN = /^[A-Za-z0-9_-]{43,64}$/;

export const issueInvoiceSchema = z.object({ sendEmail: z.boolean().default(false) });
export type IssueInvoiceInput = z.infer<typeof issueInvoiceSchema>;

export const rectifyInvoiceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  /** Whether the parts sold on that invoice return to the warehouse; it can be changed line by line on the draft. */
  returnsToStock: z.stringbool().or(z.boolean()).default(false),
});
export type RectifyInvoiceInput = z.infer<typeof rectifyInvoiceSchema>;

export const PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', OTHER: 'Otro' };

export const createPaymentSchema = z.object({
  amount: moneySchema.refine((v) => Number(v) > 0, 'The amount must be more than 0'),
  method: z.enum(PAYMENT_METHODS),
  paidAt: z.iso.datetime({ offset: true }).optional(),
  note: z.string().trim().max(200).nullish(),
  idempotencyKey: z.string().trim().min(8).max(100),
});
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const PAYMENT_STATUSES = ['PENDING', 'PARTIAL', 'PAID'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
/** `RECTIFIED`: cancelled by its credit note without having been fully paid; it owes nothing. */
export type InvoicePaymentStatus = PaymentStatus | 'RECTIFIED';
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = { PENDING: 'Pendiente', PARTIAL: 'Cobro parcial', PAID: 'Pagada' };

export const invoiceQuerySchema = listQuerySchema.extend({ status: z.enum(INVOICE_STATUSES).optional(), open: z.stringbool().optional(), fleetContractId: z.uuid().optional(), customerId: z.uuid().optional() });
export type InvoiceQuery = z.infer<typeof invoiceQuerySchema>;

/** Finished jobs without an invoice; with `noCharge`, those marked as not charged. */
export const uninvoicedQuerySchema = listQuerySchema.extend({ noCharge: z.stringbool().optional() });
export type UninvoicedQuery = z.infer<typeof uninvoicedQuerySchema>;

export const noChargeSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export type NoChargeInput = z.infer<typeof noChargeSchema>;

export interface UninvoicedJobDto {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  plate: string | null;
  serial: string | null;
  vehicleLabel: string;
  /** When it was considered finished. */
  finishedAt: string | null;
  delivered: boolean;
  /** What its invoice would come to, VAT included. */
  total: string;
  noChargeReason: string | null;
}

/** What a customer owes: issued invoices minus what was paid and credited. */
export interface CustomerAccountDto {
  pending: string;
  pendingCount: number;
  /** The part of the above whose due date has passed. */
  overdue: string;
  overdueCount: number;
}

export const QUOTE_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  DRAFT: 'Borrador',
  SENT: 'Enviado',
  ACCEPTED: 'Aceptado',
  REJECTED: 'Rechazado',
  EXPIRED: 'Caducado',
};

/** The series includes the year on issuing (F2026, R2026): numbering starts again every year. */
export const invoiceCode = (series: string, number: number | null) =>
  number === null ? 'Borrador' : `${series}-${String(number).padStart(5, '0')}`;

export interface DocumentLineDto {
  id: string;
  kind: LineKind;
  description: string;
  quantity: string;
  unitPrice: string;
  discountPct: string;
  taxRate: string;
  net: string;
  /** Part chosen from the warehouse; without a work order, issuing the invoice deducts it. */
  fromStock: boolean;
  /** On a credit note without a work order: issuing it returns the part to the warehouse. */
  returnsToStock: boolean;
}

export interface DocumentTotalsDto {
  subtotal: string;
  taxTotal: string;
  total: string;
  taxes: TaxBreakdown[];
}

export interface QuoteDto extends DocumentTotalsDto {
  id: string;
  workOrderId: string;
  workOrderCode: string;
  customerId: string;
  customerName: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  version: number;
  /** EXPIRED: sent and past its validity. */
  status: QuoteStatus;
  validUntil: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  acceptedByName: string | null;
  decisionNote: string | null;
  decidedByName: string | null;
  createdByName: string;
  createdAt: string;
  /** Link for the customer, once sent; only for whoever manages quotes. */
  publicUrl: string | null;
  /** Where it would go if sent now, or why it cannot; only while it can be sent and for whoever manages quotes. */
  recipient: { channel: Channel; to: string; blocked: null } | { channel: null; to: null; blocked: SkipReason } | null;
  /** Sendings to the customer, latest first. Empty on a sent quote: it was marked by hand. */
  deliveries: { id: string; channel: Channel; to: string | null; status: DeliveryStatus; skipReason: SkipReason | null; at: string }[];
  lines: DocumentLineDto[];
  /** Parts in the quote neither reserved nor ordered for the work order. */
  missingParts: string[];
}

/** What the customer sees in their link: nothing internal (no notes, nor who prepared it, nor ids). */
export interface PublicQuoteDto extends DocumentTotalsDto {
  workshop: { name: string; email: string | null; address: string | null; timezone: string; currency: string; logo: string | null };
  locale: 'es' | 'ca' | 'en';
  customerName: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  vehicle: string;
  workOrderCode: string;
  version: number;
  status: QuoteStatus;
  /** A later version was sent: this one can no longer be accepted. */
  superseded: boolean;
  canDecide: boolean;
  validUntil: string | null;
  decidedAt: string | null;
  acceptedByName: string | null;
  lines: Omit<DocumentLineDto, 'id' | 'kind' | 'fromStock' | 'returnsToStock'>[];
  /** The finished inspection sheet, only with the checked points. */
  inspection: { finishedAt: string; items: InspectionItemDto[] } | null;
}

export interface PaymentDto {
  id: string;
  amount: string;
  method: PaymentMethod;
  paidAt: string;
  note: string | null;
  createdByName: string;
}

export interface InvoiceSummaryDto {
  id: string;
  code: string;
  status: InvoiceStatus;
  series: string;
  issuedAt: string | null;
  dueDate: string | null;
  /** null on an invoice made by hand. */
  workOrderId: string | null;
  workOrderCode: string | null;
  /** Instalment of a machinery contract and the days it covers. */
  installment: { contractId: string; contractCode: string; start: string; end: string } | null;
  /** Work on a fleet machine charged on it. */
  intervention: { id: string; code: string } | null;
  customerName: string;
  customerTaxId: string | null;
  subtotal: string;
  taxTotal: string;
  total: string;
  paid: string;
  balance: string;
  /** null on drafts. */
  paymentStatus: InvoicePaymentStatus | null;
  rectifiesId: string | null;
}

export interface InvoiceDto extends InvoiceSummaryDto, DocumentTotalsDto {
  rectifiesCode: string | null;
  rectificationReason: string | null;
  rectifiedById: string | null;
  customerEmail: string | null;
  lines: DocumentLineDto[];
  payments: PaymentDto[];
  /** This invoice's notifications. */
  emails: MessageDeliveryDto[];
  verifactu: BillingRecordDto | null;
}

/** VeriFactu record of an issued invoice (it is not sent to the AEAT). */
export interface BillingRecordDto {
  sequence: number;
  invoiceType: string;
  hash: string;
  previousHash: string | null;
  generatedAt: string;
  qrUrl: string;
  submitted: boolean;
}

/** Check of the workshop's fingerprint chain: brokenAt is the first record that does not match. */
export interface BillingChainDto {
  records: number;
  lastHash: string | null;
  brokenAt: { sequence: number; invoiceNumber: string } | null;
}

export interface WorkOrderBillingDto {
  quotes: { id: string; version: number; status: QuoteStatus; total: string; createdAt: string }[];
  invoices: InvoiceSummaryDto[];
  /** Why it is not charged, if it was marked so. */
  noChargeReason: string | null;
}
