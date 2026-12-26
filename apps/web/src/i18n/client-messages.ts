/**
 * Namespaces of `messages/*.json` used by client components: only those travel to the browser. `pnpm --filter web lint`
 * computes them by following the imports and says if any is missing or not needed (scripts/check-messages.mjs).
 */
export const PUBLIC_MESSAGES = [
  "common",
  "errors",
  "login",
  "password",
  "publicBooking",
  "publicQuote",
  "validation",
] as const;
/** In addition, inside the application. */
export const APP_MESSAGES = [
  "actions",
  "advisorExport",
  "agenda",
  "analytics",
  "assistant",
  "assistantChanges",
  "attachments",
  "backupFolder",
  "broadcasts",
  "charts",
  "connections",
  "customers",
  "dashboards",
  "deliveryNotes",
  "display",
  "enums",
  "export",
  "filters",
  "handover",
  "import",
  "inspection",
  "interventions",
  "mcpKeys",
  "metrics",
  "nav",
  "notices",
  "notifications",
  "pageHints",
  "permissions",
  "picker",
  "purchases",
  "reception",
  "roles",
  "scanner",
  "search",
  "session",
  "sessionExpired",
  "settings",
  "signature",
  "supplierInvoices",
  "twoFactor",
  "vehicles",
  "workOrders",
  "workday",
] as const;

/** The texts of those namespaces, for `NextIntlClientProvider`. */
export const pickMessages = <T extends object>(messages: T, ...lists: (readonly string[])[]) =>
  Object.fromEntries(lists.flat().map((space) => [space, messages[space as keyof T]])) as Partial<T>;
