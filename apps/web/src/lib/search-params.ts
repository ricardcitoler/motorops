import { createLoader, createParser, createSerializer, parseAsBoolean, parseAsFloat, parseAsInteger, parseAsString, parseAsStringLiteral } from "nuqs/server";
import { CATALOG_TYPES, CHANNELS, CONTRACT_STATUSES, CONTRACT_TYPES, DELIVERY_STATUSES, MACHINE_CATEGORIES, MACHINE_OFFER_STATUSES, MACHINE_STATUSES, NOTIFICATION_TYPES, POWER_SOURCES, WORK_ORDER_STATUSES } from "@motorops/shared";

/**
 * URL parameters of the screens, typed with nuqs. The same parser reads in the Server Component (loader),
 * writes links (serializer) and is used by the client filters (`components/url-filters.tsx`).
 */

/** Day in the workshop's zone, as `YYYY-MM-DD` text (not a Date: the day does not depend on the browser's zone). */
export const parseAsDay = createParser({
  parse: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null),
  serialize: (v: string) => v,
});
export const parseAsMonth = createParser({
  parse: (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null),
  serialize: (v: string) => v,
});

export const listParsers = {
  q: parseAsString.withDefault(""),
  page: parseAsInteger.withDefault(1),
  /** Table order: a column the screen allows (the API validates it) and direction. */
  orden: parseAsString,
  dir: parseAsStringLiteral(["asc", "desc"] as const).withDefault("asc"),
  /** Date range, in days of the workshop's zone; `hasta` includes that day. */
  desde: parseAsDay,
  hasta: parseAsDay,
  /** Amount range: only `min` is "≥", only `max` is "≤", equal ones are "=". */
  min: parseAsFloat,
  max: parseAsFloat,
};

export const WORK_ORDER_FILTERS = ["abiertas", "retrasadas", "sin-entregar", "todas", ...WORK_ORDER_STATUSES] as const;

/** Analytics periods: 5 or 13 weeks (by week), 6 or 12 months and the current year (by month). */
export const ANALYTICS_PERIODS = ["5s", "13s", "6m", "12m", "anio"] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
/** Filter of the courtesy car list; without it, the whole fleet except the retired ones. */
export const COURTESY_FILTERS = ["disponibles", "prestados", "taller", "baja"] as const;

export const pageParsers = {
  list: listParsers,
  vehicles: { ...listParsers, tipo: parseAsStringLiteral(["vehiculos", "maquinas"] as const) },
  workOrders: { ...listParsers, estado: parseAsStringLiteral(WORK_ORDER_FILTERS).withDefault("abiertas"), vista: parseAsStringLiteral(["lista", "tablero"] as const).withDefault("lista"), mecanico: parseAsString.withDefault("") },
  purchases: { ...listParsers, pendientes: parseAsBoolean.withDefault(false) },
  deliveryNotes: { ...listParsers, sinFacturar: parseAsBoolean.withDefault(false) },
  supplierInvoices: { ...listParsers, estado: parseAsStringLiteral(["pendientes", "borradores"] as const) },
  invoices: { ...listParsers, estado: parseAsStringLiteral(["borradores"] as const) },
  uninvoiced: { ...listParsers, noSeCobran: parseAsBoolean.withDefault(false) },
  inventory: { ...listParsers, bajo: parseAsBoolean.withDefault(false) },
  courtesy: { ...listParsers, estado: parseAsStringLiteral(COURTESY_FILTERS) },
  /** `google`: result on returning from linking Google Calendar. */
  day: {
    fecha: parseAsDay,
    vista: parseAsStringLiteral(["dia", "semana"] as const).withDefault("dia"),
    /** How the week view is split. */
    por: parseAsStringLiteral(["elevador", "mecanico"] as const).withDefault("elevador"),
    google: parseAsStringLiteral(["vinculado", "cancelado", "error"] as const),
  },
  planning: { fecha: parseAsDay, vista: parseAsStringLiteral(["dia", "semana"] as const).withDefault("dia") },
  times: { fecha: parseAsDay, trabajador: parseAsString },
  timeOff: { ano: parseAsInteger },
  dashboard: { mes: parseAsMonth },
  fleet: { ...listParsers, categoria: parseAsStringLiteral(MACHINE_CATEGORIES), estado: parseAsStringLiteral(MACHINE_STATUSES) },
  /** Catalogue: `carga` in kilos; `altura` and `pasillo` in metres. */
  catalog: {
    ...listParsers,
    marca: parseAsString,
    tipo: parseAsStringLiteral(CATALOG_TYPES),
    energia: parseAsStringLiteral(POWER_SOURCES),
    entorno: parseAsStringLiteral(["INDOOR", "OUTDOOR"] as const),
    carga: parseAsFloat,
    altura: parseAsFloat,
    pasillo: parseAsFloat,
  },
  /** `estado=vencen`: active ones ending in the next 30 days (or already past). */
  fleetContracts: { ...listParsers, tipo: parseAsStringLiteral(CONTRACT_TYPES), estado: parseAsStringLiteral([...CONTRACT_STATUSES, "vencen"] as const) },
  /** `estado=llamar`: open ones with the next contact due today or earlier. */
  offers: { ...listParsers, estado: parseAsStringLiteral([...MACHINE_OFFER_STATUSES, "llamar"] as const) },
  /** Communications: tab, history filters and the notification or template being edited. */
  messages: {
    pestana: parseAsStringLiteral(["historial", "avisos", "plantillas", "comunicados", "equipo"] as const).withDefault("historial"),
    page: parseAsInteger.withDefault(1),
    estado: parseAsStringLiteral(DELIVERY_STATUSES),
    tipo: parseAsStringLiteral(NOTIFICATION_TYPES),
    canal: parseAsStringLiteral(CHANNELS),
    aviso: parseAsString,
    plantilla: parseAsString,
    /** History of a broadcast. */
    comunicado: parseAsString,
  },
  customer: { pestana: parseAsStringLiteral(["datos", "ordenes", "facturas", "contratos", "ofertas", "comunicaciones"] as const).withDefault("datos"), page: listParsers.page },
  /** Employees: the workshop's record and access to the application. */
  employees: { ...listParsers, pestana: parseAsStringLiteral(["trabajadores", "accesos", "roles"] as const).withDefault("trabajadores") },
  assistant: { chat: parseAsString },
  /** `panel`: id of a dashboard, or `general`; without it, each user's home one. */
  analytics: { periodo: parseAsStringLiteral(ANALYTICS_PERIODS).withDefault("13s"), panel: parseAsString },
};

type Pages = typeof pageParsers;
export const loadParams = Object.fromEntries(Object.entries(pageParsers).map(([k, p]) => [k, createLoader(p)])) as {
  [K in keyof Pages]: ReturnType<typeof createLoader<Pages[K]>>;
};
/** `serialize.workOrders("/ordenes", { estado: "todas" })`: default values do not appear in the URL. */
export const serialize = Object.fromEntries(Object.entries(pageParsers).map(([k, p]) => [k, createSerializer(p, { clearOnDefault: true })])) as {
  [K in keyof Pages]: ReturnType<typeof createSerializer<Pages[K]>>;
};
