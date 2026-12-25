import * as z from 'zod';
import { optionalText } from './fields.js';

// Inspection sheet of a work order (docs/adr/0041)

export const INSPECTION_RESULTS = ['OK', 'SOON', 'URGENT'] as const;
export type InspectionResult = (typeof INSPECTION_RESULTS)[number];

/** Built-in points per area, in the order the vehicle is gone over. Their names are in `enums.inspectionPoint` of the messages. */
export const INSPECTION_ZONES = {
  wheels: ['tyresFront', 'tyresRear', 'brakesFront', 'brakesRear'],
  engine: ['engineOil', 'coolant', 'brakeFluid', 'battery', 'belts', 'filters'],
  visibility: ['lights', 'wipers', 'windscreen'],
  underneath: ['suspension', 'exhaust', 'leaks'],
} as const;
export type InspectionZone = keyof typeof INSPECTION_ZONES;
export type InspectionPoint = (typeof INSPECTION_ZONES)[InspectionZone][number];
export const INSPECTION_POINTS = Object.values(INSPECTION_ZONES).flat() as InspectionPoint[];

export const createInspectionItemSchema = z.object({ name: z.string().trim().min(1).max(80) });
export type CreateInspectionItemInput = z.infer<typeof createInspectionItemSchema>;

export const updateInspectionItemSchema = z.object({
  /** null: it goes back to unchecked. */
  result: z.enum(INSPECTION_RESULTS).nullable().optional(),
  note: optionalText(500),
});
export type UpdateInspectionItemInput = z.infer<typeof updateInspectionItemSchema>;

export interface InspectionItemDto {
  id: string;
  /** Built-in point, or null if it is one written by hand (`name`). */
  point: InspectionPoint | null;
  name: string | null;
  result: InspectionResult | null;
  note: string | null;
  /** Ids of its photos. */
  photos: string[];
}

export interface InspectionDto {
  /** Empty: not started. */
  items: InspectionItemDto[];
  finishedAt: string | null;
  finishedByName: string | null;
  /** The customer has already accepted a quote seeing it: it cannot be reopened. */
  locked: boolean;
}
