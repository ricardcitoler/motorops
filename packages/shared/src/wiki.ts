import type { Role } from './core.js';

/**
 * Wiki pages (`apps/web/content/wiki`): this array's order is the menu's. The web app paints them and the assistant reads them.
 * Each one has its English version, with the same file name, in `content/wiki/en`.
 * `admin`: a system administration page, not for daily use; only the administrator sees it.
 */
export const WIKI_PAGES = [
  { slug: 'resumen', title: 'Resumen y módulos', titleEn: 'Overview and modules', file: '00-resumen.md' },
  { slug: 'agenda', title: 'Agenda y Google Calendar', titleEn: 'Calendar and Google Calendar', file: '14-agenda.md' },
  { slug: 'clientes-y-vehiculos', title: 'Clientes y vehículos', titleEn: 'Customers and vehicles', file: '08-clientes-y-vehiculos.md' },
  { slug: 'ordenes-de-trabajo', title: 'Órdenes de trabajo', titleEn: 'Work orders', file: '01-ordenes-de-trabajo.md' },
  { slug: 'tiempos', title: 'Tiempos y fichajes', titleEn: 'Time tracking', file: '02-tiempos.md' },
  { slug: 'inventario', title: 'Inventario', titleEn: 'Inventory', file: '03-inventario.md' },
  { slug: 'compras', title: 'Compras', titleEn: 'Purchasing', file: '04-compras.md' },
  { slug: 'facturacion', title: 'Presupuestos y facturación', titleEn: 'Quotes and invoicing', file: '05-facturacion.md' },
  { slug: 'comunicaciones', title: 'Comunicaciones con el cliente', titleEn: 'Communications with the customer', file: '09-comunicaciones.md' },
  { slug: 'sustitucion', title: 'Vehículos de sustitución', titleEn: 'Courtesy cars', file: '11-sustitucion.md' },
  { slug: 'flota', title: 'Flota de maquinaria', titleEn: 'Machinery fleet', file: '12-flota.md' },
  { slug: 'catalogo', title: 'Catálogo de máquinas y guía para vender', titleEn: 'Machine catalogue and sales guide', file: '17-catalogo.md' },
  { slug: 'analitica', title: 'Analítica y paneles propios', titleEn: 'Analytics and your own dashboards', file: '10-analitica.md' },
  { slug: 'asistente', title: 'Asistente e IA', titleEn: 'Assistant and AI', file: '16-asistente.md' },
  { slug: 'buscar-y-filtrar', title: 'Buscar, filtrar y ordenar', titleEn: 'Searching, filtering and sorting', file: '13-buscar-y-filtrar.md' },
  { slug: 'ajustes-y-cuenta', title: 'Ajustes y tu cuenta', titleEn: 'Settings and your account', file: '15-ajustes-y-cuenta.md' },
  { slug: 'auditoria-seguridad', title: 'Auditoría y seguridad', titleEn: 'Audit and security', file: '06-auditoria-seguridad.md' },
  { slug: 'despliegue', title: 'Despliegue, base de datos y copias de seguridad', titleEn: 'Deployment, database and backups', file: '07-despliegue.md', admin: true },
] as const;

export type WikiSlug = (typeof WIKI_PAGES)[number]['slug'];
export const WIKI_SLUGS = WIKI_PAGES.map((p) => p.slug) as [WikiSlug, ...WikiSlug[]];

export const wikiPage = (slug: string) => WIKI_PAGES.find((p) => p.slug === slug);

/** What each role sees: whoever only uses the platform does not see the system administration pages. */
export const wikiPages = (role: Role | null | undefined) => WIKI_PAGES.filter((p) => role === 'ADMIN' || !('admin' in p));
