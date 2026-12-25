import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import { can, permissionsOf, withRequired, type CustomRoleDto, type CustomRoleInput, type Permission, type Role } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';

const include = { _count: { select: { memberships: true } } } as const;
type Row = Prisma.CustomRoleGetPayload<{ include: typeof include }>;

/**
 * Nobody hands out or touches what they do not have: otherwise, whoever manages access with a custom role could give themselves more permissions
 * (or change the administrator's password). The administrator has them all.
 */
export function assertWithin(user: AuthUser, target: { role: Role | null; permissions: Permission[] }) {
  if ((target.role === 'ADMIN' && user.role !== 'ADMIN') || target.permissions.some((p) => !can(user, p))) {
    throw new ForbiddenException('You cannot grant or change permissions you do not have');
  }
}

/** The workshop's custom roles. Built-in ones are not edited: a new one is created from them. */
@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  async list(): Promise<CustomRoleDto[]> {
    const rows = await this.prisma.client.customRole.findMany({ where: { organizationId: this.user.organizationId }, include, orderBy: { name: 'asc' } });
    return rows.map(toDto);
  }

  async create({ name, permissions }: CustomRoleInput): Promise<CustomRoleDto> {
    const data = { name, permissions: withRequired(permissions) };
    assertWithin(this.user, { role: null, permissions: data.permissions });
    return this.prisma.client.$transaction(async (tx) => {
      const row = await tx.customRole.create({ data: { ...data, organizationId: this.user.organizationId }, include });
      await this.audit(tx, 'role.create', row.id, null, data);
      return toDto(row);
    });
  }

  async update(id: string, { name, permissions }: CustomRoleInput): Promise<CustomRoleDto> {
    const data = { name, permissions: withRequired(permissions) };
    assertWithin(this.user, { role: null, permissions: data.permissions });
    return this.prisma.client.$transaction(async (tx) => {
      const before = await this.lock(tx, id);
      const row = await tx.customRole.update({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, data, include });
      await this.audit(tx, 'role.update', id, before, data);
      return toDto(row);
    });
  }

  /** With accesses using it, the foreign key prevents it (409). */
  async remove(id: string) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.lock(tx, id);
      await tx.customRole.delete({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
      await this.audit(tx, 'role.delete', id, before, null);
    });
  }

  private async lock(tx: Prisma.TransactionClient, id: string) {
    const { organizationId } = this.user;
    await tx.$queryRaw`SELECT 1 FROM "CustomRole" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    const row = await tx.customRole.findUnique({ where: { organizationId_id: { organizationId, id } } });
    if (!row) throw new NotFoundException('Role not found');
    assertWithin(this.user, { role: null, permissions: permissionsOf({ role: null, customRole: row }) });
    return { name: row.name, permissions: row.permissions };
  }

  private audit(tx: Prisma.TransactionClient, action: string, resourceId: string, before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject | null) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({
      data: { organizationId, actorUserId, action, resourceType: 'CustomRole', resourceId, ...(before && { before }), ...(after && { after }) },
    });
  }
}

const toDto = (r: Row): CustomRoleDto => ({ id: r.id, name: r.name, permissions: permissionsOf({ role: null, customRole: r }), members: r._count.memberships });
