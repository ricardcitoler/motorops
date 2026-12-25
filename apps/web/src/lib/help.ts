import type { WikiSlug } from "@motorops/shared";

/** Where the wiki explains each screen: page and, if there is one about exactly that, its section (the title's text, in Spanish and in English). The first match wins. */
const HELP: [RegExp, WikiSlug, string?, string?][] = [
  [/^\/$/, "resumen", "Qué toca hoy", "What today brings"],
  [/^\/mi-jornada/, "tiempos"],
  [/^\/agenda/, "agenda"],
  [/^\/ordenes\/[^/]+\/inspeccion/, "ordenes-de-trabajo", "Hoja de inspección", "Inspection sheet"],
  [/^\/ordenes\/[^/]+/, "ordenes-de-trabajo", "Tareas, asignaciones y recambios", "Tasks, assignments and parts"],
  [/^\/ordenes/, "ordenes-de-trabajo"],
  [/^\/presupuestos/, "facturacion", "Presupuestos", "Quotes"],
  [/^\/trabajos-predefinidos/, "facturacion", "Presupuestos", "Quotes"],
  [/^\/planificacion/, "tiempos", "Planificación", "Planning"],
  [/^\/tiempos/, "tiempos", "Si alguien se olvidó de fichar", "If someone forgot to clock out"],
  [/^\/ausencias/, "tiempos", "Vacaciones, ausencias y festivos", "Holidays, absences and closing days"],
  [/^\/(clientes|vehiculos|inventario|proveedores)\/importar/, "clientes-y-vehiculos", "Importar desde otro programa", "Importing from another program"],
  [/^\/(clientes|vehiculos)/, "clientes-y-vehiculos"],
  [/^\/sustitucion/, "sustitucion"],
  [/^\/comunicaciones/, "comunicaciones"],
  [/^\/inventario/, "inventario"],
  [/^\/compras\/albaranes/, "compras", "Albaranes", "Delivery notes"],
  [/^\/compras\/facturas/, "compras", "Facturas recibidas y pagos", "Supplier invoices and payments"],
  [/^\/(compras|proveedores)/, "compras"],
  [/^\/flota\/disponibilidad/, "flota", "Qué hay libre", "What is free"],
  [/^\/flota\/contratos\/[^/]+\/[^/]+/, "flota", "Entrega y devolución", "Handover and return"],
  [/^\/flota\/contratos/, "flota", "Máquinas y contratos", "Machines and contracts"],
  [/^\/flota\/intervenciones/, "flota", "Parte de trabajo", "Job sheet"],
  [/^\/flota\/revisiones/, "flota", "Revisión periódica", "Periodic inspection"],
  [/^\/flota/, "flota"],
  [/^\/catalogo/, "catalogo"],
  [/^\/ofertas/, "catalogo", "Ofertas a clientes", "Offers to customers"],
  [/^\/facturas\/sin-facturar/, "facturacion", "Trabajos sin facturar", "Uninvoiced work"],
  [/^\/facturas/, "facturacion", "Facturas", "Invoices"],
  [/^\/analitica/, "analitica"],
  [/^\/trabajadores/, "ajustes-y-cuenta", "Decidir quién puede hacer qué", "Deciding who can do what"],
  [/^\/ajustes/, "ajustes-y-cuenta", "Ajustes del taller", "Workshop settings"],
  [/^\/mi-cuenta/, "ajustes-y-cuenta", "Cambiar tu contraseña", "Changing your password"],
  [/^\/conexiones/, "asistente", "Conectar una IA", "Connecting an AI"],
  [/^\/auditoria/, "auditoria-seguridad", "Registro de auditoría", "Audit log"],
  [/^\/asistente/, "asistente"],
];

/** The id of a wiki title: "Qué toca hoy" → `que-toca-hoy`. */
export const headingId = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A route's help. There is none in the wiki itself nor on the signature screens, which the customer sees. */
export function helpOf(pathname: string, locale = "es"): { slug: WikiSlug; heading?: string; href: string } | null {
  if (/\/firmar(\/|$)/.test(pathname)) return null;
  const found = HELP.find(([route]) => route.test(pathname));
  if (!found) return null;
  const [, slug, es, en] = found;
  const heading = locale === "en" ? en : es;
  return { slug, heading, href: `/wiki/${slug}${heading ? `#${headingId(heading)}` : ""}` };
}
