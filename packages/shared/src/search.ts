import * as z from 'zod';

// Global search (phase 7)

/** What the general search looks for; the order is that of the result groups. */
export const SEARCH_KINDS = ['workOrder', 'quote', 'customer', 'vehicle', 'courtesyVehicle', 'invoice', 'product', 'machine', 'fleetContract', 'catalogModel', 'machineOffer', 'employee', 'supplier'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100).refine((v) => !v.includes('\0'), 'Invalid text'),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export interface SearchHitDto {
  kind: SearchKind;
  id: string;
  /** What identifies the record: plate, work order code, name… */
  title: string;
  /** Context in one line: customer, vehicle, status… */
  subtitle: string | null;
}

export interface SearchResultsDto {
  q: string;
  hits: SearchHitDto[];
}
