import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext, PasswordHasher } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import { permissionsOf, ROLES, type CreateMembershipInput, type ListQuery, type MembershipDto, type Page, type Role, type UpdateMembershipInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { normalizeEmail } from '../auth/auth-user.js';
import { notifyAccount, revokeCredentials } from '../auth/credentials.js';
import { assertWithin } from './roles.service.js';

const membershipInclude = { user: { select: { email: true, name: true, active: true, twoFactor: { select: { enabledAt: true } } } }, employee: { select: { id: true, name: true } }, customRole: true } as const;
type MembershipRow = Prisma.MembershipGetPayload<{ include: typeof membershipInclude }>;

/** What the audit log records about an access. */
const accessOf = (m: MembershipRow) => ({ role: m.role ?? m.customRole!.name, active: m.active, ...(m.pending && { pending: true }) });

const INVITATION_TTL = 7 * 86_400_000;

/**
 * Access to the application: each access is a membership (user + role) in this workshop. The user is identified by
 * email and can belong to several workshops, so an existing one is reused when adding; in that case the access
 * stays pending until the person confirms it from their email with a new password, because whoever created the account in
 * the other workshop may know the current one.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  async list(query: ListQuery): Promise<Page<MembershipDto>> {
    const { page, pageSize, q } = query;
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.MembershipWhereInput = {
      organizationId: this.user.organizationId,
      ...(contains && { OR: [{ pending: false, user: { name: contains } }, { user: { email: contains } }] }),
    };
    const [items, total] = await this.prisma.client.$transaction([
      this.prisma.client.membership.findMany({
        where,
        include: membershipInclude,
        orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.membership.count({ where }),
    ]);
    return { items: items.map((m) => this.toDto(m)), total, page, pageSize };
  }

  async create(input: CreateMembershipInput): Promise<MembershipDto> {
    const { organizationId } = this.user;
    const email = normalizeEmail(input.email);
    const roleData = await this.resolveRole(input.role);
    if (input.employeeId) await this.assertEmployee(input.employeeId);
    const existing = await this.prisma.client.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
    if (!existing && !input.password) throw new UnprocessableEntityException('A new user needs an initial password');
    const membership = await this.prisma.client.$transaction(async (tx) => {
      const user = existing
        ? existing
        : await tx.user.create({
            data: { email, name: input.name, passwordHash: await this.passwordHasher.hash(input.password!) },
            select: { id: true, passwordHash: true },
          });
      const created = await tx.membership.create({
        data: { organizationId, userId: user.id, ...roleData, ...(existing && { pending: true, active: false }) },
        include: membershipInclude,
      });
      if (created.pending) await this.sendInvitation(tx, created);
      if (input.employeeId) {
        await tx.employee.update({
          where: { organizationId_id: { organizationId, id: input.employeeId } },
          data: { membershipId: created.id },
        });
      }
      await this.audit(tx, 'membership.create', created.id, null, { email, ...accessOf(created) });
      return created;
    });
    return this.toDto(await this.find(membership.id));
  }

  async update(id: string, input: UpdateMembershipInput): Promise<MembershipDto> {
    const { organizationId } = this.user;
    const current = await this.find(id);
    const self = current.userId === this.user.id;
    if (!self) assertWithin(this.user, { role: current.role, permissions: permissionsOf(current) });
    const newRole = input.role && input.role !== (current.role ?? current.customRoleId) ? await this.resolveRole(input.role) : null;
    if (input.employeeId) await this.assertEmployee(input.employeeId);
    // Nobody removes their own access or changes their own role: it would leave the workshop with no one to manage it.
    if (self && (input.active === false || newRole)) {
      throw new ConflictException('You cannot change your own access');
    }
    if (input.active && current.pending) throw new ConflictException('This person has not confirmed the access from their email yet');
    if (input.active === false || (newRole && current.role === 'ADMIN')) await this.assertAnotherAdmin(id);
    // The current one is not asked for here: with the session open on a shared computer, anyone would take over the account.
    if (self && input.password) throw new ConflictException('Your password is changed in “My account”, which asks for the current one');
    // The account belongs to the person, not the workshop: with access to others, changing their password here would open those too.
    const renames = input.name && input.name !== current.user.name;
    if (!self && (input.password || renames) && (await this.usedElsewhere(current.userId))) {
      throw new ConflictException('This person uses the account in another workshop: their name cannot be changed from here, and they change the password themselves with “I have forgotten my password”');
    }
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.membership.update({
        where: { organizationId_id: { organizationId, id } },
        data: { ...newRole, ...(input.active !== undefined && { active: input.active }) },
        include: membershipInclude,
      });
      if (input.active === false) await this.voidInvitations(tx, id);
      const [before, after] = [accessOf(current), accessOf(updated)];
      if (input.password || before.role !== after.role || before.active !== after.active) {
        await this.audit(tx, 'membership.update', id, before, { ...after, ...(input.password && { passwordReset: true }) });
      }
      if (input.name || input.password) {
        await tx.user.update({
          where: { id: current.userId },
          data: {
            ...(input.name && { name: input.name }),
            ...(input.password && { passwordHash: await this.passwordHasher.hash(input.password) }),
          },
        });
      }
      // Password reset by the administrator: whoever had the old one is out, including their MCP keys or a pending link.
      if (input.password) await revokeCredentials(tx, current.userId);
      if (input.employeeId !== undefined) {
        await tx.employee.updateMany({ where: { organizationId, membershipId: id }, data: { membershipId: null } });
        if (input.employeeId) {
          await tx.employee.update({ where: { organizationId_id: { organizationId, id: input.employeeId } }, data: { membershipId: id } });
        }
      }
    });
    return this.toDto(await this.find(id));
  }

  async invite(id: string) {
    const membership = await this.find(id);
    if (!membership.pending) throw new ConflictException('This access has already been confirmed');
    assertWithin(this.user, { role: membership.role, permissions: permissionsOf(membership) });
    const recent = await this.prisma.client.passwordReset.count({ where: { membershipId: id, usedAt: null, createdAt: { gt: new Date(Date.now() - 2 * 60_000) } } });
    if (recent) throw new ConflictException('The email has just been sent: wait a couple of minutes');
    await this.prisma.client.$transaction((tx) => this.sendInvitation(tx, membership));
  }

  async removeTwoFactor(id: string) {
    const membership = await this.find(id);
    const { userId } = membership;
    if (userId === this.user.id) throw new ConflictException('Yours is removed in “My account”, which asks for a code');
    assertWithin(this.user, { role: membership.role, permissions: permissionsOf(membership) });
    // Like the password: that of an account with more workshops cannot be removed by just one.
    if (membership.pending || (await this.usedElsewhere(userId))) throw new ConflictException('This person uses the account in another workshop: only they, or whoever runs the server, can remove their second factor');
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.twoFactor.deleteMany({ where: { userId, enabledAt: { not: null } } });
      if (!count) return;
      await this.audit(tx, 'twoFactor.remove', id, null, { email: membership.user.email });
      await notifyAccount(tx, userId, 'TWO_FACTOR_OFF');
    });
  }

  private usedElsewhere(userId: string) {
    return this.prisma.client.membership.count({ where: { userId, organizationId: { not: this.user.organizationId }, pending: false } });
  }

  /** It only records it: the worker creates the link and sends the email. The previous one stops being valid. */
  private async sendInvitation(tx: Prisma.TransactionClient, { id, userId }: MembershipRow) {
    await this.voidInvitations(tx, id);
    await tx.passwordReset.create({ data: { userId, membershipId: id, expiresAt: new Date(Date.now() + INVITATION_TTL) } });
  }

  private voidInvitations(tx: Prisma.TransactionClient, membershipId: string) {
    return tx.passwordReset.updateMany({ where: { membershipId, usedAt: null }, data: { usedAt: new Date() } });
  }

  /** Columns of the chosen role (built-in or custom), if whoever grants it has all its permissions. */
  private async resolveRole(ref: string): Promise<{ role: Role | null; customRoleId: string | null }> {
    const role = ROLES.find((r) => r === ref) ?? null;
    const customRole = role ? null : await this.prisma.client.customRole.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id: ref } } });
    if (!role && !customRole) throw new NotFoundException('Role not found');
    assertWithin(this.user, { role, permissions: permissionsOf({ role, customRole }) });
    return { role, customRoleId: customRole?.id ?? null };
  }

  /** The last active administrator cannot be left out. */
  private async assertAnotherAdmin(id: string) {
    const others = await this.prisma.client.membership.count({
      where: { organizationId: this.user.organizationId, role: 'ADMIN', active: true, id: { not: id } },
    });
    if (!others) throw new ConflictException('The workshop would be left without an administrator');
  }

  private async assertEmployee(employeeId: string) {
    const employee = await this.prisma.client.employee.count({ where: { organizationId: this.user.organizationId, id: employeeId } });
    if (!employee) throw new NotFoundException('Employee not found');
  }

  private async find(id: string) {
    const membership = await this.prisma.client.membership.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      include: membershipInclude,
    });
    if (!membership) throw new NotFoundException('Access not found');
    return membership;
  }

  private audit(tx: Prisma.TransactionClient, action: string, resourceId: string, before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'Membership', resourceId, ...(before && { before }), after } });
  }

  private toDto(m: MembershipRow): MembershipDto {
    return {
      id: m.id,
      userId: m.userId,
      email: m.user.email,
      // Until they confirm, this workshop knows nothing about the account beyond the email it typed.
      name: m.pending ? m.user.email : m.user.name,
      role: m.role,
      customRole: m.customRole && { id: m.customRole.id, name: m.customRole.name },
      active: m.active && m.user.active,
      pending: m.pending,
      twoFactor: !m.pending && !!m.user.twoFactor?.enabledAt,
      employeeId: m.employee?.id ?? null,
      employeeName: m.employee?.name ?? null,
      self: m.userId === this.user.id,
      createdAt: m.createdAt.toISOString(),
    };
  }
}
