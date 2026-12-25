import * as z from 'zod';
import { optionalText } from './fields.js';
import { quantitySchema } from './inventory.js';

// Job templates (docs/adr/0040)

export const createJobTemplateSchema = z.object({ name: z.string().trim().min(1).max(120), description: optionalText(500) });
export type CreateJobTemplateInput = z.infer<typeof createJobTemplateSchema>;
export const updateJobTemplateSchema = createJobTemplateSchema.partial();
export type UpdateJobTemplateInput = z.infer<typeof updateJobTemplateSchema>;

export const jobTemplateTaskSchema = z.object({
  description: z.string().trim().min(1).max(500),
  estimatedMinutes: z.coerce.number().int().min(1).max(100_000),
});
export type JobTemplateTaskInput = z.infer<typeof jobTemplateTaskSchema>;

export const jobTemplatePartSchema = z.object({ productId: z.uuid(), quantity: quantitySchema });
export type JobTemplatePartInput = z.infer<typeof jobTemplatePartSchema>;

export const applyJobTemplateSchema = z.object({ jobTemplateId: z.uuid() });
export type ApplyJobTemplateInput = z.infer<typeof applyJobTemplateSchema>;

export interface JobTemplateSummaryDto {
  id: string;
  name: string;
  description: string | null;
  taskCount: number;
  partCount: number;
  /** Sum of its tasks' times. */
  minutes: number;
  /** What would be quoted today, without VAT: times at the workshop's rate and parts at their sale price. */
  price: string;
}

export interface JobTemplateDto extends JobTemplateSummaryDto {
  tasks: { id: string; description: string; estimatedMinutes: number; net: string }[];
  parts: { id: string; productId: string; sku: string; name: string; unit: string; active: boolean; quantity: string; sellPrice: string; net: string }[];
}
