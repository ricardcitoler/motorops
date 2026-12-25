// Machinery catalogue: the models the workshop can offer (not the machines it has, which are the fleet) and the
// notes on when to recommend them.
import * as z from 'zod';
import { optionalText } from './fields.js';
import { POWER_SOURCES, type MachineStatus, type PowerSource } from './fleet.js';
import { listQuerySchema } from './pagination.js';

export const CATALOG_TYPES = ['MANUAL_PALLET_TRUCK', 'ELECTRIC_PALLET_TRUCK', 'STACKER', 'COUNTERBALANCE_3W', 'COUNTERBALANCE_4W', 'REACH_TRUCK', 'ORDER_PICKER', 'ROUGH_TERRAIN', 'OTHER'] as const;
export type CatalogType = (typeof CATALOG_TYPES)[number];

/** Where it works. BOTH: indoors and outdoors. */
export const CATALOG_ENVIRONMENTS = ['INDOOR', 'OUTDOOR', 'BOTH'] as const;
export type CatalogEnvironment = (typeof CATALOG_ENVIRONMENTS)[number];

export const CATALOG_NOTE_KINDS = ['RECOMMEND', 'AVOID'] as const;
export type CatalogNoteKind = (typeof CATALOG_NOTE_KINDS)[number];

export const CATALOG_TYPE_LABELS: Record<CatalogType, string> = {
  MANUAL_PALLET_TRUCK: 'transpaleta manual',
  ELECTRIC_PALLET_TRUCK: 'transpaleta eléctrica',
  STACKER: 'apilador',
  COUNTERBALANCE_3W: 'carretilla contrapesada de 3 ruedas',
  COUNTERBALANCE_4W: 'carretilla contrapesada de 4 ruedas',
  REACH_TRUCK: 'carretilla retráctil',
  ORDER_PICKER: 'recogepedidos',
  ROUGH_TERRAIN: 'carretilla todoterreno',
  OTHER: 'otra máquina',
};
export const CATALOG_ENVIRONMENT_LABELS: Record<CatalogEnvironment, string> = { INDOOR: 'interior', OUTDOOR: 'exterior', BOTH: 'interior y exterior' };
export const POWER_SOURCE_LABELS: Record<PowerSource, string> = { ELECTRIC: 'eléctrica', DIESEL: 'diésel', LPG: 'gas (GLP)', MANUAL: 'manual' };

const mm = (max: number) => z.coerce.number().int().min(1).max(max).nullish();

const RESIDUAL_LINE = /^(\d{3,5})\s*:\s*(\d{2,6})$/;

/** "height in mm: kilos", one per line → pairs sorted by height. */
export const residualLoads = (text: string | null): { liftMm: number; kg: number }[] =>
  (text ?? '')
    .split('\n')
    .flatMap((line) => {
      const m = RESIDUAL_LINE.exec(line.trim());
      return m ? [{ liftMm: Number(m[1]), kg: Number(m[2]) }] : [];
    })
    .sort((a, b) => a.liftMm - b.liftMm);

/**
 * What it really lifts at a height: the rated one is only valid with the mast lowered. The first published step that
 * reaches that height is taken (it falls short, never over). null: the manufacturer does not publish it and the chart has to be requested.
 */
export const capacityAt = (model: { residualLoads: string | null }, liftMm: number): number | null => residualLoads(model.residualLoads).find((r) => r.liftMm >= liftMm)?.kg ?? null;

export const createCatalogModelSchema = z.object({
  brand: z.string().trim().min(1).max(60),
  /** Range: notes can apply to all of it. */
  series: optionalText(60),
  model: z.string().trim().min(1).max(60),
  type: z.enum(CATALOG_TYPES),
  power: z.enum(POWER_SOURCES).nullish(),
  environment: z.enum(CATALOG_ENVIRONMENTS).nullish(),
  /** Rated, with the load at the `loadCenterMm` centre of gravity and the mast lowered. */
  capacityKg: z.coerce.number().int().min(1).max(100_000),
  loadCenterMm: mm(5_000),
  /** The greatest of the tallest mast it offers. */
  maxLiftMm: mm(30_000),
  loweredMastMm: mm(15_000),
  widthMm: mm(10_000),
  turningRadiusMm: mm(20_000),
  aisleMm: mm(20_000),
  weightKg: z.coerce.number().int().min(1).max(200_000).nullish(),
  /** Residual capacity: one "height mm: kg" line per step. */
  residualLoads: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => !v || v.split('\n').every((l) => !l.trim() || RESIDUAL_LINE.test(l.trim())), 'One line per height, like this: 5000: 1200')
    .transform((v) => v || null)
    .nullish(),
  specs: optionalText(3000),
  /** Where the data comes from: without a source there is no sheet. */
  sourceName: z.string().trim().min(1).max(200),
  sourceUrl: z.url({ protocol: /^https?$/, message: 'Paste the whole address, with https://' }).max(500).nullish(),
  /** Day the source was checked. */
  checkedOn: z.iso.date(),
});
export type CreateCatalogModelInput = z.infer<typeof createCatalogModelSchema>;
export const updateCatalogModelSchema = createCatalogModelSchema.partial();
export type UpdateCatalogModelInput = z.infer<typeof updateCatalogModelSchema>;

export const createCatalogNoteSchema = z.object({
  kind: z.enum(CATALOG_NOTE_KINDS).default('RECOMMEND'),
  text: z.string().trim().min(3).max(600),
  /** Applies to the whole range, not only to this model. */
  wholeSeries: z.stringbool().default(false),
});
export type CreateCatalogNoteInput = z.infer<typeof createCatalogNoteSchema>;

/** `loadKg` and `liftMm` together apply the published residual capacity: those that cannot take the load at that height are left out. */
export const catalogQuerySchema = listQuerySchema.extend({
  brand: z.string().trim().max(60).optional(),
  type: z.enum(CATALOG_TYPES).optional(),
  power: z.enum(POWER_SOURCES).optional(),
  environment: z.enum(['INDOOR', 'OUTDOOR']).optional(),
  loadKg: z.coerce.number().min(0).max(100_000).optional(),
  liftMm: z.coerce.number().min(0).max(30_000).optional(),
  /** Available aisle: those that fit are listed. */
  aisleMm: z.coerce.number().min(0).max(20_000).optional(),
});
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

export interface CatalogNoteDto {
  id: string;
  kind: CatalogNoteKind;
  text: string;
  wholeSeries: boolean;
  authorName: string;
  updatedAt: string;
}

export interface CatalogModelDto {
  id: string;
  brand: string;
  series: string | null;
  model: string;
  type: CatalogType;
  power: PowerSource | null;
  environment: CatalogEnvironment | null;
  capacityKg: number;
  loadCenterMm: number | null;
  maxLiftMm: number | null;
  loweredMastMm: number | null;
  widthMm: number | null;
  turningRadiusMm: number | null;
  aisleMm: number | null;
  weightKg: number | null;
  residualLoads: string | null;
  specs: string | null;
  sourceName: string;
  sourceUrl: string | null;
  checkedOn: string;
  /** Its own and its range's. */
  notes: CatalogNoteDto[];
}

export interface CatalogModelDetailDto extends CatalogModelDto {
  /** The workshop's with the same make and model; empty if the fleet cannot be seen. */
  machines: { id: string; code: string; status: MachineStatus }[];
}
