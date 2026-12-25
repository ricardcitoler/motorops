import * as z from 'zod';
import { type PaymentMethod, type TaxBreakdown } from './billing.js';
import { isoInstant } from './fields.js';
import { marginPct } from './inventory.js';
import { type VehicleTagDto } from './vehicles.js';
import { type HoldReason, type WorkOrderStatus } from './work-orders.js';

// Reports and dashboard

export const reportQuerySchema = z
  .object({ from: isoInstant, to: isoInstant })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 366 * 86_400_000, {
    message: 'One year at most',
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

/** A calendar quarter: the one containing `day` ("YYYY-MM-DD"), shifted `offset` quarters. `to` is the first day of the next one. */
export function quarterOf(day: string, offset = 0) {
  const index = Number(day.slice(0, 4)) * 4 + Math.floor((Number(day.slice(5, 7)) - 1) / 3) + offset;
  const start = (i: number) => `${Math.floor(i / 4)}-${String((i % 4) * 3 + 1).padStart(2, '0')}-01`;
  return { year: Math.floor(index / 4), quarter: (index % 4) + 1, from: start(index), to: start(index + 1) };
}

/** What the accountant asks for in a period: invoices issued, received and payments, with VAT broken down by rate. */
export interface AdvisorExportDto {
  issued: { code: string; date: string; customerName: string; customerTaxId: string | null; rectifies: string | null; taxes: TaxBreakdown[] }[];
  /** null: whoever exports does not see purchasing. Drafts are left out; `receivedDrafts` says how many are dated in the period. */
  received: { number: string; date: string; supplierName: string; supplierTaxId: string | null; taxes: TaxBreakdown[] }[] | null;
  receivedDrafts: number;
  /** Payments in the period, including those of invoices from earlier periods. */
  payments: { date: string; invoiceCode: string; customerName: string; customerTaxId: string | null; method: PaymentMethod; amount: string; note: string | null }[];
}

/** Direct gross margin of an invoiced work order: tax base invoiced (with credit notes) minus fitted parts and labour at cost. */
export interface WorkOrderMarginDto {
  workOrderId: string;
  code: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  revenue: string;
  partsCost: string;
  laborCost: string;
  margin: string;
  /** margin / tax base invoiced; null if there is no base. */
  marginPct: number | null;
}

/** A work order on today's panel. */
export interface TodayOrder extends VehicleTagDto {
  id: string;
  code: string;
  status: WorkOrderStatus;
  vehicleLabel: string;
  customerName: string;
  promisedAt: string | null;
  late: boolean;
  team: string[];
}
/** Lists cut to `TODAY_LIMIT`; `total` counts them all. */
export interface TodayList<T> {
  items: T[];
  total: number;
}
export const TODAY_LIMIT = 50;
export const CALL_KINDS = ['BOOKING', 'QUOTE', 'READY'] as const;
/** What has to be done today. Each block is null when the role cannot see it. */
/** Fleet machine that needs something: an overdue rental not returned, maintenance already due, the periodic review (also of customers' ones) or the check after a return. */
export interface TodayMachine {
  kind: 'SERVICE' | 'REVIEW' | 'RETURN' | 'CHECK';
  /** null: it is a customer's, and then it carries `vehicleId`. */
  machineId: string | null;
  vehicleId: string | null;
  code: string;
  name: string;
  /** Of the maintenance: its job sheet, its date and its hours. */
  interventionId: string | null;
  plannedFor: string | null;
  dueHours: number | null;
  hourMeter: number | null;
  overdue: boolean;
  /** Of the overdue rental; null otherwise. */
  contract: { id: string; customerName: string; endDate: string } | null;
}
export interface TodayDto {
  /** null: the role does not see the fleet. */
  machines: { items: TodayMachine[]; total: number } | null;
  /** Open machine offers with the next contact due today or earlier. */
  offers: TodayList<{ id: string; code: string; customerName: string; phone: string | null; machines: string[]; nextContactOn: string }> | null;
  /** Promised for today or earlier and not delivered, and those already ready for collection. */
  deliveries: TodayList<TodayOrder>;
  /** Completed over a week ago and not delivered: only how many, so that they do not cover today's. */
  olderFinished: number;
  /** On hold, or in progress with nobody touching them for days. */
  stalled: TodayList<TodayOrder & { holdReason: HoldReason | null; note: string | null; since: string }>;
  /** Appointments requested online, quotes unanswered since yesterday or earlier and ready vehicles whose customer has not been told. */
  calls: TodayList<VehicleTagDto & { id: string; kind: (typeof CALL_KINDS)[number]; name: string; phone: string | null; code: string | null; workOrderId: string | null; since: string }> | null;
  /** Orders expected today or earlier. */
  arrivals: TodayList<{ id: string; code: string; supplierName: string; expectedAt: string; late: boolean; products: string[]; workOrders: (VehicleTagDto & { id: string; code: string })[] }> | null;
}

/** Each block is null when the role cannot see it. */
export interface OverviewDto {
  workOrdersByStatus: { status: WorkOrderStatus; count: number }[];
  appointmentsToday: number | null;
  /** Appointments requested online waiting for the front desk. */
  bookingRequests: number | null;
  lowStock: { id: string; sku: string; name: string; available: string; minStock: string; unit: string }[] | null;
  billing: { invoicedNet: string; invoiceCount: number; outstanding: string; outstandingCount: number } | null;
  time: { presenceMinutes: number; workedMinutes: number; ratio: number | null } | null;
  margins: WorkOrderMarginDto[] | null;
}

export interface WorkerUtilizationDto {
  employeeId: string;
  code: string;
  name: string;
  presenceMinutes: number;
  workedMinutes: number;
  /** logged / attendance; null without attendance. */
  ratio: number | null;
  /** Estimated minutes of their pending tasks on open work orders (planned workload). */
  plannedMinutes: number;
  /** Of their finished tasks with an estimate and time in the period: estimated versus real. */
  estimatedMinutes: number;
  actualMinutes: number;
}

export interface AuditEventDto {
  id: string;
  at: string;
  /** null: the customer, from their link. */
  actorName: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  reason: string | null;
  before: unknown;
  after: unknown;
}
