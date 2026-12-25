import type { Messages } from "next-intl";
import type { Permission } from "@motorops/shared";
import {
  BookMarked,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Car,
  ChartColumn,
  ClipboardList,
  ListChecks,
  Clock,
  FileText,
  Forklift,
  Handshake,
  History,
  House,
  KeyRound,
  Package,
  Plug,
  Send,
  Settings,
  Sparkles,
  Timer,
  Truck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

type NavKey = keyof Messages["nav"];
/** Area of the application: each has its colour (`.area-*` in globals.css), the same in the menu and in the header of its pages. */
export type Area = "workshop" | "customers" | "warehouse" | "machinery" | "money" | "office" | "help";
export type NavItem = {
  href: string;
  label: NavKey;
  icon: LucideIcon;
  permission?: Permission;
  /** Routes that do not hang from `href` but belong to this entry. */
  also?: string[];
  /** What the screen is for, in a line under its title. */
  hint?: keyof Messages["pageHints"];
};

/** Side menu, grouped by what one is going to do. A new screen is added here and gets its icon, colour and description by itself. */
export const NAV: { label?: NavKey; area: Area; items: NavItem[] }[] = [
  {
    area: "workshop",
    items: [
      { href: "/", label: "home", icon: House },
      { href: "/mi-jornada", label: "myDay", icon: Timer, hint: "myDay" },
    ],
  },
  {
    label: "workshop",
    area: "workshop",
    items: [
      { href: "/agenda", label: "agenda", icon: CalendarDays, permission: "appointments.view", hint: "agenda" },
      { href: "/ordenes", label: "workOrders", icon: Wrench, permission: "workOrders.view", also: ["/presupuestos"], hint: "workOrders" },
      { href: "/trabajos-predefinidos", label: "jobTemplates", icon: ListChecks, permission: "quotes.manage", hint: "jobTemplates" },
      { href: "/planificacion", label: "planning", icon: CalendarClock, permission: "time.viewAll", hint: "planning" },
    ],
  },
  {
    label: "customersGroup",
    area: "customers",
    items: [
      { href: "/clientes", label: "customers", icon: Users, permission: "customers.view", hint: "customers" },
      { href: "/vehiculos", label: "vehicles", icon: Car, permission: "vehicles.view", hint: "vehicles" },
      { href: "/sustitucion", label: "courtesy", icon: KeyRound, permission: "courtesy.view", hint: "courtesy" },
      { href: "/comunicaciones", label: "communications", icon: Send, permission: "notifications.view", hint: "communications" },
    ],
  },
  {
    label: "warehouse",
    area: "warehouse",
    items: [
      { href: "/inventario", label: "inventory", icon: Package, permission: "inventory.view", hint: "inventory" },
      { href: "/compras", label: "purchases", icon: Truck, permission: "purchases.view", also: ["/proveedores"], hint: "purchases" },
    ],
  },
  {
    label: "machinery",
    area: "machinery",
    items: [
      { href: "/flota", label: "fleet", icon: Forklift, permission: "fleet.view", hint: "fleet" },
      { href: "/catalogo", label: "catalog", icon: BookMarked, permission: "catalog.view", hint: "catalog" },
      { href: "/ofertas", label: "offers", icon: Handshake, permission: "offers.view", hint: "offers" },
    ],
  },
  {
    label: "money",
    area: "money",
    items: [
      { href: "/facturas", label: "invoices", icon: FileText, permission: "billing.view", hint: "invoices" },
      { href: "/analitica", label: "analytics", icon: ChartColumn, permission: "analytics.view", hint: "analytics" },
    ],
  },
  {
    label: "office",
    area: "office",
    items: [
      { href: "/trabajadores", label: "employees", icon: ClipboardList, permission: "employees.view", hint: "employees" },
      { href: "/ausencias", label: "timeOff", icon: CalendarOff, permission: "time.viewAll", hint: "timeOff" },
      { href: "/tiempos", label: "times", icon: Clock, permission: "time.viewAll", hint: "times" },
      { href: "/ajustes", label: "settings", icon: Settings, permission: "settings.manage", hint: "settings" },
      { href: "/conexiones", label: "aiConnections", icon: Plug, permission: "settings.manage" },
      { href: "/auditoria", label: "audit", icon: History, permission: "audit.view", hint: "audit" },
    ],
  },
  {
    label: "help",
    area: "help",
    items: [
      { href: "/asistente", label: "assistant", icon: Sparkles, permission: "assistant.use" },
      { href: "/wiki", label: "wiki", icon: BookOpen },
    ],
  },
];

const under = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
export const isCurrent = (pathname: string, item: NavItem) => [item.href, ...(item.also ?? [])].some((href) => under(pathname, href));

/** Menu entry and area a route belongs to. */
export function navItemOf(pathname: string) {
  for (const { area, items } of NAV) {
    const item = items.find((i) => isCurrent(pathname, i));
    if (item) return { area, item };
  }
  return null;
}
