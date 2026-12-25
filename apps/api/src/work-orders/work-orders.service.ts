import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  can,
  canWorkTask,
  CLOSED_WORK_ORDER_STATUSES,
  findTransition,
  tagOf,
  workOrderCode,
  type CreateAssignmentInput,
  type CreateTaskInput,
  type CreateWorkOrderInput,
  type Page,
  type TransitionInput,
  type UpdateTaskInput,
  type UpdateWorkOrderInput,
  type WorkOrderDto,
  type WorkOrderQuery,
  type WorkOrderStatus,
  type WorkOrderSummaryDto,
} from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { inRange, orderOf, type SortMap } from '../database/list-query.js';
import { statusName } from '../i18n/errors.es.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { notifyStaff } from '../staff-notices/notify-staff.js';
import { olderFinished, workOrderScope, workOrderSearch } from './work-order.scope.js';

const summaryInclude = {
  vehicle: { select: { plate: true, vin: true, kind: true, make: true, model: true } },
  customer: { select: { name: true } },
  assignments: { include: { employee: { select: { code: true, name: true } } }, orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }] },
  workSessions: { where: { endedAt: null }, select: { endedAt: true, employee: { select: { name: true } } } },
} as const satisfies Prisma.WorkOrderInclude;

const detailInclude = {
  ...summaryInclude,
  tasks: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  transitions: { include: { actor: { select: { name: true } } }, orderBy: [{ at: 'asc' }, { id: 'asc' }] },
  workSessions: { select: { taskId: true, startedAt: true, endedAt: true, employee: { select: { name: true } } } },
  signatures: { omit: { image: true, terms: true }, include: { createdBy: { select: { name: true } } }, orderBy: { signedAt: 'asc' } },
} as const satisfies Prisma.WorkOrderInclude;

/** With the work order in quality control or closed, tasks are not touched: it has to be reopened first. */
export const LOCKED: readonly WorkOrderStatus[] = ['QUALITY_CHECK', ...CLOSED_WORK_ORDER_STATUSES];

/** Sortable columns of the work order list (`orden` in the URL). */
const WORK_ORDER_SORTS: SortMap<Prisma.WorkOrderOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  date: (dir) => [{ openedAt: dir }, { id: 'asc' }],
  plate: (dir) => [{ vehicle: { plate: { sort: dir, nulls: 'last' } } }, { id: 'asc' }],
  customer: (dir) => [{ customer: { name: dir } }, { id: 'asc' }],
  status: (dir) => [{ status: dir }, { openedAt: 'desc' }],
  // Without a promised date, last in both directions.
  promised: (dir) => [{ promisedAt: { sort: dir, nulls: 'last' } }, { openedAt: 'asc' }, { id: 'asc' }],
};

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly inventory: InventoryService,
    private readonly notifications: NotificationsService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private scope() {
    return workOrderScope(this.user);
  }

  async list(query: WorkOrderQuery): Promise<Page<WorkOrderSummaryDto>> {
    const { page, pageSize, q, status, vehicleId, customerId, open, late, finished, employeeId } = query;
    const where: Prisma.WorkOrderWhereInput = {
      AND: [
        this.scope(),
        status ? { status } : {},
        vehicleId ? { vehicleId } : {},
        customerId ? { customerId } : {},
        open ? { status: { notIn: ['DELIVERED', 'CANCELLED'] } } : {},
        late ? { promisedAt: { lt: new Date() }, status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] } } : {},
        finished === 'older' ? olderFinished() : finished === 'recent' ? { NOT: olderFinished() } : {},
        employeeId ? { assignments: employeeId === 'none' ? { none: {} } : { some: { employeeId } } } : {},
        inRange(query) ? { openedAt: inRange(query) } : {},
        workOrderSearch(q),
      ],
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.workOrder.findMany({
        where,
        include: summaryInclude,
        orderBy: orderOf(WORK_ORDER_SORTS, query, [{ openedAt: 'desc' }, { id: 'asc' }]),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.workOrder.count({ where }),
    ]);
    return { items: items.map((w) => toSummary(w, this.user)), total, page, pageSize };
  }

  async get(id: string): Promise<WorkOrderDto> {
    return toDetail(await this.find(id), this.user);
  }

  /** Opens the work order with the workshop's next number; if it comes from an appointment, marks it as received. */
  async create(input: CreateWorkOrderInput) {
    return this.get(await this.prisma.client.$transaction((tx) => this.open(tx, input)));
  }

  /** The work order within the caller's transaction (the reception also uses it); returns its id. */
  async open(tx: Prisma.TransactionClient, input: CreateWorkOrderInput) {
    const { organizationId, id: actorUserId } = this.user;
    const vehicle = await tx.vehicle.findUnique({ where: { organizationId_id: { organizationId, id: input.vehicleId } } });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    // The work order bills a customer, so the vehicle must have an owner.
    const { customerId } = vehicle;
    if (!customerId) throw new ConflictException('That vehicle has no customer yet: link one before opening the work order');
    if (input.appointmentId) {
      const arrived = await tx.appointment.updateMany({
        where: { organizationId, id: input.appointmentId, vehicleId: vehicle.id, status: 'SCHEDULED' },
        data: { status: 'ARRIVED' },
      });
      if (!arrived.count) throw new ConflictException('The appointment does not exist, is for another vehicle or is no longer scheduled');
    }
    // The UPDATE locks the workshop's row: two simultaneous creations cannot take the same number.
    const { workOrderSeq: number } = await tx.organization.update({
      where: { id: organizationId },
      data: { workOrderSeq: { increment: 1 } },
      select: { workOrderSeq: true },
    });
    const workOrder = await tx.workOrder.create({
      data: {
        organizationId,
        number,
        vehicleId: vehicle.id,
        customerId,
        appointmentId: input.appointmentId ?? null,
        complaint: input.complaint,
        odometerIn: input.odometerIn ?? null,
        priority: input.priority,
        promisedAt: input.promisedAt ?? null,
      },
    });
    await tx.workOrderTransition.create({
      data: { organizationId, workOrderId: workOrder.id, toStatus: 'DRAFT', actorUserId },
    });
    if (input.odometerIn != null && input.odometerIn > (vehicle.odometer ?? 0)) {
      await tx.vehicle.update({ where: { id: vehicle.id }, data: { odometer: input.odometerIn } });
    }
    return workOrder.id;
  }

  async update(id: string, input: UpdateWorkOrderInput) {
    const workOrder = await this.find(id);
    if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) throw new ConflictException('The work order is closed');
    const { organizationId } = this.user;
    const where = { organizationId_id: { organizationId, id } };
    const vehicleId = input.vehicleId ?? workOrder.vehicleId;
    await this.prisma.client.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({ where: { organizationId_id: { organizationId, id: vehicleId } } });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      let customerId: string | undefined;
      if (vehicleId !== workOrder.vehicleId) {
        if (!vehicle.customerId) throw new ConflictException('That vehicle has no customer yet: link one first');
        customerId = vehicle.customerId;
        const { _count: used } = await tx.workOrder.findUniqueOrThrow({
          where,
          select: { _count: { select: { quotes: true, invoices: true, signatures: true, courtesyLoans: true } } },
        });
        if (used.quotes || used.invoices || used.signatures || used.courtesyLoans) {
          throw new ConflictException('The work order already has quotes, invoices, signatures or a car on loan: its vehicle cannot be changed');
        }
      }
      await tx.workOrder.update({ where, data: { ...input, customerId } });
      if (input.odometerIn != null && input.odometerIn > (vehicle.odometer ?? 0)) {
        await tx.vehicle.update({ where: { id: vehicle.id }, data: { odometer: input.odometerIn } });
      }
    });
    return this.get(id);
  }

  async transition(id: string, input: TransitionInput) {
    const { organizationId, id: actorUserId } = this.user;
    const workOrder = await this.find(id);
    const from = workOrder.status;
    const rule = findTransition(from, input.to);
    if (!rule) {
      throw new ConflictException(
        `It cannot go from ${statusName(from)} to ${statusName(input.to)}`,
      );
    }
    if (!can(this.user, rule.permission)) throw new ForbiddenException('Your role cannot make this status change');
    if (rule.reason && !input.reason) throw new BadRequestException('Give the reason');

    const pendingTasks = workOrder.tasks.filter((t) => t.status !== 'DONE').length;
    if (input.to === 'PENDING_APPROVAL' && workOrder.tasks.length === 0) {
      throw new ConflictException('Add at least one task before asking for approval');
    }
    if ((input.to === 'QUALITY_CHECK' || input.to === 'COMPLETED') && pendingTasks > 0) {
      throw new ConflictException(`${pendingTasks} task(s) are not finished`);
    }
    // Open work sessions: pausing the work order closes them; to close or cancel it, they have to be stopped first.
    const openSessions = await this.prisma.client.workSession.count({ where: { organizationId, workOrderId: id, endedAt: null } });
    if (openSessions && (input.to === 'QUALITY_CHECK' || input.to === 'COMPLETED' || input.to === 'CANCELLED')) {
      throw new ConflictException(`${openSessions} work session(s) are open in this work order`);
    }
    // Parts: the work order is not closed with pending reservations; cancelling it releases them.
    const activeParts = await this.prisma.client.reservation.count({ where: { organizationId, workOrderId: id, status: 'ACTIVE' } });
    if (activeParts && (input.to === 'QUALITY_CHECK' || input.to === 'COMPLETED')) {
      throw new ConflictException(`${activeParts} part(s) are reserved but neither fitted nor released`);
    }
    const closeSessionsAs =
      input.to === 'ON_HOLD' ? 'WORK_ORDER_ON_HOLD' : input.to === 'PENDING_APPROVAL' ? 'APPROVAL_REQUIRED' : null;

    if (input.to === 'CANCELLED') {
      // An issued and uncorrected invoice still charges for the job: it is corrected before cancelling the work order.
      const invoiced = await this.prisma.client.invoice.count({
        where: { organizationId, workOrderId: id, status: 'ISSUED', rectifiesId: null, rectifications: { none: { status: 'ISSUED' } } },
      });
      if (invoiced) throw new ConflictException('The work order has an issued invoice: correct it before cancelling the work order');
    }
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      // Optimistic locking: if another user changed the status in the meantime, 409 instead of overwriting it.
      const changed = await tx.workOrder.updateMany({
        where: { organizationId, id, status: from },
        data: {
          status: input.to,
          holdReason: input.to === 'ON_HOLD' ? input.holdReason : null,
          closedAt: input.to === 'DELIVERED' || input.to === 'CANCELLED' ? now : null,
        },
      });
      if (!changed.count) throw new ConflictException('The work order has changed in the meantime; reload the page');
      if (closeSessionsAs) {
        await tx.workSession.updateMany({
          where: { organizationId, workOrderId: id, endedAt: null },
          data: { endedAt: now, closingReason: closeSessionsAs, endedByUserId: actorUserId },
        });
      }
      if (input.to === 'CANCELLED') await this.inventory.releaseAll(tx, id);
      if (input.to === 'COMPLETED') await this.notifications.enqueue(tx, organizationId, 'VEHICLE_READY', id);
      if (input.to === 'APPROVED') {
        await tx.workTask.updateMany({
          where: { organizationId, workOrderId: id, billable: true, approvedAt: null },
          data: { approvedAt: now },
        });
      }
      await tx.workOrderTransition.create({
        data: {
          organizationId,
          workOrderId: id,
          fromStatus: from,
          toStatus: input.to,
          reason: input.reason ?? null,
          holdReason: input.to === 'ON_HOLD' ? input.holdReason : null,
          actorUserId,
          at: now,
        },
      });
      const event = { organizationId, workOrderId: id, actor: this.user };
      if (input.to === 'APPROVED') await notifyStaff(tx, 'WORK_APPROVED', event, { assigned: true });
      if (input.to === 'ON_HOLD' || input.to === 'QUALITY_CHECK') await notifyStaff(tx, input.to, event, { permission: 'workOrders.manage' });
      if (input.to === 'COMPLETED') await notifyStaff(tx, 'COMPLETED', event, { permission: 'workOrders.deliver' });
    });
    return this.get(id);
  }

  async addTask(id: string, input: CreateTaskInput) {
    const workOrder = await this.find(id);
    if (LOCKED.includes(workOrder.status)) throw new ConflictException('Reopen the work order to change its tasks');
    await this.prisma.client.workTask.create({
      data: { ...input, organizationId: this.user.organizationId, workOrderId: id },
    });
    return this.get(id);
  }

  /**
   * The mechanic (without workOrders.manage) only changes the status of tasks on their work orders.
   * A chargeable task is not worked on without approval; non-chargeable ones (diagnosis) are, during the diagnosis.
   */
  async updateTask(id: string, taskId: string, input: UpdateTaskInput) {
    const { organizationId } = this.user;
    const workOrder = await this.find(id);
    const task = workOrder.tasks.find((t) => t.id === taskId);
    if (!task) throw new NotFoundException('Task not found');

    const { status, ...details } = input;
    const editsDetails = Object.values(details).some((v) => v !== undefined);
    if (editsDetails && !can(this.user, 'workOrders.manage')) throw new ForbiddenException('You can only change the status');
    if (LOCKED.includes(workOrder.status)) throw new ConflictException('Reopen the work order to change its tasks');

    const billable = details.billable ?? task.billable;
    // Changing what is done or whether it is charged invalidates that task's previous approval.
    const scopeChanged =
      (details.description !== undefined && details.description !== task.description) || billable !== task.billable;
    const approvedAt = scopeChanged ? null : task.approvedAt;

    if (status && status !== task.status) {
      if (!canWorkTask(workOrder.status, { billable, approvedAt })) {
        throw new ConflictException(
          billable && !approvedAt && workOrder.status === 'IN_PROGRESS'
            ? 'Chargeable task without the customer\'s approval'
            : `Work cannot be done on a work order with status ${statusName(workOrder.status)}`,
        );
      }
    }

    await this.prisma.client.workTask.update({
      where: { organizationId_id: { organizationId, id: taskId } },
      data: { ...details, status, approvedAt: billable ? approvedAt : null },
    });
    return this.get(id);
  }

  /** With logged time it is not deleted: the foreign key (Restrict) prevents it and the filter turns it into 409. */
  async removeTask(id: string, taskId: string) {
    const { organizationId } = this.user;
    const workOrder = await this.find(id);
    if (LOCKED.includes(workOrder.status)) throw new ConflictException('Reopen the work order to change its tasks');
    await this.prisma.client.$transaction(async (tx) => {
      await tx.assignment.deleteMany({ where: { organizationId, workOrderId: id, taskId } });
      const deleted = await tx.workTask.deleteMany({ where: { organizationId, workOrderId: id, id: taskId } });
      if (!deleted.count) throw new NotFoundException('Task not found');
    });
  }

  async assign(id: string, input: CreateAssignmentInput) {
    const { organizationId, id: assignedByUserId } = this.user;
    const workOrder = await this.find(id);
    if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) throw new ConflictException('The work order is closed');
    if (input.taskId && !workOrder.tasks.some((t) => t.id === input.taskId)) throw new NotFoundException('Task not found');
    const employee = await this.prisma.client.employee.findUnique({
      where: { organizationId_id: { organizationId, id: input.employeeId } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    if (!employee.active) throw new ConflictException('The employee is no longer active');
    await this.prisma.client.$transaction(async (tx) => {
      await tx.assignment.create({ data: { organizationId, workOrderId: id, taskId: input.taskId ?? null, employeeId: employee.id, assignedByUserId } });
      await notifyStaff(tx, 'ASSIGNED', { organizationId, workOrderId: id, actor: this.user }, { employeeIds: [employee.id] });
    });
    return this.get(id);
  }

  async unassign(id: string, assignmentId: string) {
    const workOrder = await this.find(id);
    if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) throw new ConflictException('The work order is closed');
    const deleted = await this.prisma.client.assignment.deleteMany({
      where: { organizationId: this.user.organizationId, workOrderId: id, id: assignmentId },
    });
    if (!deleted.count) throw new NotFoundException('Assignment not found');
  }

  private async find(id: string) {
    const workOrder = await this.prisma.client.workOrder.findFirst({
      where: { AND: [this.scope(), { id }] },
      include: detailInclude,
    });
    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }
}

type SummaryRow = Prisma.WorkOrderGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.WorkOrderGetPayload<{ include: typeof detailInclude }>;

const toSummary = (w: SummaryRow, user: AuthUser): WorkOrderSummaryDto => ({
  id: w.id,
  number: w.number,
  code: workOrderCode(w.number),
  status: w.status,
  priority: w.priority,
  vehicleId: w.vehicleId,
  ...tagOf(w.vehicle),
  vehicleKind: w.vehicle.kind,
  vehicleLabel: `${w.vehicle.make} ${w.vehicle.model}`,
  customerId: w.customerId,
  customerName: w.customer.name,
  complaint: w.complaint,
  diagnosis: w.diagnosis,
  odometerIn: w.odometerIn,
  openedAt: w.openedAt.toISOString(),
  closedAt: w.closedAt?.toISOString() ?? null,
  promisedAt: w.promisedAt?.toISOString() ?? null,
  late: !!w.promisedAt && w.promisedAt < new Date() && !CLOSED_WORK_ORDER_STATUSES.includes(w.status),
  holdReason: w.holdReason,
  team: [...new Set(w.assignments.map((a) => a.employee.name))],
  workingNow: can(user, 'time.viewAll') ? [...new Set(w.workSessions.filter((s) => !s.endedAt).map((s) => s.employee.name))] : [],
});

const seconds = (sessions: DetailRow['workSessions'], now = Date.now()) =>
  Math.round(sessions.reduce((sum, s) => sum + ((s.endedAt?.getTime() ?? now) - s.startedAt.getTime()), 0) / 1000);

const toDetail = (w: DetailRow, user: AuthUser): WorkOrderDto => ({
  ...toSummary(w, user),
  workedSeconds: seconds(w.workSessions),
  appointmentId: w.appointmentId,
  tasks: w.tasks.map((t) => ({
    id: t.id,
    description: t.description,
    status: t.status,
    estimatedMinutes: t.estimatedMinutes,
    billable: t.billable,
    approvedAt: t.approvedAt?.toISOString() ?? null,
    workedSeconds: seconds(w.workSessions.filter((s) => s.taskId === t.id)),
  })),
  assignments: w.assignments.map((a) => ({
    id: a.id,
    employeeId: a.employeeId,
    employeeCode: a.employee.code,
    employeeName: a.employee.name,
    taskId: a.taskId,
    assignedAt: a.assignedAt.toISOString(),
  })),
  transitions: w.transitions.map((t) => ({
    id: t.id,
    fromStatus: t.fromStatus,
    toStatus: t.toStatus,
    reason: t.reason,
    holdReason: t.holdReason,
    actorName: t.actor?.name ?? null,
    at: t.at.toISOString(),
  })),
  signatures: w.signatures.map((s) => ({
    id: s.id,
    kind: s.kind,
    signerName: s.signerName,
    signerTaxId: s.signerTaxId,
    odometer: s.odometer,
    damages: s.damages,
    signedAt: s.signedAt.toISOString(),
    createdByName: s.createdBy.name,
  })),
});
