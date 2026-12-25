import * as z from 'zod';
import { listQuerySchema } from './pagination.js';

// Vehicles

/** Calendar date YYYY-MM-DD; empty = no date. */
const calendarDate = z
  .union([z.literal(''), z.iso.date()])
  .transform((v) => v || null)
  .nullish();

/** Normalised plate: uppercase, without spaces or hyphens. */
export const normalizePlate = (plate: string) => plate.toUpperCase().replace(/[\s-]/g, '');

export const VEHICLE_KINDS = ['VEHICLE', 'MACHINE'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

/** Plate or, if there is none, VIN or serial number: how the vehicle or machine is named in a text. */
export const vehicleTag = (v: { plate: string | null; vin?: string | null; serial?: string | null }) => v.plate ?? v.serial ?? v.vin ?? '';

/** Identity carried by the DTOs of whatever hangs from a vehicle. */
export interface VehicleTagDto {
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
}
export const tagOf = (v: { plate: string | null; vin: string | null }): VehicleTagDto => ({ plate: v.plate, serial: v.plate ? null : v.vin });

/** A machine's meter counts hours of use; a vehicle's, kilometres. */
export const countsHours = (kind: VehicleKind) => kind === 'MACHINE';

const currentYear = new Date().getFullYear();

export const plateSchema = z.string().trim().min(1).max(15).transform(normalizePlate).pipe(z.string().regex(/^[A-Z0-9]{2,12}$/));
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const VIN_MESSAGE = '17-character VIN without I, O or Q';
const upperText = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => v || null);
export const vinSchema = upperText.pipe(z.string().regex(VIN, VIN_MESSAGE).nullable()).nullish();

export const vehicleBasics = {
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.coerce.number().int().min(1900).max(currentYear + 1).nullish(),
};

export const vehicleObject = z.object({
  kind: z.enum(VEHICLE_KINDS).optional(),
  /** Optional: the vehicle can come in without a known owner and be linked later. */
  customerId: z.uuid().nullish(),
  plate: z.union([z.string().trim().length(0).transform(() => null), plateSchema]).nullish(),
  vin: upperText.pipe(z.string().regex(/^[A-Z0-9][A-Z0-9 ./-]{0,39}$/, 'Only letters, numbers, spaces, dots, slashes and hyphens').nullable()).nullish(),
  ...vehicleBasics,
  odometer: z.coerce.number().int().min(0).max(5_000_000).nullish(),
  /** They trigger the customer's reminders. */
  itvDueDate: calendarDate,
  nextServiceDate: calendarDate,
});

/** What the whole record must meet, also when editing only a part (the API repeats it with what is already stored). */
export function vehicleIssue(v: { kind?: VehicleKind; plate?: string | null; vin?: string | null }): { path: 'plate' | 'vin'; message: string } | null {
  if (v.kind !== 'MACHINE' && v.vin && !VIN.test(v.vin)) return { path: 'vin', message: VIN_MESSAGE };
  if (v.plate || v.vin) return null;
  return v.kind === 'MACHINE' ? { path: 'vin', message: 'Give the serial number or the number plate' } : { path: 'plate', message: 'Give the number plate or the VIN' };
}

export const createVehicleSchema = vehicleObject.superRefine((v, ctx) => {
  const issue = vehicleIssue(v);
  if (issue) ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
});
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;

export const updateVehicleSchema = vehicleObject.partial();
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;

export const vehicleQuerySchema = listQuerySchema.extend({ customerId: z.uuid().optional(), kind: z.enum(VEHICLE_KINDS).optional() });
export type VehicleQuery = z.infer<typeof vehicleQuerySchema>;

export interface VehicleDto {
  id: string;
  customerId: string | null;
  customerName: string | null;
  kind: VehicleKind;
  plate: string | null;
  /** VIN or, for a machine, serial number. */
  vin: string | null;
  make: string;
  model: string;
  year: number | null;
  /** Kilometres or, for a machine, hours of use. */
  odometer: number | null;
  itvDueDate: string | null;
  nextServiceDate: string | null;
  createdAt: string;
  updatedAt: string;
}
