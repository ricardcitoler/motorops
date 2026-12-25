import { capacityAt, CATALOG_ENVIRONMENT_LABELS, CATALOG_TYPE_LABELS, POWER_SOURCE_LABELS, residualLoads, type CatalogModelDto } from '@motorops/shared';

const num = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' });
export const kg = (n: number) => `${num.format(n)} kg`;
export const m = (mm: number) => `${num.format(mm / 1000)} m`;

/**
 * A sheet in one sentence, with its units and what it lifts at the height asked about: the rated figure alone is misleading. Given the load or
 * aisle of a case it says whether it can: a small model reads "2.75 m" and answers that it fits in 2.7.
 */
export function describeModel(model: CatalogModelDto, liftMm?: number, { loadKg, aisleMm: aisle }: { loadKg?: number; aisleMm?: number } = {}): string {
  const { maxLiftMm, aisleMm, widthMm } = model;
  const kind = [CATALOG_TYPE_LABELS[model.type], model.power && POWER_SOURCE_LABELS[model.power], model.environment && `para ${CATALOG_ENVIRONMENT_LABELS[model.environment]}`].filter(Boolean).join(', ');
  const at = liftMm ? capacityAt(model, liftMm) : null;
  const steps = liftMm ? [] : residualLoads(model.residualLoads);
  const tooHigh = !!liftMm && !!maxLiftMm && maxLiftMm < liftMm;
  const lifts = liftMm ? at : model.capacityKg;
  return [
    `${model.brand} ${model.model}: ${kind}`,
    `capacidad nominal ${kg(model.capacityKg)}`,
    maxLiftMm && `eleva hasta ${m(maxLiftMm)}`,
    tooHigh && `NO llega a ${m(liftMm)}`,
    liftMm && !tooHigh && (at === null ? `lo que levanta a ${m(liftMm)} no está publicado: hay que pedir el diagrama de cargas` : `a ${m(liftMm)} levanta ${kg(at)}`),
    steps.length > 0 && `según la altura levanta ${steps.map((s) => `${kg(s.kg)} a ${m(s.liftMm)}`).join(', ')}`,
    loadKg && !tooHigh && lifts !== null && `${lifts >= loadKg ? 'SÍ' : 'NO'} puede con ${kg(loadKg)}${liftMm ? ' a esa altura' : ''}`,
    aisleMm ? `pasillo ${m(aisleMm)}` : !aisle && 'su ficha no dice qué pasillo necesita',
    aisle && (aisleMm ? `${aisleMm <= aisle ? 'SÍ' : 'NO'} cabe en un pasillo de ${m(aisle)}` : `no se sabe si cabe en un pasillo de ${m(aisle)}: su ficha no lo dice`),
    widthMm && `ancho ${m(widthMm)}`,
  ]
    .filter(Boolean)
    .join('; ');
}
