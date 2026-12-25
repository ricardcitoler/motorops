// Data catalogue for custom charts (docs/adr/0017): what can be measured, what it can be grouped or filtered by and with
// which permission. Used by the web app's builder, the API (which translates it to SQL) and the assistant. A new data set is declared here
// and translated in apps/api/src/analytics/metric-sources.ts.
import * as z from 'zod';
import { ANALYTICS_BUCKETS, type AnalyticsBucket } from './analytics.js';
import { LINE_KINDS, PAYMENT_METHODS, QUOTE_STATUSES } from './billing.js';
import { APPOINTMENT_STATUSES } from './calendar.js';
import { INTERVENTION_KINDS, INTERVENTION_PLACES } from './fleet.js';
import { CHANNELS } from './notifications.js';
import { type Permission } from './permissions.js';
import { PRIORITIES, WORK_ORDER_STATUSES } from './work-orders.js';

/** `minutes` is shown in hours; `percent` goes from 0 to 100. */
export type MetricUnit = 'eur' | 'count' | 'minutes' | 'days' | 'percent';

export interface MeasureDef {
  unit: MetricUnit;
  permission?: Permission;
  /** false: an average or a percentage, whose parts cannot be stacked. */
  additive?: false;
}

export interface DimensionDef {
  /** `enum`: fixed values the web app translates; `entity`: a record (the key is its id); `text`: the value itself. */
  kind: 'enum' | 'entity' | 'text';
  values?: readonly string[];
  permission?: Permission;
}

export interface DatasetDef {
  /** All of them are needed. */
  permissions: readonly Permission[];
  /** What it counts and by which date: the assistant reads it (the web app has its own translations). */
  about: string;
  /** Snapshot of the moment: without dates, so it cannot be seen by week or month. */
  snapshot?: true;
  measures: Record<string, MeasureDef>;
  dimensions: Record<string, DimensionDef>;
}

/** From Monday (1) to Sunday (7). */
export const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7'] as const;
const weekday: DimensionDef = { kind: 'enum', values: WEEKDAYS };
const customer: DimensionDef = { kind: 'entity', permission: 'customers.view' };
const employee: DimensionDef = { kind: 'entity' };
const supplier: DimensionDef = { kind: 'entity', permission: 'purchases.view' };
const product: DimensionDef = { kind: 'entity', permission: 'inventory.view' };
const vehicle: DimensionDef = { kind: 'entity', permission: 'vehicles.view' };
const text: DimensionDef = { kind: 'text' };
const count: MeasureDef = { unit: 'count' };

export const METRICS = {
  invoices: {
    permissions: ['billing.view'],
    about: 'Facturas emitidas, por fecha de emisión. Las rectificativas restan. `net` es la base sin IVA; `total`, con IVA; `average`, la base media por factura ordinaria: las tres, cobradas o no. Lo que falta por cobrar (lo que deben los clientes) es `pending`, y en cuántas facturas, `unpaid`.',
    measures: { net: { unit: 'eur' }, total: { unit: 'eur' }, count, average: { unit: 'eur', additive: false }, pending: { unit: 'eur' }, unpaid: count },
    dimensions: { customer, series: text, weekday },
  },
  invoiceLines: {
    permissions: ['billing.view'],
    about: 'Líneas de las facturas emitidas, por fecha de emisión: qué se factura (mano de obra, recambios u otros), sin IVA.',
    measures: { net: { unit: 'eur' }, count },
    dimensions: { kind: { kind: 'enum', values: LINE_KINDS }, product, category: text, make: text, customer },
  },
  payments: {
    permissions: ['billing.view'],
    about: 'Cobros registrados, por fecha de cobro, sea cual sea la fecha de la factura.',
    measures: { amount: { unit: 'eur' }, count },
    dimensions: { method: { kind: 'enum', values: PAYMENT_METHODS }, customer, weekday },
  },
  quotes: {
    permissions: ['billing.view'],
    about: 'Presupuestos enviados al cliente, por fecha de envío. `acceptance` es el porcentaje de aceptados sobre los enviados.',
    measures: { count, net: { unit: 'eur' }, acceptance: { unit: 'percent', additive: false } },
    dimensions: { status: { kind: 'enum', values: QUOTE_STATUSES.filter((s) => s !== 'DRAFT') }, customer },
  },
  workOrders: {
    permissions: ['workOrders.view'],
    about: 'Órdenes de trabajo abiertas, por fecha de apertura y con su estado actual.',
    measures: { count, vehicles: { unit: 'count', additive: false }, customers: { unit: 'count', additive: false } },
    dimensions: {
      status: { kind: 'enum', values: WORK_ORDER_STATUSES },
      priority: { kind: 'enum', values: PRIORITIES },
      make: text,
      customer,
      vehicle,
      weekday,
    },
  },
  closedWorkOrders: {
    permissions: ['workOrders.view'],
    about: 'Órdenes de trabajo entregadas, por fecha de cierre (las anuladas no cuentan). `leadDays` son los días medios desde la apertura. No se sabe quién cerró cada una: para comparar trabajadores usa `tasksDone` de workSessions.',
    measures: { count, leadDays: { unit: 'days', additive: false } },
    dimensions: { priority: { kind: 'enum', values: PRIORITIES }, make: text, customer, vehicle },
  },
  appointments: {
    permissions: ['appointments.view'],
    about: 'Citas de la agenda, por la fecha de la cita. `noShowRate` es el porcentaje de citas a las que no se presentó el cliente.',
    measures: { count, noShowRate: { unit: 'percent', additive: false } },
    dimensions: { status: { kind: 'enum', values: APPOINTMENT_STATUSES }, lift: { kind: 'entity' }, employee, customer, weekday },
  },
  workSessions: {
    permissions: ['time.viewAll', 'employees.view'],
    about: 'Tiempo imputado a órdenes de trabajo, por el día en que empieza cada sesión. `tasksDone` son las tareas cerradas como terminadas: es la medida del trabajo hecho por cada mecánico, y son tareas, no órdenes.',
    measures: { minutes: { unit: 'minutes' }, tasksDone: count, laborCost: { unit: 'eur', permission: 'employees.viewCost' } },
    dimensions: { employee, make: text, customer, weekday },
  },
  attendance: {
    permissions: ['time.viewAll', 'employees.view'],
    about: 'Presencia en el taller según los fichajes, sin los descansos, por el día de entrada.',
    measures: { minutes: { unit: 'minutes' } },
    dimensions: { employee, weekday },
  },
  purchases: {
    permissions: ['purchases.view'],
    about: 'Mercancía recibida de pedidos a proveedores, a coste de compra, por fecha de recepción.',
    measures: { cost: { unit: 'eur' }, count },
    dimensions: { supplier, product, category: text },
  },
  partsUsed: {
    permissions: ['inventory.view'],
    about: 'Recambios montados en órdenes o en máquinas, o vendidos en una factura sin orden, menos los devueltos, por fecha del movimiento.',
    measures: { quantity: count, cost: { unit: 'eur', permission: 'inventory.viewCost' } },
    dimensions: { product, category: text, brand: text },
  },
  stock: {
    permissions: ['inventory.view'],
    about: 'Existencias actuales del almacén (recambios activos). `belowMinimum` son los recambios en su mínimo o por debajo.',
    snapshot: true,
    measures: { value: { unit: 'eur', permission: 'inventory.viewCost' }, products: count, belowMinimum: count },
    dimensions: { category: text, brand: text, supplier, product },
  },
  products: {
    permissions: ['inventory.view'],
    about: 'Recambios dados de alta en el catálogo, por fecha de alta.',
    measures: { count },
    dimensions: { category: text, brand: text, supplier },
  },
  customers: {
    permissions: ['customers.view'],
    about: 'Fichas de cliente dadas de alta, por fecha de alta.',
    measures: { count },
    dimensions: { channel: { kind: 'enum', values: CHANNELS } },
  },
  vehicles: {
    permissions: ['vehicles.view'],
    about: 'Vehículos de clientes dados de alta, por fecha de alta.',
    measures: { count },
    dimensions: { make: text, year: text },
  },
  interventions: {
    permissions: ['fleet.view'],
    about: 'Reparaciones y mantenimientos terminados de la maquinaria propia, por fecha de cierre. `externalCost` es lo pagado a terceros.',
    measures: { count, minutes: { unit: 'minutes' }, externalCost: { unit: 'eur', permission: 'fleet.viewCost' } },
    dimensions: { kind: { kind: 'enum', values: INTERVENTION_KINDS }, place: { kind: 'enum', values: INTERVENTION_PLACES }, machine: { kind: 'entity' } },
  },
  courtesyLoans: {
    permissions: ['courtesy.view'],
    about: 'Préstamos de coches de sustitución, por fecha de salida. `averageDays` es la duración media.',
    measures: { count, averageDays: { unit: 'days', additive: false } },
    dimensions: { courtesyVehicle: { kind: 'entity' }, customer },
  },
} as const satisfies Record<string, DatasetDef>;

export type DatasetKey = keyof typeof METRICS;
export const DATASET_KEYS = Object.keys(METRICS) as [DatasetKey, ...DatasetKey[]];
/** With the wide type, to go through it by name. */
export const datasetDef = (key: DatasetKey): DatasetDef => METRICS[key];

type Allowed = (permission: Permission) => boolean;
const open = (allowed: Allowed, d: { permission?: Permission }) => !d.permission || allowed(d.permission);

/** What someone can use of the catalogue according to their permissions: it is what the builder and the assistant offer. */
export function visibleMetrics(allowed: Allowed) {
  return DATASET_KEYS.filter((k) => METRICS[k].permissions.every(allowed)).map((key) => {
    const { measures, dimensions, snapshot, about } = datasetDef(key);
    return {
      key,
      about,
      snapshot: !!snapshot,
      measures: Object.keys(measures).filter((m) => open(allowed, measures[m])),
      dimensions: Object.keys(dimensions).filter((d) => open(allowed, dimensions[d])),
    };
  });
}
export type VisibleDataset = ReturnType<typeof visibleMetrics>[number];

/** Time axis: week or month, according to the period on screen. */
export const TIME = 'time';

const metricFields = z.object({
  dataset: z.enum(DATASET_KEYS),
  measure: z.string().max(40),
  /** `time`, a dimension, or null for a single figure. */
  groupBy: z.string().max(40).nullable().default(null),
  /** Second dimension: one series per value (the largest, and the rest in "Others"). */
  splitBy: z.string().max(40).nullable().default(null),
  filters: z
    .array(z.object({ dimension: z.string().max(40), value: z.string().trim().min(1).max(200).refine((v) => !v.includes('\0'), 'Invalid text') }))
    .max(3)
    .default([]),
  /** How many groups are shown when not grouping by time, from largest to smallest. */
  limit: z.coerce.number().int().min(3).max(50).default(10),
});
export type MetricQuery = z.infer<typeof metricFields>;

/** `base`: where the query is within what is validated, so that the error appears on its field. */
function checkMetric(q: MetricQuery, ctx: z.RefinementCtx, base: string[] = []) {
  const def = datasetDef(q.dataset);
  const has = (o: object, k: string) => Object.hasOwn(o, k);
  const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path: [...base, ...path], message });
  if (!has(def.measures, q.measure)) fail(['measure'], 'That figure cannot be measured like that');
  if (q.groupBy === TIME ? def.snapshot : q.groupBy !== null && !has(def.dimensions, q.groupBy)) fail(['groupBy'], 'That figure cannot be grouped like that');
  if (q.splitBy !== null && (!has(def.dimensions, q.splitBy) || q.splitBy === q.groupBy || q.groupBy === null)) fail(['splitBy'], 'That figure cannot be split like that');
  q.filters.forEach((f, i) => {
    const d = has(def.dimensions, f.dimension) ? def.dimensions[f.dimension] : null;
    if (!d) return fail(['filters', i, 'dimension'], 'That figure cannot be filtered like that');
    if (d.values && !d.values.includes(f.value)) fail(['filters', i, 'value'], 'Invalid value');
  });
}
export const metricQuerySchema = metricFields.superRefine((q, ctx) => checkMetric(q, ctx));

/** Period and bucket on view: set by the screen (or whoever asks), not by the chart. */
export const metricPeriodSchema = z
  .object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }), bucket: z.enum(ANALYTICS_BUCKETS).default('month') })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 400 * 86_400_000, 'A little over a year at most');
export type MetricPeriod = z.infer<typeof metricPeriodSchema>;

export const metricRequestSchema = z.object({ period: metricPeriodSchema, query: metricQuerySchema });
export type MetricRequest = z.infer<typeof metricRequestSchema>;

/** Key of the series that gathers those that do not fit. */
export const OTHER = '__other';
/** Series with their own colour (`--series-1..4`); from there on, "Others". */
export const MAX_SERIES = 4;

/** Empty `key` = no data. `label` only for entities: texts are their own key and the web app translates enums. */
export interface MetricKey {
  key: string;
  label: string | null;
}

export interface MetricResultDto {
  unit: MetricUnit;
  bucket: AnalyticsBucket | null;
  groups: MetricKey[];
  /** One per value of `splitBy`, or a single one with an empty key. Values follow the order of `groups`; null = no data. */
  series: (MetricKey & { values: (string | null)[] })[];
  /** Figure for the whole period and for the previous one of the same length (null if there is no data or it is a snapshot). */
  total: string | null;
  previous: string | null;
  /** There are more groups than those shown. */
  truncated: boolean;
  /** Name of the record of each entity filter, in the order of `filters` (null for the others). */
  filterLabels: (string | null)[];
}

// Dashboards

export const CHART_TYPES = ['stat', 'columns', 'line', 'bars', 'table'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
/** Card width, in columns out of six. */
export const WIDGET_SPANS = [2, 3, 4, 6] as const;
/** Charts of the general analytics that do not come from the catalogue (they compare two data sets at once). */
export const PRESET_WIDGETS = ['returningCustomers', 'vehicleAge', 'workOrderFlow', 'workerUse'] as const;
export type PresetWidget = (typeof PRESET_WIDGETS)[number];

const widgetBase = {
  /** Without a title, the web app sets one with the data set's name. */
  title: z
    .string()
    .trim()
    .max(80)
    .transform((v) => v || null)
    .nullable()
    .default(null),
  span: z.coerce
    .number()
    .refine((v) => (WIDGET_SPANS as readonly number[]).includes(v), 'Invalid width')
    .default(3),
};
export const chartWidgetSchema = z
  .object({ kind: z.literal('chart').default('chart'), ...widgetBase, chart: z.enum(CHART_TYPES), query: metricFields })
  .superRefine(({ chart, query }, ctx) => {
    checkMetric(query, ctx, ['query']);
    const fail = (message: string) => ctx.addIssue({ code: 'custom', path: ['chart'], message });
    if (chart === 'stat' && query.groupBy !== null) fail('A single figure is not grouped');
    if (chart !== 'stat' && query.groupBy === null) fail('Choose how to group the figure');
    if ((chart === 'columns' || chart === 'line') && query.groupBy !== null && query.groupBy !== TIME) fail('Columns and lines go by week or month');
    if (chart === 'bars' && (query.groupBy === TIME || query.splitBy !== null)) fail('Bars compare a single figure without dates');
    if (chart === 'columns' && query.splitBy && datasetDef(query.dataset).measures[query.measure]?.additive === false) fail('An average or a percentage cannot be stacked: use lines');
  });
export type ChartWidget = z.infer<typeof chartWidgetSchema>;
export const presetWidgetSchema = z.object({ kind: z.literal('preset'), ...widgetBase, preset: z.enum(PRESET_WIDGETS) });
/** A card of a dashboard. */
export const widgetSchema = z.union([presetWidgetSchema, chartWidgetSchema]);
export type Widget = z.infer<typeof widgetSchema>;
export type WidgetDto = Widget & { id: string };

export const MAX_WIDGETS = 30;
export const MAX_DASHBOARDS = 30;

/** `from`: `general` copies the general analytics, `empty` starts empty, or the id of a dashboard that can be seen. */
export const createDashboardSchema = z.object({
  name: z.string().trim().min(1).max(60),
  from: z.union([z.enum(['general', 'empty']), z.uuid()]).default('empty'),
});
export type CreateDashboardInput = z.infer<typeof createDashboardSchema>;
export const updateDashboardSchema = z
  .object({ name: z.string().trim().min(1).max(60), shared: z.boolean(), isHome: z.boolean() })
  .partial()
  .refine((d) => Object.keys(d).length > 0, 'Nothing to change');
export type UpdateDashboardInput = z.infer<typeof updateDashboardSchema>;
/** Moves a card: its new position, from 0. */
export const moveWidgetSchema = z.object({ position: z.coerce.number().int().min(0).max(MAX_WIDGETS) });
export type MoveWidgetInput = z.infer<typeof moveWidgetSchema>;

export interface DashboardSummaryDto {
  id: string;
  name: string;
  /** Seen by the others who have analytics (each one, only with the data they can see). */
  shared: boolean;
  /** The one that opens on entering analytics. */
  isHome: boolean;
  mine: boolean;
  ownerName: string;
}
export interface DashboardDto extends DashboardSummaryDto {
  widgets: WidgetDto[];
}
/** Figures of the cards by id; null if the viewer has no permission for that data set. */
export type DashboardDataDto = Record<string, MetricResultDto | null>;

const stat = (dataset: DatasetKey, measure: string): Widget => ({ kind: 'chart', title: null, span: 2, chart: 'stat', query: { dataset, measure, groupBy: null, splitBy: null, filters: [], limit: 10 } });
const chart = (type: ChartType, span: number, dataset: DatasetKey, measure: string, groupBy: string, splitBy: string | null = null): Widget => ({
  kind: 'chart',
  title: null,
  span,
  chart: type,
  query: { dataset, measure, groupBy, splitBy, filters: [], limit: 8 },
});
const preset = (name: PresetWidget, span: number): Widget => ({ kind: 'preset', title: null, span, preset: name });

/** The general analytics, to customise it from a copy. */
export const GENERAL_WIDGETS: Widget[] = [
  stat('invoices', 'net'),
  stat('payments', 'amount'),
  stat('invoices', 'average'),
  stat('customers', 'count'),
  stat('closedWorkOrders', 'count'),
  stat('closedWorkOrders', 'leadDays'),
  chart('columns', 4, 'invoiceLines', 'net', TIME, 'kind'),
  chart('bars', 2, 'payments', 'amount', 'method'),
  chart('bars', 3, 'invoices', 'net', 'customer'),
  chart('bars', 3, 'quotes', 'count', 'status'),
  preset('returningCustomers', 4),
  chart('columns', 2, 'vehicles', 'count', TIME),
  chart('bars', 3, 'workOrders', 'vehicles', 'make'),
  preset('vehicleAge', 3),
  preset('workOrderFlow', 3),
  chart('columns', 3, 'workSessions', 'minutes', TIME),
  preset('workerUse', 6),
  chart('columns', 3, 'purchases', 'cost', TIME),
  chart('bars', 3, 'purchases', 'cost', 'supplier'),
];
