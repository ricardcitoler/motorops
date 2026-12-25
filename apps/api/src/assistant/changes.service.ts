import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma, type AssistantChange } from '@motorops/db';
import {
  can,
  CHANGE_DAYS,
  CHANGE_TYPES,
  createAppointmentSchema,
  createCustomerSchema,
  createMachineSchema,
  createProductSchema,
  createSupplierSchema,
  createTaskSchema,
  createVehicleSchema,
  createWorkOrderSchema,
  updateAppointmentSchema,
  updateCustomerSchema,
  updateMachineSchema,
  updateProductSchema,
  updateSupplierSchema,
  updateTaskSchema,
  updateVehicleSchema,
  updateWorkOrderSchema,
  zonedToUtc,
  type ChangeDto,
  type ChangeKind,
  type ChangeRow,
  type ChangeStatus,
  type ChangeType,
  type Permission,
  vehicleTag,
} from '@motorops/shared';
import { z } from 'zod';
import { AppointmentsService } from '../appointments/appointments.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CustomersService } from '../customers/customers.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { FleetService } from '../fleet/fleet.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { PurchasingService } from '../purchasing/purchasing.service.js';
import { VehiclesService } from '../vehicles/vehicles.service.js';
import { WorkOrdersService } from '../work-orders/work-orders.service.js';

/**
 * What can be proposed: the permission and the schema are those of the route the screen uses (a test compares them). Left out on
 * purpose: whatever editing cannot undo (deleting, issuing, collecting, moving stock, changing a work order's status) and people and settings.
 */
type Action = { permission: Permission; schema: z.ZodObject };
export const CHANGES: Record<ChangeType, { create: Action; update: Action; path: string; resource: string }> = {
  customer: { create: { permission: 'customers.manage', schema: createCustomerSchema }, update: { permission: 'customers.manage', schema: updateCustomerSchema }, path: '/clientes/', resource: 'Customer' },
  vehicle: { create: { permission: 'vehicles.manage', schema: createVehicleSchema }, update: { permission: 'vehicles.manage', schema: updateVehicleSchema }, path: '/vehiculos/', resource: 'Vehicle' },
  appointment: { create: { permission: 'appointments.manage', schema: createAppointmentSchema }, update: { permission: 'appointments.manage', schema: updateAppointmentSchema }, path: '/agenda', resource: 'Appointment' },
  workOrder: { create: { permission: 'workOrders.create', schema: createWorkOrderSchema }, update: { permission: 'workOrders.manage', schema: updateWorkOrderSchema }, path: '/ordenes/', resource: 'WorkOrder' },
  workTask: {
    create: { permission: 'workOrders.manage', schema: createTaskSchema.extend({ workOrderId: z.uuid() }) },
    // A mechanic only changes the status: the service checks it.
    update: { permission: 'workOrders.work', schema: updateTaskSchema },
    path: '/ordenes/',
    resource: 'WorkTask',
  },
  product: { create: { permission: 'inventory.manage', schema: createProductSchema }, update: { permission: 'inventory.manage', schema: updateProductSchema }, path: '/inventario/', resource: 'Product' },
  supplier: { create: { permission: 'purchases.manage', schema: createSupplierSchema }, update: { permission: 'purchases.manage', schema: updateSupplierSchema }, path: '/proveedores/', resource: 'Supplier' },
  machine: { create: { permission: 'fleet.manage', schema: createMachineSchema }, update: { permission: 'fleet.manage', schema: updateMachineSchema }, path: '/flota/', resource: 'Machine' },
};
export const canProposeChanges = (user: AuthUser | null) => CHANGE_TYPES.some((t) => can(user, CHANGES[t].create.permission) || can(user, CHANGES[t].update.permission));

/** How each field is shown; the rest is text. Those that depend on the type go as `type.field`. */
const KINDS: Record<string, ChangeKind> = {
  startAt: 'datetime', endAt: 'datetime', promisedAt: 'datetime',
  itvDueDate: 'date', nextServiceDate: 'date', acquisitionDate: 'date',
  costPrice: 'money', sellPrice: 'money', acquisitionCost: 'money', dailyRate: 'money', monthlyRate: 'money',
  billable: 'boolean', active: 'boolean', googleSync: 'boolean',
  priority: 'priority', preferredChannel: 'channel', locale: 'notificationLocale', powerSource: 'powerSource',
  'vehicle.kind': 'vehicleKind', 'machine.category': 'machineCategory', 'machine.status': 'machineStatus', 'appointment.status': 'appointmentStatus', 'workTask.status': 'taskStatus',
};
const kindOf = (type: ChangeType, field: string): ChangeKind => KINDS[`${type}.${field}`] ?? KINDS[field] ?? 'text';
const RELATIONS = ['customerId', 'vehicleId', 'supplierId', 'employeeId', 'liftId', 'workOrderId', 'appointmentId'] as const;
type Relation = (typeof RELATIONS)[number];
const isRelation = (field: string): field is Relation => (RELATIONS as readonly string[]).includes(field);

type Values = Record<string, unknown>;
const empty = (v: unknown) => v === undefined || v === null || v === '';
/** A person's unanswered proposals: so that a looping AI does not fill up the database. */
const MAX_PENDING = 50;

/** The fields of each type, with what is required and the lists of values, taken from the schema: the model reads them. */
function fieldsOf(schema: z.ZodObject, except: object = {}) {
  const { properties = {}, required = [] } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as { properties?: Record<string, object>; required?: string[] };
  return Object.entries(properties)
    .filter(([name]) => !(name in except))
    .map(([name, spec]) => {
      const values = /"enum":(\[[^\]]*\])/.exec(JSON.stringify(spec))?.[1];
      const list = values && (JSON.parse(values) as string[]);
      return `${name}${required.includes(name) ? '*' : ''}${list && list.length < 10 && !list.includes('yes') ? ` (${list.join('|')})` : ''}`;
    })
    .join(', ');
}
/** When editing, the same fields as when creating apply, except those named separately. */
export const FIELD_GUIDE = CHANGE_TYPES.map((t) => {
  const { create, update } = CHANGES[t];
  const only = fieldsOf(update.schema, create.schema.shape);
  return `- ${t}: ${fieldsOf(create.schema)}${only && `. Solo al editar: ${only}`}`;
}).join('\n');

export const proposeInput = z.object({
  action: z.enum(['create', 'update']).describe('`create`: uno nuevo; `update`: cambiar uno que ya existe'),
  type: z.enum(CHANGE_TYPES),
  id: z.string().max(200).nullable().default(null).describe('Con `update`, el `id` que devuelve search_records; con `create`, null'),
  // A list and not a free object: some providers drop objects without declared properties.
  fields: z.array(z.object({ field: z.string().max(40), value: z.string().max(5000).nullable().describe('Lo que ha dicho la persona o has leído; nunca un ejemplo') })).min(1).max(25).describe('Solo lo que se crea o cambia. `value` null vacía el campo'),
});

/** New records and edits proposed by an AI, saved only when the person confirms them in the web app, with their session. */
@Injectable()
export class ChangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly customers: CustomersService,
    private readonly vehicles: VehiclesService,
    private readonly appointments: AppointmentsService,
    private readonly workOrders: WorkOrdersService,
    private readonly inventory: InventoryService,
    private readonly purchasing: PurchasingService,
    private readonly fleet: FleetService,
  ) {}

  private get mine() {
    const { organizationId, id: userId } = this.auth.requireUser();
    return { organizationId, userId };
  }

  async propose({ type, action, ...input }: z.infer<typeof proposeInput>): Promise<ChangeDto> {
    // Small models sometimes put the `id` among the fields.
    const id = action === 'create' ? null : input.id || input.fields.find((f) => f.field === 'id')?.value || '';
    if (id !== null) assertId(type, id);
    const fields = input.fields.filter((f) => f.field !== 'id');
    const { permission, schema } = CHANGES[type][id ? 'update' : 'create'];
    this.require(permission);
    const unknown = fields.filter((f) => !(f.field in schema.shape)).map((f) => f.field);
    if (unknown.length) throw new BadRequestException(`${type} no tiene ${unknown.join(', ')}. Campos: ${fieldsOf(schema)}`);
    const timezone = await this.timezone();
    const given: Values = {};
    for (const { field, value } of fields) {
      if (value === null && !id) continue;
      if (value && isRelation(field)) assertId(field, value);
      given[field] = value === null ? null : read(kindOf(type, field), field, value, timezone);
    }
    const parsed = check(schema, given);
    const current = id ? await this.current(type, id) : null;
    const changed = Object.keys(given).filter((f) => !same(kindOf(type, f), current?.[f], parsed[f]));
    if (!changed.length) throw new BadRequestException('El registro ya tiene esos valores: no hay nada que cambiar');
    // A new record is stored whole; an edit, only with what changes.
    const values = Object.fromEntries(changed.map((f) => [f, parsed[f] ?? null]));
    const before = current && Object.fromEntries(changed.map((f) => [f, current[f] ?? null]));
    if (!id) {
      // When chaining requests, small models repeat the previous creation: the pending one is returned and the one just saved is rejected.
      const twin = await this.prisma.client.assistantChange.findFirst({
        where: { ...this.mine, recordType: type, before: { equals: Prisma.AnyNull }, input: { equals: json(values) }, status: { in: ['PENDING', 'SAVED'] }, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
        orderBy: { createdAt: 'desc' },
      });
      if (twin?.status === 'SAVED') throw new ConflictException(`Esa alta ya está guardada, con el id ${twin.recordId}: no la repitas`);
      if (twin) return this.toDto(twin);
    }
    const rows = await Promise.all(changed.map((f) => this.row(type, f, before?.[f], values[f])));

    if ((await this.prisma.client.assistantChange.count({ where: { ...this.mine, status: 'PENDING', createdAt: { gt: oldest() } } })) >= MAX_PENDING) {
      throw new ConflictException('There are too many unanswered proposals: the person has to save or discard some');
    }
    const saved = await this.prisma.client.assistantChange.create({
      data: { ...this.mine, recordType: type, recordId: id, label: current && labelOf(type, current), input: json(values), before: before ? json(before) : undefined, rows: json(rows) },
    });
    return this.toDto(saved);
  }

  async list(): Promise<ChangeDto[]> {
    const rows = await this.prisma.client.assistantChange.findMany({ where: { ...this.mine, status: 'PENDING', createdAt: { gt: oldest() } }, orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map((c) => this.toDto(c)));
  }

  async get(id: string) {
    return this.toDto(await this.find(id));
  }

  /** Only from the web app: the MCP key is not valid on this route and the model has no tool to call it. */
  async save(id: string): Promise<ChangeDto> {
    const change = await this.find(id);
    const type = change.recordType as ChangeType;
    const { permission, schema } = CHANGES[type][change.recordId ? 'update' : 'create'];
    this.require(permission);
    if (change.createdAt <= oldest()) throw new ConflictException('The proposal has expired: ask the assistant for it again');
    // It is marked before saving: with two simultaneous clicks, only one gets in.
    // ponytail: if the server goes down right here it is left as saved when it is not; a shared transaction would have to be passed through every service.
    await this.decide(id, 'PENDING', 'SAVED');
    let recordId: string;
    try {
      const input = check(schema, change.input as Values);
      if (change.recordId) {
        const current = await this.current(type, change.recordId);
        const moved = Object.entries(change.before as Values).some(([f, was]) => !same(kindOf(type, f), current[f], was));
        if (moved) throw new ConflictException('The record has changed since it was proposed: ask the assistant for it again');
      }
      recordId = await this.run(type, change.recordId, input);
    } catch (error) {
      await this.decide(id, 'SAVED', 'PENDING');
      throw error;
    }
    const { organizationId, userId } = this.mine;
    const [saved] = await this.prisma.client.$transaction([
      this.prisma.client.assistantChange.update({ where: { id }, data: { recordId } }),
      this.prisma.client.auditEvent.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: `assistant.${change.recordId ? 'update' : 'create'}`,
          resourceType: CHANGES[type].resource,
          resourceId: recordId,
          before: (change.before as Prisma.InputJsonValue | null) ?? undefined,
          after: change.input as Prisma.InputJsonValue,
        },
      }),
    ]);
    return this.toDto(saved, change.recordId ? 'update' : 'create');
  }

  async discard(id: string) {
    await this.find(id);
    await this.decide(id, 'PENDING', 'DISCARDED');
    return this.get(id);
  }

  /** How some proposals ended up, to remind the model. */
  async outcomes(ids: string[]) {
    const rows = ids.length ? await this.prisma.client.assistantChange.findMany({ where: { ...this.mine, id: { in: ids } } }) : [];
    const words: Record<string, string> = { PENDING: 'ya hecha y pendiente de que la persona la guarde, no la repitas', SAVED: 'ya guardada, no la repitas', DISCARDED: 'descartada' };
    return new Map(rows.map((c) => [c.id, `(Propuesta de ${c.before ? 'cambio' : 'alta'} de ${c.recordType}: ${words[c.status]}${c.recordId ? `; id ${c.recordId}` : ''})`]));
  }

  private async timezone() {
    const { timezone } = await this.prisma.client.organization.findUniqueOrThrow({ where: { id: this.mine.organizationId }, select: { timezone: true } });
    return timezone;
  }

  private require(permission: Permission) {
    if (!can(this.auth.requireUser(), permission)) throw new ForbiddenException('El usuario no tiene permiso para guardar ese cambio');
  }

  private async find(id: string) {
    const row = await this.prisma.client.assistantChange.findFirst({ where: { ...this.mine, id } });
    if (!row) throw new NotFoundException('Proposal not found');
    return row;
  }

  private async decide(id: string, from: ChangeStatus, to: ChangeStatus) {
    const { count } = await this.prisma.client.assistantChange.updateMany({ where: { ...this.mine, id, status: from }, data: { status: to, decidedAt: to === 'PENDING' ? null : new Date() } });
    if (!count) throw new ConflictException('That proposal has already been saved or discarded');
  }

  /** The record as this person sees it: the service applies workshop and scope (a mechanic, only their work orders). */
  private async current(type: ChangeType, id: string): Promise<Values> {
    const read = async (): Promise<object> => {
      switch (type) {
        case 'customer': return this.customers.get(id);
        case 'vehicle': return this.vehicles.get(id);
        case 'appointment': return this.appointments.get(id);
        case 'workOrder': return this.workOrders.get(id);
        case 'workTask': return (await this.task(id)).task;
        case 'product': return this.inventory.get(id);
        case 'supplier': return this.purchasing.getSupplier(id);
        case 'machine': return this.fleet.getMachine(id);
      }
    };
    return (await read()) as Values;
  }

  private async task(id: string) {
    const row = await this.prisma.client.workTask.findFirst({ where: { id, organizationId: this.mine.organizationId }, select: { workOrderId: true } });
    const order = row && (await this.workOrders.get(row.workOrderId));
    const task = order?.tasks.find((t) => t.id === id);
    if (!order || !task) throw new NotFoundException('Task not found');
    return { order, task };
  }

  /** The same service the screen calls: its rules, notifications and constraints are the usual ones. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- validated with the schema of its type
  private async run(type: ChangeType, id: string | null, input: any): Promise<string> {
    switch (type) {
      case 'customer': return (id ? await this.customers.update(id, input) : await this.customers.create(input)).id;
      case 'vehicle': return (id ? await this.vehicles.update(id, input) : await this.vehicles.create(input)).id;
      case 'appointment': return (id ? await this.appointments.update(id, input) : await this.appointments.create(input)).id;
      case 'workOrder': return (id ? await this.workOrders.update(id, input) : await this.workOrders.create(input)).id;
      case 'workTask': {
        if (id) {
          await this.workOrders.updateTask((await this.task(id)).order.id, id, input);
          return id;
        }
        const { workOrderId, ...task } = input;
        const known = new Set((await this.workOrders.get(workOrderId)).tasks.map((t) => t.id));
        const { tasks } = await this.workOrders.addTask(workOrderId, task);
        return tasks.find((t) => !known.has(t.id))!.id;
      }
      case 'product': return (id ? await this.inventory.update(id, input) : await this.inventory.create(input)).id;
      case 'supplier': return (id ? await this.purchasing.updateSupplier(id, input) : await this.purchasing.createSupplier(input)).id;
      case 'machine': return (id ? await this.fleet.updateMachine(id, input) : await this.fleet.createMachine(input)).id;
    }
  }

  private async row(type: ChangeType, field: string, before: unknown, after: unknown): Promise<ChangeRow> {
    const text = async (v: unknown) => (empty(v) ? null : isRelation(field) ? this.nameOf(field, String(v)) : String(v));
    return { field, kind: field === 'appointmentId' ? 'datetime' : kindOf(type, field), before: await text(before), after: await text(after) };
  }

  /** What the person recognises instead of the id; and also that it exists and belongs to their workshop. */
  private async nameOf(field: Relation, id: string): Promise<string> {
    const { organizationId } = this.mine;
    const where = { organizationId, id };
    const db = this.prisma.client;
    const find = async (): Promise<string | undefined> => {
      switch (field) {
        case 'customerId': return (await db.customer.findFirst({ where }))?.name;
        case 'supplierId': return (await db.supplier.findFirst({ where }))?.name;
        case 'employeeId': return (await db.employee.findFirst({ where }))?.name;
        case 'liftId': return (await db.lift.findFirst({ where }))?.name;
        case 'appointmentId': return (await db.appointment.findFirst({ where }))?.startAt.toISOString();
        case 'workOrderId': return (await this.workOrders.get(id)).code;
        case 'vehicleId': {
          const v = await db.vehicle.findFirst({ where });
          return v ? `${vehicleTag(v)} · ${v.make} ${v.model}` : undefined;
        }
      }
    };
    const name = await find();
    if (!name) throw new BadRequestException(`${field}: no hay ningún registro con ese id. Búscalo antes con search_records o list_records`);
    return name;
  }

  private async toDto(c: AssistantChange, action: ChangeDto['action'] = c.before ? 'update' : 'create'): Promise<ChangeDto> {
    const type = c.recordType as ChangeType;
    const { path } = CHANGES[type];
    // A task's page is its order's.
    const target = type === 'workTask' && c.recordId ? (await this.prisma.client.workTask.findFirst({ where: { id: c.recordId, organizationId: c.organizationId } }))?.workOrderId : c.recordId;
    return {
      id: c.id,
      type,
      action,
      label: c.label,
      rows: c.rows as unknown as ChangeRow[],
      status: c.status as ChangeStatus,
      expired: c.status === 'PENDING' && c.createdAt <= oldest(),
      notifies: type === 'appointment' && action === 'create',
      path: target ? (path.endsWith('/') ? path + target : path) : null,
      timeZone: await this.timezone(),
      createdAt: c.createdAt.toISOString(),
    };
  }
}

/** The ones that do not appear in the search. */
const HOW_TO_FIND: Record<string, string> = {
  machine: 'Búscalo ahora con list_records de type machine',
  appointment: 'Búscala ahora con list_records de type appointment',
  appointmentId: 'Búscala ahora con list_records de type appointment',
  workTask: 'Lee ahora su orden con get_record',
};
/** With a name instead of the id, the model gives up unless told how to go on. */
function assertId(what: string, value: string) {
  if (!z.uuid().safeParse(value).success) throw new BadRequestException(`${what}: «${value}» no es un \`id\`. ${HOW_TO_FIND[what] ?? 'Búscalo ahora con search_records, por su nombre, matrícula o código,'} y repite propose_change con el \`id\``);
}

const oldest = () => new Date(Date.now() - CHANGE_DAYS * 86_400_000);
const json = (v: object) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

function check(schema: z.ZodObject, value: Values): Values {
  const { success, data, error } = schema.safeParse(value);
  if (!success) throw new BadRequestException(`${z.prettifyError(error)}\nCampos: ${fieldsOf(schema)}`);
  return data;
}

/** The model writes everything as text, and times in the workshop's zone. */
function read(kind: ChangeKind, field: string, value: string, timezone: string): unknown {
  if (kind === 'boolean' && /^(true|false)$/.test(value)) return value === 'true';
  if (kind !== 'datetime') return value;
  // With a zone it would be ambiguous: small models add a Z to the local time.
  const local = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)(:00)?$/.exec(value);
  if (!local) throw new BadRequestException(`${field}: escribe la hora del taller como 2026-01-31T09:30, sin zona`);
  return zonedToUtc(`${local[1]}T${local[2]}`, timezone);
}

/** Whether two values are the same even if written differently ("12.5" and "12.50"). */
export function same(kind: ChangeKind, a: unknown, b: unknown) {
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  if (kind === 'datetime') return Date.parse(String(a)) === Date.parse(String(b));
  if (kind === 'money') return Number(a) === Number(b);
  return String(a) === String(b);
}

function labelOf(type: ChangeType, r: Values): string {
  const field = { customer: 'name', vehicle: 'plate', appointment: 'plate', workOrder: 'code', workTask: 'description', product: 'name', supplier: 'name', machine: 'code' } as const;
  return String(r[field[type]] ?? r.serial ?? r.vin ?? '');
}
