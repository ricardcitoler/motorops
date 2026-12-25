// Fictional demo data: two workshops (to demonstrate tenant isolation) with three weeks of activity.
// It does not insert loose rows: it simulates the workshop day by day by calling the same services the API uses, with the clock
// moved to each moment (appointments, work orders, quotes, clock-ins, sessions, parts, purchases, invoices and payments).
// That way everything is related as the application would leave it, and what has not happened yet stays half done.
// Each run deletes and regenerates the data of both demo workshops, with dates relative to today. DO NOT use in production.
import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import type { AuthenticationContext } from '@nestjs/authentication';
import { createPrismaClient, type Role } from '@motorops/db';
import { dateInZone, destinationFor, type InspectionPoint, type InspectionResult, renderSubject, renderTemplate, rolePermissions, workOrderCode, zonedToUtc, type HoldReason, type PaymentMethod } from '@motorops/shared';
import type { AuthUser } from '../src/auth/auth-user.js';
import { CalendarEventsService } from '../src/calendar/calendar-events.service.js';
import { AppointmentsService } from '../src/appointments/appointments.service.js';
import { BookingService } from '../src/appointments/booking.service.js';
import { LiftsService } from '../src/appointments/lifts.service.js';
import { BillingService } from '../src/billing/billing.service.js';
import { DocumentLinesService } from '../src/billing/document-lines.service.js';
import { QuotesService } from '../src/billing/quotes.service.js';
import { CourtesyService } from '../src/courtesy/courtesy.service.js';
import type { PrismaService } from '../src/database/prisma.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { BroadcastsService } from '../src/notifications/broadcasts.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { OffersService } from '../src/catalog/offers.service.js';
import { FleetService } from '../src/fleet/fleet.service.js';
import { HandoversService } from '../src/fleet/handovers.js';
import { ReviewsService } from '../src/fleet/reviews.js';
import { InterventionsService } from '../src/fleet/interventions.service.js';
import { InstallmentsService } from '../src/billing/installments.service.js';
import { DeliveryNotesService } from '../src/purchasing/delivery-notes.service.js';
import { PurchasingService } from '../src/purchasing/purchasing.service.js';
import { SupplierInvoicesService } from '../src/purchasing/supplier-invoices.service.js';
import { TimeOffService } from '../src/time/time-off.service.js';
import { TimeService } from '../src/time/time.service.js';
import { JobTemplatesService } from '../src/job-templates/job-templates.service.js';
import { InspectionsService } from '../src/work-orders/inspections.js';
import { SignaturesService } from '../src/work-orders/signatures.js';
import { WorkOrdersService } from '../src/work-orders/work-orders.service.js';
import { PasswordHasher } from '@nestjs/authentication';

// Simulated clock: `new Date()` and `Date.now()` return the instant of the event being executed.
const RealDate = Date;
const REAL_NOW = RealDate.now();
let simBase = REAL_NOW;
let realBase = REAL_NOW;
const clock = () => simBase + (RealDate.now() - realBase);
class SimDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length) super(...(args as [number]));
    else super(clock());
  }
  static now() {
    return clock();
  }
}
globalThis.Date = SimDate as DateConstructor;
const setClock = (t: number) => {
  simBase = t;
  realBase = RealDate.now();
};

const password = process.env.SEED_PASSWORD ?? 'motorops-demo';
const prisma = createPrismaClient();
const zone = 'Europe/Madrid';
const MIN = 60_000;

// Seeded randomness: every run tells the same story, shifted to today's date.
let seed = 20261218;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
const pick = <T>(items: readonly T[]) => items[Math.floor(rnd() * items.length)];

// Days and times in the workshop's time zone.
const today = dateInZone(new RealDate(REAL_NOW), zone);
const addDays = (day: string, n: number) => new RealDate(RealDate.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (day: string) => new RealDate(`${day}T12:00:00Z`).getUTCDay();
const isWorkday = (day: string) => weekday(day) >= 1 && weekday(day) <= 5;
const at = (day: string, time: string) => RealDate.parse(zonedToUtc(`${day}T${time}`, zone));
const dayOf = (t: number) => dateInZone(new RealDate(t), zone);
const hourOf = (t: number) => new RealDate(t).toLocaleTimeString('es-ES', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const workdaysBefore = (day: string, n: number) => {
  let d = day;
  for (let i = 0; i < n; ) if (isWorkday((d = addDays(d, -1)))) i++;
  return d;
};
const nextWorkday = (day: string) => {
  let d = addDays(day, 1);
  while (!isWorkday(d)) d = addDays(d, 1);
  return d;
};
/** Front desk open from 8:30 to 19:00 on working days: anything outside moves to the next opening. */
const front = (t: number) => {
  const day = dayOf(t);
  const time = hourOf(t);
  if (isWorkday(day) && time >= '08:30' && time < '19:00') return t;
  return at(isWorkday(day) && time < '08:30' ? day : nextWorkday(day), '08:30') + int(0, 20) * MIN;
};

const START = workdaysBefore(today, 15); // three working weeks before today
const T0 = at(addDays(START, -3), '09:00'); // catalogue, customers and opening stock

// Who does each thing: the services read the user from this context, as in a request.
let current: AuthUser | null = null;
const auth = {
  requireUser: () => {
    if (!current) throw new Error('No user in the seed');
    return current;
  },
} as unknown as AuthenticationContext;
const db = { client: prisma } as PrismaService;
const inventory = new InventoryService(db, auth);
const notifications = new NotificationsService(db, auth);
const workOrders = new WorkOrdersService(db, auth, inventory, notifications);
const documentLines = new DocumentLinesService(db, auth);
const billing = new BillingService(db, auth, notifications, documentLines, inventory);
const quotes = new QuotesService(db, auth, notifications, documentLines);
const jobTemplates = new JobTemplatesService(db, auth, quotes, documentLines, inventory);
const inspections = new InspectionsService(db, auth);
const time = new TimeService(db, auth);
const timeOff = new TimeOffService(db, auth);
const deliveryNotes = new DeliveryNotesService(db, auth, inventory);
const purchasing = new PurchasingService(db, auth, inventory, deliveryNotes);
const supplierInvoices = new SupplierInvoicesService(db, auth);
const installments = new InstallmentsService(db, auth, documentLines);
const appointments = new AppointmentsService(db, auth, notifications, new LiftsService(db, auth));
const calendarEvents = new CalendarEventsService(db, auth);
const signatures = new SignaturesService(db, auth, workOrders);
const courtesy = new CourtesyService(db, auth);
const fleet = new FleetService(db, auth);
const machineCatalog = new CatalogService(db, auth);
const offers = new OffersService(db, auth);
const interventions = new InterventionsService(db, auth, inventory);
const handovers = new HandoversService(db, auth);
const reviews = new ReviewsService(db, auth);
const broadcasts = new BroadcastsService(db, auth);

// Event queue ordered by instant: they run up to now; the rest has not happened yet.
type Event = { t: number; n: number; run: () => Promise<unknown> };
const queue: Event[] = [];
let eventSeq = 0;
const schedule = (t: number, actor: AuthUser, run: () => Promise<unknown>) => {
  const event: Event = { t, n: eventSeq++, run: async () => { current = actor; await run(); } };
  let lo = 0;
  let hi = queue.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (queue[mid].t < t || (queue[mid].t === t && queue[mid].n < event.n)) lo = mid + 1;
    else hi = mid;
  }
  queue.splice(lo, 0, event);
};

// Customer signature on the tablet: a different PNG stroke per person.
function signaturePng(name: string) {
  const w = 360;
  const h = 120;
  const rows = Array.from({ length: h }, () => Buffer.alloc(1 + w * 4));
  let s = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  const amp = 18 + (s % 20);
  for (let x = 20; x < w - 20; x++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const y = Math.round(h / 2 + amp * Math.sin(x / (9 + (name.length % 7))) * Math.cos(x / 41) + ((s % 5) - 2) * 0.3);
    for (let dy = -1; dy <= 1; dy++) {
      const row = rows[Math.min(h - 1, Math.max(0, y + dy))];
      row.writeUInt32BE(0x1f2937ff, 1 + x * 4);
    }
  }
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

// ───────────────────────────── Master data ─────────────────────────────

const orgs = {
  norte: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Taller Demo Norte',
    fiscal: { legalName: 'Taller Demo Norte S.L. (ficticio)', taxId: 'B00000001', address: 'Calle Ejemplo 1, 28001 Madrid', email: 'taller@norte.motorops.test' },
  },
  sur: {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'Taller Demo Sur',
    fiscal: { legalName: 'Taller Demo Sur S.L. (ficticio)', taxId: 'B00000010', address: 'Avenida Ejemplo 20, 41001 Sevilla', email: 'taller@sur.motorops.test' },
  },
};
type OrgKey = keyof typeof orgs;

const users: { email: string; name: string; roles: [OrgKey, Role][] }[] = [
  { email: 'admin@norte.motorops.test', name: 'Ana Admin', roles: [['norte', 'ADMIN']] },
  { email: 'recepcion@norte.motorops.test', name: 'Rubén Recepción', roles: [['norte', 'RECEPTION']] },
  { email: 'jefe@norte.motorops.test', name: 'Julia Jefa de taller', roles: [['norte', 'WORKSHOP_MANAGER']] },
  { email: 'mecanico@norte.motorops.test', name: 'Mario Mecánico', roles: [['norte', 'MECHANIC']] },
  { email: 'pedro@norte.motorops.test', name: 'Pedro Ficticio Sanz', roles: [['norte', 'MECHANIC']] },
  { email: 'nerea@norte.motorops.test', name: 'Nerea Ficticia Ortiz', roles: [['norte', 'MECHANIC']] },
  { email: 'administracion@norte.motorops.test', name: 'Alba Administración', roles: [['norte', 'ACCOUNTING']] },
  { email: 'comercial@norte.motorops.test', name: 'Carla Comercial', roles: [['norte', 'SALES']] },
  { email: 'admin@sur.motorops.test', name: 'Sergio Admin', roles: [['sur', 'ADMIN']] },
  { email: 'recepcion@sur.motorops.test', name: 'Sara Recepción', roles: [['sur', 'RECEPTION']] },
  { email: 'laura@sur.motorops.test', name: 'Laura Ficticia Mora', roles: [['sur', 'MECHANIC']] },
  { email: 'oscar@sur.motorops.test', name: 'Óscar Ficticio Vidal', roles: [['sur', 'MECHANIC']] },
  { email: 'gerente@motorops.test', name: 'Gema Gerente (dos talleres)', roles: [['norte', 'ADMIN'], ['sur', 'ADMIN']] },
];

// Employees: code, name, hourly cost, account they clock in with.
const employees: Record<OrgKey, [string, string, string, string][]> = {
  norte: [
    ['E01', 'Mario Mecánico', '18.00', 'mecanico@norte.motorops.test'],
    ['E02', 'Julia Jefa de taller', '24.00', 'jefe@norte.motorops.test'],
    ['E03', 'Pedro Ficticio Sanz', '17.50', 'pedro@norte.motorops.test'],
    ['E04', 'Nerea Ficticia Ortiz', '19.00', 'nerea@norte.motorops.test'],
  ],
  sur: [
    ['E01', 'Laura Ficticia Mora', '19.00', 'laura@sur.motorops.test'],
    ['E02', 'Óscar Ficticio Vidal', '17.00', 'oscar@sur.motorops.test'],
  ],
};

type CustomerSeed = { name: string; taxId?: string; email?: string; phone?: string; billingAddress?: string; contact?: string };
const customers: Record<OrgKey, CustomerSeed[]> = {
  norte: [
    { name: 'Transportes Ficticios Norte S.L.', taxId: 'B00000002', email: 'flota@ficticios-norte.test', phone: '600 000 001', billingAddress: 'Polígono Ejemplo 4, 28500 Arganda', contact: 'Iñaki (jefe de flota)' },
    { name: 'Mensajería Rápida Ficticia S.L.', taxId: 'B00000003', email: 'taller@mensajeria-ficticia.test', phone: '600 000 004', billingAddress: 'Calle Paquete 12, 28045 Madrid', contact: 'Rosa (operaciones)' },
    { name: 'Hostal Ficticio Las Rozas', taxId: 'B00000004', email: 'rebota@hostal-ficticio.test', phone: '600 000 005', billingAddress: 'Calle Posada 3, 28230 Las Rozas', contact: 'Manuel (gerente)' },
    { name: 'Fontanería Ejemplo Hermanos S.C.', taxId: 'J00000005', email: 'admin@fontaneria-ejemplo.test', phone: '600 000 006', contact: 'Luis Ejemplo' },
    { name: 'Ayuntamiento Demo de Villaficticia', taxId: 'P0000001A', email: 'parque.movil@villaficticia.test', phone: '600 000 007', billingAddress: 'Plaza Mayor 1, 28999 Villaficticia', contact: 'Agente Gómez' },
    { name: 'Lucía Ejemplo Pérez', email: 'lucia@ejemplo.test', phone: '600 000 002' },
    { name: 'Marcos Prueba Gil', phone: '600 000 003' },
    { name: 'Andrés Ficticio Romero', email: 'andres@ejemplo.test', phone: '600 000 010' },
    { name: 'Beatriz Demo Navarro', email: 'beatriz@ejemplo.test', phone: '600 000 011' },
    { name: 'Carlos Ejemplo Iglesias', phone: '600 000 012' },
    { name: 'Elena Prueba Castro', email: 'elena@ejemplo.test', phone: '600 000 013' },
    { name: 'Fernando Ficticio Molina', taxId: '00000014T', email: 'fernando@ejemplo.test', phone: '600 000 014' },
    { name: 'Irene Demo Serrano', phone: '600 000 015' },
    { name: 'Jorge Ejemplo Blanco', email: 'jorge@ejemplo.test', phone: '600 000 016' },
    { name: 'Marta Prueba Delgado', email: 'marta@ejemplo.test', phone: '600 000 017' },
    { name: 'Nuria Ficticia Ramos', phone: '600 000 018' },
    { name: 'Diego Demo Herrera', email: 'diego@ejemplo.test', phone: '600 000 019' },
    { name: 'Pablo Ejemplo Ortega', email: 'pablo@ejemplo.test', phone: '600 000 020' },
    { name: 'Raquel Ficticia Domínguez', email: 'raquel@ejemplo.test', phone: '600 000 021' },
    { name: 'Tomás Prueba Vázquez', phone: '600 000 022' },
    { name: 'Verónica Demo Rubio', email: 'veronica@ejemplo.test', phone: '600 000 023' },
  ],
  sur: [
    { name: 'Autoescuela Demo Sur', taxId: 'B00000020', email: 'info@autoescuela-sur.test', phone: '600 000 101', contact: 'Paco (profesor)' },
    { name: 'Taxi Ficticio Triana', taxId: '00000021X', email: 'taxi@ejemplo.test', phone: '600 000 102' },
    { name: 'Carmen Ficticia Ruiz', email: 'carmen@ejemplo.test', phone: '600 000 103' },
    { name: 'Antonio Prueba Guerrero', phone: '600 000 104' },
    { name: 'Rocío Demo Campos', email: 'rocio@ejemplo.test', phone: '600 000 105' },
  ],
};

// Fictional vehicles (made-up plates): customer, plate, make, model, year, km.
const customerMachines: Record<OrgKey, [string, string, string, string, number, number][]> = {
  norte: [
    ['Transportes Ficticios Norte S.L.', 'Toyota', '8FBE15', 'E508-20417', 2018, 6120],
    ['Transportes Ficticios Norte S.L.', 'Linde', 'T20', 'W41152K00318', 2020, 2840],
    ['Ayuntamiento Demo de Villaficticia', 'Jungheinrich', 'EFG 216', 'FN612934', 2016, 8305],
  ],
  sur: [],
};
const vehicles: Record<OrgKey, [string, string, string, string, number, number][]> = {
  norte: [
    ['Transportes Ficticios Norte S.L.', '1111KLM', 'Renault', 'Kangoo', 2019, 154000],
    ['Transportes Ficticios Norte S.L.', '2222KLN', 'Citroën', 'Berlingo', 2021, 88000],
    ['Transportes Ficticios Norte S.L.', '7310LBC', 'Ford', 'Transit Custom', 2020, 132000],
    ['Mensajería Rápida Ficticia S.L.', '6021KPR', 'Peugeot', 'Partner', 2018, 187000],
    ['Mensajería Rápida Ficticia S.L.', '6022KPS', 'Peugeot', 'Partner', 2018, 179500],
    ['Mensajería Rápida Ficticia S.L.', '8840LTV', 'Renault', 'Trafic', 2022, 64000],
    ['Hostal Ficticio Las Rozas', '6152KHT', 'Volkswagen', 'Caddy', 2017, 160000],
    ['Fontanería Ejemplo Hermanos S.C.', '4023LDR', 'Citroën', 'Jumpy', 2019, 121000],
    ['Fontanería Ejemplo Hermanos S.C.', '4024LDS', 'Fiat', 'Doblò', 2016, 168000],
    ['Ayuntamiento Demo de Villaficticia', '1500MCP', 'Dacia', 'Duster', 2022, 38000],
    ['Ayuntamiento Demo de Villaficticia', '1501MCR', 'Ford', 'Ranger', 2021, 61000],
    ['Lucía Ejemplo Pérez', '3333LMP', 'Seat', 'Ibiza', 2017, 102500],
    ['Marcos Prueba Gil', '4444MNR', 'Toyota', 'Corolla', 2022, 31000],
    ['Andrés Ficticio Romero', '9182JKL', 'Volkswagen', 'Golf', 2016, 141000],
    ['Beatriz Demo Navarro', '5530MBD', 'Hyundai', 'Tucson', 2023, 22000],
    ['Carlos Ejemplo Iglesias', '2047HFG', 'Opel', 'Astra', 2012, 198000],
    ['Elena Prueba Castro', '7765LRS', 'Peugeot', '208', 2020, 56000],
    ['Fernando Ficticio Molina', '3391KCD', 'BMW', 'Serie 3', 2018, 118000],
    ['Fernando Ficticio Molina', '0912MFH', 'Mini', 'Cooper', 2022, 19000],
    ['Irene Demo Serrano', '6604JTV', 'Renault', 'Clio', 2015, 133000],
    ['Jorge Ejemplo Blanco', '1189LGH', 'Skoda', 'Octavia', 2019, 97000],
    ['Marta Prueba Delgado', '4478MPB', 'Kia', 'Sportage', 2021, 45000],
    ['Nuria Ficticia Ramos', '8203HWZ', 'Ford', 'Focus', 2013, 176000],
    ['Diego Demo Herrera', '5917KZN', 'Dacia', 'Sandero', 2018, 89000],
    ['Pablo Ejemplo Ortega', '2290LJD', 'Mazda', 'CX-5', 2020, 72000],
    ['Raquel Ficticia Domínguez', '7041MDS', 'Toyota', 'Yaris', 2023, 15000],
    ['Tomás Prueba Vázquez', '3856JNB', 'Citroën', 'C4', 2016, 128000],
    ['Verónica Demo Rubio', '9370LXK', 'Seat', 'León', 2021, 51000],
  ],
  sur: [
    ['Autoescuela Demo Sur', '5555NPS', 'Volkswagen', 'Polo', 2020, 120000],
    ['Autoescuela Demo Sur', '5556NPT', 'Seat', 'Arona', 2022, 58000],
    ['Taxi Ficticio Triana', '8011MHN', 'Toyota', 'Corolla Hybrid', 2021, 210000],
    ['Carmen Ficticia Ruiz', '6666PRT', 'Kia', 'Ceed', 2018, 97000],
    ['Antonio Prueba Guerrero', '7120LKM', 'Renault', 'Megane', 2017, 116000],
    ['Rocío Demo Campos', '2318KRT', 'Fiat', '500', 2019, 43000],
  ],
};

const suppliers = {
  dist: { name: 'Distribuciones Motor Ficticias S.A.', contactName: 'Javier', phone: '910000002', email: 'pedidos@distribuciones.example', leadTimeDays: 2, paymentTermsDays: 7 },
  oils: { name: 'Lubricantes Demo (ficticio)', email: 'ventas@lubricantes.example', leadTimeDays: 5, paymentTermsDays: 60 },
  tyres: { name: 'Neumáticos Ejemplo S.L. (ficticio)', contactName: 'Marisa', phone: '910000003', email: 'comercial@neumaticos.example', leadTimeDays: 1, paymentTermsDays: 30 },
  urgent: { name: 'Recambios Ejemplo S.L. (ficticio)', contactName: 'Laura', phone: '910000001', email: 'pedidos@recambios.example', leadTimeDays: 2, paymentTermsDays: 0 },
};
type SupplierKey = keyof typeof suppliers;

// sku, name, category, unit, retail price, minimum, opening stock, cost, supplier
const catalog: [string, string, string, string, string, string, string, string, SupplierKey, string, string][] = [
  ['ACE-5W30', 'Aceite motor 5W30 sintético', 'Lubricantes', 'l', '12.50', '20', '90', '6.20', 'oils', 'Castrol', 'EDGE 5W30 LL'],
  ['ACE-10W40', 'Aceite motor 10W40', 'Lubricantes', 'l', '9.90', '10', '35', '4.60', 'oils', 'Repsol', 'Elite Injection 10W40'],
  ['LIQ-FRE-01', 'Líquido de frenos DOT4', 'Lubricantes', 'l', '11.00', '3', '10', '4.20', 'oils', 'Bosch', 'DOT4 HP'],
  ['ANT-01', 'Anticongelante orgánico', 'Lubricantes', 'l', '6.50', '5', '20', '2.40', 'oils', 'Krafft', 'Coolant OAT G12'],
  ['FIL-ACE-01', 'Filtro de aceite', 'Filtros', 'ud', '14.90', '5', '18', '5.80', 'dist', 'Mann-Filter', 'W 712/95'],
  ['FIL-AIR-01', 'Filtro de aire', 'Filtros', 'ud', '18.50', '4', '10', '7.10', 'dist', 'Mann-Filter', 'C 2295/1'],
  ['FIL-HAB-01', 'Filtro de habitáculo', 'Filtros', 'ud', '22.00', '4', '9', '9.50', 'dist', 'Mann-Filter', 'CU 2545'],
  ['FIL-GAS-01', 'Filtro de gasoil', 'Filtros', 'ud', '26.00', '3', '6', '11.20', 'dist', 'Bosch', 'F 026 402 062'],
  ['PAS-FRE-01', 'Pastillas de freno delanteras (juego)', 'Frenos', 'ud', '48.00', '3', '14', '21.00', 'dist', 'Brembo', 'P 85 020'],
  ['PAS-FRE-02', 'Pastillas de freno traseras (juego)', 'Frenos', 'ud', '42.00', '2', '6', '18.50', 'dist', 'Brembo', 'P 85 073'],
  ['DIS-FRE-01', 'Discos de freno delanteros (par)', 'Frenos', 'ud', '96.00', '2', '5', '44.00', 'dist', 'ATE', '24.0122-0222.1'],
  ['BAT-70', 'Batería 70 Ah', 'Electricidad', 'ud', '115.00', '2', '5', '62.00', 'dist', 'Varta', 'Blue Dynamic E12'],
  ['LAM-H7', 'Lámpara H7', 'Electricidad', 'ud', '9.50', '6', '20', '2.80', 'dist', 'Osram', 'Night Breaker H7'],
  ['ESC-01', 'Escobillas limpiaparabrisas (juego)', 'Accesorios', 'ud', '24.00', '4', '10', '8.90', 'dist', 'Valeo', 'Silencio VM 268'],
  ['AMO-01', 'Amortiguador trasero', 'Suspensión', 'ud', '79.00', '4', '8', '36.00', 'dist', 'Monroe', 'G7395'],
  ['KIT-DIS-01', 'Kit de distribución con bomba de agua', 'Motor', 'ud', '289.00', '1', '2', '152.00', 'dist', 'Gates', 'KP25578XS'],
  ['GAS-R134', 'Gas refrigerante R134a', 'Climatización', 'kg', '65.00', '2', '4', '28.00', 'dist', 'Chemours', 'Freon 134a'],
  ['NEU-205', 'Neumático 205/55 R16', 'Neumáticos', 'ud', '89.00', '8', '24', '52.00', 'tyres', 'Michelin', 'Primacy 4 205/55 R16'],
  ['NEU-195', 'Neumático 195/65 R15', 'Neumáticos', 'ud', '74.00', '8', '16', '43.00', 'tyres', 'Continental', 'EcoContact 6 195/65 R15'],
  ['KIT-EMB-01', 'Kit de embrague', 'Motor', 'ud', '245.00', '1', '2', '131.00', 'urgent', 'Sachs', '3000 990 085'],
  ['SON-LAM-01', 'Sonda lambda', 'Electricidad', 'ud', '89.00', '1', '0', '52.00', 'urgent', 'NGK', 'OZA659-EE94'],
  // Only for the workshop's machinery: vehicle jobs do not use it, so they do not take its stock.
  ['HID-46', 'Aceite hidráulico ISO 46', 'Lubricantes', 'l', '7.80', '10', '60', '3.40', 'oils', 'Repsol', 'Telex HVLP 46'],
];

/** Parts of the starter job templates (`JobTemplatesService.loadBase`). */
const jobTemplateParts: Record<string, [string, string][]> = {
  'Cambio de aceite y filtro': [['ACE-5W30', '4.5'], ['FIL-ACE-01', '1']],
  'Frenos delanteros': [['PAS-FRE-01', '1'], ['DIS-FRE-01', '1']],
  'Revisión de mantenimiento': [['ACE-5W30', '4.5'], ['FIL-ACE-01', '1'], ['FIL-AIR-01', '1'], ['FIL-HAB-01', '1']],
};

/** What is not green on each inspection sheet; they take turns. */
const inspectionFindings: [InspectionPoint, InspectionResult, string][][] = [
  [['tyresFront', 'SOON', 'Quedan 3 mm de dibujo: aguantan unos meses.'], ['brakesFront', 'URGENT', 'Pastillas a 2 mm y discos con escalón.'], ['wipers', 'SOON', 'Dejan marcas al barrer.']],
  [['battery', 'SOON', 'Prueba de carga al 62 %.'], ['lights', 'URGENT', 'Luz de cruce izquierda fundida.']],
  [['leaks', 'SOON', 'Rezuma aceite por la tapa de balancines.'], ['suspension', 'SOON', 'Amortiguadores traseros con poco efecto.']],
];

type TaskSeed = { description: string; minutes: number; parts?: [string, string][]; hold?: boolean };
type Template = { complaint: string; diag?: number; diagnosis: string; tasks: TaskSeed[]; weight: number };
const templates: Template[] = [
  { weight: 5, complaint: 'Revisión de mantenimiento', diagnosis: 'Mantenimiento según plan del fabricante.', tasks: [
    { description: 'Cambio de aceite y filtro', minutes: 45, parts: [['ACE-5W30', '4.5'], ['FIL-ACE-01', '1']] },
    { description: 'Cambiar filtro de aire', minutes: 15, parts: [['FIL-AIR-01', '1']] },
    { description: 'Cambiar filtro de habitáculo', minutes: 15, parts: [['FIL-HAB-01', '1']] },
  ] },
  { weight: 3, complaint: 'Mantenimiento diésel', diagnosis: 'Mantenimiento diésel con filtro de combustible.', tasks: [
    { description: 'Cambio de aceite y filtro', minutes: 45, parts: [['ACE-10W40', '5'], ['FIL-ACE-01', '1']] },
    { description: 'Cambiar filtro de gasoil', minutes: 30, parts: [['FIL-GAS-01', '1']] },
  ] },
  { weight: 4, complaint: 'Ruido al frenar', diag: 30, diagnosis: 'Pastillas delanteras al límite y discos con escalón. Líquido de frenos con humedad.', tasks: [
    { description: 'Cambiar pastillas delanteras', minutes: 60, parts: [['PAS-FRE-01', '1']] },
    { description: 'Sustituir discos delanteros', minutes: 60, parts: [['DIS-FRE-01', '1']] },
    { description: 'Cambiar líquido de frenos y purgar', minutes: 30, parts: [['LIQ-FRE-01', '1']] },
  ] },
  { weight: 3, complaint: 'Cambio de neumáticos', diagnosis: 'Neumáticos delanteros y traseros por debajo de 2 mm.', tasks: [
    { description: 'Montar y equilibrar 4 neumáticos', minutes: 60, parts: [['NEU-205', '4']] },
    { description: 'Alineación de dirección', minutes: 30 },
  ] },
  { weight: 3, complaint: 'No arranca por las mañanas', diag: 20, diagnosis: 'Batería sulfatada (prueba de carga al 41 %). Alternador correcto.', tasks: [
    { description: 'Sustituir batería', minutes: 20, parts: [['BAT-70', '1']] },
    { description: 'Comprobar alternador y circuito de carga', minutes: 20 },
  ] },
  { weight: 1, complaint: 'Cambio de distribución por kilometraje', diagnosis: 'Distribución a sustituir por kilometraje, con bomba de agua.', tasks: [
    { description: 'Cambiar kit de distribución y bomba de agua', minutes: 240, parts: [['KIT-DIS-01', '1'], ['ANT-01', '5']] },
  ] },
  { weight: 2, complaint: 'Golpeteo en la suspensión trasera', diag: 30, diagnosis: 'Amortiguadores traseros sin efecto y con pérdida de aceite.', tasks: [
    { description: 'Cambiar amortiguadores traseros', minutes: 120, parts: [['AMO-01', '2']] },
  ] },
  { weight: 3, complaint: 'Revisión pre-ITV', diagnosis: 'Revisión previa a la ITV: escobillas y lámparas de cruce.', tasks: [
    { description: 'Revisión pre-ITV', minutes: 45 },
    { description: 'Cambiar escobillas', minutes: 10, parts: [['ESC-01', '1']] },
    { description: 'Cambiar lámparas de cruce', minutes: 15, parts: [['LAM-H7', '2']] },
  ] },
  { weight: 2, complaint: 'El aire acondicionado no enfría', diag: 30, diagnosis: 'Circuito sin fugas y con poca carga de gas.', tasks: [
    { description: 'Carga de aire acondicionado', minutes: 40, parts: [['GAS-R134', '0.6']] },
  ] },
  { weight: 1, complaint: 'Patina el embrague', diag: 20, diagnosis: 'Disco de embrague gastado; volante en buen estado.', tasks: [
    { description: 'Sustituir kit de embrague', minutes: 300, parts: [['KIT-EMB-01', '1']] },
  ] },
];
const pickTemplate = () => {
  let r = rnd() * templates.reduce((s, t) => s + t.weight, 0);
  for (const t of templates) if ((r -= t.weight) < 0) return t;
  return templates[0];
};

// Courtesy cars of each workshop: plate, make, model, year, fuel, km and status.
const courtesyFleet: Record<OrgKey, [string, string, string, number, 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC', number, 'ACTIVE' | 'MAINTENANCE'][]> = {
  norte: [
    ['5501MTS', 'Fiat', 'Panda', 2021, 'PETROL', 38_200, 'ACTIVE'],
    ['5502MTS', 'Toyota', 'Yaris Hybrid', 2022, 'HYBRID', 24_900, 'ACTIVE'],
    ['5503MTS', 'Dacia', 'Sandero', 2020, 'PETROL', 61_400, 'ACTIVE'],
    ['5504MTS', 'Renault', 'Clio', 2019, 'DIESEL', 88_700, 'MAINTENANCE'],
  ],
  sur: [
    ['7701MTS', 'Kia', 'Picanto', 2021, 'PETROL', 29_300, 'ACTIVE'],
    ['7702MTS', 'Seat', 'Ibiza', 2020, 'DIESEL', 54_100, 'ACTIVE'],
  ],
};

// ───────────────────────────── Reset ─────────────────────────────

const orgIds = Object.values(orgs).map((o) => o.id);
const businessTables = [
  'StaffNotice', 'StaffNoticeMute', 'ClockRequest', 'Absence', 'Holiday', 'CourtesyLoan', 'CourtesyVehicle', 'MessageDelivery', 'Broadcast', 'CustomerRuleOverride', 'CustomerChannelConsent', 'NotificationRule', 'MessageTemplate', 'Payment', 'BillingRecord', 'DocumentLine', 'Invoice', 'Attachment', 'FleetHandover', 'MachineReview', 'FleetContract', 'MachineOffer', 'Quote', 'WorkOrderSignature',
  // Supplier invoices point to the delivery notes.
  'SupplierPayment', 'SupplierInvoiceLine', 'SupplierInvoice',
  // Interventions point to parts and employees, and their photos and signatures point to them.
  'MachineInterventionSignature', 'MachineInterventionPart', 'MachineInterventionTechnician', 'MachineIntervention', 'Machine',
  'DeliveryNote', 'Reservation', 'PurchaseOrderLine', 'PurchaseOrder', 'StockBalance', 'JobTemplate', 'Product', 'Supplier',
  'WorkSession', 'AttendanceBreak', 'Attendance', 'Shift', 'AuditEvent', 'Assignment', 'WorkTask',
  'Inspection', 'WorkOrderTransition', 'WorkOrder', 'Appointment', 'Lift', 'Vehicle', 'Customer', 'InvoiceSeries', 'Employee',
];
// Issued invoices and VeriFactu records are immutable: they can only be deleted with motorops.allow_purge.
await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`;
  // Stock movements first: they point to invoices, interventions, delivery notes and parts (and returns, to their consumption).
  await tx.$executeRaw`DELETE FROM "StockMovement" WHERE "organizationId" = ANY(${orgIds}::uuid[]) AND "referenceId" IS NOT NULL`;
  await tx.$executeRaw`DELETE FROM "StockMovement" WHERE "organizationId" = ANY(${orgIds}::uuid[])`;
  for (const table of businessTables) {
    // Credit notes point to the original invoice: they go first.
    if (table === 'Invoice') await tx.$executeRaw`DELETE FROM "Invoice" WHERE "organizationId" = ANY(${orgIds}::uuid[]) AND "rectifiesId" IS NOT NULL`;
    await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "organizationId" = ANY($1::uuid[])`, orgIds);
  }
}, { timeout: 60_000 });

setClock(T0);
const passwordHash = await new PasswordHasher().hash(password);
for (const org of Object.values(orgs)) {
  await prisma.organization.upsert({
    where: { id: org.id },
    update: { name: org.name, ...org.fiscal, workOrderSeq: 0, purchaseOrderSeq: 0, deliveryNoteSeq: 0, fleetContractSeq: 0, machineOfferSeq: 0, notificationDefaultsAt: null },
    create: { id: org.id, name: org.name, ...org.fiscal },
  });
  // Default notification templates and rules, as any workshop would have them.
  await prisma.$transaction((tx) => notifications.ensureDefaults(tx, org.id));
}
const actors: Record<string, AuthUser> = {};
for (const u of users) {
  const user = await prisma.user.upsert({
    where: { email: u.email },
    update: { name: u.name, passwordHash, active: true },
    create: { email: u.email, name: u.name, passwordHash },
  });
  for (const [org, role] of u.roles) {
    const organizationId = orgs[org].id;
    await prisma.membership.upsert({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      update: { role, customRoleId: null, active: true },
      create: { organizationId, userId: user.id, role },
    });
    actors[`${org}:${u.email.split('@')[0]}`] = { id: user.id, email: u.email, name: u.name, organizationId, role, roleName: null, permissions: rolePermissions(role) };
  }
}

// ───────────────────────────── Simulation of a workshop ─────────────────────────────

type Mech = { actor: AuthUser; employeeId: string; off: Set<string>; cursor: number };
type Vehicle = { id: string; plate: string; customer: CustomerSeed; odometer: number };

let failedEmails = 0;
let jobsTotal = 0;

/** Catalogue: the missing starter sheets. Not deleted when regenerating the demo: its sheets and notes are written by hand. */
async function seedCatalog(manager: AuthUser) {
  current = manager;
  await machineCatalog.loadBase();
  const { organizationId } = manager;
  if (await prisma.catalogNote.count({ where: { organizationId } })) return;
  const note = async (brand: string, model: string, kind: 'RECOMMEND' | 'AVOID', wholeSeries: boolean, text: string) => {
    const m = await prisma.catalogModel.findFirst({ where: { organizationId, brand, model } });
    if (m) await machineCatalog.addNote(m.id, { kind, wholeSeries, text });
  };
  await note('Heli', 'CPD20 G2 litio', 'RECOMMEND', true, '(Ejemplo) Clientes que trabajan a dos turnos y no tienen sala de baterías: se carga en los descansos.');
  await note('Jungheinrich', 'ETV 216', 'RECOMMEND', false, '(Ejemplo) Almacén con estanterías de más de 6 metros y pasillo estrecho.');
  await note('Heli', 'CPCD25 H3', 'AVOID', true, '(Ejemplo) Naves cerradas o de alimentación, por los humos.');
}

/**
 * Machinery fleet: machines registered at the start and contracts throughout the simulation, so that today there are
 * active rentals (one overdue), a full-service lease and a finance lease in progress, a closed sale, a rental already returned,
 * a draft for next week and a machine under maintenance.
 */
async function seedFleet(manager: AuthUser, reception: AuthUser, accounting: AuthUser, customerIds: string[]): Promise<Record<string, string>> {
  current = manager;
  const machines: Record<string, string> = {};
  const list: [string, string, string, string, string, number | null, number | null, string | null, string | null][] = [
    // code, category, make, model, power, capacityKg, hourMeter, dailyRate, monthlyRate
    ['CE-001', 'FORKLIFT', 'Linde', 'E20 PH', 'ELECTRIC', 2000, 3120, '65', '990'],
    ['CE-002', 'FORKLIFT', 'Toyota', 'Traigo 48', 'ELECTRIC', 1600, 5210, '55', '850'],
    ['CD-001', 'FORKLIFT', 'Still', 'RC 40-30', 'DIESEL', 3000, 7480, '80', '1250'],
    ['CG-001', 'FORKLIFT', 'Hyster', 'H2.5XT', 'LPG', 2500, 2950, '70', '1050'],
    ['TP-001', 'PALLET_TRUCK', 'Jungheinrich', 'EJE 116', 'ELECTRIC', 1600, 860, '25', '320'],
    ['TP-002', 'PALLET_TRUCK', 'BT', 'LHM 230', 'MANUAL', 2300, null, '8', '90'],
    ['AP-001', 'STACKER', 'Linde', 'L12', 'ELECTRIC', 1200, 1540, '40', '560'],
    ['VE-001', 'ELECTRIC_VEHICLE', 'Goupil', 'G4', 'ELECTRIC', 1000, 410, '60', '780'],
    ['PZ-001', 'ATTACHMENT', 'Cascade', 'Pinza de balas 45F', 'MANUAL', 1800, null, '20', '250'],
  ];
  for (const [code, category, make, model, powerSource, capacityKg, hourMeter, dailyRate, monthlyRate] of list) {
    const m = await fleet.createMachine({
      code, category: category as never, make, model, powerSource: powerSource as never, capacityKg, hourMeter, dailyRate, monthlyRate,
      // No rnd(): it does not alter the random sequence the rest of the seed and the e2e tests depend on.
      year: 2018 + (code.charCodeAt(3) % 6), acquisitionDate: addDays(START, -400 - code.charCodeAt(3) * 9), acquisitionCost: String((6 + (code.charCodeAt(0) + code.charCodeAt(3)) % 22) * 1000),
    });
    machines[code] = m.id;
  }
  await fleet.updateMachine(machines['CG-001'], { status: 'MAINTENANCE', notes: 'Revisión de la instalación de GLP pendiente.' });

  const customer = (i: number) => customerIds[i % customerIds.length];
  const contract = (t: number, input: Parameters<FleetService['createContract']>[0], then: (id: string) => Promise<unknown>[] | void = () => undefined) =>
    schedule(t, reception, async () => {
      const c = await fleet.createContract(input);
      for (const p of then(c.id) ?? []) await p;
    });
  const later = (t: number, run: () => Promise<unknown>) => schedule(t, reception, run);
  // The office invoices the first instalment; the following ones stay pending for the demo.
  const billFirst = (t: number, contractId: string) =>
    schedule(t, accounting, async () => {
      const [first] = await installments.due(contractId);
      if (first) await billing.issue((await installments.bill(first)).id, { sendEmail: false });
    });

  // Three-year full-service lease of the electric pallet truck, with maintenance, from before the simulation.
  contract(at(START, '09:30'), { machineId: machines['TP-001'], customerId: customer(0), type: 'RENTING', startDate: addDays(START, -120), endDate: addDays(START, 975), amount: '295', includesMaintenance: true, financeCompany: 'Financiera Ejemplo' }, (id) => [fleet.activate(id)]);
  // Finance lease of the electric vehicle with a purchase option.
  contract(at(START, '10:00'), { machineId: machines['VE-001'], customerId: customer(1), type: 'LEASING', startDate: addDays(START, -30), endDate: addDays(START, 1430), amount: '640', residualValue: '3500', financeCompany: 'Leasing Ejemplo' }, (id) => [fleet.activate(id)]);
  // Ongoing monthly rental of the electric forklift.
  contract(at(START, '11:00'), { machineId: machines['CE-001'], customerId: customer(2), type: 'RENTAL', startDate: START, endDate: addDays(today, 12), amount: '990', billingPeriod: 'MONTH', deposit: '500' }, (id) => {
    billFirst(at(START, '12:00'), id);
    return [fleet.activate(id)];
  });
  // Daily rental already returned, and a draft for next week with the same forklift.
  const ce2Start = addDays(START, 2);
  const ce2End = addDays(START, 8);
  contract(at(ce2Start, '08:45'), { machineId: machines['CE-002'], customerId: customer(3), type: 'RENTAL', startDate: ce2Start, endDate: ce2End, amount: '55', deposit: '200' }, (id) => {
    later(at(ce2Start, '09:00'), () => fleet.activate(id));
    const ok = (['forks', 'mast', 'hydraulics', 'tyres', 'brakes', 'lights', 'horn', 'seat', 'battery', 'charger', 'keys', 'documents'] as const).map((point) => ({ point, result: 'OK' as const }));
    later(at(ce2Start, '08:55'), () => handovers.save(id, 'DELIVERY', { hourMeter: 5210, checks: [...ok, { point: 'bodywork', result: 'DAMAGED', note: 'Rozadura antigua en el contrapeso (dato ficticio)' }] }));
    later(at(ce2End, '17:45'), () => handovers.save(id, 'RETURN', { hourMeter: 5262, checks: [...ok.filter((c) => c.point !== 'lights'), { point: 'bodywork', result: 'DAMAGED', note: 'Rozadura antigua en el contrapeso (dato ficticio)' }, { point: 'lights', result: 'DAMAGED', note: 'Faro delantero derecho roto (dato ficticio)' }] }));
    later(at(ce2End, '18:00'), () => fleet.close(id, { endDate: ce2End, hourMeterEnd: 5262 }));
  });
  contract(at(addDays(today, -1), '12:00'), { machineId: machines['CE-002'], customerId: customer(4), type: 'RENTAL', startDate: addDays(today, 5), endDate: addDays(today, 9), amount: '55', notes: 'Inventario anual del almacén.' });
  // Weekly rental of the diesel one that should already have been returned (shown as overdue).
  const cdStart = addDays(START, 5);
  contract(at(cdStart, '08:30'), { machineId: machines['CD-001'], customerId: customer(5), type: 'RENTAL', startDate: cdStart, endDate: addDays(today, -2), amount: '420', billingPeriod: 'WEEK', deposit: '600' }, (id) => {
    later(at(cdStart, '08:40'), () => fleet.activate(id));
    billFirst(at(cdStart, '09:10'), id);
  });
  // Sale of the stacker, delivered.
  const saleDay = addDays(START, 6);
  contract(at(saleDay, '16:00'), { machineId: machines['AP-001'], customerId: customer(6), type: 'SALE', startDate: saleDay, amount: '7800', notes: 'Entregado con cargador y revisión hecha.' }, (id) => {
    later(at(saleDay, '16:10'), () => fleet.activate(id));
    billFirst(at(saleDay, '16:40'), id);
    later(at(addDays(saleDay, 2), '10:00'), () => fleet.close(id, {}));
  });
  // The clamp goes with the diesel one and was cancelled halfway.
  contract(at(cdStart, '08:35'), { machineId: machines['PZ-001'], customerId: customer(5), type: 'RENTAL', startDate: cdStart, endDate: addDays(cdStart, 4), amount: '20' }, (id) => {
    later(at(cdStart, '08:50'), () => fleet.cancel(id, { reason: 'No encaja en el tablero de su carretilla.' }));
  });
  return machines;
}

/**
 * Machine repairs and maintenance: two already closed (one at the customer's site and another on the road), one in
 * progress in the workshop, an overdue maintenance flagged in the list, and the next one already planned in the calendar.
 */
async function seedMachineService(
  manager: AuthUser,
  machines: Record<string, string>,
  mechs: Record<string, Mech>,
  products: Record<string, { id: string }>,
) {
  const open = (
    t: number,
    input: Parameters<InterventionsService['create']>[0],
    then: (id: string) => { at: number; run: (id: string) => Promise<unknown> }[] = () => [],
  ) =>
    schedule(t, manager, async () => {
      const i = await interventions.create(input);
      for (const step of then(i.id)) schedule(step.at, manager, () => step.run(i.id));
    });

  // Breakdown of the rented forklift, attended at the customer's premises.
  const breakdown = addDays(today, -12);
  open(
    at(breakdown, '09:10'),
    {
      machineId: machines['CE-001'],
      kind: 'REPAIR',
      place: 'CUSTOMER_SITE',
      placeDetail: 'Nave del cliente, muelle 3 (dato ficticio)',
      fault: 'No levanta el mástil por encima de dos metros y pierde aceite por el latiguillo.',
      reportedByName: 'Carretillero del cliente',
      technicianIds: [mechs.E02.employeeId],
      hourMeter: 3098,
      minutes: 150,
    },
    (id) => [
      { at: at(breakdown, '09:20'), run: (i: string) => interventions.start(i) },
      { at: at(breakdown, '11:30'), run: (i: string) => interventions.addPart(i, { productId: products['HID-46'].id, quantity: '4' }) },
      {
        at: at(breakdown, '12:00'),
        run: (i: string) =>
          interventions.complete(i, {
            completedOn: breakdown,
            work: 'Cambiado el latiguillo del cilindro de elevación y repuesto el aceite hidráulico.',
            hourMeter: 3098,
            idempotencyKey: randomUUID(),
          }),
      },
    ],
  );

  // Roadside breakdown of the leased pallet truck, with two employees.
  const roadside = addDays(today, -9);
  open(
    at(roadside, '15:40'),
    {
      machineId: machines['TP-002'],
      kind: 'REPAIR',
      place: 'ROADSIDE',
      placeDetail: 'Polígono Ejemplo, km 3 (dato ficticio)',
      fault: 'La rueda de carga se ha partido durante el traslado.',
      reportedById: mechs.E03.employeeId,
      technicianIds: [mechs.E03.employeeId, mechs.E04.employeeId],
      minutes: 60,
      externalCost: '45.00',
    },
    (id) => [
      { at: at(roadside, '15:45'), run: (i: string) => interventions.start(i) },
      { at: at(roadside, '17:10'), run: (i: string) => interventions.complete(i, { completedOn: roadside, work: 'Sustituido el juego de ruedas de carga.', idempotencyKey: randomUUID() }) },
    ],
  );

  // Maintenance from two months ago, with the next one already planned a few days from now (shown in the calendar).
  const serviced = addDays(START, -40);
  open(
    at(serviced, '08:30'),
    {
      machineId: machines['CE-002'],
      kind: 'MAINTENANCE',
      place: 'WORKSHOP',
      fault: 'Mantenimiento de las 5.000 horas.',
      reportedById: mechs.E02.employeeId,
      technicianIds: [mechs.E02.employeeId],
      hourMeter: 5180,
      minutes: 120,
    },
    (id) => [
      { at: at(serviced, '08:35'), run: (i: string) => interventions.start(i) },
      { at: at(serviced, '09:00'), run: (i: string) => interventions.addPart(i, { productId: products['HID-46'].id, quantity: '2' }) },
      {
        at: at(serviced, '10:30'),
        run: (i: string) =>
          interventions.complete(i, {
            completedOn: serviced,
            work: 'Cambiados filtros y aceite hidráulico, engrase y revisión de frenos.',
            hourMeter: 5190,
            nextDueOn: addDays(today, 3),
            nextDueHours: 5700,
            idempotencyKey: randomUUID(),
          }),
      },
    ],
  );

  // The gas one has been in the workshop for days: maintenance in progress (which is why the machine is under maintenance).
  open(at(addDays(today, -2), '09:00'), {
    machineId: machines['CG-001'],
    kind: 'MAINTENANCE',
    place: 'WORKSHOP',
    fault: 'Revisión de la instalación de GLP y cambio de bujías.',
    reportedById: mechs.E03.employeeId,
    technicianIds: [mechs.E03.employeeId],
    hourMeter: 2950,
  }, () => [{ at: at(addDays(today, -2), '09:15'), run: (i: string) => interventions.start(i) }]);

  // Periodic review of the rented electric one, with a minor defect; the next is due in ten days.
  schedule(at(addDays(today, -15), '10:00'), manager, async () => {
    const { id } = await reviews.create({ machineId: machines['CE-001'] });
    const lift = ['forkWear', 'forkCracks', 'chains', 'wheels', 'serviceBrake', 'parkingBrake', 'restraint', 'steering', 'battery', 'wiring', 'emergencyStop', 'liftDrift', 'tiltDrift', 'hoses', 'frame', 'overheadGuard', 'capacityPlate'] as const;
    await reviews.save(id, { checks: [...lift.map((point) => ({ point, result: 'OK' as const })), { point: 'seat', result: 'DEFECT', note: 'Tapizado rajado (dato ficticio)' }] });
    await reviews.close(id, { verdict: 'FIT', nextDueOn: addDays(today, 10) });
  });

  // Maintenance of the diesel one that should have been done last week: flagged as overdue.
  open(at(addDays(today, -20), '12:00'), {
    machineId: machines['CD-001'],
    kind: 'MAINTENANCE',
    place: 'WORKSHOP',
    fault: 'Mantenimiento de las 7.500 horas.',
    plannedFor: addDays(today, -6),
    dueHours: 7500,
  });
}

/** MOT and next service spread over the coming year, without consuming rnd() numbers: some are already due a reminder. */
const dueDates = (i: number) => ({
  itvDueDate: new RealDate(`${addDays(today, 6 + ((i * 47) % 340))}T00:00:00Z`),
  nextServiceDate: i % 3 === 2 ? null : new RealDate(`${addDays(today, 4 + ((i * 29) % 170))}T00:00:00Z`),
});

/** Machine offers at every stage: one accepted, one with a call due today, one rejected and a draft. */
async function seedOffers(seller: AuthUser, customerIds: string[]) {
  const { organizationId } = seller;
  const model = async (brand: string, name: string) => (await prisma.catalogModel.findFirst({ where: { organizationId, brand, model: name }, select: { id: true } }))?.id;
  const [light, tall] = await Promise.all([model('Heli', 'CPD15SQ'), model('Jungheinrich', 'ETV 216')]);
  if (!light || !tall) return;
  const customer = (n: number) => customerIds[n % customerIds.length];
  const base = { quantity: 1, includesMaintenance: false } as const;
  const offer = (day: string, input: Parameters<OffersService['create']>[0], then: (id: string) => void = () => {}) =>
    schedule(at(day, '10:15'), seller, async () => then((await offers.create(input)).id));
  const later = (day: string, time: string, run: () => Promise<unknown>) => schedule(at(day, time), seller, run);
  const terms = 'Oferta de ejemplo con precios ficticios. Transporte incluido.';

  offer(addDays(START, 2), { ...base, customerId: customer(1), modelId: light, type: 'SALE', amount: '17900', details: 'Con cargador y batería de litio.', notes: terms }, (id) => {
    later(addDays(START, 2), '10:30', () => offers.markSent(id, { nextContactOn: addDays(START, 6) }));
    later(addDays(START, 6), '11:00', () => offers.decide(id, 'ACCEPTED', 'Se queda la máquina, con entrega en enero.'));
  });
  offer(addDays(today, -6), { ...base, customerId: customer(3), modelId: tall, type: 'RENTING', amount: '540', months: 60, includesMaintenance: true, details: 'Mástil tríplex y cabina con calefacción.', notes: terms }, (id) => {
    later(addDays(today, -6), '10:20', () => offers.addLine(id, { ...base, modelId: tall, type: 'SALE', amount: '29500' }));
    later(addDays(today, -6), '10:40', () => offers.markSent(id, { nextContactOn: addDays(today, -3) }));
    later(addDays(today, -3), '09:30', () => offers.addContact(id, { text: 'Le encaja la cuota, pero lo tiene que hablar con su socio.', nextContactOn: today }));
  });
  offer(addDays(START, 4), { ...base, customerId: customer(5), modelId: light, type: 'RENTAL', amount: '420', billingPeriod: 'MONTH', months: 6, notes: terms }, (id) => {
    later(addDays(START, 4), '12:00', () => offers.markSent(id, {}));
    later(addDays(START, 8), '16:00', () => offers.decide(id, 'REJECTED', 'De momento sigue con la que tiene.'));
  });
  offer(addDays(today, -1), { ...base, customerId: customer(7), modelId: light, type: 'SALE', quantity: 2, amount: '17200', notes: terms });
}

/** First lift free at that time; if all are busy, the appointment stays unassigned. */
async function freeLift(organizationId: string, from: number, to: number, turn: number) {
  const lifts = await prisma.lift.findMany({
    where: { organizationId, active: true, appointments: { none: { status: { in: ['SCHEDULED', 'ARRIVED'] }, startAt: { lt: new RealDate(to) }, endAt: { gt: new RealDate(from) } } } },
    orderBy: { name: 'asc' },
  });
  return lifts[turn % lifts.length]?.id ?? null;
}

async function simulate(key: OrgKey, opts: { arrivals: [number, number]; days: number; special: boolean }) {
  const org = orgs[key];
  const organizationId = org.id;
  const A = (name: string) => actors[`${key}:${name}`];
  const reception = A('recepcion');
  const manager = key === 'norte' ? A('jefe') : A('admin');
  const accounting = key === 'norte' ? A('administracion') : A('admin');

  // Customers and vehicles, registered before the simulation.
  const vehicleList: Vehicle[] = [];
  const customerIds: string[] = [];
  for (const c of customers[key]) {
    const { contact: _contact, ...data } = c;
    const customer = await prisma.customer.create({ data: { ...data, organizationId } });
    customerIds.push(customer.id);
    for (const [owner, plate, make, model, year, odometer] of vehicles[key].filter((v) => v[0] === c.name)) {
      const v = await prisma.vehicle.create({ data: { organizationId, customerId: customer.id, plate, make, model, year, odometer, ...dueDates(vehicleList.length) } });
      vehicleList.push({ id: v.id, plate, customer: c, odometer });
      void owner;
    }
  }
  // Customers' machines: no plate, with serial number and hours of use (docs/adr/0050). Outside the simulation's rotation.
  await prisma.vehicle.createMany({
    data: customerMachines[key].map(([owner, make, model, vin, year, odometer]) => ({
      organizationId, kind: 'MACHINE' as const, customerId: customerIds[customers[key].findIndex((c) => c.name === owner)], make, model, vin, year, odometer,
    })),
  });

  // Lifts: the last one is out of use, to show that it is no longer offered.
  await prisma.lift.createMany({
    data: (key === 'norte' ? ['Elevador 1', 'Elevador 2', 'Elevador 3', 'Foso'] : ['Elevador 1', 'Elevador 2']).map((name) => ({ organizationId, name, active: name !== 'Foso' })),
  });

  await seedCatalog(manager);
  const machines = key === 'norte' ? await seedFleet(manager, reception, A('administracion'), customerIds) : null;

  // Employees, each linked to their account to clock in.
  const mechs: Record<string, Mech> = {};
  for (const [code, name, hourlyCost, email] of employees[key]) {
    const membership = await prisma.membership.findFirstOrThrow({ where: { organizationId, user: { email } } });
    const e = await prisma.employee.create({ data: { organizationId, code, name, hourlyCost, membershipId: membership.id } });
    mechs[code] = { actor: A(email.split('@')[0]), employeeId: e.id, off: new Set(), cursor: 0 };
  }
  const start = workdaysBefore(today, opts.days);
  const workdays: string[] = [];
  for (let d = start; d <= addDays(today, 7); d = addDays(d, 1)) if (isWorkday(d)) workdays.push(d);
  const past = workdays.filter((d) => d <= today);
  const repairers = Object.values(mechs).filter((m) => m.actor.role === 'MECHANIC');
  const diagnostician = key === 'norte' ? mechs.E02 : repairers[0];
  if (key === 'norte') {
    mechs.E01.off.add(today); // Mario has the day off today: his day starts without clocking in
    mechs.E04.off.add(past[4]); // Nerea, on sick leave for a day
  }

  // Catalogue, suppliers and opening stock.
  current = manager;
  // Courtesy cars: lent for one in four jobs if any is free, and returned on delivery.
  // No rnd(): it does not change the random sequence the rest of the seed and the e2e tests depend on.
  type Courtesy = { id: string; odometer: number };
  const freeCars: Courtesy[] = [];
  const loans = new Map<string, { loanId: string; car: Courtesy; startAt: number }>();
  for (const [plate, make, model, year, fuelType, odometer, status] of courtesyFleet[key]) {
    const car = await courtesy.create({ plate, make, model, year, fuelType, odometer, status, notes: status === 'MAINTENANCE' ? 'Cambio de pastillas pendiente' : null });
    if (status === 'ACTIVE') freeCars.push({ id: car.id, odometer });
  }
  const supplierIds = {} as Record<SupplierKey, string>;
  for (const [k, s] of Object.entries(suppliers)) supplierIds[k as SupplierKey] = (await purchasing.createSupplier(s)).id;
  const products: Record<string, { id: string; supplier: SupplierKey; cost: string; min: number }> = {};
  for (const [sku, name, category, unit, sellPrice, minStock, qty, cost, supplier, brand, model] of catalog) {
    const p = await inventory.create({ sku, name, category, unit, sellPrice, minStock, brand, model, costPrice: cost, supplierId: supplierIds[supplier] });
    products[sku] = { id: p.id, supplier, cost, min: Number(minStock) };
    if (qty !== '0') await inventory.entry(p.id, { quantity: qty, unitCost: cost, reason: 'Inventario inicial', idempotencyKey: randomUUID() });
  }

  current = manager;
  await jobTemplates.loadBase();
  for (const { id, name } of (await jobTemplates.list({ page: 1, pageSize: 100 } as Parameters<typeof jobTemplates.list>[0])).items) {
    for (const [sku, quantity] of jobTemplateParts[name] ?? []) await jobTemplates.addPart(id, { productId: products[sku].id, quantity });
  }

  if (machines) {
    await seedMachineService(manager, machines, mechs, products);
    await seedOffers(A('comercial'), customerIds);
  }

  // Shifts from 8:00 to 17:00 with an hour's break, from now until a week ahead.
  for (const m of Object.values(mechs)) {
    for (const d of workdays) {
      if (m.off.has(d) && d === today) continue; // the day off has no shift
      await time.createShift({ employeeId: m.employeeId, startAt: new RealDate(at(d, '08:00')).toISOString(), endAt: new RealDate(at(d, '17:00')).toISOString(), plannedBreakMinutes: 60 });
    }
  }

  // Clock-ins: in, break from 13 to 14 and out; work sessions always fit inside.
  const forgetClockOut = key === 'norte' ? past[8] : null;
  for (const [code, m] of Object.entries(mechs)) {
    for (const d of past) {
      if (m.off.has(d)) continue;
      schedule(at(d, '08:00') + int(0, 6) * MIN, m.actor, () => time.clockIn({}));
      schedule(at(d, '13:00') + int(0, 3) * MIN, m.actor, () => time.breakStart({}));
      schedule(at(d, '13:58') + int(0, 3) * MIN, m.actor, () => time.breakEnd({}));
      if (d === forgetClockOut && code === 'E03') {
        // Pedro left without clocking out: the manager corrects it with a reason (kept in the audit log).
        schedule(at(d, '18:30'), manager, async () => {
          const open = await prisma.attendance.findFirstOrThrow({ where: { organizationId, employeeId: m.employeeId, clockOut: null } });
          await time.correctAttendance(open.id, { clockOut: new RealDate(at(d, '17:04')).toISOString(), reason: 'Se fue sin fichar la salida (dato ficticio)' });
        });
      } else {
        schedule(at(d, '17:00') + int(0, 15) * MIN, m.actor, () => time.clockOut({}));
      }
    }
  }

  // Working slots of each employee: morning and afternoon, without overlapping clock-ins or breaks.
  const windows = (m: Mech, d: string): [number, number][] =>
    !isWorkday(d) || m.off.has(d) ? [] : [[at(d, '08:10'), at(d, '12:55')], [at(d, '14:05'), at(d, '16:55')]];
  const allocate = (m: Mech, earliest: number, minutes: number) => {
    const segments: [number, number][] = [];
    let t = Math.ceil(Math.max(earliest, m.cursor) / MIN) * MIN;
    let left = minutes * MIN;
    for (let d = dayOf(t), i = 0; left > 0 && i < 40; d = addDays(d, 1), i++) {
      for (const [s, e] of windows(m, d)) {
        const from = Math.max(t, s);
        if (e - from < 10 * MIN || left <= 0) continue;
        const take = Math.min(left, e - from);
        segments.push([from, from + take]);
        left -= take;
        t = from + take;
      }
    }
    m.cursor = t + 5 * MIN;
    return segments;
  };
  // Reserves if available; otherwise the part is left pending an order.
  const tryReserve = async (workOrderId: string, sku: string, quantity: string) => {
    const balance = await prisma.stockBalance.findFirstOrThrow({ where: { organizationId, productId: products[sku].id } });
    if (balance.onHand.minus(balance.reserved).lt(quantity)) return false;
    await inventory.reserve(workOrderId, { productId: products[sku].id, quantity, idempotencyKey: randomUUID() });
    return true;
  };
  const leastBusy = () => repairers.reduce((a, b) => (a.cursor <= b.cursor ? a : b));

  // A job: sessions of a task, with the last one closed as finished.
  const work = (m: Mech, workOrderId: string, taskId: string, minutes: number, earliest: number, onStart: () => void, onDone: (t: number) => void) => {
    const segments = allocate(m, earliest, minutes);
    segments.forEach(([s, e], i) => {
      let sessionId = '';
      schedule(s, m.actor, async () => {
        sessionId = (await time.startSession({ workOrderId, taskId })).id;
        if (i === 0) onStart();
      });
      const last = i === segments.length - 1;
      schedule(e, m.actor, () => time.stopSession(sessionId, { reason: last ? 'TASK_DONE' : 'PAUSE' }));
      if (last) onDone(e);
    });
  };

  // Purchasing: weekly order of whatever is below minimum to each usual supplier, received two days later.
  const waitingParts: (() => Promise<boolean>)[] = [];
  const order = async (supplier: SupplierKey, lines: [string, string][], notes: string | null, expectedInDays: number) => {
    const po = await purchasing.create({ supplierId: supplierIds[supplier], expectedAt: new RealDate(Date.now() + expectedInDays * 86_400_000).toISOString(), notes });
    for (const [sku, quantity] of lines) await purchasing.addLine(po.id, { productId: products[sku].id, quantity, unitCost: products[sku].cost });
    return po.id;
  };
  const lowStock = async (supplier: SupplierKey) => {
    const rows = await prisma.product.findMany({ where: { organizationId, supplierId: supplierIds[supplier], sku: { not: 'SON-LAM-01' } }, include: { balance: true } });
    return rows
      .map((p) => [p.sku, Number(p.minStock) * 2 - (Number(p.balance!.onHand) - Number(p.balance!.reserved))] as const)
      .filter(([sku, missing]) => missing >= products[sku].min)
      .map(([sku, missing]) => [sku, String(Math.ceil(missing))] as [string, string]);
  };
  let received = 0; // the supplier's delivery note number
  /** A supplier's invoice with its pending delivery notes; `pay` leaves it paid, partly paid or unpaid. */
  const supplierInvoice = async (supplier: SupplierKey, number: string, pay: 'ALL' | 'PART' | 'NONE' | 'DRAFT') => {
    const { items } = await deliveryNotes.list({ page: 1, pageSize: 100, supplierId: supplierIds[supplier], uninvoiced: true, dir: 'asc' });
    if (!items.length) return;
    const { id } = await supplierInvoices.create({ supplierId: supplierIds[supplier], number, issueDate: dayOf(Date.now()), notes: null });
    for (const note of items) await supplierInvoices.attach(id, note.id);
    if (pay === 'DRAFT') return;
    const { total } = await supplierInvoices.post(id);
    if (pay === 'NONE') return;
    const amount = pay === 'ALL' ? total : (Number(total) / 2).toFixed(2);
    await supplierInvoices.addPayment(id, { amount, method: 'TRANSFER', note: null, idempotencyKey: randomUUID() });
  };
  const receiveAll = async (poId: string, fraction = 1) => {
    const po = await purchasing.get(poId);
    const lines = po.lines
      .map((l) => ({ lineId: l.id, quantity: String(Math.floor((Number(l.quantity) - Number(l.received)) * fraction)) }))
      .filter((l) => Number(l.quantity) > 0);
    if (lines.length) await purchasing.receive(poId, { lines, reference: `A-${1040 + 7 * ++received}`, notes: null, idempotencyKey: randomUUID() });
    for (const retry of waitingParts.splice(0)) if (!(await retry())) waitingParts.push(retry);
  };
  for (const d of past.filter((d) => weekday(d) === 1 || d === past[0])) {
    for (const supplier of ['dist', 'tyres', 'oils'] as SupplierKey[]) {
      if (supplier === 'oils' && d !== past[0] && d < addDays(today, -7)) continue; // oils: every two weeks
      schedule(at(d, '09:15'), manager, async () => {
        const lines = await lowStock(supplier);
        if (!lines.length) return;
        const id = await order(supplier, lines, null, supplier === 'oils' ? 5 : 2);
        await purchasing.send(id);
        const arrival = supplier === 'oils' ? nextWorkday(nextWorkday(d)) : nextWorkday(nextWorkday(d));
        // The last oil order arrives incomplete: it is left partially received.
        schedule(at(arrival, '11:00'), manager, () => receiveAll(id, supplier === 'oils' && d >= addDays(today, -7) ? 0.5 : 1));
      });
    }
  }

  // A whole job, from appointment to delivery and payment. Each step schedules the next.
  type Job = {
    vehicle: Vehicle;
    arrival: number;
    template: Template;
    appointment?: boolean;
    noShow?: boolean;
    reject?: boolean;
    rectify?: boolean;
    mech?: Mech;
    priority?: 'HIGH' | 'URGENT';
    payLater?: boolean;
    /** The customer has not answered the quote yet. */
    undecided?: boolean;
    /** It stays in quality control. */
    stopAtQc?: boolean;
  };
  const runJob = (job: Job) => {
    jobsTotal++;
    const jobNo = jobsTotal;
    const { vehicle, template } = job;
    const signer = vehicle.customer.contact ?? vehicle.customer.name;
    const company = !!vehicle.customer.taxId;
    let appointmentId: string | null = null;
    let woId = '';
    const missing: { sku: string; qty: string }[] = [];

    if (job.appointment) {
      const booked = front(Math.max(T0 + 60 * MIN, job.arrival - int(1, 6) * 86_400_000 + int(-120, 120) * MIN));
      schedule(booked, reception, async () => {
        appointmentId = (
          await appointments.create({
            vehicleId: vehicle.id,
            startAt: new RealDate(job.arrival).toISOString(),
            endAt: new RealDate(job.arrival + 60 * MIN).toISOString(),
            reason: template.complaint,
            liftId: await freeLift(organizationId, job.arrival, job.arrival + 60 * MIN, jobNo),
            // One in five is left without a mechanic, so there is something to assign.
            employeeId: jobNo % 5 === 0 ? null : (job.mech ?? repairers[jobNo % repairers.length]).employeeId,
          })
        ).id;
      });
      if (job.noShow) {
        schedule(job.arrival + 90 * MIN, reception, () => appointments.update(appointmentId!, { status: 'NO_SHOW' }));
        return;
      }
    }

    const mech = job.mech;
    schedule(job.arrival, reception, async () => {
      vehicle.odometer += int(400, 3500);
      const wo = await workOrders.create({ vehicleId: vehicle.id, appointmentId, complaint: template.complaint, odometerIn: vehicle.odometer, priority: job.priority,
        // One in six is left without a promised date; the rest, for that afternoon or the next working day.
        promisedAt: jobNo % 6 === 0 ? null : new RealDate(at(jobNo % 3 === 0 ? dayOf(job.arrival) : nextWorkday(dayOf(job.arrival)), '18:00')).toISOString() });
      woId = wo.id;
      await signatures.create(woId, {
        kind: 'RECEPTION',
        signerName: signer,
        odometer: vehicle.odometer,
        damages: rnd() < 0.3 ? pick(['Arañazo en la aleta delantera derecha', 'Retrovisor izquierdo rayado', 'Golpe leve en el paragolpes trasero']) : null,
        image: signaturePng(signer),
      });
      if (jobNo % 4 === 1 && freeCars.length) {
        const car = freeCars.shift()!;
        const loan = await courtesy.lend({
          courtesyVehicleId: car.id,
          workOrderId: woId,
          expectedReturnAt: new RealDate(at(nextWorkday(nextWorkday(dayOf(job.arrival))), '18:00')).toISOString(),
          startFuel: 100,
          notes: jobNo % 3 === 0 ? 'Franquicia de 300 € explicada al cliente' : null,
        });
        loans.set(woId, { loanId: loan.id, car, startAt: job.arrival });
      }
      await workOrders.transition(woId, { to: 'DIAGNOSIS' });
    });
    schedule(job.arrival + 10 * MIN, manager, async () => {
      const m = mech ?? leastBusy();
      job.mech = m;
      await workOrders.assign(woId, { employeeId: m.employeeId });
      if (template.diag) {
        if (diagnostician !== m) await workOrders.assign(woId, { employeeId: diagnostician.employeeId });
        const wo = await workOrders.addTask(woId, { description: 'Diagnóstico', billable: false, estimatedMinutes: template.diag });
        const task = wo.tasks.at(-1)!;
        work(diagnostician, woId, task.id, template.diag, Date.now() + 5 * MIN, () => {}, (t) => schedule(t + 10 * MIN, manager, () => prepareQuote(t + 10 * MIN)));
      } else {
        schedule(Date.now() + 10 * MIN, manager, () => prepareQuote(Date.now()));
      }
    });

    // Inspection sheet, on one in three jobs and on the one awaiting an answer: the customer sees it with their quote. No rnd(), like the loans.
    const inspect = async () => {
      const findings = inspectionFindings[jobNo % inspectionFindings.length];
      current = job.mech!.actor;
      for (const { id, point } of (await inspections.start(woId)).items) {
        const found = findings.find(([p]) => p === point);
        await inspections.updateItem(woId, id, { result: found?.[1] ?? 'OK', note: found?.[2] });
      }
      await inspections.finish(woId);
      current = manager;
    };

    // Tasks, parts and quote; the work order moves on to awaiting the customer's approval.
    const prepareQuote = async (t: number) => {
      await workOrders.update(woId, { diagnosis: template.diagnosis });
      if (job.undecided || jobNo % 3 === 0) await inspect();
      for (const task of template.tasks) {
        await workOrders.addTask(woId, { description: task.description, estimatedMinutes: task.minutes, billable: true });
        for (const [sku, qty] of task.parts ?? []) {
          if (!(await tryReserve(woId, sku, qty))) missing.push({ sku, qty });
        }
      }
      await workOrders.transition(woId, { to: 'PENDING_APPROVAL' });
      const quote = await quotes.createQuote(woId);
      for (const { sku, qty } of missing) {
        const p = catalog.find((c) => c[0] === sku)!;
        await quotes.addQuoteLine(quote.id, { kind: 'PART', description: `${sku} ${p[1]}`, quantity: qty, unitPrice: p[4], discountPct: '0' });
      }
      schedule(front(t + 15 * MIN), reception, async () => {
        await quotes.sendQuote(quote.id);
        const decided = front(Date.now() + int(20, 240) * MIN);
        if (job.reject) {
          schedule(decided, reception, () => quotes.rejectQuote(quote.id, { note: 'El cliente prefiere no repararlo por ahora (dato ficticio)' }));
          schedule(decided + 10 * MIN, manager, () => workOrders.transition(woId, { to: 'CANCELLED', reason: 'Presupuesto rechazado por el cliente' }));
          return;
        }
        if (job.undecided) return;
        schedule(decided, reception, () => quotes.acceptQuote(quote.id, { acceptedByName: signer, note: pick(['Aceptado por teléfono', 'Aceptado en el mostrador', 'Aceptado por email']) }));
        schedule(decided + 5 * MIN, manager, () => startRepair(decided + 5 * MIN));
      });
    };

    // Repair: if a part is missing, the work order is on hold until the order arrives.
    const startRepair = async (t: number) => {
      await workOrders.transition(woId, { to: 'IN_PROGRESS' });
      if (missing.length) {
        await workOrders.transition(woId, { to: 'ON_HOLD', holdReason: 'PARTS' as HoldReason, reason: `Esperando ${missing.map((m) => m.sku).join(', ')}` });
        const resume = async () => {
          current = manager;
          for (const { sku, qty } of [...missing]) {
            if (await tryReserve(woId, sku, qty)) missing.splice(missing.findIndex((m) => m.sku === sku), 1);
          }
          if (missing.length) return false;
          await workOrders.transition(woId, { to: 'IN_PROGRESS' });
          repair(Date.now() + 15 * MIN);
          return true;
        };
        waitingParts.push(resume);
        // Order to the supplier for what is missing, arriving in two working days.
        const skus = missing.map((m) => m.sku).filter((sku) => sku !== 'SON-LAM-01');
        schedule(front(t + 30 * MIN), manager, async () => {
          for (const supplier of [...new Set(skus.map((sku) => products[sku].supplier))]) {
            const lines = skus.filter((sku) => products[sku].supplier === supplier).map((sku) => [sku, String(Math.max(2, Math.ceil(Number(missing.find((m) => m.sku === sku)?.qty ?? 1))))] as [string, string]);
            const id = await order(supplier, lines, `Falta material para ${workOrderCode((await workOrders.get(woId)).number)}`, 2);
            await purchasing.send(id);
            schedule(at(nextWorkday(nextWorkday(dayOf(Date.now()))), '11:30'), manager, () => receiveAll(id));
          }
        });
        return;
      }
      repair(t);
    };
    const repair = (t: number) => {
      const m = job.mech!;
      let next = t;
      const wo = { tasks: [] as { id: string; description: string }[] };
      const run = async () => {
        wo.tasks = (await workOrders.get(woId)).tasks.filter((x) => x.billable);
      };
      schedule(t, manager, async () => {
        await run();
        let remaining = template.tasks.length;
        template.tasks.forEach((task, i) => {
          if (task.hold) return;
          work(m, woId, wo.tasks[i].id, task.minutes, next, () => {
            // Fits the task's parts when starting it.
            schedule(Date.now() + 2 * MIN, m.actor, async () => {
              const parts = await prisma.reservation.findMany({ where: { organizationId, workOrderId: woId, status: 'ACTIVE', product: { sku: { in: (task.parts ?? []).map((p) => p[0]) } } } });
              for (const r of parts) await inventory.consume(r.id, { idempotencyKey: randomUUID() });
            });
          }, (end) => {
            next = end;
            if (--remaining === 0) finish(end);
          });
        });
      });
    };

    // Quality control, invoice, delivery with a signed handover and payment.
    const finish = (end: number) => {
      const qc = front(end + 15 * MIN);
      schedule(qc, manager, () => workOrders.transition(woId, { to: 'QUALITY_CHECK' }));
      if (job.stopAtQc) return;
      schedule(qc + 20 * MIN, manager, () => workOrders.transition(woId, { to: 'COMPLETED' }));
      let invoiceId = '';
      let total = '0';
      const issued = front(qc + int(35, 90) * MIN);
      schedule(issued, accounting, async () => {
        const draft = await billing.createInvoice(woId);
        const sendEmail = !!vehicle.customer.email;
        const invoice = await billing.issue(draft.id, { sendEmail });
        invoiceId = invoice.id;
        total = invoice.total;
      });
      const pickup = front(issued + int(60, 1600) * MIN);
      schedule(pickup, reception, async () => {
        await signatures.create(woId, { kind: 'DELIVERY', signerName: signer, odometer: null, damages: null, image: signaturePng(signer) });
        await workOrders.transition(woId, { to: 'DELIVERED' });
        const loan = loans.get(woId);
        if (loan) {
          loan.car.odometer += 15 + Math.round(((pickup - loan.startAt) / 86_400_000) * 42);
          const returnNotes = jobNo % 5 === 0 ? 'Vuelve sucio por dentro' : jobNo % 7 === 3 ? 'Rayón nuevo en el paragolpes trasero: avisado al cliente' : null;
          await courtesy.giveBack(loan.loanId, { endOdometer: loan.car.odometer, endFuel: jobNo % 2 ? 75 : 50, returnNotes });
          freeCars.push(loan.car);
        }
        if (job.rectify) return;
        if (!company && !job.payLater) {
          const method: PaymentMethod = rnd() < 0.7 ? 'CARD' : 'CASH';
          await billing.addPayment(invoiceId, { amount: total, method, idempotencyKey: randomUUID() });
        }
      });
      if (company && !job.rectify) {
        // Companies pay by bank transfer; some in two instalments.
        const days = int(4, 16);
        const split = rnd() < 0.25;
        schedule(front(pickup + days * 86_400_000), accounting, async () => {
          const amount = split ? (Number(total) / 2).toFixed(2) : total;
          await billing.addPayment(invoiceId, { amount, method: 'TRANSFER', note: split ? 'Primer plazo' : null, idempotencyKey: randomUUID() });
          if (split) {
            schedule(front(Date.now() + 7 * 86_400_000), accounting, async () => {
              const inv = await billing.getInvoice(invoiceId);
              await billing.addPayment(invoiceId, { amount: inv.balance, method: 'TRANSFER', note: 'Segundo plazo', idempotencyKey: randomUUID() });
            });
          }
        });
      }
      if (job.rectify) {
        schedule(front(pickup + 2 * 86_400_000), accounting, async () => {
          const draft = await billing.rectify(invoiceId, { reason: 'Trabajo cubierto por la garantía de la reparación anterior (dato ficticio)', returnsToStock: false });
          await billing.issue(draft.id, { sendEmail: false });
        });
      }
    };
  };

  // Arrivals: between 3 and 4 cars a day with or without an appointment, plus a few specific cases.
  const rotation = [...vehicleList].sort(() => rnd() - 0.5);
  const reserved = key === 'norte' ? ['1111KLM', '4444MNR'] : [];
  const pool = rotation.filter((v) => !reserved.includes(v.plate));
  let cursor = 0;
  const nextVehicle = () => pool[cursor++ % pool.length];
  const byPlate = (plate: string) => vehicleList.find((v) => v.plate === plate)!;
  const slots = ['08:30', '09:00', '09:30', '10:00', '10:30', '11:30', '12:30', '15:00', '16:00', '17:30'];
  const future = workdays.filter((d) => d > today).slice(0, 5);
  for (const d of [...past, ...future]) {
    const count = d > today ? int(2, 3) : int(opts.arrivals[0], opts.arrivals[1]);
    const times = [...slots].sort(() => rnd() - 0.5).slice(0, count).sort();
    for (const time of times) {
      const job: Job = {
        vehicle: nextVehicle(),
        arrival: at(d, time),
        template: pickTemplate(),
        appointment: d > today || rnd() < 0.75,
        priority: rnd() < 0.1 ? 'HIGH' : rnd() < 0.03 ? 'URGENT' : undefined,
      };
      runJob(job);
    }
  }
  if (opts.special) {
    // Named cases: a maintenance work order of Mario's in progress (used by the tests), a breakdown
    // waiting for a part ordered from the supplier, a rejected quote, a corrected invoice and a customer who did not show up.
    const yesterday = workdaysBefore(today, 1);
    // The e2e tests rely on this work order being in progress, and it goes on hold if any of its parts is missing.
    for (const sku of ['ACE-5W30', 'FIL-ACE-01', 'FIL-HAB-01'] as const) {
      schedule(at(yesterday, '08:00'), manager, async () => {
        const balance = await prisma.stockBalance.findFirst({ where: { organizationId, productId: products[sku].id } });
        const free = Number(balance?.onHand ?? 0) - Number(balance?.reserved ?? 0);
        if (free >= 6) return;
        await inventory.entry(products[sku].id, { quantity: String(6 - free), unitCost: '5.00', reason: 'Reposición de mostrador', idempotencyKey: randomUUID() });
      });
    }
    runJob({
      vehicle: byPlate('1111KLM'),
      arrival: at(yesterday, '08:30'),
      appointment: true,
      mech: mechs.E01,
      template: {
        weight: 0,
        complaint: 'Mantenimiento',
        diagnosis: 'Mantenimiento de la furgoneta de flota.',
        tasks: [
          { description: 'Cambio de aceite y filtro', minutes: 45, parts: [['ACE-5W30', '4.5'], ['FIL-ACE-01', '1']] },
          // Unique description in the whole seed: the time tracking e2e finds it by text.
          { description: 'Cambiar filtro de habitáculo de la furgoneta', minutes: 15, parts: [['FIL-HAB-01', '1']], hold: true },
        ],
      },
    });
    const lambdaDay = workdaysBefore(today, 2);
    runJob({
      vehicle: byPlate('4444MNR'),
      arrival: at(lambdaDay, '09:30'),
      appointment: true,
      priority: 'HIGH',
      template: { weight: 0, complaint: 'Testigo de motor encendido', diag: 30, diagnosis: 'Código P0136: sonda lambda posterior sin señal.', tasks: [{ description: 'Sustituir sonda lambda', minutes: 40, parts: [['SON-LAM-01', '1']] }] },
    });
    // The sensor is not in stock: urgent order to the supplier, pending receipt.
    schedule(at(lambdaDay, '13:30'), manager, async () => {
      const id = await order('urgent', [['SON-LAM-01', '1']], 'Urgente: una OT espera la sonda lambda.', 3);
      const workOrder = await prisma.workOrder.findFirst({ where: { organizationId, vehicleId: byPlate('4444MNR').id }, orderBy: { number: 'desc' } });
      if (workOrder) await purchasing.addLine(id, { productId: products['SON-LAM-01'].id, quantity: '1', unitCost: products['SON-LAM-01'].cost, workOrderId: workOrder.id });
      await purchasing.send(id);
    });
    // An earlier urgent order, already received, and another cancelled as a duplicate.
    schedule(at(past[3], '10:00'), manager, async () => {
      const id = await order('urgent', [['KIT-EMB-01', '1']], 'Reponer el kit de embrague', 2);
      await purchasing.send(id);
      schedule(at(nextWorkday(nextWorkday(past[3])), '12:00'), manager, () => receiveAll(id));
    });
    schedule(at(past[6], '09:40'), manager, async () => {
      const id = await order('oils', [['ACE-5W30', '40']], 'Duplicado del pedido del lunes', 5);
      await purchasing.cancel(id);
    });
    // Supplier invoices: the first distribution one was half paid and fell due after 7 days; the urgent one, paid on receipt.
    const accounting = A('administracion');
    schedule(at(past[5], '12:40'), accounting, () => supplierInvoice('dist', 'F26-04417', 'PART'));
    schedule(at(past[6], '12:30'), accounting, () => supplierInvoice('urgent', 'RE-0932', 'ALL'));
    schedule(at(past[12], '12:30'), accounting, () => supplierInvoice('dist', 'F26-04533', 'DRAFT'));
    schedule(at(past[12], '12:40'), accounting, () => supplierInvoice('oils', 'LD-2291', 'NONE'));
    // Winter tyre order prepared today, still a draft.
    schedule(at(today, '08:45'), manager, () => order('tyres', [['NEU-205', '8'], ['NEU-195', '8']], 'Campaña de invierno', 4));
    // Restocking of front pads: the e2e tests rely on PAS-FRE-01 having free stock. It goes last, at the
    // time of regenerating: in the morning, the rest of the day's jobs could reserve them all again.
    schedule(REAL_NOW, manager, async () => {
      const balance = await prisma.stockBalance.findFirst({ where: { organizationId, productId: products['PAS-FRE-01'].id } });
      const free = Number(balance?.onHand ?? 0) - Number(balance?.reserved ?? 0);
      if (free >= 4) return;
      await inventory.entry(products['PAS-FRE-01'].id, { quantity: String(4 - free), unitCost: '21.00', reason: 'Reposición de mostrador', idempotencyKey: randomUUID() });
    });
    // Stock adjustment after a count. Only if there is a bottle left that day: depending on the weekday the
    // simulation falls on, the oil order may not have arrived yet and the balance may be zero.
    schedule(at(past[7], '16:30'), manager, async () => {
      const balance = await prisma.stockBalance.findFirst({ where: { organizationId, productId: products['LIQ-FRE-01'].id } });
      if (Number(balance?.onHand ?? 0) - Number(balance?.reserved ?? 0) < 1) return;
      await inventory.adjust(products['LIQ-FRE-01'].id, { quantity: '-1', reason: 'Recuento: un envase roto', idempotencyKey: randomUUID() });
    });
    runJob({ vehicle: nextVehicle(), arrival: at(past[5], '11:00'), template: templates[6], appointment: true, reject: true });
    runJob({ vehicle: byPlate('9370LXK'), arrival: at(today, '08:30'), template: templates[2], appointment: true, undecided: true });
    runJob({ vehicle: byPlate('7041MDS'), arrival: at(workdaysBefore(today, 2), '08:30'), template: templates[8], appointment: true, mech: mechs.E03, stopAtQc: true });
    runJob({ vehicle: byPlate('2222KLN'), arrival: at(past[2], '09:15'), template: templates[0], appointment: true, rectify: true });
    runJob({ vehicle: nextVehicle(), arrival: at(past[9], '10:00'), template: templates[7], appointment: true, noShow: true });
    runJob({ vehicle: byPlate('3333LMP'), arrival: at(past[10], '12:00'), template: templates[3], appointment: true, payLater: true });
    // A future appointment cancelled by the customer.
    const cancelled = nextVehicle();
    schedule(at(today, '09:20'), reception, async () => {
      const a = await appointments.create({ vehicleId: cancelled.id, startAt: new RealDate(at(future[1], '10:00')).toISOString(), endAt: new RealDate(at(future[1], '11:00')).toISOString(), reason: 'Revisión pre-ITV' });
      schedule(at(today, '11:45'), reception, () => appointments.update(a.id, { status: 'CANCELLED' }));
    });
    // Calendar events that are not appointments.
    schedule(at(today, '08:10'), reception, async () => {
      const event = (d: string, time: string) => new RealDate(at(d, time)).toISOString();
      await calendarEvents.create({ title: 'Reunión de equipo', startAt: event(today, '08:15'), durationMinutes: 30, location: 'Oficina', description: 'Repaso de los trabajos del día', googleSync: true });
      await calendarEvents.create({ title: 'Visita del comercial de recambios', startAt: event(future[0], '12:00'), durationMinutes: 60, location: 'Recepción', description: null, googleSync: true });
    });
    // A session closed late: the manager corrects it with a reason.
    schedule(at(past[6], '17:40'), manager, async () => {
      const s = await prisma.workSession.findFirst({ where: { organizationId, employeeId: mechs.E04.employeeId, endedAt: { not: null, gte: new Date(at(past[6], '08:00')) } }, orderBy: { endedAt: 'desc' } });
      if (s?.endedAt && s.endedAt.getTime() - s.startedAt.getTime() > 20 * MIN) {
        await time.correctSession(s.id, { endedAt: new RealDate(s.endedAt.getTime() - 5 * MIN).toISOString(), reason: 'Paró la sesión tarde en la tablet (dato ficticio)' });
      }
    });
  }
}

await simulate('norte', { arrivals: [5, 7], days: 15, special: true });
await simulate('sur', { arrivals: [2, 3], days: 10, special: false });

let executed = 0;
while (queue.length && queue[0].t <= REAL_NOW) {
  const event = queue.shift()!;
  setClock(event.t);
  await event.run();
  executed++;
}
setClock(RealDate.now());

// The worker would have sent the notifications at the time: they are left sent, bounced or without destination, with their text. All of them
// are rewritten, including those a running worker picked up during the simulation (it would see them with the final state, not the one back then).
const pendingMessages = await prisma.messageDelivery.findMany({
  where: { organizationId: { in: orgIds }, scheduledFor: { lte: new Date() } },
  include: { customer: true, template: true, rule: { include: { fallbackTemplate: true } } },
});
for (const d of pendingMessages) {
  const to = d.customer && destinationFor('EMAIL', d.customer);
  const vars = (d.variables ?? {}) as Record<string, string>;
  // WhatsApp is not connected yet: as in the worker, it goes out through the fallback email and says so.
  const viaFallback = d.channel === 'WHATSAPP' && d.rule?.fallbackChannel === 'EMAIL' && d.rule.fallbackTemplate;
  const template = viaFallback ? d.rule!.fallbackTemplate! : d.template;
  const rendered = template && {
    templateId: template.id,
    templateVersion: template.version,
    subject: renderSubject(template.subject ?? '', vars),
    body: renderTemplate(template.body, vars),
    to,
    ...(viaFallback && { channel: 'EMAIL' as const, fallbackFrom: 'WHATSAPP' as const, fallbackReason: 'CHANNEL_UNAVAILABLE' }),
  };
  if (!to) {
    await prisma.messageDelivery.update({ where: { id: d.id }, data: { status: 'SKIPPED', skipReason: 'NO_DESTINATION', sentAt: null, lastError: null } });
  } else if (to.startsWith('rebota')) {
    failedEmails++;
    await prisma.messageDelivery.update({ where: { id: d.id }, data: { ...rendered, status: 'FAILED', skipReason: null, sentAt: null, attempts: 5, lastError: '550 5.1.1 Buzón no disponible (simulado)' } });
  } else {
    await prisma.messageDelivery.update({
      where: { id: d.id },
      data: { ...rendered, status: 'SENT', skipReason: null, lastError: null, attempts: 1, sentAt: new RealDate(d.scheduledFor.getTime() + 40_000), providerMessageId: `seed-${randomUUID()}` },
    });
  }
}

// A scheduled broadcast: the workshop's closure next week, to all customers.
current = actors['norte:admin'];
await broadcasts.create({
  category: 'SERVICE',
  subject: '{{workshopName}} cierra el próximo viernes',
  body: 'Hola, {{customerName}}:\n\nEl próximo viernes el taller estará cerrado por inventario. Si necesitas algo para tu {{vehicle}}, llámanos antes.\n\n{{workshopName}}',
  channel: 'EMAIL',
  fallbackChannel: null,
  scheduledFor: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  segment: 'ALL',
  sendFrom: '09:00',
  sendUntil: '20:00',
  skipWeekends: true,
});

// Online booking: enabled in the north workshop, with two unanswered requests.
const booking = new BookingService(db, auth, appointments, new LiftsService(db, auth));
await booking.saveSettings({ enabled: true, slug: 'taller-demo-norte', slotMinutes: 60, morningFrom: '09:00', morningUntil: '13:00', afternoonFrom: '15:00', afternoonUntil: '18:00', weekDays: 5, noticeHours: 24, maxDays: 30 });
const { days: bookingDays } = await booking.publicPage('taller-demo-norte');
const guests = [
  { name: 'Irene Ficticia Soler', phone: '600 000 341', email: 'irene.ficticia@clientes.test', plate: '3417LMN', make: 'Kia', model: 'Ceed', reason: 'Revisión anual y cambio de aceite', locale: 'es' },
  { name: 'Pau Fictici Vila', phone: '600 000 342', email: 'pau.fictici@clientes.test', plate: '8250JKL', make: 'Peugeot', model: '308', reason: 'Fa soroll en frenar', locale: 'ca' },
] as const;
for (const [i, guest] of guests.entries()) {
  const day = bookingDays[Math.min(i + 1, bookingDays.length - 1)];
  if (day) await booking.request('taller-demo-norte', { ...guest, startAt: day.slots[Math.min(i, day.slots.length - 1)] });
}

// Public holidays for this year and next, an approved holiday and an unanswered request.
const dayFrom = (n: number) => new RealDate(RealDate.now() + n * 86_400_000).toISOString().slice(0, 10);
for (const key of ['norte', 'sur'] as const) {
  current = actors[`${key}:admin`];
  for (const year of [0, 1]) await timeOff.addNational({ year: new RealDate().getUTCFullYear() + year });
}
const staff = await prisma.employee.findMany({ where: { organizationId: orgs.norte.id }, orderBy: { code: 'asc' }, include: { membership: true } });
current = actors['norte:admin'];
await timeOff.createAbsence({ employeeId: staff[1].id, kind: 'VACATION', startDate: dayFrom(10), endDate: dayFrom(16), note: null });
const mario = staff.find((e) => e.code === 'E01')!;
current = { ...actors['norte:admin'], id: mario.membership!.userId, name: mario.name };
await timeOff.createAbsence({ kind: 'VACATION', startDate: dayFrom(14), endDate: dayFrom(18), note: 'Viaje familiar' });

// Everyone has already seen the internal notices from other days.
await prisma.staffNotice.updateMany({ where: { organizationId: { in: orgIds }, createdAt: { lt: new RealDate(RealDate.now() - 86_400_000) } }, data: { readAt: new RealDate() } });

const counts = await Promise.all(orgIds.map((organizationId) => prisma.workOrder.groupBy({ by: ['status'], where: { organizationId }, _count: true })));
await prisma.$disconnect();
console.log(
  `Seed ready: ${users.length} demo users (password "${password}"), ${jobsTotal} simulated jobs, ${executed} actions up to now.`,
  counts.map((c, i) => `${Object.keys(orgs)[i]}: ${c.map((r) => `${r.status} ${r._count}`).join(', ')}`).join(' | '),
  failedEmails ? `(${failedEmails} email(s) bounced on purpose)` : '',
);
