import * as z from 'zod';
import { isoInstant } from './fields.js';
import { type Permission } from './permissions.js';
import { listQuerySchema } from './pagination.js';
import { type VehicleKind } from './vehicles.js';
import { type WorkOrderSignatureDto } from './signatures.js';

// Work orders

export const WORK_ORDER_STATUSES = [
  'DRAFT',
  'DIAGNOSIS',
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'ON_HOLD',
  'QUALITY_CHECK',
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];
export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  DRAFT: 'Borrador',
  DIAGNOSIS: 'Diagnóstico',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  APPROVED: 'Aprobada',
  IN_PROGRESS: 'En curso',
  ON_HOLD: 'En espera',
  QUALITY_CHECK: 'Control de calidad',
  COMPLETED: 'Completada',
  DELIVERED: 'Entregada',
  CANCELLED: 'Anulada',
};
/** Statuses in which the work order no longer allows changes to tasks or assignments. */
export const CLOSED_WORK_ORDER_STATUSES: readonly WorkOrderStatus[] = ['COMPLETED', 'DELIVERED', 'CANCELLED'];

export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { LOW: 'Baja', NORMAL: 'Normal', HIGH: 'Alta', URGENT: 'Urgente' };

export const HOLD_REASONS = ['PARTS', 'CUSTOMER', 'BREAKDOWN', 'OTHER'] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];
export const HOLD_REASON_LABELS: Record<HoldReason, string> = {
  PARTS: 'Recambio',
  CUSTOMER: 'Respuesta del cliente',
  BREAKDOWN: 'Avería',
  OTHER: 'Otro',
};

export const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En curso',
  BLOCKED: 'Bloqueada',
  DONE: 'Terminada',
};

export interface WorkOrderTransitionRule {
  from: readonly WorkOrderStatus[];
  to: WorkOrderStatus;
  label: string;
  permission: Permission;
  /** Mandatory reason (text). */
  reason?: boolean;
}

/**
 * State machine of the work order (spec, p. 3). The API applies it; the web app only uses it to paint buttons.
 * Whoever does not see all work orders can only use them where they are assigned.
 */
export const WORK_ORDER_TRANSITIONS: readonly WorkOrderTransitionRule[] = [
  { from: ['DRAFT'], to: 'DIAGNOSIS', label: 'Pasar a diagnóstico', permission: 'workOrders.create' },
  { from: ['DIAGNOSIS'], to: 'PENDING_APPROVAL', label: 'Pedir aprobación', permission: 'workOrders.manage' },
  // Change of scope: it asks for approval again without losing what was done.
  { from: ['APPROVED', 'IN_PROGRESS', 'ON_HOLD'], to: 'PENDING_APPROVAL', label: 'Pedir nueva aprobación', permission: 'workOrders.manage', reason: true },
  { from: ['PENDING_APPROVAL'], to: 'APPROVED', label: 'Registrar aprobación', permission: 'workOrders.create' },
  { from: ['APPROVED'], to: 'IN_PROGRESS', label: 'Empezar trabajos', permission: 'workOrders.manage' },
  { from: ['IN_PROGRESS'], to: 'ON_HOLD', label: 'Poner en espera', permission: 'workOrders.work' },
  { from: ['ON_HOLD'], to: 'IN_PROGRESS', label: 'Reanudar', permission: 'workOrders.work' },
  { from: ['IN_PROGRESS'], to: 'QUALITY_CHECK', label: 'Pasar a control de calidad', permission: 'workOrders.manage' },
  { from: ['QUALITY_CHECK'], to: 'IN_PROGRESS', label: 'Reabrir', permission: 'workOrders.manage', reason: true },
  { from: ['QUALITY_CHECK'], to: 'COMPLETED', label: 'Completar', permission: 'workOrders.manage' },
  { from: ['COMPLETED'], to: 'DELIVERED', label: 'Entregar al cliente', permission: 'workOrders.deliver' },
  {
    from: WORK_ORDER_STATUSES.filter((s) => s !== 'DELIVERED' && s !== 'CANCELLED'),
    to: 'CANCELLED',
    label: 'Anular',
    permission: 'workOrders.manage',
    reason: true,
  },
];

export const findTransition = (from: WorkOrderStatus, to: WorkOrderStatus) =>
  WORK_ORDER_TRANSITIONS.find((t) => t.to === to && t.from.includes(from));

export const workOrderCode = (number: number) => `OT-${String(number).padStart(5, '0')}`;

export const createWorkOrderSchema = z.object({
  vehicleId: z.uuid(),
  appointmentId: z.uuid().nullish(),
  complaint: z.string().trim().min(1).max(2000),
  odometerIn: z.coerce.number().int().min(0).max(5_000_000).nullish(),
  priority: z.enum(PRIORITIES).optional(),
  promisedAt: isoInstant.nullish(),
});
export type CreateWorkOrderInput = z.infer<typeof createWorkOrderSchema>;

export const updateWorkOrderSchema = z
  .object({
    complaint: z.string().trim().min(1).max(2000),
    diagnosis: z.string().trim().max(5000).transform((v) => v || null).nullable(),
    priority: z.enum(PRIORITIES),
    odometerIn: z.coerce.number().int().min(0).max(5_000_000).nullable(),
    promisedAt: isoInstant.nullable(),
    /** Only while there are no quotes, invoices, signatures or loans: it also changes the customer. */
    vehicleId: z.uuid(),
  })
  .partial();
export type UpdateWorkOrderInput = z.infer<typeof updateWorkOrderSchema>;

/** Days a completed work order stays in view among the open ones; afterwards, if nobody has delivered it, it is counted apart. */
export const FINISHED_SHOWN_DAYS = 7;

export const workOrderQuerySchema = listQuerySchema.extend({
  status: z.enum(WORK_ORDER_STATUSES).optional(),
  vehicleId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  /** Open ones only: excludes delivered and cancelled. */
  open: z.stringbool().optional(),
  /** Only those past their promised date without being ready. */
  late: z.stringbool().optional(),
  /** `recent`: without those completed more than FINISHED_SHOWN_DAYS ago; `older`: only those, still undelivered. */
  finished: z.enum(['recent', 'older']).optional(),
  /** Assigned to an employee, to the whole work order or to a task; `none`, with nobody assigned. */
  employeeId: z.uuid().or(z.literal('none')).optional(),
});
export type WorkOrderQuery = z.infer<typeof workOrderQuerySchema>;

export const transitionSchema = z
  .object({
    to: z.enum(WORK_ORDER_STATUSES),
    reason: z.string().trim().max(500).transform((v) => v || undefined).optional(),
    holdReason: z.enum(HOLD_REASONS).optional(),
  })
  .refine((t) => t.to !== 'ON_HOLD' || t.holdReason, { message: 'Give the reason for the wait', path: ['holdReason'] });
export type TransitionInput = z.infer<typeof transitionSchema>;

export const createTaskSchema = z.object({
  description: z.string().trim().min(1).max(500),
  estimatedMinutes: z.coerce.number().int().min(0).max(100_000).nullish(),
  billable: z.stringbool().or(z.boolean()).optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = createTaskSchema.partial().extend({ status: z.enum(TASK_STATUSES).optional() });
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const createAssignmentSchema = z.object({
  employeeId: z.uuid(),
  taskId: z.uuid().nullish(),
});
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export interface WorkOrderSummaryDto {
  id: string;
  number: number;
  code: string;
  status: WorkOrderStatus;
  priority: Priority;
  vehicleId: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  vehicleLabel: string;
  vehicleKind: VehicleKind;
  customerId: string;
  customerName: string;
  complaint: string;
  diagnosis: string | null;
  odometerIn: number | null;
  openedAt: string;
  closedAt: string | null;
  promisedAt: string | null;
  /** The promised date has passed and it is not ready. */
  late: boolean;
  holdReason: HoldReason | null;
  /** Assigned employees, without repeats. */
  team: string[];
  /** Who has the clock running right now; empty if other people's times cannot be seen. */
  workingNow: string[];
}

export interface WorkTaskDto {
  id: string;
  description: string;
  status: TaskStatus;
  estimatedMinutes: number | null;
  billable: boolean;
  approvedAt: string | null;
  /** Time logged by all the employees (open sessions up to now). */
  workedSeconds: number;
}

export interface AssignmentDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  taskId: string | null;
  assignedAt: string;
}

export interface WorkOrderTransitionDto {
  id: string;
  fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus;
  reason: string | null;
  holdReason: HoldReason | null;
  /** null: the customer, from their link. */
  actorName: string | null;
  at: string;
}

export interface WorkOrderDto extends WorkOrderSummaryDto {
  appointmentId: string | null;
  tasks: WorkTaskDto[];
  /** Total logged to the work order, with or without a task. */
  workedSeconds: number;
  assignments: AssignmentDto[];
  transitions: WorkOrderTransitionDto[];
  signatures: WorkOrderSignatureDto[];
}
