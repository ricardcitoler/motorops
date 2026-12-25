import * as z from 'zod';
import { type Role } from './core.js';

// Permissions of the built-in roles (each workshop's own are in `CustomRole`): single source for the API's policies and for showing or hiding UI.
// The UI only hides; the API always decides.
// The salesperson (SALES) has no permission over costs, employees, times or purchasing: `apps/api/test/sales-role.e2e-spec.ts` checks it across the API.
export const PERMISSIONS = {
  'customers.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  'customers.manage': ['ADMIN', 'RECEPTION', 'ACCOUNTING', 'SALES'],
  // The mechanic will see the vehicle from their assigned work orders (phase 2), not the full list.
  'vehicles.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  'vehicles.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'SALES'],
  'employees.view': ['ADMIN', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  'employees.manage': ['ADMIN'],
  /** Access to the application and its role. */
  'users.manage': ['ADMIN'],
  /** Workshop's tax details, rates and terms. */
  'settings.manage': ['ADMIN'],
  'employees.viewCost': ['ADMIN', 'ACCOUNTING'],
  'appointments.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'SALES'],
  'appointments.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'SALES'],
  // The mechanic only sees the work orders they are assigned to (the API filters them).
  'workOrders.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'MECHANIC', 'SALES'],
  /** See all the workshop's work orders. Without it, only those the employee is assigned to. */
  'workOrders.viewAll': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  'workOrders.create': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER'],
  /** Diagnosis, tasks and assignments. */
  'workOrders.manage': ['ADMIN', 'WORKSHOP_MANAGER'],
  /** Change the tasks' status; the mechanic only on their work orders. */
  'workOrders.work': ['ADMIN', 'WORKSHOP_MANAGER', 'MECHANIC'],
  /** Deliver the finished vehicle to the customer. */
  'workOrders.deliver': ['ADMIN', 'RECEPTION'],
  /** Upload photos and files to work orders and vehicles; the mechanic only to their work orders. */
  'attachments.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'MECHANIC'],
  /** See the whole workshop's clock-ins and sessions (everyone always sees their own). */
  'time.viewAll': ['ADMIN', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  /** Correct clock-ins and sessions: with a reason and an audit record. */
  'time.correct': ['ADMIN', 'WORKSHOP_MANAGER'],
  'shifts.manage': ['ADMIN', 'WORKSHOP_MANAGER'],
  'inventory.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'MECHANIC', 'SALES'],
  /** Catalogue and goods entries. */
  'inventory.manage': ['ADMIN', 'WORKSHOP_MANAGER'],
  /** Adjustments with a reason. */
  'inventory.adjust': ['ADMIN', 'WORKSHOP_MANAGER'],
  'inventory.viewCost': ['ADMIN', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  /** Reserve, fit, release and return parts on a work order; the mechanic only on theirs. */
  'workOrders.parts': ['ADMIN', 'WORKSHOP_MANAGER', 'MECHANIC'],
  /** Quotes and invoices (read). The mechanic does not see amounts. */
  'billing.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  /** Prepare, send and record the customer's decision on quotes. */
  'quotes.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER'],
  /** Drafts, issuing and crediting of invoices. */
  'invoices.manage': ['ADMIN', 'ACCOUNTING'],
  /** Record payments (also at the front desk, on delivery). */
  'payments.manage': ['ADMIN', 'ACCOUNTING', 'RECEPTION'],
  /** Charts and analytics section; each block is also trimmed by its data's permission. */
  'analytics.view': ['ADMIN', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  /** Share one's own analytics dashboard with the rest of the workshop. */
  'dashboards.share': ['ADMIN', 'WORKSHOP_MANAGER'],
  /** Ask the AI assistant and connect one's own through MCP, if the workshop has them enabled. It only answers with what each person can see. */
  'assistant.use': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'MECHANIC', 'SALES'],
  /** Workshop's audit log (corrections, issued documents, adjustments…). */
  'audit.view': ['ADMIN'],
  /** Suppliers and purchase orders. */
  'purchases.view': ['ADMIN', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  /** Suppliers, orders and receipt of goods (stock entry). */
  'purchases.manage': ['ADMIN', 'WORKSHOP_MANAGER'],
  /** Supplier invoices and their payments. */
  'payables.manage': ['ADMIN', 'ACCOUNTING'],
  /** History of customer notifications and their configuration (read). */
  'notifications.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  /** Notification rules and templates. */
  'notifications.manage': ['ADMIN', 'ACCOUNTING'],
  /** A customer's notification consents and exceptions. */
  'notifications.consent': ['ADMIN', 'RECEPTION', 'ACCOUNTING', 'SALES'],
  /** Retry a failed notification. */
  'notifications.retry': ['ADMIN', 'RECEPTION', 'ACCOUNTING'],
  /** Courtesy cars and their loans (read). */
  'courtesy.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING'],
  /** Creating, editing, retiring and status (workshop/retired) of courtesy cars. */
  'courtesy.manage': ['ADMIN', 'WORKSHOP_MANAGER'],
  /** Lending and collecting a courtesy car at the front desk. */
  'courtesy.lend': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER'],
  /** Machinery fleet (forklifts, pallet trucks…), its contracts and history (read). */
  'fleet.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'MECHANIC', 'SALES'],
  /** Creating, editing and status of the machines. */
  'fleet.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER'],
  /** See the fleet's contracts (the mechanic sees the machine and its maintenance, not what was agreed with the customer). */
  'fleet.viewContracts': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  /** Rental, sale, full-service lease and finance lease contracts. */
  'fleet.contracts': ['ADMIN', 'RECEPTION', 'ACCOUNTING', 'SALES'],
  /** Repairs and maintenance of the machines: creating, working on and closing them. */
  'fleet.service': ['ADMIN', 'WORKSHOP_MANAGER', 'MECHANIC', 'RECEPTION'],
  /** Acquisition cost of the machines and their interventions. */
  'fleet.viewCost': ['ADMIN', 'ACCOUNTING'],
  /** Catalogue of machines that can be offered, with its notes on when to recommend them. */
  'catalog.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'MECHANIC', 'SALES'],
  /** Catalogue sheets and notes. */
  'catalog.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'SALES'],
  /** Offers of catalogue machines to customers, with their prices (read). */
  'offers.view': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'ACCOUNTING', 'SALES'],
  /** Preparing, sending and following them up, and recording the answer. */
  'offers.manage': ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'SALES'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as [Permission, ...Permission[]];

/** Permissions useless without another: granting one also grants the one it needs. */
export const PERMISSION_REQUIRES: Partial<Record<Permission, readonly Permission[]>> = {
  'customers.manage': ['customers.view'],
  'vehicles.manage': ['vehicles.view'],
  'employees.manage': ['employees.view'],
  'employees.viewCost': ['employees.view'],
  'users.manage': ['employees.view'],
  'appointments.manage': ['appointments.view', 'vehicles.view'],
  'workOrders.viewAll': ['workOrders.view'],
  'workOrders.create': ['workOrders.view', 'vehicles.view'],
  'workOrders.manage': ['workOrders.view'],
  'workOrders.work': ['workOrders.view'],
  'workOrders.deliver': ['workOrders.view'],
  'workOrders.parts': ['workOrders.view', 'inventory.view'],
  'attachments.manage': ['workOrders.view'],
  'time.correct': ['time.viewAll'],
  'shifts.manage': ['time.viewAll'],
  'inventory.manage': ['inventory.view'],
  'inventory.adjust': ['inventory.view'],
  'inventory.viewCost': ['inventory.view'],
  'quotes.manage': ['billing.view'],
  'invoices.manage': ['billing.view'],
  'payments.manage': ['billing.view'],
  'purchases.manage': ['purchases.view', 'inventory.view'],
  'payables.manage': ['purchases.view'],
  'notifications.manage': ['notifications.view'],
  'notifications.consent': ['notifications.view', 'customers.view'],
  'notifications.retry': ['notifications.view'],
  'courtesy.manage': ['courtesy.view'],
  'courtesy.lend': ['courtesy.view'],
  'fleet.manage': ['fleet.view'],
  'fleet.viewContracts': ['fleet.view'],
  'fleet.contracts': ['fleet.viewContracts'],
  'fleet.service': ['fleet.view'],
  'fleet.viewCost': ['fleet.view'],
  'catalog.manage': ['catalog.view'],
  'offers.manage': ['offers.view', 'catalog.view', 'customers.view'],
  'dashboards.share': ['analytics.view'],
};

/** The given permissions and those they need, without repeats and in the list's order. */
export function withRequired(permissions: Iterable<string>): Permission[] {
  const all = new Set<string>();
  const add = (p: string) => {
    if (all.has(p)) return;
    all.add(p);
    PERMISSION_REQUIRES[p as Permission]?.forEach(add);
  };
  for (const p of permissions) add(p);
  return PERMISSION_KEYS.filter((p) => all.has(p));
}

export const rolePermissions = (role: Role): Permission[] => PERMISSION_KEYS.filter((p) => (PERMISSIONS[p] as readonly Role[]).includes(role));

/** Permissions of an access: those of its built-in role or of the workshop's custom one. A withdrawn permission is ignored. */
export const permissionsOf = (m: { role: Role | null; customRole?: { permissions: string[] } | null }): Permission[] =>
  m.role ? rolePermissions(m.role) : withRequired(m.customRole?.permissions ?? []);

/** Whoever asks: the session's user in the API or `MeResponse` in the web app. */
export interface PermissionHolder {
  permissions: readonly Permission[];
}
export const can = (who: PermissionHolder | null | undefined, permission: Permission) => !!who?.permissions.includes(permission);

export const customRoleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  permissions: z.array(z.enum(PERMISSION_KEYS)).min(1, 'Choose at least one permission').max(200),
});
export type CustomRoleInput = z.infer<typeof customRoleSchema>;

export interface CustomRoleDto {
  id: string;
  name: string;
  permissions: Permission[];
  /** Accesses that have it, active or not: with any, it cannot be deleted. */
  members: number;
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  RECEPTION: 'Recepción',
  WORKSHOP_MANAGER: 'Jefe de taller',
  MECHANIC: 'Mecánico',
  ACCOUNTING: 'Administración',
  SALES: 'Comercial',
};
