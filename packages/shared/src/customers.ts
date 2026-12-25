import * as z from 'zod';
import { optionalText } from './fields.js';
import { type Channel, CHANNELS, NOTIFICATION_LOCALES, type NotificationLocale } from './notifications.js';

// Customers


export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  taxId: optionalText(32),
  email: z.email().max(254).nullish(),
  phone: optionalText(32),
  billingAddress: optionalText(500),
  /** Channel they prefer notifications through; null = each rule's. */
  preferredChannel: z.enum(CHANNELS).nullish(),
  /** Language of the notifications; empty = Spanish. */
  locale: z
    .enum(NOTIFICATION_LOCALES)
    .nullish()
    .transform((v) => v ?? undefined),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema.partial();
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export interface CustomerDto {
  id: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  preferredChannel: Channel | null;
  locale: NotificationLocale;
  /** Linked vehicles: 0 flags a half-done record. */
  vehicleCount: number;
  createdAt: string;
  updatedAt: string;
}
