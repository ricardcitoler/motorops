import * as z from 'zod';

// Common fields of the schemas (not exported outside the package).

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time as HH:mm');

export const isoInstant = z.iso.datetime({ offset: true });

/** The client generates it for each user action and repeats it on retries: the movement is applied once. */
export const idempotencyKey = z.string().trim().min(8).max(100);
