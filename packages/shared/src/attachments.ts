import * as z from 'zod';

// Photos and files of work orders and vehicles

export const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
/** Files per work order or per vehicle. */
export const ATTACHMENT_MAX_COUNT = 100;

const oneOwner = (o: { workOrderId?: string; vehicleId?: string; interventionId?: string; handoverId?: string }) => [o.workOrderId, o.vehicleId, o.interventionId, o.handoverId].filter(Boolean).length === 1;
const ONE_OWNER = 'Give a work order, a vehicle, a job or a handover';

/** Whose they are: a work order's, a vehicle's (which also shows those of its work orders), a fleet intervention's or a rental delivery's or return's. */
export const attachmentOwnerSchema = z
  .object({ workOrderId: z.uuid().optional(), vehicleId: z.uuid().optional(), interventionId: z.uuid().optional(), handoverId: z.uuid().optional() })
  .refine(oneOwner, { message: ONE_OWNER });
export type AttachmentOwner = z.infer<typeof attachmentOwnerSchema>;

/** `inspectionItemId`: photo of a point of that work order's inspection sheet. */
export const createAttachmentSchema = z
  .object({ ...attachmentOwnerSchema.shape, inspectionItemId: z.uuid().optional() })
  .refine(oneOwner, { message: ONE_OWNER })
  .refine((o) => !o.inspectionItemId || o.workOrderId, { message: 'Inspections belong to a work order' });
export type CreateAttachmentInput = z.infer<typeof createAttachmentSchema>;

/** Real type according to the first bytes; the name and type declared by the browser do not count. */
export function sniffAttachment(bytes: Uint8Array): AttachmentType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export interface AttachmentDto {
  id: string;
  filename: string;
  mimeType: AttachmentType;
  size: number;
  uploadedByName: string;
  createdAt: string;
  /** If it is a work order's, which one (they are mixed on the vehicle's page). */
  workOrderId: string | null;
  workOrderCode: string | null;
  canDelete: boolean;
}
