import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import {
  can,
  CATALOG_TYPE_LABELS,
  fleetContractCode,
  machineOfferCode,
  invoiceCode,
  normalizePlate,
  QUOTE_STATUS_LABELS,
  vehicleTag,
  workOrderCode,
  WORK_ORDER_STATUS_LABELS,
  type SearchHitDto,
  type SearchQuery,
  type SearchResultsDto,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { workOrderScope } from '../work-orders/work-order.scope.js';

/** Results per group: just enough to recognise the record and open it. */
const PER_KIND = 5;
const euros = (n: { toFixed(d: number): string }) => `${n.toFixed(2).replace('.', ',')} €`;

/**
 * General search: one query per record type, only of those the role can see
 * (and the mechanic, only their work orders). It returns what it is and its name; the web app adds the link.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser() as AuthUser;
  }

  async search({ q }: SearchQuery, user = this.user): Promise<SearchResultsDto> {
    const { organizationId } = user;
    const db = this.prisma.client;
    const contains = { contains: q, mode: 'insensitive' as const };
    // Each word can be in a different field: "Seat Ibiza" is the make and the model.
    const everyWord = <T>(fields: (word: { contains: string; mode: 'insensitive' }) => T[]) => ({ AND: q.split(/\s+/).map((w) => ({ OR: fields({ contains: w, mode: 'insensitive' }) })) });
    const plate = normalizePlate(q);
    // "OT-00012", "ot12" or "12" also search by order number.
    const number = Number(q.replace(/^OT-?/i, ''));
    const byNumber = Number.isInteger(number) && number > 0 && number <= 2_147_483_647 ? [{ number }] : [];
    const contract = /^(?:CF-?)?0*(\d{1,9})$/i.exec(q);
    const offer = /^(?:OM-?)?0*(\d{1,9})$/i.exec(q);

    const [workOrders, quotes, customers, vehicles, courtesy, invoices, products, machines, contracts, models, offers, employees, suppliers] = await Promise.all([
      can(user, 'workOrders.view')
        ? db.workOrder.findMany({
            where: {
              AND: [
                workOrderScope(user),
                { OR: [...byNumber, { complaint: contains }, { vehicle: { OR: [{ plate: { contains: plate } }, { vin: { contains: q.toUpperCase() } }] } }, { customer: { name: contains } }] },
              ],
            },
            select: { id: true, number: true, status: true, vehicle: { select: { plate: true, vin: true } }, customer: { select: { name: true } } },
            orderBy: [{ openedAt: 'desc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'billing.view')
        ? db.quote.findMany({
            where: { organizationId, workOrder: { OR: [...byNumber, { vehicle: { plate: { contains: plate } } }, { customer: { name: contains } }] } },
            select: { id: true, version: true, status: true, total: true, workOrder: { select: { number: true, customer: { select: { name: true } } } } },
            orderBy: [{ createdAt: 'desc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'customers.view')
        ? db.customer.findMany({
            where: { organizationId, ...everyWord((w) => [{ name: w }, { email: w }, { taxId: w }, { phone: w }]) },
            select: { id: true, name: true, taxId: true, phone: true },
            orderBy: [{ name: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'vehicles.view')
        ? db.vehicle.findMany({
            where: {
              organizationId,
              OR: [{ plate: { contains: plate } }, everyWord((w) => [{ plate: w }, { vin: w }, { make: w }, { model: w }, { customer: { name: w } }])],
            },
            select: { id: true, plate: true, vin: true, make: true, model: true, customer: { select: { name: true } } },
            orderBy: [{ plate: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'courtesy.view')
        ? db.courtesyVehicle.findMany({
            where: { organizationId, OR: [{ plate: { contains: plate } }, everyWord((w) => [{ plate: w }, { make: w }, { model: w }])] },
            select: { id: true, plate: true, make: true, model: true },
            orderBy: [{ plate: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'billing.view')
        ? db.invoice.findMany({
            where: { organizationId, OR: [{ customer: { name: contains } }, { series: contains }, ...byNumber] },
            select: { id: true, series: true, number: true, total: true, customer: { select: { name: true } } },
            orderBy: [{ issuedAt: { sort: 'desc', nulls: 'first' } }],
            take: PER_KIND,
          })
        : [],
      can(user, 'inventory.view')
        ? db.product.findMany({
            where: { organizationId, OR: [{ barcode: { equals: q } }, everyWord((w) => [{ sku: w }, { name: w }, { manufacturerRef: w }])] },
            select: { id: true, sku: true, name: true, active: true },
            orderBy: [{ active: 'desc' }, { name: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'fleet.view')
        ? db.machine.findMany({
            where: { organizationId, ...everyWord((w) => [{ code: w }, { make: w }, { model: w }, { serialNumber: w }]) },
            select: { id: true, code: true, make: true, model: true, serialNumber: true },
            orderBy: [{ code: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'fleet.viewContracts')
        ? db.fleetContract.findMany({
            where: {
              organizationId,
              OR: [...(contract ? [{ number: Number(contract[1]) }] : []), everyWord((w) => [{ customer: { name: w } }, { machine: { code: w } }, { machine: { make: w } }, { machine: { model: w } }, { financeCompany: w }])],
            },
            select: { id: true, number: true, customer: { select: { name: true } }, machine: { select: { code: true, make: true, model: true } } },
            orderBy: [{ startDate: 'desc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'catalog.view')
        ? db.catalogModel.findMany({
            where: { organizationId, ...everyWord((w) => [{ brand: w }, { series: w }, { model: w }]) },
            select: { id: true, brand: true, model: true, type: true, capacityKg: true },
            orderBy: [{ brand: 'asc' }, { capacityKg: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'offers.view')
        ? db.machineOffer.findMany({
            where: {
              organizationId,
              OR: [...(offer ? [{ number: Number(offer[1]) }] : []), everyWord((w) => [{ customer: { name: w } }, { lines: { some: { model: { brand: w } } } }, { lines: { some: { model: { model: w } } } }])],
            },
            select: { id: true, number: true, customer: { select: { name: true } }, lines: { select: { model: { select: { brand: true, model: true } } }, orderBy: { position: 'asc' }, take: 3 } },
            orderBy: [{ number: 'desc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'employees.view')
        ? db.employee.findMany({
            where: { organizationId, OR: [{ name: contains }, { code: contains }] },
            select: { id: true, code: true, name: true, active: true },
            orderBy: [{ code: 'asc' }],
            take: PER_KIND,
          })
        : [],
      can(user, 'purchases.view')
        ? db.supplier.findMany({
            where: { organizationId, OR: [{ name: contains }, { taxId: contains }, { contactName: contains }] },
            select: { id: true, name: true, taxId: true, contactName: true },
            orderBy: [{ name: 'asc' }],
            take: PER_KIND,
          })
        : [],
    ]);

    const hits: SearchHitDto[] = [
      ...workOrders.map((w) => ({
        kind: 'workOrder' as const,
        id: w.id,
        title: workOrderCode(w.number),
        subtitle: [vehicleTag(w.vehicle), w.customer.name, WORK_ORDER_STATUS_LABELS[w.status]].join(' · '),
      })),
      ...quotes.map((x) => ({
        kind: 'quote' as const,
        id: x.id,
        title: `${workOrderCode(x.workOrder.number)} · v${x.version}`,
        subtitle: [x.workOrder.customer.name, euros(x.total), QUOTE_STATUS_LABELS[x.status]].join(' · '),
      })),
      ...customers.map((c) => ({ kind: 'customer' as const, id: c.id, title: c.name, subtitle: c.taxId ?? c.phone })),
      ...vehicles.map((v) => ({
        kind: 'vehicle' as const,
        id: v.id,
        title: vehicleTag(v),
        subtitle: [[v.make, v.model].filter(Boolean).join(' '), v.customer?.name].filter(Boolean).join(' · ') || null,
      })),
      ...courtesy.map((v) => ({ kind: 'courtesyVehicle' as const, id: v.id, title: v.plate, subtitle: `${v.make} ${v.model}` })),
      ...invoices.map((i) => ({
        kind: 'invoice' as const,
        id: i.id,
        title: invoiceCode(i.series, i.number),
        subtitle: `${i.customer.name} · ${euros(i.total)}`,
      })),
      ...products.map((p) => ({ kind: 'product' as const, id: p.id, title: p.sku, subtitle: p.name })),
      ...machines.map((m) => ({ kind: 'machine' as const, id: m.id, title: m.code, subtitle: [`${m.make} ${m.model}`, m.serialNumber].filter(Boolean).join(' · ') })),
      ...contracts.map((c) => ({
        kind: 'fleetContract' as const,
        id: c.id,
        title: fleetContractCode(c.number),
        subtitle: `${c.customer.name} · ${c.machine.code} ${c.machine.make} ${c.machine.model}`,
      })),
      ...models.map((m) => ({ kind: 'catalogModel' as const, id: m.id, title: `${m.brand} ${m.model}`, subtitle: `${CATALOG_TYPE_LABELS[m.type]} · ${m.capacityKg} kg` })),
      ...offers.map((o) => ({ kind: 'machineOffer' as const, id: o.id, title: machineOfferCode(o.number), subtitle: [o.customer.name, ...new Set(o.lines.map((l) => `${l.model.brand} ${l.model.model}`))].join(' · ') })),
      ...employees.map((e) => ({ kind: 'employee' as const, id: e.id, title: e.name, subtitle: e.code })),
      ...suppliers.map((s) => ({ kind: 'supplier' as const, id: s.id, title: s.name, subtitle: s.contactName ?? s.taxId })),
    ];
    return { q, hits };
  }
}
