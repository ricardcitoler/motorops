import * as z from 'zod';
import { type Role } from './core.js';
import { type Permission } from './permissions.js';

// Auth

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(256),
  organizationId: z.uuid().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const switchOrganizationSchema = z.object({ organizationId: z.uuid() });
export type SwitchOrganizationInput = z.infer<typeof switchOrganizationSchema>;

export const newPasswordSchema = z.string().min(12).max(200);

export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: newPasswordSchema });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({ email: z.email().max(180) });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), newPassword: newPasswordSchema });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// Second factor

/** Code from the app (6 digits) or a recovery one; with or without spaces or hyphens. */
const codeSchema = z.string().trim().min(6).max(40);

export const loginCodeSchema = loginSchema.extend({ code: codeSchema });
export type LoginCodeInput = z.infer<typeof loginCodeSchema>;

export const twoFactorPasswordSchema = z.object({ password: z.string().min(1).max(256) });
export type TwoFactorPasswordInput = z.infer<typeof twoFactorPasswordSchema>;

export const twoFactorCodeSchema = z.object({ code: codeSchema });
export type TwoFactorCodeInput = z.infer<typeof twoFactorCodeSchema>;

export const twoFactorProofSchema = twoFactorPasswordSchema.extend({ code: codeSchema });
export type TwoFactorProofInput = z.infer<typeof twoFactorProofSchema>;

/** `code` of the sign-in's 401 response when the password is right and the second factor is missing. */
export const TWO_FACTOR_REQUIRED = 'TWO_FACTOR_REQUIRED';

export interface TwoFactorStatusDto {
  /** The server has a key to store secrets: it can be enabled. */
  available: boolean;
  enabled: boolean;
  recoveryCodesLeft: number;
}

export interface TwoFactorSetupDto {
  secret: string;
  /** PNG image as a data URL. */
  qr: string;
}

export interface RecoveryCodesDto {
  recoveryCodes: string[];
}

export interface MeResponse {
  user: { id: string; email: string; name: string };
  /** `logo`: the logo's version (it changes with each one), or null if there is none. */
  organization: { id: string; name: string; timezone: string; currency: string; logo: string | null };
  /** null if they have one of the workshop's custom roles: then `roleName` rules. */
  role: Role | null;
  roleName: string | null;
  permissions: Permission[];
  memberships: { organizationId: string; organizationName: string }[];
}
