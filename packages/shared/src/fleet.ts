// Workshop's machinery fleet (forklifts, pallet trucks, electric vehicles, attachments…) and its contracts
// with customers: rental, sale, full-service lease and finance lease.
import * as z from 'zod';
import { createSignatureSchema } from './signatures.js';

export const MACHINE_CATEGORIES = ['FORKLIFT', 'PALLET_TRUCK', 'STACKER', 'ELECTRIC_VEHICLE', 'ATTACHMENT', 'OTHER'] as const;
export type MachineCategory = (typeof MACHINE_CATEGORIES)[number];

export const POWER_SOURCES = ['ELECTRIC', 'DIESEL', 'LPG', 'MANUAL'] as const;
export type PowerSource = (typeof POWER_SOURCES)[number];

/**
 * ON_CONTRACT and SOLD are only set by contracts (on activation); by hand one only moves between
 * AVAILABLE, MAINTENANCE and RETIRED, and never with an active contract.
 */
export const MACHINE_STATUSES = ['AVAILABLE', 'ON_CONTRACT', 'REVIEW', 'MAINTENANCE', 'SOLD', 'RETIRED'] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];
export const MANUAL_MACHINE_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'RETIRED'] as const satisfies readonly MachineStatus[];

export const CONTRACT_TYPES = ['RENTAL', 'SALE', 'RENTING', 'LEASING'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const CONTRACT_STATUSES = ['DRAFT', 'ACTIVE', 'CLOSED', 'CANCELLED'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

/** Which actions each status allows; the API applies them and the web app paints the buttons. */
export const CONTRACT_TRANSITIONS: Record<ContractStatus, readonly ('activate' | 'close' | 'cancel')[]> = {
  DRAFT: ['activate', 'cancel'],
  ACTIVE: ['close', 'cancel'],
  CLOSED: [],
  CANCELLED: [],
};

/** Period `amount` refers to: a sale is a single payment, and full-service and finance leases are monthly instalments. */
export const BILLING_PERIODS = ['DAY', 'WEEK', 'MONTH', 'ONE_OFF'] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

/** Period imposed by the contract type; a rental chooses it (day by default). */
export const periodFor = (type: ContractType, chosen?: BillingPeriod | null): BillingPeriod =>
  type === 'SALE' ? 'ONE_OFF' : type === 'RENTAL' ? (chosen && chosen !== 'ONE_OFF' ? chosen : 'DAY') : 'MONTH';

export const fleetContractCode = (n: number) => `CF-${String(n).padStart(5, '0')}`;

/** Calendar date `YYYY-MM-DD` (without a time: the contract starts and ends on workshop days). */
export const dateOnlySchema = z.iso.date();

const money = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Invalid amount'));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

// Machines

export const createMachineSchema = z.object({
  /** Internal fleet number (e.g. "CE-012"), unique per workshop. */
  code: z.string().trim().min(1).max(20).toUpperCase(),
  category: z.enum(MACHINE_CATEGORIES),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  serialNumber: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .transform((v) => v || null)
    .nullish(),
  year: z.coerce.number().int().min(1950).max(new Date().getFullYear() + 1).nullish(),
  powerSource: z.enum(POWER_SOURCES).nullish(),
  /** Rated load capacity. */
  capacityKg: z.coerce.number().int().min(0).max(100_000).nullish(),
  /** Current hour meter: updated by closing each rental. */
  hourMeter: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  acquisitionDate: dateOnlySchema.nullish(),
  acquisitionCost: money.nullish(),
  /** Reference rates to propose the amount when creating a contract. */
  dailyRate: money.nullish(),
  monthlyRate: money.nullish(),
  notes: optionalText(2000),
});
export type CreateMachineInput = z.infer<typeof createMachineSchema>;

export const updateMachineSchema = createMachineSchema.partial().extend({ status: z.enum(MANUAL_MACHINE_STATUSES).optional() });
export type UpdateMachineInput = z.infer<typeof updateMachineSchema>;

/** The machine list's own filters (`machineQuerySchema` adds them to the common ones in index.ts). */
export const machineFilters = z.object({
  category: z.enum(MACHINE_CATEGORIES).optional(),
  status: z.enum(MACHINE_STATUSES).optional(),
});

export interface MachineDto {
  id: string;
  code: string;
  category: MachineCategory;
  make: string;
  model: string;
  serialNumber: string | null;
  year: number | null;
  powerSource: PowerSource | null;
  capacityKg: number | null;
  hourMeter: number | null;
  acquisitionDate: string | null;
  acquisitionCost: string | null;
  dailyRate: string | null;
  monthlyRate: string | null;
  notes: string | null;
  status: MachineStatus;
  /** The active contract, if any. */
  currentContract: { id: string; code: string; type: ContractType; customerId: string; customerName: string; endDate: string | null } | null;
  /** Where it is right now: with a customer, in the workshop, in the warehouse… */
  whereabouts: MachineWhereabouts;
  /** Next scheduled maintenance, if one is planned. */
  nextService: { id: string; code: string; plannedFor: string | null; dueHours: number | null; due: 'OVERDUE' | 'SOON' | null } | null;
  /** Unclosed interventions (planned or in progress). */
  openInterventions: number;
  createdAt: string;
  updatedAt: string;
}

// Contracts

const contractFields = z.object({
  customerId: z.uuid(),
  type: z.enum(CONTRACT_TYPES),
  startDate: dateOnlySchema,
  /** Without an end = open rental. Full-service and finance leases need one; a sale does not use it. */
  endDate: dateOnlySchema.nullish(),
  /** Amount per period (or total, for a sale), before tax. */
  amount: money,
  billingPeriod: z.enum(BILLING_PERIODS).nullish(),
  deposit: money.nullish(),
  /** Purchase option at the end of the finance lease. */
  residualValue: money.nullish(),
  /** Finance company of the lease, if it is not the workshop itself. */
  financeCompany: optionalText(120),
  /** Instalments before this day were already invoiced outside the application: they are not proposed. */
  billingFrom: dateOnlySchema.nullish(),
  /** Whether the instalment includes maintenance (usual in a full-service lease). */
  includesMaintenance: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .optional(),
  notes: optionalText(2000),
});

type ContractShape = Partial<z.infer<typeof contractFields>>;
const contractRules = (c: ContractShape, ctx: z.RefinementCtx) => {
  if (c.startDate && c.endDate && c.endDate < c.startDate) {
    ctx.addIssue({ code: 'custom', message: 'The end date cannot be before the start date', path: ['endDate'] });
  }
  if ((c.type === 'RENTING' || c.type === 'LEASING') && !c.endDate) {
    ctx.addIssue({ code: 'custom', message: 'Contract hire and leasing need an end date', path: ['endDate'] });
  }
  if (c.type === 'SALE' && c.endDate) {
    ctx.addIssue({ code: 'custom', message: 'A sale has no end date', path: ['endDate'] });
  }
  if (c.residualValue && c.type && c.type !== 'LEASING') {
    ctx.addIssue({ code: 'custom', message: 'The residual value only applies to leasing', path: ['residualValue'] });
  }
};

export const createContractSchema = contractFields.extend({ machineId: z.uuid() }).superRefine(contractRules);
export type CreateContractInput = z.infer<typeof createContractSchema>;

/** As a draft everything changes but the machine and the type; active, only the end date and the notes (the API checks it). */
export const updateContractSchema = contractFields.omit({ type: true }).partial();
export type UpdateContractInput = z.infer<typeof updateContractSchema>;

export const closeContractSchema = z.object({
  /** Last day of the contract; by default, today in the workshop's zone. */
  endDate: dateOnlySchema.nullish(),
  /** Hour meter on return: it goes to the machine. */
  hourMeterEnd: z.coerce.number().int().min(0).max(1_000_000).nullish(),
});
export type CloseContractInput = z.infer<typeof closeContractSchema>;

export const cancelContractSchema = z.object({ reason: z.string().trim().min(1).max(500) });
export type CancelContractInput = z.infer<typeof cancelContractSchema>;

/** The contract list's own filters (`contractQuerySchema` in index.ts). */
export const contractFilters = z.object({
  machineId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  type: z.enum(CONTRACT_TYPES).optional(),
  status: z.enum(CONTRACT_STATUSES).optional(),
  /** Active ones whose end date falls in the next N days (or has already passed). */
  endingWithinDays: z.coerce.number().int().min(0).max(365).optional(),
});

export interface ContractDto {
  id: string;
  code: string;
  machineId: string;
  machineCode: string;
  machineLabel: string;
  customerId: string;
  customerName: string;
  type: ContractType;
  status: ContractStatus;
  startDate: string;
  endDate: string | null;
  amount: string;
  billingPeriod: BillingPeriod;
  deposit: string | null;
  residualValue: string | null;
  financeCompany: string | null;
  includesMaintenance: boolean;
  billingFrom: string | null;
  hourMeterStart: number | null;
  hourMeterEnd: number | null;
  notes: string | null;
  /** Total expected amount with the agreed dates (null for an open rental). */
  expectedTotal: string | null;
  activatedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Calendar days between two `YYYY-MM-DD` dates, both included. */
export const daysInclusive = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;

/** Calendar months between two dates, rounding up (a started month counts). */
export const monthsBetween = (start: string, end: string) => {
  const [y1, m1, d1] = start.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 1 : 0);
  return Math.max(1, months);
};

/**
 * Total expected amount, in exact cents: sale = amount; by days, weeks (a started one counts) or months.
 * Without an end date there is no total. It includes neither the deposit nor the lease's purchase option.
 */
export function expectedTotal(c: { amount: string; billingPeriod: BillingPeriod; startDate: string; endDate: string | null }) {
  const cents = (v: string) => BigInt(Math.round(Number(v) * 100));
  const fmt = (c: bigint) => `${c / 100n}.${String(c % 100n).padStart(2, '0')}`;
  if (c.billingPeriod === 'ONE_OFF') return fmt(cents(c.amount));
  if (!c.endDate) return null;
  const days = daysInclusive(c.startDate, c.endDate);
  const units = c.billingPeriod === 'DAY' ? days : c.billingPeriod === 'WEEK' ? Math.ceil(days / 7) : monthsBetween(c.startDate, c.endDate);
  return fmt(cents(c.amount) * BigInt(units));
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
/** The same day n months later; if that month does not have it, its last day. */
const addMonths = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};

/** Billable period of a contract: `units` × the contract's amount. */
export interface InstallmentPeriod {
  start: string;
  end: string;
  units: number;
}

/**
 * Instalments due to be invoiced on day `today`, minus those already invoiced. They add up to the same as `expectedTotal`.
 * - Month and week: in advance, from the first day of each period; the last one started counts whole.
 * - Day: at the end of the month (or on ending the contract), with the real days.
 * - Sale: a single one, on the start day.
 */
export function dueInstallments(
  c: { billingPeriod: BillingPeriod; startDate: string; endDate: string | null; billingFrom: string | null },
  billed: { start: string; end: string }[],
  today: string,
): InstallmentPeriod[] {
  const due: InstallmentPeriod[] = [];
  if (c.billingPeriod === 'DAY') {
    // What was invoiced marks where to continue: that way, extending the contract neither skips nor repeats days.
    let start = billed.reduce((next, b) => (b.end >= next ? addDays(b.end, 1) : next), c.billingFrom && c.billingFrom > c.startDate ? c.billingFrom : c.startDate);
    while (!c.endDate || start <= c.endDate) {
      const month = addDays(addMonths(start, 1), -1);
      const end = c.endDate && c.endDate < month ? c.endDate : month;
      if (end > today) break;
      due.push({ start, end, units: daysInclusive(start, end) });
      start = addDays(end, 1);
    }
    return due;
  }
  const { billingPeriod: period, startDate, endDate } = c;
  const count = period === 'ONE_OFF' ? 1 : !endDate ? Infinity : period === 'WEEK' ? Math.ceil(daysInclusive(startDate, endDate) / 7) : monthsBetween(startDate, endDate);
  const nth = (n: number) => (period === 'WEEK' ? addDays(startDate, n * 7) : addMonths(startDate, n));
  for (let n = 0; n < count && nth(n) <= today; n++) {
    const start = nth(n);
    if ((c.billingFrom && start < c.billingFrom) || billed.some((b) => b.start === start)) continue;
    due.push({ start, end: period === 'ONE_OFF' ? start : n === count - 1 ? endDate! : addDays(nth(n + 1), -1), units: 1 });
  }
  return due;
}

export const billInstallmentSchema = z.object({ contractId: z.uuid(), start: dateOnlySchema });
export type BillInstallmentInput = z.infer<typeof billInstallmentSchema>;
export const installmentFilters = z.object({ contractId: z.uuid().optional() });
export type InstallmentQuery = z.infer<typeof installmentFilters>;

export interface InstallmentDto extends InstallmentPeriod {
  contractId: string;
  contractCode: string;
  machineLabel: string;
  customerName: string;
  /** Without VAT. */
  amount: string;
}

// Interventions: repairs and maintenance of each machine (see docs/adr/0011-*)

export const INTERVENTION_KINDS = ['REPAIR', 'MAINTENANCE'] as const;
export type InterventionKind = (typeof INTERVENTION_KINDS)[number];

export const INTERVENTION_STATUSES = ['PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type InterventionStatus = (typeof INTERVENTION_STATUSES)[number];

/** Where the work is carried out: the workshop, the customer's premises or the road. */
export const INTERVENTION_PLACES = ['WORKSHOP', 'CUSTOMER_SITE', 'ROADSIDE'] as const;
export type InterventionPlace = (typeof INTERVENTION_PLACES)[number];

/** Which actions each status allows; the API applies them and the web app paints the buttons. */
export const INTERVENTION_TRANSITIONS: Record<InterventionStatus, readonly ('start' | 'complete' | 'cancel')[]> = {
  PLANNED: ['start', 'complete', 'cancel'],
  IN_PROGRESS: ['complete', 'cancel'],
  DONE: [],
  CANCELLED: [],
};

export const interventionCode = (n: number) => `IM-${String(n).padStart(5, '0')}`;

const interventionFields = z.object({
  kind: z.enum(INTERVENTION_KINDS),
  place: z.enum(INTERVENTION_PLACES).optional(),
  placeDetail: optionalText(200),
  /** Planned day; a scheduled maintenance always has one. */
  plannedFor: dateOnlySchema.nullish(),
  /** Or at how many hours of use this maintenance is due. */
  dueHours: z.coerce.number().int().min(1).max(1_000_000).nullish(),
  fault: z.string().trim().min(1).max(2000),
  work: optionalText(4000),
  /** Who reported it: a workshop employee, or someone from outside by name. */
  reportedById: z.uuid().nullish(),
  reportedByName: optionalText(120),
  hourMeter: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  minutes: z.coerce.number().int().min(0).max(100_000).nullish(),
  externalCost: money.nullish(),
  /** Next maintenance: creates the next planned intervention on closing this one. */
  nextDueOn: dateOnlySchema.nullish(),
  nextDueHours: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  notes: optionalText(2000),
  /** Who it is for: if not stated, the customer who has the machine under contract. */
  customerId: z.uuid().nullish(),
  /** Employees doing the job; a single one also works (the web app's form sends one). */
  technicianIds: z
    .union([z.uuid(), z.array(z.uuid()).max(20)])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
});

type InterventionShape = Partial<z.infer<typeof interventionFields>>;
const interventionRules = (i: InterventionShape, ctx: z.RefinementCtx) => {
  if (i.place && i.place !== 'WORKSHOP' && !i.placeDetail) {
    ctx.addIssue({ code: 'custom', message: 'Say where the job is done (address or kilometre point)', path: ['placeDetail'] });
  }
  if (i.kind === 'REPAIR' && i.dueHours) ctx.addIssue({ code: 'custom', message: 'The hours at which it is due belong to a service', path: ['dueHours'] });
  if (i.kind === 'REPAIR' && i.nextDueOn) {
    ctx.addIssue({ code: 'custom', message: 'The next service is set in a service, not in a repair', path: ['nextDueOn'] });
  }
};

export const createInterventionSchema = interventionFields.extend({ machineId: z.uuid() }).superRefine(interventionRules);
export type CreateInterventionInput = z.infer<typeof createInterventionSchema>;

export const updateInterventionSchema = interventionFields.omit({ kind: true }).partial().superRefine(interventionRules);
export type UpdateInterventionInput = z.infer<typeof updateInterventionSchema>;

/** Closing: the day it was finished and, for a maintenance, when the next one is due. */
export const completeInterventionSchema = z.object({
  completedOn: dateOnlySchema.nullish(),
  work: optionalText(4000),
  minutes: z.coerce.number().int().min(0).max(100_000).nullish(),
  hourMeter: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  nextDueOn: dateOnlySchema.nullish(),
  nextDueHours: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  /** Idempotency key of the consumption of parts (generated by the web app). */
  idempotencyKey: z.uuid(),
});
export type CompleteInterventionInput = z.infer<typeof completeInterventionSchema>;

export const INTERVENTION_REPORT_TITLE = 'Parte de trabajo';
/** Text the customer sees when signing the job sheet; a copy is stored with the signature. */
export const INTERVENTION_SIGNATURE_TERMS =
  'Confirmo que el trabajo descrito en este parte se ha realizado, con la mano de obra y los recambios indicados, y que la máquina queda en el estado que consta.';

/** Customer's signature on the job sheet, with the intervention already closed. */
export const signInterventionSchema = createSignatureSchema.pick({ signerName: true, signerTaxId: true, image: true }).extend({ remarks: optionalText(2000) });
export type SignInterventionInput = z.infer<typeof signInterventionSchema>;

export const billInterventionSchema = z.object({ customerId: z.uuid() });
export type BillInterventionInput = z.infer<typeof billInterventionSchema>;

export const interventionPartSchema = z.object({
  productId: z.uuid(),
  quantity: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.string().trim().regex(/^\d{1,6}(\.\d{1,3})?$/, 'Invalid quantity')),
});
export type InterventionPartInput = z.infer<typeof interventionPartSchema>;

/** The history's own filters (`interventionQuerySchema` adds them to the common ones in index.ts). */
export const interventionFilters = z.object({
  machineId: z.uuid().optional(),
  kind: z.enum(INTERVENTION_KINDS).optional(),
  status: z.enum(INTERVENTION_STATUSES).optional(),
  /** Only those not closed (planned and in progress). */
  open: z.enum(['true', 'false']).optional(),
  /** Those planned for that day: used by the calendar. */
  plannedOn: dateOnlySchema.optional(),
});

export interface InterventionPartDto {
  id: string;
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: string;
  /** null if the role does not see costs. */
  unitCost: string | null;
}

export interface InterventionDto {
  id: string;
  code: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  kind: InterventionKind;
  status: InterventionStatus;
  place: InterventionPlace;
  placeDetail: string | null;
  plannedFor: string | null;
  dueHours: number | null;
  startedAt: string | null;
  completedAt: string | null;
  fault: string;
  work: string | null;
  reportedById: string | null;
  reportedByName: string | null;
  hourMeter: number | null;
  minutes: number | null;
  externalCost: string | null;
  nextDueOn: string | null;
  nextDueHours: number | null;
  notes: string | null;
  technicians: { employeeId: string; name: string }[];
  parts: InterventionPartDto[];
  /** Parts plus external cost; null if the role does not see costs. */
  totalCost: string | null;
  /** Unclosed and past its date or hours of use. */
  overdue: boolean;
  customerId: string | null;
  customerName: string | null;
  signature: { signerName: string; remarks: string | null; signedAt: string } | null;
  /** The invoice to the customer, if there is one and the role sees invoices. */
  invoice: { id: string; code: string } | null;
  createdAt: string;
}

/** A live contract seen from the machine's calendar; without `fleet.viewContracts`, only the dates. */
export interface MachineBooking {
  startDate: string;
  /** null: without a return date, because none was agreed or because it has passed and the machine is not back. */
  endDate: string | null;
  /** Active and past its end date: it should have come back. */
  late: boolean;
  contract: { id: string; code: string; customerName: string; endDate: string | null } | null;
}

export interface MachineAvailabilityDto {
  machineId: string;
  code: string;
  name: string;
  category: MachineCategory;
  status: MachineStatus;
  /** First free day from today (or from `from`); null if it is not known when it comes back. */
  freeFrom: string | null;
  /** Last free day before the next contract; null if there is no other. */
  freeUntil: string | null;
  bookings: MachineBooking[];
}

export const availabilityQuerySchema = z.object({
  category: z.enum(MACHINE_CATEGORIES).optional(),
  /** Only the machines free on every day of this period. */
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

type Span = Pick<MachineBooking, 'startDate' | 'endDate'>;

export const isBooked = (bookings: readonly Span[], from: string, to: string) => bookings.some((b) => b.startDate <= to && (b.endDate === null || b.endDate >= from));

/** First gap without contracts from a given day. */
export function freeWindow(bookings: readonly Span[], from: string): { freeFrom: string | null; freeUntil: string | null } {
  let day = from;
  for (const b of [...bookings].sort((x, y) => x.startDate.localeCompare(y.startDate))) {
    if (b.endDate !== null && b.endDate < day) continue;
    if (b.startDate > day) return { freeFrom: day, freeUntil: addDays(b.startDate, -1) };
    if (b.endDate === null) return { freeFrom: null, freeUntil: null };
    day = addDays(b.endDate, 1);
  }
  return { freeFrom: day, freeUntil: null };
}

/** With this many hours of use left or fewer, the maintenance is due soon. */
export const SERVICE_HOURS_MARGIN = 50;

/** Is this maintenance due, by date or by hours of use? Whichever comes first. */
export function serviceDue(s: { plannedFor: string | null; dueHours: number | null }, hourMeter: number | null, today: string): 'OVERDUE' | 'SOON' | null {
  const left = s.dueHours !== null && hourMeter !== null ? s.dueHours - hourMeter : null;
  if ((s.plannedFor && s.plannedFor < today) || (left !== null && left <= 0)) return 'OVERDUE';
  return left !== null && left <= SERVICE_HOURS_MARGIN ? 'SOON' : null;
}

/** Reading of the hour meter. */
export const hourReadingSchema = z.object({ hourMeter: z.coerce.number().int().min(0).max(1_000_000) });
export type HourReadingInput = z.infer<typeof hourReadingSchema>;

/** Where the machine is right now. */
export type MachineWhereabouts =
  | { kind: 'CUSTOMER'; customerId: string; customerName: string; contractCode: string; detail: string | null }
  | { kind: 'WORKSHOP' | 'WAREHOUSE' | 'FIELD' | 'SOLD' | 'RETIRED'; detail: string | null };
