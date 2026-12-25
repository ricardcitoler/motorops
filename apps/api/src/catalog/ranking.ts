import { capacityAt, type CatalogModelDto } from '@motorops/shared';
import { kg, m as metres } from './describe.js';

export const RANKS = ['MOST_LOAD', 'LEAST_LOAD', 'HIGHEST_LIFT', 'LOWEST_LIFT', 'NARROWEST_AISLE', 'WIDEST_AISLE', 'NARROWEST', 'WIDEST'] as const;
export type Rank = (typeof RANKS)[number];

type Def = { name: string; value: (m: CatalogModelDto, liftMm?: number) => number | null; max: boolean; unit: (n: number) => string };
const load = (m: CatalogModelDto, liftMm?: number) => (liftMm ? capacityAt(m, liftMm) : m.capacityKg);
const DEFS: Record<Rank, Def> = {
  MOST_LOAD: { name: 'más peso carga', value: load, max: true, unit: kg },
  LEAST_LOAD: { name: 'menos peso carga', value: load, max: false, unit: kg },
  HIGHEST_LIFT: { name: 'más alto llega', value: (m) => m.maxLiftMm, max: true, unit: metres },
  LOWEST_LIFT: { name: 'menos alto llega', value: (m) => m.maxLiftMm, max: false, unit: metres },
  NARROWEST_AISLE: { name: 'menos pasillo necesita', value: (m) => m.aisleMm, max: false, unit: metres },
  WIDEST_AISLE: { name: 'más pasillo necesita', value: (m) => m.aisleMm, max: true, unit: metres },
  NARROWEST: { name: 'es más estrecha', value: (m) => m.widthMm, max: false, unit: metres },
  WIDEST: { name: 'es más ancha', value: (m) => m.widthMm, max: true, unit: metres },
};

/** The same order as on the catalogue screen, where possible. */
export const RANK_SORT: Partial<Record<Rank, { orden: string; dir: string }>> = {
  MOST_LOAD: { orden: 'capacityKg', dir: 'desc' },
  LEAST_LOAD: { orden: 'capacityKg', dir: 'asc' },
  HIGHEST_LIFT: { orden: 'maxLiftMm', dir: 'desc' },
  LOWEST_LIFT: { orden: 'maxLiftMm', dir: 'asc' },
  NARROWEST_AISLE: { orden: 'aisleMm', dir: 'asc' },
  WIDEST_AISLE: { orden: 'aisleMm', dir: 'desc' },
};

/** The first of all the sheets by a given figure, with the answer already written: a small model picks the largest of the ones it sees, not of the ones there are. */
export function rankModels(models: CatalogModelDto[], rank: Rank, liftMm?: number, top = 5) {
  const { name, value, max, unit } = DEFS[rank];
  const known = models.flatMap((m) => {
    const v = value(m, liftMm);
    return v === null ? [] : [{ m, v }];
  });
  known.sort((a, b) => (max ? b.v - a.v : a.v - b.v));
  const say = ({ m, v }: (typeof known)[number]) => `${m.brand} ${m.model} (${unit(v)})`;
  const first = known.filter((k) => k.v === known[0].v);
  const missing = models.length - known.length;
  const at = liftMm && (rank === 'MOST_LOAD' || rank === 'LEAST_LOAD') ? ` a ${metres(liftMm)}` : '';
  return {
    answer: known.length
      ? [
          `${first.length > 1 ? `Empatan ${first.length} como la que` : 'La que'} ${name}${at}, mirando las ${models.length} fichas: ${first.slice(0, top).map(say).join(', ')}.`,
          known.length > first.length && `Detrás: ${known.slice(first.length, first.length + 3).map(say).join(', ')}.`,
          missing > 0 && `${missing} fichas no publican ese dato y no entran en la comparación.`,
        ].filter(Boolean).join(' ')
      : 'Ninguna ficha publica ese dato: no se puede saber.',
    models: known.slice(0, Math.max(3, Math.min(first.length, top))).map((k) => k.m),
  };
}
