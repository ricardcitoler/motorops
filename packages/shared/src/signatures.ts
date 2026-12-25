import * as z from 'zod';
import { optionalText } from './fields.js';
import { type WorkOrderStatus } from './work-orders.js';

// Customer's signature when leaving and collecting the vehicle

export const SIGNATURE_KINDS = ['RECEPTION', 'DELIVERY'] as const;
export type SignatureKind = (typeof SIGNATURE_KINDS)[number];
export const SIGNATURE_KIND_LABELS: Record<SignatureKind, string> = { RECEPTION: 'Recepción', DELIVERY: 'Entrega' };
export const SIGNATURE_DOCUMENT_TITLES: Record<SignatureKind, string> = { RECEPTION: 'Resguardo de depósito', DELIVERY: 'Acta de entrega' };

/** Text the customer sees when signing; a copy is stored with each signature. ponytail: fixed demo text, configurable per workshop if needed. */
export const SIGNATURE_TERMS: Record<SignatureKind, string> = {
  RECEPTION:
    'Dejo el vehículo en el taller para el diagnóstico y los trabajos descritos, con el kilometraje y el estado indicados. ' +
    'Autorizo las pruebas necesarias, incluida la circulación por vía pública. Cualquier trabajo no incluido requerirá mi aprobación previa del presupuesto.',
  DELIVERY:
    'Recojo el vehículo con los trabajos realizados, en el estado y con el kilometraje indicados, y he recibido las piezas sustituidas si las solicité.',
};

export const createSignatureSchema = z.object({
  kind: z.enum(SIGNATURE_KINDS),
  signerName: z.string().trim().min(1).max(120),
  signerTaxId: optionalText(20),
  odometer: z.coerce.number().int().min(0).max(5_000_000).nullish(),
  damages: optionalText(2000),
  /** PNG of the stroke as a data URL (some 300 KB at most). */
  image: z.string().max(400_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, 'The signature must be a PNG image'),
});
export type CreateSignatureInput = z.infer<typeof createSignatureSchema>;

export interface WorkOrderSignatureDto {
  id: string;
  kind: SignatureKind;
  signerName: string;
  signerTaxId: string | null;
  odometer: number | null;
  damages: string | null;
  signedAt: string;
  createdByName: string;
}


/**
 * Can this task be worked on (change its status or log time)?
 * Billable: work order in progress and task approved. Not billable: also during the diagnosis.
 */
export function canWorkTask(status: WorkOrderStatus, task: { billable: boolean; approvedAt: string | Date | null } | null) {
  if (!task) return status === 'IN_PROGRESS' || status === 'DIAGNOSIS';
  return (status === 'IN_PROGRESS' && (!task.billable || !!task.approvedAt)) || (status === 'DIAGNOSIS' && !task.billable);
}
