import * as z from 'zod';
import { dateInZone } from './dates.js';
import { isoInstant } from './fields.js';
import { type TaskStatus, workOrderCode, type WorkOrderStatus } from './work-orders.js';

// Times (phase 3)

export const CLOSING_REASONS = ['PAUSE', 'TASK_DONE', 'WORK_ORDER_ON_HOLD', 'APPROVAL_REQUIRED', 'CLOCK_OUT', 'BREAK', 'CORRECTION'] as const;
export type ClosingReason = (typeof CLOSING_REASONS)[number];
export const CLOSING_REASON_LABELS: Record<ClosingReason, string> = {
  PAUSE: 'Pausa',
  TASK_DONE: 'Tarea terminada',
  WORK_ORDER_ON_HOLD: 'OT en espera',
  APPROVAL_REQUIRED: 'OT pendiente de aprobación',
  CLOCK_OUT: 'Salida',
  BREAK: 'Descanso',
  CORRECTION: 'Corrección',
};

/** Milliseconds of [start, end) that fall within [from, to). An open interval runs until `now`. */
export function overlapMs(start: string | Date, end: string | Date | null, from: string | Date, to: string | Date, now: Date = new Date()) {
  const s = Math.max(+new Date(start), +new Date(from));
  const e = Math.min(end ? +new Date(end) : +now, +new Date(to));
  return Math.max(0, e - s);
}

/** Still open from an earlier day: someone forgot to close it, so nobody knows how long it took and it adds no hours. */
export const leftOpen = (s: { startedAt: string; endedAt: string | null }, timeZone: string, now: Date = new Date()) =>
  !s.endedAt && dateInZone(new Date(s.startedAt), timeZone) < dateInZone(now, timeZone);

export const formatDuration = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};

const timeReason = z.string().trim().min(3, 'Explain the reason').max(500);

/** `confirm`: close the active work session if there is one; without it the API answers 409 and the UI asks. */
export const confirmSchema = z.object({ confirm: z.boolean().optional() });
export type ConfirmInput = z.infer<typeof confirmSchema>;

/** A clock-in stored offline is accepted up to 12 hours later; after that the manager adds it. */
export const LATE_CLOCK_MAX_MS = 12 * 3_600_000;

/**
 * One's own clock-in. `key` avoids clocking in twice on resending; `agoMs`, how long ago the person pressed the button: the
 * difference is sent and not the time, so that the device's clock does not count.
 */
export const clockSchema = confirmSchema.extend({ key: z.uuid().optional(), agoMs: z.int().min(0).max(LATE_CLOCK_MAX_MS).optional() });
export type ClockInput = z.infer<typeof clockSchema>;
export const CLOCK_ACTIONS = ['clock-in', 'break-start', 'break-end', 'clock-out'] as const;
export type ClockAction = (typeof CLOCK_ACTIONS)[number];

export const startSessionSchema = z.object({ workOrderId: z.uuid(), taskId: z.uuid().nullish() });
export type StartSessionInput = z.infer<typeof startSessionSchema>;

export const stopSessionSchema = z.object({ reason: z.enum(['PAUSE', 'TASK_DONE']) });
export type StopSessionInput = z.infer<typeof stopSessionSchema>;

const ordered = (a: string | undefined, b: string | null | undefined) => !a || !b || Date.parse(b) > Date.parse(a);

export const correctSessionSchema = z
  .object({ startedAt: isoInstant.optional(), endedAt: isoInstant.optional(), reason: timeReason })
  .refine((c) => c.startedAt || c.endedAt, { message: 'Give the time that changes' })
  .refine((c) => ordered(c.startedAt, c.endedAt), { message: 'The end must be after the start', path: ['endedAt'] });
export type CorrectSessionInput = z.infer<typeof correctSessionSchema>;

export const correctAttendanceSchema = z
  .object({ clockIn: isoInstant.optional(), clockOut: isoInstant.optional(), reason: timeReason })
  .refine((c) => c.clockIn || c.clockOut, { message: 'Give the time that changes' })
  .refine((c) => ordered(c.clockIn, c.clockOut), { message: 'Clocking out must be after clocking in', path: ['clockOut'] });
export type CorrectAttendanceInput = z.infer<typeof correctAttendanceSchema>;

const past = (v: string) => Date.parse(v) <= Date.now();

/** Forgotten clock-in added by hand, already closed; the break is optional and goes entirely inside. */
export const addAttendanceSchema = z
  .object({ employeeId: z.uuid(), clockIn: isoInstant, clockOut: isoInstant.refine(past, 'It cannot be a future time'), breakStart: isoInstant.optional(), breakEnd: isoInstant.optional(), reason: timeReason })
  .refine((a) => ordered(a.clockIn, a.clockOut), { message: 'Clocking out must be after clocking in', path: ['clockOut'] })
  .refine((a) => !a.breakStart === !a.breakEnd, { message: 'Give the start and end of the break', path: ['breakEnd'] })
  .refine((a) => !a.breakStart || (ordered(a.breakStart, a.breakEnd) && Date.parse(a.breakStart) >= Date.parse(a.clockIn) && Date.parse(a.breakEnd!) <= Date.parse(a.clockOut)), {
    message: 'The break must fall within the attendance record',
    path: ['breakEnd'],
  });
export type AddAttendanceInput = z.infer<typeof addAttendanceSchema>;

/** Time worked on a work order that nobody recorded at the time. */
export const addSessionSchema = z
  .object({ employeeId: z.uuid(), workOrderId: z.uuid(), taskId: z.uuid().nullish(), startedAt: isoInstant, endedAt: isoInstant.refine(past, 'It cannot be a future time'), reason: timeReason })
  .refine((s) => ordered(s.startedAt, s.endedAt), { message: 'The end must be after the start', path: ['endedAt'] });
export type AddSessionInput = z.infer<typeof addSessionSchema>;

// The extra hour is that of the month when clocks go back (October).
export const timeQuerySchema = z
  .object({ from: isoInstant, to: isoInstant, employeeId: z.uuid().optional(), workOrderId: z.uuid().optional() })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 31 * 86_400_000 + 3_600_000, {
    message: '31 days at most',
  });
export type TimeQuery = z.infer<typeof timeQuerySchema>;

export const createShiftSchema = z
  .object({
    employeeId: z.uuid(),
    startAt: isoInstant,
    endAt: isoInstant,
    plannedBreakMinutes: z.coerce.number().int().min(0).max(600).default(0),
  })
  .refine((s) => Date.parse(s.endAt) > Date.parse(s.startAt), { message: 'The end must be after the start', path: ['endAt'] });
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export interface ShiftDto {
  id: string;
  employeeId: string;
  employeeName: string;
  startAt: string;
  endAt: string;
  plannedBreakMinutes: number;
}

export interface AttendanceDto {
  id: string;
  employeeId: string;
  employeeName: string;
  clockIn: string;
  clockOut: string | null;
  source: 'APP' | 'MANUAL';
  breaks: { id: string; startAt: string; endAt: string | null }[];
}

export interface WorkSessionDto {
  id: string;
  employeeId: string;
  employeeName: string;
  workOrderId: string;
  workOrderCode: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  taskId: string | null;
  taskDescription: string | null;
  startedAt: string;
  endedAt: string | null;
  closingReason: ClosingReason | null;
  /** null when the role cannot see wage costs. */
  costRate: string | null;
}

export interface TimeCorrectionDto {
  id: string;
  resourceType: 'Attendance' | 'WorkSession';
  resourceId: string;
  actorName: string;
  reason: string | null;
  /** null if the record was added by hand. */
  before: Record<string, string | null> | null;
  after: Record<string, string | null>;
  at: string;
}

export interface WorkdayTaskDto {
  id: string;
  description: string;
  status: TaskStatus;
  billable: boolean;
  approvedAt: string | null;
  /** Time this employee has logged to the task (all their sessions). */
  mySeconds: number;
}

export interface WorkdayDto {
  /** Server time: the web app's timer is computed against it, not against the device's clock. */
  serverTime: string;
  employee: { id: string; code: string; name: string } | null;
  /** Open clock-in or, if there is none, today's last one. */
  attendance: AttendanceDto | null;
  activeSession: WorkSessionDto | null;
  todaySessions: WorkSessionDto[];
  workOrders: {
    id: string;
    code: string;
    status: WorkOrderStatus;
    plate: string | null;
    /** VIN or serial number, only when there is no plate. */
    serial: string | null;
    vehicleLabel: string;
    complaint: string;
    /** Session without a specific task allowed (work order in progress or under diagnosis). */
    workable: boolean;
    tasks: WorkdayTaskDto[];
  }[];
}
