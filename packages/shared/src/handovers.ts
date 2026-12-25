import * as z from 'zod';
import { optionalText } from './fields.js';
import { createSignatureSchema } from './signatures.js';

// Delivery and return of a contract's machine (docs/adr/0052)

export const HANDOVER_KINDS = ['DELIVERY', 'RETURN'] as const;
export type HandoverKind = (typeof HANDOVER_KINDS)[number];
export const HANDOVER_TITLES: Record<HandoverKind, string> = { DELIVERY: 'Entrega de la máquina', RETURN: 'Devolución de la máquina' };

/** Points to check, in the order one walks around the machine. Those it does not have are left unmarked. */
export const HANDOVER_POINT_LABELS = {
  forks: 'Horquillas',
  mast: 'Mástil y cadenas',
  hydraulics: 'Fugas de aceite',
  tyres: 'Ruedas',
  brakes: 'Frenos y freno de estacionamiento',
  lights: 'Luces y señal de marcha atrás',
  horn: 'Claxon',
  seat: 'Asiento y cinturón',
  bodywork: 'Chapa y pintura',
  battery: 'Batería o depósito',
  charger: 'Cargador y cable',
  keys: 'Llaves',
  documents: 'Manual y documentación',
} as const;
export type HandoverPoint = keyof typeof HANDOVER_POINT_LABELS;
export const HANDOVER_POINTS = Object.keys(HANDOVER_POINT_LABELS) as [HandoverPoint, ...HandoverPoint[]];
export const HANDOVER_RESULTS = ['OK', 'DAMAGED'] as const;

const handoverCheckSchema = z.object({ point: z.enum(HANDOVER_POINTS), result: z.enum(HANDOVER_RESULTS), note: optionalText(300) });
export type HandoverCheck = z.infer<typeof handoverCheckSchema>;

export const saveHandoverSchema = z.object({
  hourMeter: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  /** Only the points checked. */
  checks: z
    .array(handoverCheckSchema)
    .min(1, 'Mark at least one point')
    .max(HANDOVER_POINTS.length)
    .refine((c) => new Set(c.map((x) => x.point)).size === c.length, 'A point is repeated'),
  remarks: optionalText(2000),
});
export type SaveHandoverInput = z.infer<typeof saveHandoverSchema>;

export const signHandoverSchema = createSignatureSchema.pick({ signerName: true, signerTaxId: true, image: true }).extend({ remarks: optionalText(2000) });
export type SignHandoverInput = z.infer<typeof signHandoverSchema>;

/** Text the customer sees when signing; a copy is stored with each signature. */
export const HANDOVER_TERMS: Record<HandoverKind, string> = {
  DELIVERY: 'Recibo la máquina con las horas y en el estado que se indican en esta hoja.',
  RETURN: 'Devuelvo la máquina con las horas y en el estado que se indican en esta hoja.',
};

/** Damage on return that was not noted on delivery. */
export const newDamages = (delivery: HandoverCheck[], returned: HandoverCheck[]) =>
  returned.filter((r) => r.result === 'DAMAGED' && delivery.find((d) => d.point === r.point)?.result !== 'DAMAGED');

export interface HandoverDto {
  id: string;
  kind: HandoverKind;
  hourMeter: number | null;
  checks: HandoverCheck[];
  remarks: string | null;
  createdByName: string;
  updatedAt: string;
  /** null: unsigned, it can still be changed. */
  signature: { signerName: string; remarks: string | null; signedAt: string } | null;
}
