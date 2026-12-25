import * as z from 'zod';
import { plateSchema, vehicleBasics, vinSchema } from './vehicles.js';
import { optionalText } from './fields.js';
import { listQuerySchema } from './pagination.js';
import { workOrderCode } from './work-orders.js';

// Courtesy vehicles

/** Stored status of the car: in normal use, in the workshop or retired. "On loan" comes from the open loan. */
export const COURTESY_VEHICLE_STATUSES = ['ACTIVE', 'MAINTENANCE', 'RETIRED'] as const;
export type CourtesyVehicleStatus = (typeof COURTESY_VEHICLE_STATUSES)[number];
/** What the front desk sees: available, on loan, in the workshop or retired. */
export const COURTESY_STATES = ['AVAILABLE', 'ON_LOAN', 'MAINTENANCE', 'RETIRED'] as const;
export type CourtesyState = (typeof COURTESY_STATES)[number];
export const FUEL_TYPES = ['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC', 'LPG'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
/** Fuel or battery levels the web app offers (in %). The API accepts any value from 0 to 100. */
export const FUEL_LEVELS = [0, 25, 50, 75, 100] as const;

const fuelPercentSchema = z.coerce.number().int().min(0).max(100);
const odometerSchema = z.coerce.number().int().min(0).max(5_000_000);

export const createCourtesyVehicleSchema = z.object({
  plate: plateSchema,
  vin: vinSchema,
  ...vehicleBasics,
  fuelType: z.enum(FUEL_TYPES).nullish(),
  odometer: odometerSchema.default(0),
  status: z.enum(COURTESY_VEHICLE_STATUSES).optional(),
  notes: optionalText(1000),
});
export type CreateCourtesyVehicleInput = z.infer<typeof createCourtesyVehicleSchema>;

export const updateCourtesyVehicleSchema = createCourtesyVehicleSchema.extend({ odometer: odometerSchema }).partial();
export type UpdateCourtesyVehicleInput = z.infer<typeof updateCourtesyVehicleSchema>;

export const courtesyVehicleQuerySchema = listQuerySchema.extend({ state: z.enum(COURTESY_STATES).optional() });
export type CourtesyVehicleQuery = z.infer<typeof courtesyVehicleQuerySchema>;

export const createCourtesyLoanSchema = z
  .object({
    courtesyVehicleId: z.uuid(),
    /** Without a customer, the work order's holder is taken. */
    customerId: z.uuid().nullish(),
    workOrderId: z.uuid().nullish(),
    /** Without a departure, now. */
    startAt: z.iso.datetime().nullish(),
    expectedReturnAt: z.iso.datetime().nullish(),
    /** Without kilometres, those recorded for the car. */
    startOdometer: odometerSchema.nullish(),
    startFuel: fuelPercentSchema,
    notes: optionalText(1000),
  })
  .refine((v) => v.customerId || v.workOrderId, { message: 'Give the customer or the work order', path: ['customerId'] });
export type CreateCourtesyLoanInput = z.infer<typeof createCourtesyLoanSchema>;

export const updateCourtesyLoanSchema = z.object({ expectedReturnAt: z.iso.datetime().nullish(), notes: optionalText(1000) });
export type UpdateCourtesyLoanInput = z.infer<typeof updateCourtesyLoanSchema>;

export const returnCourtesyLoanSchema = z.object({
  /** Without a return, now. */
  returnedAt: z.iso.datetime().nullish(),
  endOdometer: odometerSchema,
  endFuel: fuelPercentSchema,
  returnNotes: optionalText(1000),
});
export type ReturnCourtesyLoanInput = z.infer<typeof returnCourtesyLoanSchema>;

export const courtesyLoanQuerySchema = listQuerySchema.extend({
  courtesyVehicleId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  workOrderId: z.uuid().optional(),
  open: z.stringbool().optional(),
});
export type CourtesyLoanQuery = z.infer<typeof courtesyLoanQuerySchema>;

export interface CourtesyLoanDto {
  id: string;
  courtesyVehicleId: string;
  plate: string;
  make: string;
  model: string;
  customerId: string;
  customerName: string;
  workOrderId: string | null;
  workOrderCode: string | null;
  startAt: string;
  expectedReturnAt: string | null;
  returnedAt: string | null;
  startOdometer: number;
  endOdometer: number | null;
  startFuel: number;
  endFuel: number | null;
  notes: string | null;
  returnNotes: string | null;
  openedByName: string;
  closedByName: string | null;
  /** Open and past its expected return. */
  overdue: boolean;
}

export interface CourtesyVehicleDto {
  id: string;
  plate: string;
  vin: string | null;
  make: string;
  model: string;
  year: number | null;
  fuelType: FuelType | null;
  odometer: number;
  status: CourtesyVehicleStatus;
  state: CourtesyState;
  notes: string | null;
  /** Open loan, if it is on loan. */
  currentLoan: CourtesyLoanDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourtesySummaryDto {
  states: Record<CourtesyState, number>;
  /** Open loans whose expected return has passed. */
  overdue: number;
}
