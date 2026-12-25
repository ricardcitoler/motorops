import * as z from 'zod';
import { optionalText } from './fields.js';
import { dateOnlySchema } from './fleet.js';

// Periodic review of forklifts (docs/adr/0055)

/**
 * What is checked, by parts of the machine and in workshop words. The points come from reading the INSST's NTP 715, which is a
 * good practice guide: it is not mandatory, nor does filling in the sheet certify anything. What the machine does not have is left unmarked.
 */
export const REVIEW_ZONES = {
  lifting: { label: 'Elevación', points: { forkWear: 'Desgaste de las horquillas en el talón', forkCracks: 'Horquillas sin grietas ni dobladas', chains: 'Estiramiento y estado de las cadenas' } },
  drive: { label: 'Motor y ruedas', points: { exhaust: 'Gases de escape', lpg: 'Instalación de gas (GLP)', wheels: 'Ruedas, llantas y tuercas' } },
  brakes: { label: 'Frenos', points: { serviceBrake: 'Freno de servicio', parkingBrake: 'Freno de estacionamiento', tillerBrake: 'Freno del timón', brakeLines: 'Conductos, cables y fugas del freno' } },
  operator: { label: 'Puesto del conductor', points: { restraint: 'Cinturón o sistema de retención', seat: 'Asiento, fijación y amortiguación', steering: 'Dirección', controls: 'Mandos, indicadores y testigos' } },
  electrical: { label: 'Parte eléctrica', points: { battery: 'Batería y su fijación', batteryAge: 'Vida útil de la batería', wiring: 'Cables, aislamiento y fusibles', emergencyStop: 'Paro de emergencia', tillerSwitch: 'Interruptor de seguridad del timón' } },
  hydraulics: { label: 'Hidráulico', points: { liftDrift: 'La carga no baja sola', tiltDrift: 'El mástil no se inclina solo', hoses: 'Latiguillos, tuberías y fugas' } },
  chassis: { label: 'Chasis y protección', points: { frame: 'Chasis sin grietas ni golpes', overheadGuard: 'Techo protector y sus anclajes', covers: 'Tapas y protectores', mountings: 'Anclajes y apriete de los grupos', towHook: 'Gancho de remolque' } },
  documents: { label: 'Placas y documentación', points: { capacityPlate: 'Placa de capacidades legible', warnings: 'Avisos e instrucciones', manual: 'Manual de instrucciones', attachments: 'Implementos y accesorios' } },
} as const;
type Zones = typeof REVIEW_ZONES;
export type ReviewZone = keyof Zones;
export type ReviewPoint = { [Z in ReviewZone]: keyof Zones[Z]['points'] }[ReviewZone];
export const REVIEW_POINT_LABELS = Object.assign({}, ...Object.values(REVIEW_ZONES).map((z) => z.points)) as Record<ReviewPoint, string>;
export const REVIEW_POINTS = Object.keys(REVIEW_POINT_LABELS) as [ReviewPoint, ...ReviewPoint[]];
export const REVIEW_RESULTS = ['OK', 'DEFECT'] as const;
export const REVIEW_VERDICTS = ['FIT', 'UNFIT'] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];
export const REVIEW_VERDICT_LABELS: Record<ReviewVerdict, string> = { FIT: 'Puede trabajar', UNFIT: 'No usar hasta repararla' };
export const REVIEW_NOTICE = 'Hoja de trabajo del taller, preparada a partir de la guía NTP 715 del INSST. No sustituye las instrucciones del fabricante ni acredita el cumplimiento de ninguna norma.';

const reviewCheckSchema = z.object({ point: z.enum(REVIEW_POINTS), result: z.enum(REVIEW_RESULTS), note: optionalText(300) });
export type ReviewCheck = z.infer<typeof reviewCheckSchema>;

export const createReviewSchema = z
  .object({ machineId: z.uuid().optional(), vehicleId: z.uuid().optional() })
  .refine((r) => !r.machineId !== !r.vehicleId, 'Give a machine');
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const reviewQuerySchema = createReviewSchema;

export const saveReviewSchema = z.object({
  hourMeter: z.coerce.number().int().min(0).max(1_000_000).nullish(),
  /** Only the points checked. */
  checks: z
    .array(reviewCheckSchema)
    .min(1, 'Mark at least one point')
    .max(REVIEW_POINTS.length)
    .refine((c) => new Set(c.map((x) => x.point)).size === c.length, 'A point is repeated'),
  remarks: optionalText(2000),
});
export type SaveReviewInput = z.infer<typeof saveReviewSchema>;

export const closeReviewSchema = z.object({ verdict: z.enum(REVIEW_VERDICTS), nextDueOn: dateOnlySchema.nullish() });
export type CloseReviewInput = z.infer<typeof closeReviewSchema>;

export interface ReviewDto {
  id: string;
  code: string;
  machineId: string | null;
  vehicleId: string | null;
  /** Fleet number, or serial number if it is a customer's. */
  tag: string;
  name: string;
  customerName: string | null;
  hourMeter: number | null;
  checks: ReviewCheck[];
  remarks: string | null;
  /** null: half done, it can still be changed. */
  verdict: ReviewVerdict | null;
  reviewedOn: string | null;
  nextDueOn: string | null;
  byName: string;
}
export const reviewCode = (n: number) => `REV-${String(n).padStart(5, '0')}`;
