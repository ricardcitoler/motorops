import * as z from 'zod';
import { optionalText } from './fields.js';

// Appointments

export const APPOINTMENT_STATUSES = ['SCHEDULED', 'ARRIVED', 'CANCELLED', 'NO_SHOW'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Programada',
  ARRIVED: 'Recepcionada',
  CANCELLED: 'Anulada',
  NO_SHOW: 'No presentado',
};

const optionalId = z
  .union([z.literal(''), z.uuid()])
  .transform((v) => v || null)
  .nullish();

const appointmentFields = z.object({
  vehicleId: z.uuid(),
  startAt: z.iso.datetime({ offset: true }),
  endAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(1).max(500),
  /** Internal details: they do not appear in the customer's notifications. */
  description: optionalText(2000),
  /** Planned lift and mechanic, if already known. */
  liftId: optionalId,
  employeeId: optionalId,
  /** false: it is not copied to the linked Google Calendars. */
  googleSync: z.stringbool().or(z.boolean()).optional(),
});
const endAfterStart = (a: { startAt?: string; endAt?: string }) =>
  !a.startAt || !a.endAt || Date.parse(a.endAt) > Date.parse(a.startAt);

export const createAppointmentSchema = appointmentFields.refine(endAfterStart, {
  message: 'The end time must be after the start time',
  path: ['endAt'],
});
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

/** Only rescheduled or its status changed; ARRIVED is set by opening the work order. */
export const updateAppointmentSchema = appointmentFields
  .omit({ vehicleId: true })
  .extend({ status: z.enum(['SCHEDULED', 'CANCELLED', 'NO_SHOW']) })
  .partial()
  .refine(endAfterStart, { message: 'The end time must be after the start time', path: ['endAt'] });
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;

export const appointmentQuerySchema = z
  .object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 31 * 86_400_000, {
    message: '31 days at most',
  });
export type AppointmentQuery = z.infer<typeof appointmentQuerySchema>;

export interface AppointmentDto {
  id: string;
  vehicleId: string;
  plate: string | null;
  /** VIN or serial number, only when there is no plate. */
  serial: string | null;
  vehicleLabel: string;
  customerId: string;
  customerName: string;
  startAt: string;
  endAt: string;
  reason: string;
  description: string | null;
  googleSync: boolean;
  liftId: string | null;
  liftName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  status: AppointmentStatus;
  workOrderId: string | null;
}

// Lifts (work bays) and mechanics the calendar is divided by

export const createLiftSchema = z.object({ name: z.string().trim().min(1).max(60) });
export type CreateLiftInput = z.infer<typeof createLiftSchema>;
export const updateLiftSchema = createLiftSchema.extend({ active: z.stringbool().or(z.boolean()) }).partial();
export type UpdateLiftInput = z.infer<typeof updateLiftSchema>;

export interface LiftDto {
  id: string;
  name: string;
  /** Those no longer in use are not offered, but their appointments keep them. */
  active: boolean;
}
/** Just enough about an employee to give them an appointment: whoever runs the calendar cannot always see their record. */
export interface AgendaEmployeeDto {
  id: string;
  code: string;
  name: string;
}

// Calendar events added by hand (without a vehicle)

const calendarEventFields = z.object({
  title: z.string().trim().min(1).max(200),
  startAt: z.iso.datetime({ offset: true }),
  /** Up to 30 days. */
  durationMinutes: z.coerce.number().int().min(5).max(43_200),
  location: optionalText(200),
  description: optionalText(2000),
  googleSync: z.stringbool().or(z.boolean()).optional(),
});
export const createCalendarEventSchema = calendarEventFields;
export type CreateCalendarEventInput = z.infer<typeof createCalendarEventSchema>;
export const updateCalendarEventSchema = calendarEventFields.partial();
export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventSchema>;

export interface CalendarEventDto {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  location: string | null;
  description: string | null;
  googleSync: boolean;
  createdByName: string;
}

/** What is copied to the Google Calendar of whoever links it. */
export const updateGoogleCalendarSchema = z
  .object({ syncAppointments: z.boolean(), syncEvents: z.boolean(), syncMaintenance: z.boolean() })
  .partial();
export type UpdateGoogleCalendarInput = z.infer<typeof updateGoogleCalendarSchema>;

export interface GoogleCalendarDto {
  /** false: Google's credentials are missing on the server. */
  configured: boolean;
  link: {
    email: string | null;
    syncAppointments: boolean;
    syncEvents: boolean;
    syncMaintenance: boolean;
    lastSyncAt: string | null;
    /** REAUTH: Google has expired or withdrawn the permission and it has to be linked again. */
    error: 'REAUTH' | 'FAILED' | null;
  } | null;
}
