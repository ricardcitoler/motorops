import * as z from 'zod';
import { newPasswordSchema } from './auth.js';
import { type Role, ROLES } from './core.js';
import { listQuerySchema } from './pagination.js';

// Employees

/** Money as decimal text with 2 decimals at most: never float. */
export const moneySchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Invalid amount'));

/** `active=true`: only those still on staff (pickers). */
export const employeeQuerySchema = listQuerySchema.extend({ active: z.stringbool().optional() });
export type EmployeeQuery = z.infer<typeof employeeQuerySchema>;

export const createEmployeeSchema = z.object({
  code: z.string().trim().min(1).max(20).toUpperCase(),
  name: z.string().trim().min(1).max(120),
  hourlyCost: moneySchema,
  membershipId: z.uuid().nullish(),
  active: z.boolean().optional(),
});
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = createEmployeeSchema.partial();
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export interface EmployeeDto {
  id: string;
  code: string;
  name: string;
  active: boolean;
  membershipId: string | null;
  /** null when the role cannot see wage costs. */
  hourlyCost: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A built-in role or the id of one of the workshop's custom roles. */
export const roleRefSchema = z.union([z.enum(ROLES), z.uuid()]);

/** New access to the application: the user is created or reused by email. */
export const createMembershipSchema = z.object({
  email: z.email().trim().max(180),
  name: z.string().trim().min(1).max(120),
  role: roleRefSchema,
  /** Initial password; an existing user keeps theirs. */
  password: newPasswordSchema.optional(),
  employeeId: z.uuid().nullish(),
});
export type CreateMembershipInput = z.infer<typeof createMembershipSchema>;

export const updateMembershipSchema = z.object({
  role: roleRefSchema.optional(),
  active: z.boolean().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  /** New password, when the administrator resets it. Editing sends empty (null) so as not to change it. */
  password: newPasswordSchema.nullish(),
  employeeId: z.uuid().nullish(),
});
export type UpdateMembershipInput = z.infer<typeof updateMembershipSchema>;

export interface MembershipDto {
  id: string;
  userId: string;
  email: string;
  name: string;
  /** null if they have one of the workshop's custom roles. */
  role: Role | null;
  customRole: { id: string; name: string } | null;
  active: boolean;
  /** The person has yet to confirm it from their email; until then `name` is their email. */
  pending: boolean;
  /** They have the second factor enabled (false while the access is unconfirmed). */
  twoFactor: boolean;
  /** Employee it is linked to, if any. */
  employeeId: string | null;
  employeeName: string | null;
  /** The viewing user themselves: the interface does not let them remove their own access. */
  self: boolean;
  createdAt: string;
}
