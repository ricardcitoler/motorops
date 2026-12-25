import type { CreateCatalogModelInput } from '@motorops/shared';

/**
 * Starter sheets: only dimensions and performance read from each manufacturer's public sheets, with their link. No
 * texts or photos are copied (their terms do not allow it). What the sheet does not say, or cannot be read clearly, is left empty.
 */
const CHECKED = '2026-12-24';
const J = 'https://media-live2.prod.scw.jungheinrichcloud.com/resource/blob/';
const H = 'https://www.carretillasheli.com/';
const M = 'https://mora-carretillas.es/wp-content/uploads/';

/** The environment is our own classification unless the sheet states it: that is written on the sheet itself. */
const BY_WHEELS = 'Entorno: clasificado aquí por sus ruedas de poliuretano (suelo liso); la ficha no lo indica';
const BY_ENGINE = 'Entorno: clasificado aquí por su motor de combustión; la ficha no lo indica';
const FIRM_GROUND = 'Entorno: clasificado aquí por sus ruedas; la ficha no lo indica. Confirmar con el proveedor si va a trabajar bajo la lluvia';

type Row = Partial<CreateCatalogModelInput> & Pick<CreateCatalogModelInput, 'model' | 'capacityKg'>;
type Common = Omit<Partial<CreateCatalogModelInput>, 'specs'> & Pick<CreateCatalogModelInput, 'brand' | 'series' | 'type' | 'sourceName' | 'sourceUrl'>;

/** A range: what is shared, the lines of shared data and one row per model (its `specs` go before the shared ones). */
const range = (common: Common, specs: string[], rows: Row[]): CreateCatalogModelInput[] =>
  rows.map((r) => ({ checkedOn: CHECKED, ...common, ...r, specs: [r.specs, ...specs].filter(Boolean).join('\n') }));

/** Residual capacity: heights and kilos. The first step is the rated one with the standard mast, as the sheet gives it. */
const residual = (heights: number[], kg: number[]) => heights.map((h, i) => `${h}: ${kg[i]}`).join('\n');

const H3_HEIGHTS = [3600, 4000, 4350, 4500, 4700, 4800, 5000, 5400, 6000];
const G2LI = [4000, 4350, 4500, 4700, 4800, 5000, 5400, 6000, 6500, 7000, 7500];

/** H3 Euro V: the same dimensions with a diesel (CPCD) or gas (CPYD) engine. */
const H3: Row[] = [
  { model: '10', capacityKg: 1000, loweredMastMm: 1995, widthMm: 1070, turningRadiusMm: 1875, weightKg: 2540, residualLoads: residual(H3_HEIGHTS, [1000, 1000, 1000, 1000, 1000, 1000, 900, 800, 400]) },
  { model: '15', capacityKg: 1500, loweredMastMm: 1995, widthMm: 1070, turningRadiusMm: 1910, weightKg: 2720, residualLoads: residual(H3_HEIGHTS, [1500, 1450, 1400, 1350, 1300, 1200, 1100, 950, 600]) },
  { model: '18', capacityKg: 1750, loweredMastMm: 1995, widthMm: 1070, turningRadiusMm: 1930, weightKg: 2850, residualLoads: residual(H3_HEIGHTS, [1750, 1650, 1600, 1550, 1500, 1500, 1400, 1200, 750]) },
  { model: '20', capacityKg: 2000, loweredMastMm: 2000, widthMm: 1150, turningRadiusMm: 2170, weightKg: 3370, residualLoads: residual(H3_HEIGHTS, [2000, 2000, 1950, 1900, 1850, 1850, 1750, 1450, 950]) },
  { model: '25', capacityKg: 2500, loweredMastMm: 2000, widthMm: 1150, turningRadiusMm: 2240, weightKg: 3740, residualLoads: residual(H3_HEIGHTS, [2500, 2500, 2250, 2150, 2000, 1950, 1700, 1500, 1000]) },
  { model: '30', capacityKg: 3000, loweredMastMm: 2065, widthMm: 1225, turningRadiusMm: 2400, weightKg: 4340, residualLoads: residual(H3_HEIGHTS, [3000, 3000, 2950, 2900, 2850, 2700, 2550, 2250, 1550]) },
  { model: '35', capacityKg: 3500, loweredMastMm: 2180, widthMm: 1225, turningRadiusMm: 2420, weightKg: 4700, residualLoads: residual([3000, ...H3_HEIGHTS], [3500, 3200, 3200, 3200, 3200, 3200, 3150, 2900, 2600, 1800]) },
];
const h3 = (prefix: string, power: 'DIESEL' | 'LPG', engine: string) =>
  range(
    { brand: 'Heli', series: `H3 Euro V ${power === 'DIESEL' ? 'diésel' : 'gas'}`, type: 'COUNTERBALANCE_4W', power, environment: 'OUTDOOR', loadCenterMm: 500, maxLiftMm: 6000, sourceName: 'Heli H3 1-3,5 t Euro V, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/termicas/heli-1-3.5-t.h3-series-euro-v.pdf` },
    [engine, 'Ruedas: neumáticas o superelásticas', 'Mástil de serie: 3000 mm; el replegado y el peso son con él', 'Capacidad por altura: mástil tríplex con rueda simple; con rueda gemela sube', BY_ENGINE],
    H3.map((r) => ({ ...r, model: `${prefix}${r.model} H3` })),
  );

export const BASE_CATALOG: CreateCatalogModelInput[] = [
  // ───────────────────────────── Jungheinrich ─────────────────────────────
  ...range(
    { brand: 'Jungheinrich', series: 'AM', type: 'MANUAL_PALLET_TRUCK', power: 'MANUAL', environment: 'INDOOR', sourceName: 'Jungheinrich AM 22 SH/NH, ficha técnica 12/2026', sourceUrl: `${J}2645964/786d3c82b7223b3e9c9b44ce81694496/am-22-sh-specsheet-es-2026-12-pdf-data.pdf` },
    ['Largo total: 1523 mm', 'Horquillas bajadas: 83 mm; elevadas: 205 mm', 'Pasillo: palé 800×1200 a lo largo; con 1000×1200 atravesado, 1734 mm', 'Las versiones de horquilla larga bajan a 1500, 1000 o 500 kg', 'Entorno: clasificado aquí por el tipo de máquina (suelo liso); la ficha no lo indica'],
    [{ model: 'AM 22 SH', capacityKg: 2200, loadCenterMm: 600, maxLiftMm: 122, widthMm: 520, turningRadiusMm: 1274, aisleMm: 1784, weightKg: 60 }],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'EJE 1', type: 'ELECTRIC_PALLET_TRUCK', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, maxLiftMm: 122, widthMm: 720, turningRadiusMm: 1433, aisleMm: 2128, sourceName: 'Jungheinrich EJE 114-120, ficha técnica 12/2026', sourceUrl: `${J}2646068/bcd8a7737bcf0f75e351bad94cdd059f/eje-1-2018-specsheet-es-2026-12-pdf-data.pdf` },
    ['Se conduce a pie, con timón', 'Largo total: 1636 mm', 'Pasillo: palé 800×1200 a lo largo; con 1000×1200 atravesado, 2240 mm', 'Batería: 24 V, 150 Ah', 'Ruedas: poliuretano', BY_WHEELS],
    [
      { model: 'EJE 114', capacityKg: 1400, weightKg: 405, specs: 'Velocidad con y sin carga: 5 / 5 km/h\nRampa máxima con y sin carga: 8 / 20 %' },
      { model: 'EJE 116', capacityKg: 1600, weightKg: 420, specs: 'Velocidad con y sin carga: 6 / 6 km/h\nRampa máxima con y sin carga: 10 / 20 %' },
      { model: 'EJE 118', capacityKg: 1800, weightKg: 420, specs: 'Velocidad con y sin carga: 6 / 6 km/h\nRampa máxima con y sin carga: 9 / 20 %' },
      { model: 'EJE 120', capacityKg: 2000, weightKg: 420, specs: 'Velocidad con y sin carga: 6 / 6 km/h\nRampa máxima con y sin carga: 8 / 20 %' },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'EJC 1', type: 'STACKER', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, loweredMastMm: 1950, widthMm: 800, sourceName: 'Jungheinrich EJC 110/112, ficha técnica 12/2026', sourceUrl: `${J}2646200/ce98c87e0cb13752b1be5d96b8da9a10/ejc-1-specsheet-es-2026-12-pdf-data.pdf` },
    ['Se conduce a pie, con timón', 'Mástil de serie: 2900 mm; el replegado y el peso son con él', 'Velocidad con y sin carga: 6 / 6 km/h', 'Rampa máxima con y sin carga: 8 / 16 %', 'Batería: 24 V, 200 Ah', 'Ruedas: poliuretano', BY_WHEELS],
    [
      { model: 'EJC 110', capacityKg: 1000, maxLiftMm: 4300, turningRadiusMm: 1402, aisleMm: 2071, weightKg: 750 },
      { model: 'EJC 112', capacityKg: 1200, maxLiftMm: 4700, turningRadiusMm: 1409, aisleMm: 2121, weightKg: 830 },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'EFG 2', type: 'COUNTERBALANCE_3W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 500, sourceName: 'Jungheinrich EFG 214-220, ficha técnica 12/2026', sourceUrl: `${J}2646368/734fde195c7deddfe00e4eeab5a1d6ab/efg-2-2026-specsheet-es-2026-12-pdf-data.pdf` },
    ['Mástil de serie: 3300 mm; el replegado y el peso son con él', 'Pasillo: palé 800×1200 a lo largo', 'Ruedas: superelásticas', FIRM_GROUND],
    [
      { model: 'EFG 214', capacityKg: 1400, maxLiftMm: 7000, loweredMastMm: 2210, widthMm: 1085, turningRadiusMm: 1555, aisleMm: 3345, weightKg: 2662, specs: 'Velocidad con y sin carga: 15 / 15 km/h\nRampa máxima con carga: 32 %\nBatería: 48 V, 500 Ah\nPasillo con palé 1000×1200 atravesado: 3222 mm' },
      { model: 'EFG 216', capacityKg: 1600, maxLiftMm: 7000, loweredMastMm: 2210, widthMm: 1085, turningRadiusMm: 1660, aisleMm: 3450, weightKg: 2832, specs: 'Velocidad con y sin carga: 17 / 17 km/h\nRampa máxima con carga: 29 %\nBatería: 48 V, 625 Ah\nPasillo con palé 1000×1200 atravesado: 3227 mm' },
      { model: 'EFG 218', capacityKg: 1800, loweredMastMm: 2217, widthMm: 1145, turningRadiusMm: 1660, aisleMm: 3470, weightKg: 3093, specs: 'Velocidad con y sin carga: 17 / 17 km/h\nRampa máxima con carga: 26 %\nBatería: 48 V, 625 Ah\nPasillo con palé 1000×1200 atravesado: 3346 mm' },
      { model: 'EFG 220', capacityKg: 2000, loweredMastMm: 2217, widthMm: 1145, turningRadiusMm: 1660, aisleMm: 3470, weightKg: 3295, specs: 'Velocidad con y sin carga: 17 / 17 km/h\nRampa máxima con carga: 24 %\nBatería: 48 V, 625 Ah\nPasillo con palé 1000×1200 atravesado: 3346 mm' },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'EFG 3', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 500, maxLiftMm: 7000, turningRadiusMm: 1766, sourceName: 'Jungheinrich EFG 316-320, ficha técnica 12/2026', sourceUrl: `${J}2646370/d71fbdbba5148a0591c6eb86d0922594/efg-3-2026-specsheet-es-2026-12-pdf-data.pdf` },
    ['Mástil de serie: 3300 mm; el replegado y el peso son con él', 'Pasillo: palé 800×1200 a lo largo', 'Velocidad con y sin carga: 17 / 17 km/h', 'Batería: 48 V, 625 Ah', 'Ruedas: superelásticas', 'Entorno: el fabricante la presenta para interior y exterior'],
    [
      { model: 'EFG 316', capacityKg: 1600, loweredMastMm: 2210, widthMm: 1085, aisleMm: 3551, weightKg: 2872, specs: 'Rampa máxima con carga: 28,5 %\nPasillo con palé 1000×1200 atravesado: 3424 mm' },
      { model: 'EFG 318', capacityKg: 1800, loweredMastMm: 2217, widthMm: 1145, aisleMm: 3570, weightKg: 3086, specs: 'Rampa máxima con carga: 26 %\nPasillo con palé 1000×1200 atravesado: 3443 mm' },
      { model: 'EFG 320', capacityKg: 2000, loweredMastMm: 2217, widthMm: 1145, aisleMm: 3570, weightKg: 3306, specs: 'Rampa máxima con carga: 24 %\nPasillo con palé 1000×1200 atravesado: 3443 mm' },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'EFG 4', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 500, maxLiftMm: 7500, sourceName: 'Jungheinrich EFG 425-435, ficha técnica 12/2026', sourceUrl: `${J}2646342/8a9db9056e7f820eb052a599fe418cf7/efg-4-2023-specsheet-es-2026-12-pdf-data.pdf` },
    ['Mástil de serie: 3300 mm; el replegado y el peso son con él', 'Altura máxima según la página del producto', 'Pasillo: palé 800×1200 a lo largo', 'Velocidad con y sin carga: 17 / 17 km/h (20 / 20 con drivePLUS)', 'Ruedas: superelásticas', FIRM_GROUND],
    [
      { model: 'EFG 425k', capacityKg: 2500, loweredMastMm: 2325, widthMm: 1200, turningRadiusMm: 2080, aisleMm: 3922, weightKg: 4691, specs: 'Batería: 80 V, 620 Ah\nPasillo con palé 1000×1200 atravesado: 3722 mm' },
      { model: 'EFG 425', capacityKg: 2500, loweredMastMm: 2322, widthMm: 1200, turningRadiusMm: 2230, aisleMm: 4072, weightKg: 4642, specs: 'Batería: 80 V, 775 Ah\nPasillo con palé 1000×1200 atravesado: 3872 mm' },
      { model: 'EFG 430k', capacityKg: 3000, widthMm: 1200, turningRadiusMm: 2080, aisleMm: 3927, weightKg: 5298, specs: 'Batería: 80 V, 620 Ah\nPasillo con palé 1000×1200 atravesado: 3727 mm' },
      { model: 'EFG 430', capacityKg: 3000, widthMm: 1200, turningRadiusMm: 2230, aisleMm: 4077, weightKg: 5143, specs: 'Batería: 80 V, 775 Ah\nPasillo con palé 1000×1200 atravesado: 3877 mm' },
      { model: 'EFG S30', capacityKg: 3000, loadCenterMm: 600, weightKg: 5435, specs: 'Batería: 80 V, 775 Ah' },
      { model: 'EFG 435', capacityKg: 3500, loweredMastMm: 2352, widthMm: 1300, turningRadiusMm: 2230, weightKg: 5664, specs: 'Batería: 80 V, 775 Ah' },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'ETM/ETV 2', type: 'REACH_TRUCK', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, loweredMastMm: 2400, sourceName: 'Jungheinrich ETM/ETV 214-216, ficha técnica 11/2021', sourceUrl: `${J}1040482/0bca91e96e64047ed468deaa2f416a4e/etm-v-2-specsheet-es-2021-11-pdf-data.pdf` },
    ['Mástil de serie: 5600 mm; el replegado y el peso son con él', 'Pasillo: palé 800×1200 a lo largo', 'Velocidad con y sin carga: 11 / 11 km/h (14 / 14 con drivePLUS)', 'Rampa máxima con y sin carga: 10 / 15 %', 'Batería: 48 V, 465 Ah', 'Ruedas: poliuretano', BY_WHEELS],
    [
      { model: 'ETM 214', capacityKg: 1400, maxLiftMm: 9020, widthMm: 1120, turningRadiusMm: 1620, aisleMm: 2757, weightKg: 2975, specs: 'Pasillo con palé 1000×1200 atravesado: 2702 mm' },
      { model: 'ETV 214', capacityKg: 1400, maxLiftMm: 9410, widthMm: 1270, turningRadiusMm: 1620, aisleMm: 2694, weightKg: 3000, specs: 'Pasillo con palé 1000×1200 atravesado: 2652 mm' },
      { model: 'ETM 216', capacityKg: 1600, maxLiftMm: 9020, widthMm: 1120, turningRadiusMm: 1670, aisleMm: 2762, weightKg: 3110, specs: 'Pasillo con palé 1000×1200 atravesado: 2716 mm' },
      { model: 'ETV 216', capacityKg: 1600, maxLiftMm: 9410, widthMm: 1270, turningRadiusMm: 1670, aisleMm: 2753, weightKg: 3136, specs: 'Pasillo con palé 1000×1200 atravesado: 2709 mm' },
    ],
  ),
  ...range(
    { brand: 'Jungheinrich', series: 'ECE 2', type: 'ORDER_PICKER', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 1200, maxLiftMm: 125, widthMm: 810, sourceName: 'Jungheinrich ECE 225-230, ficha técnica 12/2026', sourceUrl: `${J}2646224/3bc1d0048a9311cfc0bf1b04a6bd425c/ece-2-2015-specsheet-es-2026-12-pdf-data.pdf` },
    ['Recoge a nivel de suelo: el conductor va subido', 'Velocidad con y sin carga: 9,2 / 12,5 km/h (9,2 / 14 con drivePLUS)', 'Rampa máxima con y sin carga: 6 / 15 %', 'Ruedas: poliuretano', BY_WHEELS],
    [
      { model: 'ECE 225', capacityKg: 2500, turningRadiusMm: 2788, aisleMm: 3870, weightKg: 975, specs: 'Batería: 24 V, 465 Ah' },
      { model: 'ECE 225 HP', capacityKg: 2500, turningRadiusMm: 2938, aisleMm: 4020, weightKg: 1110, specs: 'Batería: 24 V, 465 Ah\nPlataforma elevable: 1002 mm' },
      { model: 'ECE 227', capacityKg: 2700, turningRadiusMm: 2788, aisleMm: 3870, weightKg: 975, specs: 'Batería: 24 V, 465 Ah' },
      { model: 'ECE 230', capacityKg: 3000, loadCenterMm: 1800, widthMm: 830, turningRadiusMm: 4090, aisleMm: 5200, weightKg: 1550, specs: 'Batería: 24 V, 560 Ah' },
    ],
  ),

  // ───────────────────────────── Heli ─────────────────────────────
  ...range(
    { brand: 'Heli', series: 'CBD-LI3', type: 'ELECTRIC_PALLET_TRUCK', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, turningRadiusMm: 1345, aisleMm: 1800, widthMm: 550, sourceName: 'Heli CBD15-20J-LI3, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/transpaletas/cbd15-18-20j-li3-litio.pdf` },
    ['Se conduce a pie, con timón', 'Horquillas elevadas: 200 mm; bajadas: 85 mm', 'Largo total: 1550 mm', 'Ancho: 550 o 685 mm', 'Pasillo: palé 800×1200 a lo largo; con 1000×1200 atravesado, 1750 mm', 'Velocidad con y sin carga: 4,2 / 4,5 km/h', 'Rampa máxima con y sin carga: 5 / 10 %', 'Batería: litio extraíble, 24 V 30 Ah o 48 V 20 Ah', 'Ruedas: poliuretano', BY_WHEELS],
    [
      { model: 'CBD15J-LI3', capacityKg: 1500, weightKg: 138 },
      { model: 'CBD18J-LI3', capacityKg: 1800, weightKg: 148 },
      { model: 'CBD20J-LI3', capacityKg: 2000, weightKg: 150 },
    ],
  ),
  ...range(
    { brand: 'Heli', series: 'CDD-J', type: 'STACKER', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, sourceName: 'Heli CDD12J, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/apiladores/heli-cdd12j-jd-li.pdf` },
    ['Se conduce a pie, con timón', 'Mástiles de 1600 a 3500 mm; el peso y el replegado son con el de 3000 mm', 'Pasillo: palé 800×1200 a lo largo; con 1000×1200, 2068 mm', 'Velocidad con y sin carga: 4,0 / 4,2 km/h', 'Rampa máxima con y sin carga: 6 / 8 %', 'Batería: 2 × 12 V 100 Ah; opción de litio 24 V 60 Ah', 'Ruedas: poliuretano', BY_WHEELS],
    [{ model: 'CDD12J', capacityKg: 1200, maxLiftMm: 3500, loweredMastMm: 1994, widthMm: 795, turningRadiusMm: 1366, aisleMm: 2034, weightKg: 465, residualLoads: residual([2000, 2500, 3000, 3500], [1050, 900, 750, 600]) }],
  ),
  ...range(
    { brand: 'Heli', series: 'G2 3 ruedas', type: 'COUNTERBALANCE_3W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 500, maxLiftMm: 6500, loweredMastMm: 2175, sourceName: 'Heli G2 de 3 ruedas 1,5-2 t, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/electricas/heli_g2_series_elctrica_3r_1_5-2_ton_ac_nueva.pdf` },
    ['Mástil de serie: 3300 mm; el replegado y el peso son con él', 'Pasillo: palé 1200×1200', 'Velocidad con y sin carga: 16 / 16 km/h', 'Rampa máxima: 20 %', 'Ruedas: neumáticas o superelásticas', 'Capacidad por altura: mástil tríplex', FIRM_GROUND],
    [
      { model: 'CPD15SQ', capacityKg: 1500, widthMm: 1060, turningRadiusMm: 1477, aisleMm: 3389, weightKg: 3000, residualLoads: residual([3300, 5000, 6000, 6500], [1500, 1200, 800, 700]), specs: 'Batería: 48 V, 480 Ah\nPasillo con palé 1000×1000: 3169 mm' },
      { model: 'CPD16SQ', capacityKg: 1600, widthMm: 1060, turningRadiusMm: 1585, aisleMm: 3497, weightKg: 3200, residualLoads: residual([3300, 5000, 6000, 6500], [1600, 1300, 900, 800]), specs: 'Batería: 48 V, 600 Ah\nPasillo con palé 1000×1000: 3277 mm' },
      { model: 'CPD18SQ', capacityKg: 1750, widthMm: 1120, turningRadiusMm: 1585, aisleMm: 3497, weightKg: 3300, residualLoads: residual([3300, 5000, 6000, 6500], [1750, 1600, 1000, 900]), specs: 'Batería: 48 V, 600 Ah\nPasillo con palé 1000×1000: 3277 mm' },
      { model: 'CPD20SQ', capacityKg: 2000, widthMm: 1120, turningRadiusMm: 1703, aisleMm: 3615, weightKg: 3450, residualLoads: residual([3300, 5000, 6000, 6500], [2000, 1700, 1100, 1000]), specs: 'Batería: 48 V, 720 Ah\nPasillo con palé 1000×1000: 3395 mm' },
    ],
  ),
  ...range(
    { brand: 'Heli', series: 'G2 litio', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 500, maxLiftMm: 7500, sourceName: 'Heli G2 litio 2-3,5 t, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/electricas/heli-g2-series-litio-2-3-5-electrica-s-m-h.pdf` },
    ['Versiones H, M y S, de más a menos prestaciones', 'Mástil de serie: 3000 mm; el replegado y el peso son con él', 'Batería: litio 80 V, de 202 a 542 Ah; carga completa en unas 2 horas', 'Protección: IPX4', 'Capacidad por altura: mástil tríplex con rueda simple; de 6500 mm en adelante, con rueda gemela', 'Entorno: el fabricante la presenta para interior y exterior', 'La página del producto da alturas máximas menores (6000 y 7000 mm) que la ficha técnica: confirmar con el proveedor'],
    [
      { model: 'CPD20 G2 litio', capacityKg: 2000, loweredMastMm: 2000, widthMm: 1160, turningRadiusMm: 2050, weightKg: 3510, residualLoads: residual(G2LI, [2000, 1900, 1850, 1800, 1800, 1700, 1450, 1000, 1450, 1150, 950]) },
      { model: 'CPD25 G2 litio', capacityKg: 2500, loweredMastMm: 2000, widthMm: 1160, turningRadiusMm: 2050, weightKg: 3890, residualLoads: residual(G2LI, [2500, 2400, 2300, 2200, 2200, 2100, 1500, 1100, 1650, 1300, 1050]) },
      { model: 'CPD30 G2 litio', capacityKg: 3000, loweredMastMm: 2070, widthMm: 1225, turningRadiusMm: 2215, weightKg: 4580, residualLoads: residual(G2LI, [3000, 2850, 2700, 2650, 2600, 2450, 2250, 1400, 2000, 1800, 1200]) },
      { model: 'CPD35 G2 litio', capacityKg: 3500, loweredMastMm: 2120, widthMm: 1225, turningRadiusMm: 2215, weightKg: 5000, residualLoads: residual(G2LI, [3500, 3200, 3050, 2900, 2900, 2750, 2350, 1650, 2200, 2000, 1300]) },
    ],
  ),
  ...h3('CPCD', 'DIESEL', 'Motor: diésel Kubota V2403 o Xinchai 3E22YG51, Euro V'),
  ...h3('CPYD', 'LPG', 'Motor: gas Kubota WG2503, Euro V'),
  ...range(
    { brand: 'Heli', series: 'CQD GA2S', type: 'REACH_TRUCK', power: 'ELECTRIC', environment: 'INDOOR', loadCenterMm: 600, maxLiftMm: 8500, loweredMastMm: 2090, sourceName: 'Heli CQD16-20 GA2S, ficha técnica', sourceUrl: `${H}images/fichas-tecnicas/retractiles/cqd16-20_ga2s.pdf` },
    ['Mástil de serie: 4250 mm; el replegado y el peso son con él', 'Pasillo: palé 1200×1200', 'Velocidad con y sin carga: 10 / 11 km/h', 'Rampa máxima con y sin carga: 10 / 15 %', 'Batería: 48 V, 500 Ah', 'Ruedas: poliuretano', 'Con desplazador lateral, 100 kg menos de capacidad', BY_WHEELS],
    [
      { model: 'CQD16 GA2S', capacityKg: 1600, widthMm: 1148, turningRadiusMm: 1700, aisleMm: 2850, weightKg: 3450, residualLoads: residual([4250, 5300, 6200, 7400, 8000, 8500], [1600, 1450, 1300, 1100, 800, 700]), specs: 'Pasillo con palé de 1000 de largo y 1200 de ancho: 2650 mm' },
      { model: 'CQD20 GA2S', capacityKg: 2000, widthMm: 1266, turningRadiusMm: 1780, aisleMm: 2870, weightKg: 3570, residualLoads: residual([4250, 5300, 6200, 7400, 8000, 8500], [2000, 1850, 1700, 1500, 1200, 1100]), specs: 'Pasillo con palé de 1000 de largo y 1200 de ancho: 2670 mm' },
    ],
  ),
  ...range(
    { brand: 'Heli', series: 'G3 todoterreno', type: 'ROUGH_TERRAIN', power: 'DIESEL', environment: 'OUTDOOR', maxLiftMm: 6000, sourceName: 'Heli G3 todoterreno 2-3,5 t, página del producto', sourceUrl: `${H}todo-terreno/g3-series-2-3-5-ton` },
    ['Motor: diésel Kubota, 42,6 kW', 'Altura libre al suelo: 270 mm', 'Ruedas neumáticas de todoterreno y bloqueo de diferencial', 'Versiones estándar, de 2 velocidades y 4×4', 'Para suelo sin compactar', 'Faltan medidas: pedir la ficha técnica al proveedor'],
    [
      { model: 'CPCD20 G3', capacityKg: 2000 },
      { model: 'CPCD25 G3', capacityKg: 2500 },
      { model: 'CPCD30 G3', capacityKg: 3000 },
      { model: 'CPCD35 G3', capacityKg: 3500 },
    ],
  ),

  // ───────────────────────────── Mora ─────────────────────────────
  ...range(
    { brand: 'Mora', series: 'EP-RA', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 600, maxLiftMm: 3200, loweredMastMm: 2570, widthMm: 1500, turningRadiusMm: 2780, aisleMm: 4775, sourceName: 'Mora EP 50-60 RA, ficha técnica', sourceUrl: `${M}2020/01/Dep-EP-50-60-RA.pdf` },
    ['Altura: la del mástil de la ficha; hay que preguntar por otros mástiles', 'Ancho con rueda gemela: 1830 mm', 'Velocidad con y sin carga: 11 / 13 km/h', 'Batería: 80 V, 1085 Ah', 'Ruedas: superelásticas', FIRM_GROUND],
    [
      { model: 'EP50RA', capacityKg: 5000, weightKg: 9400, specs: 'Rampa máxima con y sin carga: 8 / 15 %' },
      { model: 'EP60RA', capacityKg: 6000, weightKg: 10100, specs: 'Rampa máxima con y sin carga: 6 / 12 %' },
    ],
  ),
  ...range(
    { brand: 'Mora', series: 'EP-RA', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 600, maxLiftMm: 4000, sourceName: 'Mora EP 70-80-100 RA, ficha técnica', sourceUrl: `${M}2021/08/Dep-EP-70-80-100-RA.pdf` },
    ['Altura: la del mástil de la ficha; hay que preguntar por otros mástiles', 'Velocidad con y sin carga: 10 / 12 km/h', 'Rampa máxima con y sin carga: 7 / 12 %', 'Ruedas: superelásticas', FIRM_GROUND],
    [
      { model: 'EP70RA', capacityKg: 7000, loweredMastMm: 3100, widthMm: 1550, turningRadiusMm: 3100, aisleMm: 5125, weightKg: 11800, specs: 'Batería: 80 V, 1085 Ah' },
      { model: 'EP80RA', capacityKg: 8000, loweredMastMm: 3100, widthMm: 1550, turningRadiusMm: 3100, aisleMm: 5125, weightKg: 12250, specs: 'Batería: 80 V, 1085 Ah' },
      { model: 'EP100RA', capacityKg: 10000, loweredMastMm: 3330, widthMm: 1860, turningRadiusMm: 3320, aisleMm: 5360, weightKg: 13400, specs: 'Batería: 80 V, 1440 Ah' },
    ],
  ),
  ...range(
    { brand: 'Mora', series: 'EP-RA', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 600, sourceName: 'Mora EP 120 RA, ficha técnica', sourceUrl: `${M}2021/08/Dep-EP-120-RA.pdf` },
    ['Altura: la del mástil de la ficha; hay que preguntar por otros mástiles', 'Velocidad con y sin carga: 13 / 14 km/h', 'Rampa máxima con y sin carga: 7 / 12 %', 'Batería: 96 V, 1450 Ah', 'Ruedas: macizas', FIRM_GROUND],
    [{ model: 'EP120RA', capacityKg: 12000, maxLiftMm: 3600, loweredMastMm: 3080, widthMm: 2070, turningRadiusMm: 3900, aisleMm: 6050, weightKg: 19560 }],
  ),
  ...range(
    { brand: 'Mora', series: 'EP-RA', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', environment: 'BOTH', loadCenterMm: 600, maxLiftMm: 4000, loweredMastMm: 3300, widthMm: 2100, turningRadiusMm: 4050, aisleMm: 6300, sourceName: 'Mora EP 150-160 RA, ficha técnica', sourceUrl: `${M}2021/08/Dep-EP-150-160-RA.pdf` },
    ['Altura: la del mástil de la ficha; hay que preguntar por otros mástiles', 'Velocidad con y sin carga: 13 / 14 km/h', 'Rampa máxima con y sin carga: 7 / 12 %', 'Batería: 96 V, 1550 Ah', 'Ruedas: macizas', FIRM_GROUND],
    [
      { model: 'EP150RA', capacityKg: 15000, weightKg: 22200 },
      { model: 'EP160RA', capacityKg: 16000, weightKg: 22800 },
    ],
  ),
  ...range(
    { brand: 'Mora', series: 'M-CE', type: 'COUNTERBALANCE_4W', power: 'DIESEL', environment: 'OUTDOOR', loadCenterMm: 600, maxLiftMm: 4000, sourceName: 'Mora M 70-80-100 CE, ficha técnica', sourceUrl: `${M}2021/08/Dep-M-70-80-100-CE.pdf` },
    ['Altura: la del mástil de la ficha; hay que preguntar por otros mástiles', 'Motor: diésel Perkins 1204.4', 'Velocidad con y sin carga: 20 / 20 km/h', 'Ruedas: superelásticas', BY_ENGINE],
    [
      { model: 'M70CE', capacityKg: 7000, loweredMastMm: 3100, widthMm: 1550, turningRadiusMm: 3145, aisleMm: 5170, weightKg: 11000, specs: 'Rampa máxima con y sin carga: 27 / 28 %' },
      { model: 'M80CE', capacityKg: 8000, loweredMastMm: 3100, widthMm: 1550, turningRadiusMm: 3145, aisleMm: 5170, weightKg: 12200, specs: 'Rampa máxima con y sin carga: 26 / 27 %' },
      { model: 'M100CE', capacityKg: 10000, loweredMastMm: 3300, widthMm: 2070, turningRadiusMm: 3370, aisleMm: 5410, weightKg: 13200, specs: 'Rampa máxima con y sin carga: 22 / 24 %' },
    ],
  ),
];
