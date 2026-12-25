import * as z from 'zod';
import { PERMISSIONS, type Permission } from './permissions.js';

// Notices inside the application for the workshop's staff (docs/adr/0072). Those for the customer are in notifications.ts.

export const STAFF_NOTICE_KINDS = [
  'QUOTE_ACCEPTED',
  'QUOTE_REJECTED',
  'BOOKING_REQUESTED',
  'ASSIGNED',
  'WORK_APPROVED',
  'PARTS_ARRIVED',
  'ON_HOLD',
  'QUALITY_CHECK',
  'COMPLETED',
  'ABSENCE_REQUESTED',
  'ABSENCE_APPROVED',
  'ABSENCE_REJECTED',
  'CLOCK_OUT_MISSING',
  'CLOCK_OUT_MISSING_TEAM',
] as const;
export type StaffNoticeKind = (typeof STAFF_NOTICE_KINDS)[number];

export const STAFF_NOTICES_SHOWN = 30;

/** Without `ids`, all of them. */
export const readStaffNoticesSchema = z.object({ ids: z.array(z.uuid()).min(1).max(STAFF_NOTICES_SHOWN).optional() });
export type ReadStaffNoticesInput = z.infer<typeof readStaffNoticesSchema>;

/** Turning a type on or off for the whole workshop. */
export const staffNoticeSettingSchema = z.object({ kind: z.enum(STAFF_NOTICE_KINDS), enabled: z.boolean() });
export type StaffNoticeSettingInput = z.infer<typeof staffNoticeSettingSchema>;
export interface StaffNoticeSettingsDto {
  /** The ones turned off. */
  muted: StaffNoticeKind[];
}

/** Filter of accesses (`Membership`) with a permission, whether from the built-in role or one of the workshop's custom ones. */
export const holdersOf = (permission: Permission) => [{ role: { in: [...PERMISSIONS[permission]] } }, { customRole: { permissions: { has: permission } } }];

/** When a missing clock-out is noticed: an hour after the shift or, without a shift, ten after clocking in. To the manager, two hours later. */
export const CLOCK_OUT_GRACE = { afterShiftMs: 3_600_000, withoutShiftMs: 10 * 3_600_000, teamDelayMs: 2 * 3_600_000 };

export interface StaffNoticeDto {
  id: string;
  kind: StaffNoticeKind;
  workOrderId: string | null;
  /** Plate or, without one, serial number. In the clocking ones, the day and time of clocking in. */
  tag: string;
  /** Who caused it: the customer or a colleague. */
  who: string | null;
  createdAt: string;
  read: boolean;
}
export interface StaffNoticesDto {
  unread: number;
  items: StaffNoticeDto[];
}
