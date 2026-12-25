import type { CustomRole, Membership, User } from '@motorops/db';
import { permissionsOf, type Permission, type Role } from '@motorops/shared';

/** The request's user, already resolved against their session's active workshop. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  organizationId: string;
  /** null if they have one of the workshop's custom roles: what they can do is always in `permissions`. */
  role: Role | null;
  roleName: string | null;
  permissions: Permission[];
}

/** What has to be read from an active membership to know who someone is and what they can do. */
export const authUserInclude = { user: true, customRole: true } as const;
export const toAuthUser = (m: Membership & { user: User; customRole: CustomRole | null }): AuthUser => ({
  id: m.user.id,
  email: m.user.email,
  name: m.user.name,
  organizationId: m.organizationId,
  role: m.role,
  roleName: m.customRole?.name ?? null,
  permissions: permissionsOf(m),
});

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}

export const normalizeEmail = (email: string) => email.trim().normalize('NFC').toLowerCase();
