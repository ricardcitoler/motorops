import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  dateInZone,
  interventionCode,
  INTERVENTION_REPORT_TITLE,
  INTERVENTION_SIGNATURE_TERMS,
  INTERVENTION_TRANSITIONS,
  invoiceCode,
  type CompleteInterventionInput,
  type CreateInterventionInput,
  type InterventionDto,
  type InterventionPartInput,
  type InterventionQuery,
  type Page,
  type SignInterventionInput,
  type UpdateInterventionInput,
  serviceDue,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { isUsableSignature } from '../work-orders/signature-image.js';
import { renderSignaturePdf } from '../work-orders/signatures.js';
import { orderOf, type SortMap } from '../database/list-query.js';

type Tx = Prisma.TransactionClient;

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const fromDate = (d: Date) => d.toISOString().slice(0, 10);
const optDate = (day: string | null | undefined) => (day === undefined ? undefined : day === null ? null : toDate(day));

const SORTS: SortMap<Prisma.MachineInterventionOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  machine: (dir) => [{ machine: { code: dir } }, { number: 'desc' }],
  kind: (dir) => [{ kind: dir }, { number: 'desc' }],
  status: (dir) => [{ status: dir }, { number: 'desc' }],
  plannedFor: (dir) => [{ plannedFor: { sort: dir, nulls: 'last' } }, { number: 'desc' }],
  completedAt: (dir) => [{ completedAt: { sort: dir, nulls: 'last' } }, { number: 'desc' }],
};

const include = {
  machine: { select: { code: true, make: true, model: true, hourMeter: true } },
  reportedBy: { select: { name: true } },
  customer: { select: { name: true } },
  signature: { select: { signerName: true, remarks: true, signedAt: true } },
  invoices: { where: { rectifiesId: null }, select: { id: true, series: true, number: true } },
  technicians: { include: { employee: { select: { name: true } } }, orderBy: { employee: { name: 'asc' } } },
  parts: { include: { product: { select: { sku: true, name: true, unit: true } } }, orderBy: { product: { sku: 'asc' } } },
} as const satisfies Prisma.MachineInterventionInclude;

type Row = Prisma.MachineInterventionGetPayload<{ include: typeof include }>;

/** Repairs and maintenance of the fleet's machines (see docs/adr/0011-*). */
@Injectable()
export class InterventionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly inventory: InventoryService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  async list(query: InterventionQuery): Promise<Page<InterventionDto>> {
    const { page, pageSize, q, machineId, kind, status, open, plannedOn } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const code = q ? /^(?:IM-?)?0*(\d{1,9})$/i.exec(q.trim()) : null;
    const where: Prisma.MachineInterventionWhereInput = {
      organizationId: this.user.organizationId,
      ...(machineId && { machineId }),
      ...(kind && { kind }),
      ...(status && { status }),
      ...(open === 'true' && { status: { in: ['PLANNED', 'IN_PROGRESS'] } }),
      ...(open === 'false' && { status: { in: ['DONE', 'CANCELLED'] } }),
      ...(plannedOn && { plannedFor: toDate(plannedOn) }),
      ...(query.from || query.to ? { OR: undefined, AND: [{ OR: [{ plannedFor: this.range(query) }, { completedAt: this.range(query) }] }] } : {}),
      ...(q && {
        OR: [
          ...(code ? [{ number: Number(code[1]) }] : []),
          { fault: contains },
          { work: contains },
          { machine: { code: contains } },
          { machine: { make: contains } },
          { machine: { model: contains } },
        ],
      }),
    };
    const [items, total, today] = await Promise.all([
      this.db.machineIntervention.findMany({
        where,
        include,
        orderBy: orderOf(SORTS, query, [{ number: 'desc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.machineIntervention.count({ where }),
      this.today(),
    ]);
    return { items: items.map((row) => this.dto(row, today)), total, page, pageSize };
  }

  async get(id: string) {
    return this.dto(await this.find(id), await this.today());
  }

  async create(input: CreateInterventionInput) {
    const { machineId, technicianIds, ...rest } = input;
    await this.assertMachine(machineId);
    await this.assertPeople(rest.reportedById, technicianIds);
    await this.assertCustomer(rest.customerId);
    const customerId = rest.customerId ?? (await this.contractCustomer(machineId));
    const row = await this.db.$transaction(async (tx) => {
      const created = await tx.machineIntervention.create({
        data: {
          ...rest,
          organizationId: this.user.organizationId,
          machineId,
          customerId,
          number: await this.nextNumber(tx),
          plannedFor: optDate(rest.plannedFor),
          nextDueOn: optDate(rest.nextDueOn),
          createdById: this.user.id,
        },
      });
      if (technicianIds?.length) {
        await tx.machineInterventionTechnician.createMany({
          data: technicianIds.map((employeeId) => ({ organizationId: this.user.organizationId, interventionId: created.id, employeeId })),
        });
      }
      return tx.machineIntervention.findUniqueOrThrow({ where: { organizationId_id: { organizationId: this.user.organizationId, id: created.id } }, include });
    });
    return this.dto(row, await this.today());
  }

  async update(id: string, input: UpdateInterventionInput) {
    const current = await this.find(id);
    if (current.status === 'DONE' || current.status === 'CANCELLED') throw new ConflictException('The job is already closed');
    const { technicianIds, ...rest } = input;
    await this.assertPeople(rest.reportedById, technicianIds);
    await this.assertCustomer(rest.customerId);
    if (rest.nextDueOn && current.kind === 'REPAIR') {
      throw new UnprocessableEntityException('The next service is set in a service, not in a repair');
    }
    const row = await this.db.$transaction(async (tx) => {
      if (technicianIds) {
        await tx.machineInterventionTechnician.deleteMany({ where: { organizationId: this.user.organizationId, interventionId: id } });
        await tx.machineInterventionTechnician.createMany({
          data: technicianIds.map((employeeId) => ({ organizationId: this.user.organizationId, interventionId: id, employeeId })),
        });
      }
      return tx.machineIntervention.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id } },
        data: { ...rest, plannedFor: optDate(rest.plannedFor), nextDueOn: optDate(rest.nextDueOn) },
        include,
      });
    });
    return this.dto(row, await this.today());
  }

  /** Starts the job: leaves the machine in the workshop while it lasts. */
  async start(id: string) {
    const current = await this.find(id);
    this.assertTransition(current.status, 'start');
    await this.db.$transaction(async (tx) => {
      await tx.machineIntervention.update({
        where: { organizationId_id: { organizationId: this.user.organizationId, id } },
        data: { status: 'IN_PROGRESS', startedAt: new Date() },
      });
      await this.setMachineStatus(tx, current.machineId, 'MAINTENANCE');
    });
    return this.get(id);
  }

  /**
   * Closes the intervention: deducts the recorded parts from the warehouse, raises the machine's hour meter,
   * makes it available again and, if it is a maintenance with a next date, leaves the next one already planned.
   */
  async complete(id: string, input: CompleteInterventionInput) {
    const current = await this.find(id);
    this.assertTransition(current.status, 'complete');
    if (current.kind === 'REPAIR' && input.nextDueOn) {
      throw new UnprocessableEntityException('The next service is set in a service, not in a repair');
    }
    const completedOn = input.completedOn ?? (await this.today());
    const hourMeter = input.hourMeter ?? current.hourMeter;
    const nextDueOn = input.nextDueOn ?? (current.nextDueOn ? fromDate(current.nextDueOn) : null);
    const { organizationId } = this.user;

    await this.inventory.machineConsumption(input.idempotencyKey, `Intervención ${interventionCode(current.number)}`, async (tx, consume) => {
      for (const part of current.parts) {
        const unitCost = await consume({ productId: part.productId, quantity: part.quantity.toString(), interventionId: id });
        await tx.machineInterventionPart.update({ where: { organizationId_id: { organizationId, id: part.id } }, data: { unitCost } });
      }
      await tx.machineIntervention.update({
        where: { organizationId_id: { organizationId, id } },
        data: {
          status: 'DONE',
          completedAt: new Date(`${completedOn}T12:00:00Z`),
          startedAt: current.startedAt ?? new Date(`${completedOn}T12:00:00Z`),
          work: input.work ?? current.work,
          minutes: input.minutes ?? current.minutes,
          // A maintenance planned months ago belongs to the customer who has the machine now.
          customerId: current.customerId ?? (await this.contractCustomer(current.machineId, tx)),
          hourMeter,
          nextDueOn: optDate(nextDueOn),
          nextDueHours: input.nextDueHours ?? current.nextDueHours,
        },
      });
      if (hourMeter !== null && hourMeter > (current.machine.hourMeter ?? -1)) {
        await tx.machine.update({ where: { organizationId_id: { organizationId, id: current.machineId } }, data: { hourMeter } });
      }
      await this.setMachineStatus(tx, current.machineId, 'AVAILABLE');
      // The next maintenance is planned, so that it shows in the calendar and alerts the workshop.
      const nextDueHours = input.nextDueHours ?? current.nextDueHours;
      if (current.kind === 'MAINTENANCE' && (nextDueOn || nextDueHours)) {
        await tx.machineIntervention.create({
          data: {
            organizationId,
            machineId: current.machineId,
            number: await this.nextNumber(tx),
            kind: 'MAINTENANCE',
            status: 'PLANNED',
            place: 'WORKSHOP',
            plannedFor: optDate(nextDueOn),
            fault: `Mantenimiento programado tras ${interventionCode(current.number)}`,
            dueHours: nextDueHours,
            createdById: this.user.id,
          },
        });
      }
    });
    return this.get(id);
  }

  async cancel(id: string) {
    const current = await this.find(id);
    this.assertTransition(current.status, 'cancel');
    await this.db.$transaction(async (tx) => {
      await tx.machineIntervention.update({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, data: { status: 'CANCELLED' } });
      if (current.status === 'IN_PROGRESS') await this.setMachineStatus(tx, current.machineId, 'AVAILABLE');
    });
    return this.get(id);
  }

  // Parts recorded in the intervention: they leave the warehouse when it is closed.

  async addPart(id: string, input: InterventionPartInput) {
    const current = await this.find(id);
    if (current.status === 'DONE' || current.status === 'CANCELLED') throw new ConflictException('The job is already closed');
    const product = await this.db.product.count({ where: { organizationId: this.user.organizationId, id: input.productId } });
    if (!product) throw new NotFoundException('Part not found');
    await this.db.machineInterventionPart.create({
      data: { organizationId: this.user.organizationId, interventionId: id, productId: input.productId, quantity: input.quantity },
    });
    return this.get(id);
  }

  async removePart(id: string, partId: string) {
    const current = await this.find(id);
    if (current.status === 'DONE' || current.status === 'CANCELLED') throw new ConflictException('The job is already closed');
    const { count } = await this.db.machineInterventionPart.deleteMany({ where: { organizationId: this.user.organizationId, interventionId: id, id: partId } });
    if (!count) throw new NotFoundException('Part not found');
    return this.get(id);
  }

  // Job sheet for the customer (docs/adr/0051)

  /** Only with the job closed: from then on it cannot be edited, so what was signed cannot change. */
  async sign(id: string, input: SignInterventionInput) {
    const current = await this.find(id);
    if (current.status !== 'DONE') throw new ConflictException('Close the job first: the customer signs what has been done');
    const image = Buffer.from(input.image.slice(input.image.indexOf(',') + 1), 'base64');
    if (!isUsableSignature(image)) throw new UnprocessableEntityException('The signature is not a valid PNG image');
    const { organizationId, id: userId } = this.user;
    await this.db.$transaction(async (tx) => {
      await tx.machineInterventionSignature.create({
        data: { organizationId, interventionId: id, signerName: input.signerName, signerTaxId: input.signerTaxId ?? null, remarks: input.remarks ?? null, terms: INTERVENTION_SIGNATURE_TERMS, image, createdByUserId: userId },
      });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId: userId, action: 'signature.intervention', resourceType: 'MachineIntervention', resourceId: id, after: { signerName: input.signerName } },
      });
    });
    return this.get(id);
  }

  async reportPdf(id: string) {
    const { organizationId } = this.user;
    const i = await this.find(id);
    if (i.status !== 'DONE') throw new ConflictException('The job sheet is created once the job is closed');
    const [org, signature] = await Promise.all([
      this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, include: { logo: true } }),
      this.db.machineInterventionSignature.findUnique({ where: { organizationId_interventionId: { organizationId, interventionId: id } } }),
    ]);
    const facts: [string, string | null | undefined | false][] = [
      ['Parte', interventionCode(i.number)],
      ['Cliente', i.customer?.name],
      ['Máquina', `${i.machine.code} · ${i.machine.make} ${i.machine.model}${i.machine.serialNumber ? ` · N.º de serie ${i.machine.serialNumber}` : ''}`],
      ['Dónde', i.placeDetail ?? (i.place === 'WORKSHOP' && 'En el taller')],
      ['Fecha', i.completedAt && new Intl.DateTimeFormat('es-ES', { timeZone: org.timezone, dateStyle: 'long' }).format(i.completedAt)],
      ['Avería o motivo', i.fault],
      ['Trabajo realizado', i.work],
      ['Horas de la máquina', i.hourMeter !== null && new Intl.NumberFormat('es-ES').format(i.hourMeter)],
      ['Mano de obra', i.minutes ? `${Math.floor(i.minutes / 60)} h ${i.minutes % 60} min` : null],
      ['Lo hicieron', i.technicians.map((t) => t.employee.name).join(', ')],
      ['Recambios', i.parts.map((p) => `${p.quantity.toString().replace('.', ',')} ${p.product.unit} · ${p.product.sku} ${p.product.name}`).join('\n')],
      ['Observaciones', signature?.remarks],
    ];
    const bytes = await renderSignaturePdf({
      logo: org.logo?.data,
      title: INTERVENTION_REPORT_TITLE,
      workshop: [org.legalName || org.name, org.taxId && `NIF/CIF: ${org.taxId}`, org.address].filter(Boolean) as string[],
      facts: facts.filter((f): f is [string, string] => !!f[1]),
      signature: signature && {
        terms: signature.terms,
        signer: `${signature.signerName}${signature.signerTaxId ? ` · ${signature.signerTaxId}` : ''}`,
        signedAt: new Intl.DateTimeFormat('es-ES', { timeZone: org.timezone, dateStyle: 'long', timeStyle: 'short' }).format(signature.signedAt),
        image: Buffer.from(signature.image),
      },
    });
    return { bytes, filename: `${interventionCode(i.number)}.pdf` };
  }

  // Helpers

  /** Who has the machine on contract right now. */
  private async contractCustomer(machineId: string, db: Tx = this.db) {
    const contract = await db.fleetContract.findFirst({ where: { organizationId: this.user.organizationId, machineId, status: 'ACTIVE' }, select: { customerId: true }, orderBy: { startDate: 'desc' } });
    return contract?.customerId ?? null;
  }

  private async assertCustomer(customerId: string | null | undefined) {
    if (customerId && !(await this.db.customer.count({ where: { organizationId: this.user.organizationId, id: customerId } }))) throw new NotFoundException('Customer not found');
  }

  private range(query: InterventionQuery) {
    return { ...(query.from && { gte: new Date(query.from) }), ...(query.to && { lt: new Date(query.to) }) };
  }

  private assertTransition(status: Row['status'], action: 'start' | 'complete' | 'cancel') {
    if (!INTERVENTION_TRANSITIONS[status].includes(action)) throw new ConflictException('The job does not allow that action in its status');
  }

  /** Never overwrites ON_CONTRACT or SOLD: contracts handle those. */
  private async setMachineStatus(tx: Tx, machineId: string, status: 'MAINTENANCE' | 'AVAILABLE') {
    await tx.machine.updateMany({
      where: { organizationId: this.user.organizationId, id: machineId, status: { in: status === 'MAINTENANCE' ? ['AVAILABLE', 'REVIEW'] : ['MAINTENANCE'] } },
      data: { status },
    });
  }

  /** With the workshop locked until the end of the transaction, two simultaneous creations do not get the same number. */
  private async nextNumber(tx: Tx) {
    // NO KEY: it does not clash with rows this or another transaction has already created for the workshop (their foreign key locks it in KEY SHARE).
    await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE id = ${this.user.organizationId}::uuid FOR NO KEY UPDATE`;
    const last = await tx.machineIntervention.findFirst({
      where: { organizationId: this.user.organizationId },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    return (last?.number ?? 0) + 1;
  }

  private async find(id: string) {
    const row = await this.db.machineIntervention.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: { ...include, machine: { select: { code: true, make: true, model: true, hourMeter: true, serialNumber: true } } },
    });
    if (!row) throw new NotFoundException('Job not found');
    return row;
  }

  private async assertMachine(machineId: string) {
    const exists = await this.db.machine.count({ where: { organizationId: this.user.organizationId, id: machineId } });
    if (!exists) throw new NotFoundException('Machine not found');
  }

  private async assertPeople(reportedById: string | null | undefined, technicianIds: string[] | undefined) {
    const ids = [...new Set([...(technicianIds ?? []), ...(reportedById ? [reportedById] : [])])];
    if (!ids.length) return;
    const found = await this.db.employee.count({ where: { organizationId: this.user.organizationId, id: { in: ids } } });
    if (found !== ids.length) throw new NotFoundException('Employee not found');
  }

  private async today() {
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { timezone: true } });
    return dateInZone(new Date(), timezone);
  }

  private dto(row: Row, today: string): InterventionDto {
    const showCost = can(this.user, 'fleet.viewCost');
    const parts = row.parts.map((p) => ({
      id: p.id,
      productId: p.productId,
      sku: p.product.sku,
      name: p.product.name,
      unit: p.product.unit,
      quantity: p.quantity.toString(),
      unitCost: showCost ? (p.unitCost?.toFixed(2) ?? null) : null,
    }));
    const partsCost = row.parts.reduce((sum, p) => sum + Number(p.unitCost ?? 0) * Number(p.quantity), 0);
    const plannedFor = row.plannedFor ? fromDate(row.plannedFor) : null;
    return {
      id: row.id,
      code: interventionCode(row.number),
      machineId: row.machineId,
      machineCode: row.machine.code,
      machineName: `${row.machine.make} ${row.machine.model}`,
      kind: row.kind,
      status: row.status,
      place: row.place,
      placeDetail: row.placeDetail,
      plannedFor,
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      fault: row.fault,
      work: row.work,
      reportedById: row.reportedById,
      reportedByName: row.reportedBy?.name ?? row.reportedByName,
      hourMeter: row.hourMeter,
      minutes: row.minutes,
      externalCost: showCost ? (row.externalCost?.toFixed(2) ?? null) : null,
      nextDueOn: row.nextDueOn ? fromDate(row.nextDueOn) : null,
      nextDueHours: row.nextDueHours,
      dueHours: row.dueHours,
      notes: row.notes,
      technicians: row.technicians.map((t) => ({ employeeId: t.employeeId, name: t.employee.name })),
      parts,
      totalCost: showCost ? (partsCost + Number(row.externalCost ?? 0)).toFixed(2) : null,
      overdue: (row.status === 'PLANNED' || row.status === 'IN_PROGRESS') && serviceDue({ plannedFor, dueHours: row.dueHours }, row.machine.hourMeter, today) === 'OVERDUE',
      customerId: row.customerId,
      customerName: row.customer?.name ?? null,
      signature: row.signature && { signerName: row.signature.signerName, remarks: row.signature.remarks, signedAt: row.signature.signedAt.toISOString() },
      invoice: can(this.user, 'billing.view') && row.invoices[0] ? { id: row.invoices[0].id, code: invoiceCode(row.invoices[0].series, row.invoices[0].number) } : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
