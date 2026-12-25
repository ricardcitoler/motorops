import * as z from 'zod';
import { contractFilters, interventionFilters, machineFilters } from './fleet.js';

// Pagination

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  // Postgres does not allow the null byte in a text: without this, the search would give a 500.
  q: z.string().trim().max(100).refine((v) => !v.includes('\0'), 'Invalid text').optional(),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const SORT_DIRS = ['asc', 'desc'] as const;
export type SortDir = (typeof SORT_DIRS)[number];

/**
 * Common list filters: order by column and ranges of date and amount.
 * `sort` is validated by each service against its sortable columns; an unknown value is ignored.
 * `from`/`to` are instants (the web app converts the chosen day with the workshop's zone) and `to` is exclusive.
 */
export const listQuerySchema = pageQuerySchema.extend({
  sort: z.string().trim().max(40).optional(),
  dir: z.enum(SORT_DIRS).default('asc'),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  min: z.coerce.number().min(0).max(1e12).optional(),
  max: z.coerce.number().min(0).max(1e12).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export const machineQuerySchema = listQuerySchema.extend(machineFilters.shape);
export type MachineQuery = z.infer<typeof machineQuerySchema>;
export const interventionQuerySchema = listQuerySchema.extend(interventionFilters.shape);
export type InterventionQuery = z.infer<typeof interventionQuerySchema>;
export const contractQuerySchema = listQuerySchema.extend(contractFilters.shape);
export type ContractQuery = z.infer<typeof contractQuerySchema>;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
