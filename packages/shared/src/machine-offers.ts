// Offers of catalogue machines: what a salesperson proposes to a customer, with its PDF and its follow-up. See docs/adr/0069.
import * as z from 'zod';
import { type CatalogType } from './catalog.js';
import { moneySchema } from './employees.js';
import { idempotencyKey, optionalText } from './fields.js';
import { BILLING_PERIODS, CONTRACT_TYPES, type BillingPeriod, type ContractType } from './fleet.js';
import { listQuerySchema } from './pagination.js';
import { type DeliveryStatus, type SkipReason } from './notifications.js';

/** EXPIRED is computed: sent, without an answer and past its validity. */
export const MACHINE_OFFER_STATUSES = ['DRAFT', 'SENT', 'EXPIRED', 'ACCEPTED', 'REJECTED'] as const;
export type MachineOfferStatus = (typeof MACHINE_OFFER_STATUSES)[number];

export const machineOfferCode = (n: number) => `OM-${String(n).padStart(5, '0')}`;
/** Days an offer is valid unless stated otherwise. */
export const MACHINE_OFFER_DAYS = 30;

const lineFields = z.object({
  modelId: z.uuid(),
  type: z.enum(CONTRACT_TYPES),
  quantity: z.coerce.number().int().min(1).max(999).default(1),
  /** For each machine, per period (or total, for a sale), before tax. */
  amount: moneySchema,
  billingPeriod: z.enum(BILLING_PERIODS).nullish(),
  /** Term, in months. */
  months: z.coerce.number().int().min(1).max(240).nullish(),
  includesMaintenance: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .default(false),
  /** Mast, battery, accessories, lead time: what the sheet does not say. */
  details: optionalText(1000),
});
const lineRules = (v: { type: ContractType; months?: number | null }, ctx: z.RefinementCtx) => {
  if ((v.type === 'RENTING' || v.type === 'LEASING') && !v.months) ctx.addIssue({ code: 'custom', path: ['months'], message: 'Contract hire and leasing need a term in months' });
  if (v.type === 'SALE' && v.months) ctx.addIssue({ code: 'custom', path: ['months'], message: 'A sale has no term' });
};
export const machineOfferLineSchema = lineFields.superRefine(lineRules);
export type MachineOfferLineInput = z.infer<typeof machineOfferLineSchema>;

const offerFields = z.object({
  customerId: z.uuid(),
  validUntil: z.iso.date().nullish(),
  /** Terms the customer reads. */
  notes: optionalText(2000),
});
/** An offer is created with its first machine. */
export const createMachineOfferSchema = offerFields.extend(lineFields.shape).superRefine(lineRules);
export type CreateMachineOfferInput = z.infer<typeof createMachineOfferSchema>;
export const updateMachineOfferSchema = offerFields.extend({ validUntil: z.iso.date() }).partial();
export type UpdateMachineOfferInput = z.infer<typeof updateMachineOfferSchema>;

const nextContactOn = z.iso.date().nullish();
export const emailMachineOfferSchema = z.object({ to: z.string().trim().max(160).pipe(z.email()), message: z.string().trim().min(1).max(4000), nextContactOn, idempotencyKey });
export type EmailMachineOfferInput = z.infer<typeof emailMachineOfferSchema>;
export const markMachineOfferSentSchema = z.object({ nextContactOn });
export type MarkMachineOfferSentInput = z.infer<typeof markMachineOfferSentSchema>;
/** A call or visit, and when to call again (empty: no need). */
export const machineOfferContactSchema = z.object({ text: z.string().trim().min(1).max(1000), nextContactOn });
export type MachineOfferContactInput = z.infer<typeof machineOfferContactSchema>;
export const acceptMachineOfferSchema = z.object({ note: optionalText(500) });
export type AcceptMachineOfferInput = z.infer<typeof acceptMachineOfferSchema>;
export const rejectMachineOfferSchema = z.object({ note: z.string().trim().min(1).max(500) });
export type RejectMachineOfferInput = z.infer<typeof rejectMachineOfferSchema>;

export const machineOfferQuerySchema = listQuerySchema.extend({
  customerId: z.uuid().optional(),
  status: z.enum(MACHINE_OFFER_STATUSES).optional(),
  /** Open ones with the next contact due today or earlier. */
  due: z.stringbool().optional(),
});
export type MachineOfferQuery = z.infer<typeof machineOfferQuerySchema>;

export interface MachineOfferSummaryDto {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  status: MachineOfferStatus;
  /** "Heli CPD25", one per line and without repeats. */
  machines: string[];
  validUntil: string;
  sentAt: string | null;
  nextContactOn: string | null;
  createdByName: string;
  createdAt: string;
}
export interface MachineOfferLineDto {
  id: string;
  modelId: string;
  model: string;
  catalogType: CatalogType;
  type: ContractType;
  quantity: number;
  amount: string;
  billingPeriod: BillingPeriod;
  months: number | null;
  includesMaintenance: boolean;
  details: string | null;
}
export interface MachineOfferDto extends MachineOfferSummaryDto {
  customerEmail: string | null;
  customerPhone: string | null;
  notes: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: MachineOfferLineDto[];
  /** Contacts, latest first. */
  contacts: { id: string; text: string; authorName: string; at: string }[];
  /** Sendings by email, latest first. */
  emails: { id: string; to: string | null; status: DeliveryStatus; skipReason: SkipReason | null; at: string }[];
}
