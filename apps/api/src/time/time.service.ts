import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  canWorkTask,
  CLOSED_WORK_ORDER_STATUSES,
  dateInZone,
  formatDuration,
  workOrderCode,
  zonedToUtc,
  type AddAttendanceInput,
  type AddSessionInput,
  type AttendanceDto,
  type ClockInput,
  type CorrectAttendanceInput,
  type CorrectSessionInput,
  type CreateShiftInput,
  type ShiftDto,
  type StartSessionInput,
  type StopSessionInput,
  type TimeCorrectionDto,
  type TimeQuery,
  type WorkdayDto,
  type WorkSessionDto,
  tagOf,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';

const sessionInclude = {
  employee: { select: { name: true } },
  workOrder: { select: { number: true, vehicle: { select: { plate: true, vin: true } } } },
  task: { select: { description: true } },
} as const satisfies Prisma.WorkSessionInclude;

const attendanceInclude = {
  employee: { select: { name: true } },
  breaks: { orderBy: [{ startAt: 'asc' }, { id: 'asc' }] },
} as const satisfies Prisma.AttendanceInclude;

type SessionRow = Prisma.WorkSessionGetPayload<{ include: typeof sessionInclude }>;
type AttendanceRow = Prisma.AttendanceGetPayload<{ include: typeof attendanceInclude }>;

const times = (a: { clockIn: Date; breaks: { startAt: Date; endAt: Date | null }[] }) => [a.clockIn, ...a.breaks.flatMap((b) => [b.startAt, b.endAt])];

/**
 * The time of a clock event, never earlier than the previous one. Two sent in a row when the network returns can cross by a few seconds because of
 * how long each takes: it is adjusted. More than a minute is no longer that, and it is rejected.
 */
export function inOrder(at: Date, previous: (Date | null | undefined)[]) {
  const last = Math.max(0, ...previous.map((d) => d?.getTime() ?? 0));
  if (at.getTime() >= last) return at;
  if (last - at.getTime() > 60_000) throw new ConflictException('That time is before your last clock entry');
  return new Date(last);
}

/**
 * Attendance (clock-ins and breaks) and logged time (work sessions).
 * Each user clocks in and opens sessions only as their own employee record.
 * Corrections require a permission and a reason, and leave the previous values in AuditEvent.
 */
@Injectable()
export class TimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private myEmployee() {
    const { organizationId, id } = this.user;
    return this.prisma.client.employee.findFirst({ where: { organizationId, active: true, membership: { userId: id } } });
  }

  private async requireEmployee() {
    const employee = await this.myEmployee();
    if (!employee) throw new ConflictException('Your user has no active employee record in this workshop');
    return employee;
  }

  /** Without permission to see the whole workshop, any query is limited to one's own record. */
  private async employeeFilter(employeeId?: string) {
    if (can(this.user, 'time.viewAll')) return employeeId ? { employeeId } : {};
    const own = await this.myEmployee();
    if (!own || (employeeId && employeeId !== own.id)) throw new ForbiddenException('You can only see your own times');
    return { employeeId: own.id };
  }

  // My workday

  async workday(): Promise<WorkdayDto> {
    const { organizationId } = this.user;
    const now = new Date();
    const employee = await this.myEmployee();
    if (!employee) {
      return { serverTime: now.toISOString(), employee: null, attendance: null, activeSession: null, todaySessions: [], workOrders: [] };
    }
    const { timezone } = await this.prisma.client.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const dayStart = new Date(zonedToUtc(`${dateInZone(now, timezone)}T00:00`, timezone));

    const [attendance, todaySessions, workOrders] = await Promise.all([
      this.prisma.client.attendance.findFirst({
        where: { organizationId, employeeId: employee.id, OR: [{ clockOut: null }, { clockIn: { gte: dayStart } }] },
        include: attendanceInclude,
        orderBy: [{ clockIn: 'desc' }],
      }),
      this.prisma.client.workSession.findMany({
        where: { organizationId, employeeId: employee.id, OR: [{ endedAt: null }, { endedAt: { gt: dayStart } }] },
        include: sessionInclude,
        orderBy: [{ startedAt: 'asc' }],
      }),
      this.prisma.client.workOrder.findMany({
        where: {
          organizationId,
          status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] },
          assignments: { some: { employeeId: employee.id } },
        },
        include: { vehicle: { select: { plate: true, vin: true, make: true, model: true } }, tasks: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
        orderBy: [{ priority: 'desc' }, { openedAt: 'asc' }],
      }),
    ]);

    // This employee's accumulated time per task on their work orders (closed sessions and the open one up to now).
    const mine = await this.prisma.client.workSession.findMany({
      where: { organizationId, employeeId: employee.id, workOrderId: { in: workOrders.map((w) => w.id) } },
      select: { taskId: true, startedAt: true, endedAt: true },
    });
    const seconds = new Map<string, number>();
    for (const s of mine) {
      if (!s.taskId) continue;
      const ms = (s.endedAt ?? now).getTime() - s.startedAt.getTime();
      seconds.set(s.taskId, (seconds.get(s.taskId) ?? 0) + Math.round(ms / 1000));
    }

    return {
      serverTime: now.toISOString(),
      employee: { id: employee.id, code: employee.code, name: employee.name },
      attendance: attendance && this.toAttendance(attendance),
      activeSession: todaySessions.filter((s) => !s.endedAt).map((s) => this.toSession(s))[0] ?? null,
      todaySessions: todaySessions.map((s) => this.toSession(s)),
      workOrders: workOrders.map((w) => ({
        id: w.id,
        code: workOrderCode(w.number),
        status: w.status,
        ...tagOf(w.vehicle),
        vehicleLabel: `${w.vehicle.make} ${w.vehicle.model}`,
        complaint: w.complaint,
        workable: canWorkTask(w.status, null),
        tasks: w.tasks.map((t) => ({
          id: t.id,
          description: t.description,
          status: t.status,
          billable: t.billable,
          approvedAt: t.approvedAt?.toISOString() ?? null,
          mySeconds: seconds.get(t.id) ?? 0,
        })),
      })),
    };
  }

  // Clock-ins

  clockIn(input: ClockInput) {
    return this.clock(input, 'Entrada', async (tx, employee, now) => {
      const { organizationId, id: createdByUserId } = this.user;
      const last = await tx.attendance.findFirst({ where: { organizationId, employeeId: employee.id }, orderBy: { clockIn: 'desc' }, select: { clockOut: true } });
      if (last && !last.clockOut) throw new ConflictException('You have already clocked in');
      return (await tx.attendance.create({ data: { organizationId, employeeId: employee.id, clockIn: inOrder(now, [last?.clockOut]), createdByUserId } })).id;
    });
  }

  /** Clocking out closes the open break and, if confirmed, the active work session at the same instant. */
  clockOut(input: ClockInput) {
    return this.clock(input, 'Salida', async (tx, employee, now) => {
      const attendance = await this.openAttendance(tx, employee.id);
      if (!attendance) throw new ConflictException('You have not clocked in');
      const at = inOrder(now, times(attendance));
      await this.closeActiveSession(tx, employee.id, at, 'CLOCK_OUT', input.confirm);
      await tx.attendanceBreak.updateMany({ where: { organizationId: attendance.organizationId, attendanceId: attendance.id, endAt: null }, data: { endAt: at } });
      await tx.attendance.update({ where: { id: attendance.id }, data: { clockOut: at } });
      return attendance.id;
    });
  }

  breakStart(input: ClockInput) {
    return this.clock(input, 'Inicio del descanso', async (tx, employee, now) => {
      const attendance = await this.openAttendance(tx, employee.id);
      if (!attendance) throw new ConflictException('You have not clocked in');
      if (attendance.breaks.some((b) => !b.endAt)) throw new ConflictException('You are already on a break');
      const at = inOrder(now, times(attendance));
      await this.closeActiveSession(tx, employee.id, at, 'BREAK', input.confirm);
      await tx.attendanceBreak.create({ data: { organizationId: attendance.organizationId, attendanceId: attendance.id, startAt: at } });
      return attendance.id;
    });
  }

  breakEnd(input: ClockInput) {
    return this.clock(input, 'Fin del descanso', async (tx, employee, now) => {
      const attendance = await this.openAttendance(tx, employee.id);
      const ended = attendance
        ? await tx.attendanceBreak.updateMany({ where: { organizationId: attendance.organizationId, attendanceId: attendance.id, endAt: null }, data: { endAt: inOrder(now, times(attendance)) } })
        : { count: 0 };
      if (!attendance || !ended.count) throw new ConflictException('You are not on a break');
      return attendance.id;
    });
  }

  /**
   * One's own clock event in its transaction. Repeating the same `key` does nothing, and one that arrives late (stored offline)
   * carries the time it was pressed and is kept in the audit log, because that time comes from the device and not the server.
   */
  private async clock({ key, agoMs = 0 }: ClockInput, what: string, act: (tx: Prisma.TransactionClient, employee: { id: string }, at: Date) => Promise<string>) {
    const { organizationId } = this.user;
    const employee = await this.requireEmployee();
    const at = new Date(Date.now() - agoMs);
    await this.prisma.client.$transaction(async (tx) => {
      if (key && !(await tx.clockRequest.createMany({ data: { organizationId, key }, skipDuplicates: true })).count) return;
      const id = await act(tx, employee, at);
      if (agoMs < 60_000) return;
      const { clockIn, clockOut } = await tx.attendance.findUniqueOrThrow({ where: { id } });
      const reason = `${what} sin conexión: se envió ${formatDuration(agoMs)} después`;
      await this.auditAdded(tx, 'Attendance', id, reason, { clockIn: clockIn.toISOString(), clockOut: clockOut?.toISOString() ?? null });
    });
    return this.workday();
  }

  async listAttendance({ from, to, employeeId }: TimeQuery): Promise<AttendanceDto[]> {
    const rows = await this.prisma.client.attendance.findMany({
      where: {
        organizationId: this.user.organizationId,
        ...(await this.employeeFilter(employeeId)),
        clockIn: { lt: new Date(to) },
        OR: [{ clockOut: null }, { clockOut: { gt: new Date(from) } }],
      },
      include: attendanceInclude,
      orderBy: [{ clockIn: 'asc' }, { id: 'asc' }],
      take: 1000,
    });
    return rows.map((a) => this.toAttendance(a));
  }

  /** Forgotten clock-in. Overlaps with other clock-ins are rejected by the exclusion constraint. */
  async addAttendance({ employeeId, clockIn, clockOut, breakStart, breakEnd, reason }: AddAttendanceInput) {
    const { organizationId, id: userId } = this.user;
    await this.findEmployee(employeeId);
    const created = await this.prisma.client.$transaction(async (tx) => {
      const { id } = await tx.attendance.create({
        data: { organizationId, employeeId, clockIn: new Date(clockIn), clockOut: new Date(clockOut), source: 'MANUAL', createdByUserId: userId },
      });
      if (breakStart && breakEnd) {
        await tx.attendanceBreak.create({ data: { organizationId, attendanceId: id, startAt: new Date(breakStart), endAt: new Date(breakEnd) } });
      }
      await this.auditAdded(tx, 'Attendance', id, reason, { clockIn, clockOut });
      return tx.attendance.findUniqueOrThrow({ where: { id }, include: attendanceInclude });
    });
    return this.toAttendance(created);
  }

  /** Forgotten time on a work order, at the employee's current cost. Also valid with the work order closed, but not cancelled. */
  async addSession({ employeeId, workOrderId, taskId, startedAt, endedAt, reason }: AddSessionInput) {
    const { organizationId, id: userId } = this.user;
    const employee = await this.findEmployee(employeeId);
    const workOrder = await this.prisma.client.workOrder.findUnique({
      where: { organizationId_id: { organizationId, id: workOrderId } },
      include: { tasks: { select: { id: true } } },
    });
    if (!workOrder) throw new NotFoundException('Work order not found');
    if (workOrder.status === 'CANCELLED') throw new ConflictException('The work order is cancelled');
    if (taskId && !workOrder.tasks.some((t) => t.id === taskId)) throw new NotFoundException('Task not found');
    const created = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.workSession.create({
        data: {
          organizationId,
          employeeId,
          workOrderId,
          taskId: taskId ?? null,
          startedAt: new Date(startedAt),
          endedAt: new Date(endedAt),
          closingReason: 'CORRECTION',
          costRateSnapshot: employee.hourlyCost,
          startedByUserId: userId,
          endedByUserId: userId,
        },
        include: sessionInclude,
      });
      await this.auditAdded(tx, 'WorkSession', row.id, reason, { startedAt, endedAt });
      return row;
    });
    return this.toSession(created);
  }

  private async findEmployee(id: string) {
    const employee = await this.prisma.client.employee.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  /** It goes with the corrections (same action), without previous values. */
  private auditAdded(tx: Prisma.TransactionClient, resourceType: TimeCorrectionDto['resourceType'], resourceId: string, reason: string, after: Record<string, string | null>) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action: 'time.correct', resourceType, resourceId, reason, after } });
  }

  async correctAttendance(id: string, { clockIn, clockOut, reason }: CorrectAttendanceInput) {
    const { organizationId, id: actorUserId } = this.user;
    const current = await this.prisma.client.attendance.findUnique({
      where: { organizationId_id: { organizationId, id } },
      include: attendanceInclude,
    });
    if (!current) throw new NotFoundException('Attendance record not found');
    const next = { clockIn: clockIn ? new Date(clockIn) : current.clockIn, clockOut: clockOut ? new Date(clockOut) : current.clockOut };
    if (next.clockOut && next.clockOut < next.clockIn) throw new ConflictException('Clocking out must be after clocking in');
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.attendance.update({ where: { id }, data: { ...next, source: 'MANUAL' }, include: attendanceInclude });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'time.correct',
          resourceType: 'Attendance',
          resourceId: id,
          reason,
          before: { clockIn: current.clockIn.toISOString(), clockOut: current.clockOut?.toISOString() ?? null },
          after: { clockIn: next.clockIn.toISOString(), clockOut: next.clockOut?.toISOString() ?? null },
        },
      });
      return row;
    });
    return this.toAttendance(updated);
  }

  // Work sessions

  async startSession({ workOrderId, taskId }: StartSessionInput) {
    const { organizationId, id: userId } = this.user;
    const employee = await this.requireEmployee();
    const attendance = await this.openAttendance(this.prisma.client, employee.id);
    if (!attendance) throw new ConflictException('Clock in before you start working');
    if (attendance.breaks.some((b) => !b.endAt)) throw new ConflictException('You are on a break: end it before you start');
    const active = await this.prisma.client.workSession.findFirst({ where: { organizationId, employeeId: employee.id, endedAt: null } });
    if (active) throw new ConflictException('You already have an active session: pause it before starting another one');

    // Only on work orders the employee is assigned to (the order or one of its tasks).
    const workOrder = await this.prisma.client.workOrder.findFirst({
      where: { organizationId, id: workOrderId, assignments: { some: { employeeId: employee.id } } },
      include: { tasks: true },
    });
    if (!workOrder) throw new NotFoundException('Work order not found among your assignments');
    const task = taskId ? workOrder.tasks.find((t) => t.id === taskId) : null;
    if (taskId && !task) throw new NotFoundException('Task not found');
    if (!canWorkTask(workOrder.status, task ?? null)) {
      throw new ConflictException(
        task?.billable && !task.approvedAt ? 'Chargeable task without the customer\'s approval' : 'The work order is not in a status that allows work',
      );
    }

    try {
      const session = await this.prisma.client.$transaction(async (tx) => {
        if (task && (task.status === 'PENDING' || task.status === 'BLOCKED')) {
          await tx.workTask.update({ where: { id: task.id }, data: { status: 'IN_PROGRESS' } });
        }
        return tx.workSession.create({
          data: {
            organizationId,
            employeeId: employee.id,
            workOrderId,
            taskId: task?.id ?? null,
            startedAt: new Date(),
            costRateSnapshot: employee.hourlyCost,
            startedByUserId: userId,
          },
          include: sessionInclude,
        });
      });
      return this.toSession(session);
    } catch (error) {
      // Two simultaneous "start": the partial index lets only one through.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You already have an active session: pause it before starting another one');
      }
      throw error;
    }
  }

  async stopSession(id: string, { reason }: StopSessionInput) {
    const { organizationId, id: userId } = this.user;
    const employee = await this.requireEmployee();
    const session = await this.prisma.client.workSession.findFirst({ where: { organizationId, id, employeeId: employee.id } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.endedAt) throw new ConflictException('The session is already closed');
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const closed = await tx.workSession.updateMany({
        where: { id, endedAt: null },
        data: { endedAt: new Date(), closingReason: reason, endedByUserId: userId },
      });
      if (!closed.count) throw new ConflictException('The session is already closed');
      if (reason === 'TASK_DONE' && session.taskId) {
        await tx.workTask.update({ where: { id: session.taskId }, data: { status: 'DONE' } });
      }
      return tx.workSession.findUniqueOrThrow({ where: { id }, include: sessionInclude });
    });
    return this.toSession(updated);
  }

  async listSessions({ from, to, employeeId, workOrderId }: TimeQuery): Promise<WorkSessionDto[]> {
    const rows = await this.prisma.client.workSession.findMany({
      where: {
        organizationId: this.user.organizationId,
        ...(await this.employeeFilter(employeeId)),
        ...(workOrderId && { workOrderId }),
        startedAt: { lt: new Date(to) },
        OR: [{ endedAt: null }, { endedAt: { gt: new Date(from) } }],
      },
      include: sessionInclude,
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      take: 1000,
    });
    return rows.map((s) => this.toSession(s));
  }

  /** Corrects a session's times (also closes a forgotten one). Overlaps are rejected by the exclusion constraint. */
  async correctSession(id: string, { startedAt, endedAt, reason }: CorrectSessionInput) {
    const { organizationId, id: actorUserId } = this.user;
    const current = await this.prisma.client.workSession.findUnique({ where: { id } });
    if (!current || current.organizationId !== organizationId) throw new NotFoundException('Session not found');
    const next = { startedAt: startedAt ? new Date(startedAt) : current.startedAt, endedAt: endedAt ? new Date(endedAt) : current.endedAt };
    if (next.endedAt && next.endedAt < next.startedAt) throw new ConflictException('The end must be after the start');
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.workSession.update({
        where: { id },
        data: {
          ...next,
          ...(!current.endedAt && next.endedAt && { closingReason: 'CORRECTION', endedByUserId: actorUserId }),
        },
        include: sessionInclude,
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'time.correct',
          resourceType: 'WorkSession',
          resourceId: id,
          reason,
          before: { startedAt: current.startedAt.toISOString(), endedAt: current.endedAt?.toISOString() ?? null },
          after: { startedAt: next.startedAt.toISOString(), endedAt: next.endedAt?.toISOString() ?? null },
        },
      });
      return row;
    });
    return this.toSession(updated);
  }

  async listCorrections({ from, to }: TimeQuery): Promise<TimeCorrectionDto[]> {
    const rows = await this.prisma.client.auditEvent.findMany({
      where: {
        organizationId: this.user.organizationId,
        action: 'time.correct',
        at: { gte: new Date(from), lt: new Date(to) },
      },
      include: { actor: { select: { name: true } } },
      orderBy: [{ at: 'desc' }, { id: 'asc' }],
      take: 500,
    });
    return rows.map((e) => ({
      id: e.id,
      resourceType: e.resourceType as TimeCorrectionDto['resourceType'],
      resourceId: e.resourceId,
      actorName: e.actor?.name ?? '',
      reason: e.reason,
      before: e.before as TimeCorrectionDto['before'],
      after: e.after as TimeCorrectionDto['after'],
      at: e.at.toISOString(),
    }));
  }

  // Shifts

  async listShifts({ from, to, employeeId }: TimeQuery): Promise<ShiftDto[]> {
    const rows = await this.prisma.client.shift.findMany({
      where: {
        organizationId: this.user.organizationId,
        ...(await this.employeeFilter(employeeId)),
        startAt: { lt: new Date(to) },
        endAt: { gt: new Date(from) },
      },
      include: { employee: { select: { name: true } } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 1000,
    });
    return rows.map((s) => ({
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee.name,
      startAt: s.startAt.toISOString(),
      endAt: s.endAt.toISOString(),
      plannedBreakMinutes: s.plannedBreakMinutes,
    }));
  }

  async createShift(input: CreateShiftInput) {
    const { organizationId } = this.user;
    const employee = await this.prisma.client.employee.findUnique({
      where: { organizationId_id: { organizationId, id: input.employeeId } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    const shift = await this.prisma.client.shift.create({
      data: { ...input, organizationId },
      include: { employee: { select: { name: true } } },
    });
    return {
      id: shift.id,
      employeeId: shift.employeeId,
      employeeName: shift.employee.name,
      startAt: shift.startAt.toISOString(),
      endAt: shift.endAt.toISOString(),
      plannedBreakMinutes: shift.plannedBreakMinutes,
    } satisfies ShiftDto;
  }

  /** Shifts are planning, not history: they can be deleted. */
  async deleteShift(id: string) {
    const deleted = await this.prisma.client.shift.deleteMany({ where: { organizationId: this.user.organizationId, id } });
    if (!deleted.count) throw new NotFoundException('Shift not found');
  }

  // Helpers

  private openAttendance(tx: Prisma.TransactionClient, employeeId: string) {
    return tx.attendance.findFirst({
      where: { organizationId: this.user.organizationId, employeeId, clockOut: null },
      include: { breaks: true },
    });
  }

  /** Without `confirm`, an active session prevents the action with a 409 that the web app turns into a question. */
  private async closeActiveSession(
    tx: Prisma.TransactionClient,
    employeeId: string,
    now: Date,
    reason: 'CLOCK_OUT' | 'BREAK',
    confirm: boolean | undefined,
  ) {
    const { organizationId, id: userId } = this.user;
    const active = await tx.workSession.findFirst({
      where: { organizationId, employeeId, endedAt: null },
      include: { workOrder: { select: { number: true } } },
    });
    if (!active) return;
    if (!confirm) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVE_SESSION',
        message: `You have an active session in ${workOrderCode(active.workOrder.number)}. It will be closed now.`,
      });
    }
    await tx.workSession.update({ where: { id: active.id }, data: { endedAt: inOrder(now, [active.startedAt]), closingReason: reason, endedByUserId: userId } });
  }

  private toSession(s: SessionRow): WorkSessionDto {
    return {
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee.name,
      workOrderId: s.workOrderId,
      workOrderCode: workOrderCode(s.workOrder.number),
      ...tagOf(s.workOrder.vehicle),
      taskId: s.taskId,
      taskDescription: s.task?.description ?? null,
      startedAt: s.startedAt.toISOString(),
      endedAt: s.endedAt?.toISOString() ?? null,
      closingReason: s.closingReason,
      costRate: can(this.user, 'employees.viewCost') ? s.costRateSnapshot.toFixed(2) : null,
    };
  }

  private toAttendance(a: AttendanceRow): AttendanceDto {
    return {
      id: a.id,
      employeeId: a.employeeId,
      employeeName: a.employee.name,
      clockIn: a.clockIn.toISOString(),
      clockOut: a.clockOut?.toISOString() ?? null,
      source: a.source,
      breaks: a.breaks.map((b) => ({ id: b.id, startAt: b.startAt.toISOString(), endAt: b.endAt?.toISOString() ?? null })),
    };
  }
}
