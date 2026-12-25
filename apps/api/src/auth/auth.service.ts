import { createHash } from 'node:crypto';
import { ForbiddenException, Injectable, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import type { ChangePasswordInput, MeResponse, ResetPasswordInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { normalizeEmail, type AuthUser } from './auth-user.js';
import { revokeCredentials } from './credentials.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /** Checks the password and picks the workshop: the requested one, or the user's first active one. */
  async verifyLogin(email: string, password: string, organizationId?: string) {
    const user = await this.prisma.client.user.findUnique({ where: { email: normalizeEmail(email) } });
    // Without a user it is verified against a dummy hash: same answer and same time.
    const valid = await this.passwordHasher.verify(password, user?.passwordHash);
    if (!valid || !user?.passwordHash || !user.active) {
      throw new UnauthorizedException('Wrong email or password');
    }
    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      await this.prisma.client.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwordHasher.hash(password) },
      });
    }
    const membership = await this.activeMembership(user.id, organizationId);
    return { userId: user.id, organizationId: membership.organizationId };
  }

  async changePassword(userId: string, { currentPassword, newPassword }: ChangePasswordInput) {
    const user = await this.prisma.client.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwordHasher.verify(currentPassword, user.passwordHash))) {
      throw new UnprocessableEntityException('The current password is not right');
    }
    await this.setPassword(userId, newPassword);
  }

  /** It only records the request; the worker generates the token and sends the email. One per user every two minutes. */
  async requestPasswordReset(email: string) {
    const user = await this.prisma.client.user.findUnique({ where: { email: normalizeEmail(email) } });
    if (!user?.active) return;
    const now = Date.now();
    const recent = await this.prisma.client.passwordReset.count({ where: { userId: user.id, usedAt: null, membershipId: null, createdAt: { gt: new Date(now - 2 * 60_000) } } });
    if (!recent) await this.prisma.client.passwordReset.create({ data: { userId: user.id, expiresAt: new Date(now + 60 * 60_000) } });
  }

  async resetPassword({ token, newPassword }: ResetPasswordInput) {
    const where = { tokenHash: createHash('sha256').update(token).digest('hex'), usedAt: null, expiresAt: { gt: new Date() } };
    const reset = await this.prisma.client.passwordReset.findFirst({ where: { ...where, user: { active: true } }, include: { user: true } });
    // Whoever created the account in another workshop may know the current password: it does not confirm an access.
    if (reset?.membershipId && (await this.passwordHasher.verify(newPassword, reset.user.passwordHash))) {
      throw new UnprocessableEntityException('Choose a password different from the one you had');
    }
    // Marking it as used is atomic: the same link is not valid twice, nor at the same time.
    const used = reset && (await this.prisma.client.passwordReset.updateMany({ where, data: { usedAt: new Date() } }));
    if (!reset || !used?.count) throw new UnprocessableEntityException('The link is no longer valid: ask for another one');
    await this.setPassword(reset.userId, newPassword, reset.membershipId);
  }

  private async setPassword(userId: string, password: string, confirms?: string | null) {
    const passwordHash = await this.passwordHasher.hash(password);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await revokeCredentials(tx, userId);
      if (confirms) {
        const { organizationId } = await tx.membership.update({ where: { id: confirms, pending: true }, data: { pending: false, active: true } });
        await tx.auditEvent.create({ data: { organizationId, actorUserId: userId, action: 'membership.confirm', resourceType: 'Membership', resourceId: confirms } });
      }
    });
  }

  async activeMembership(userId: string, organizationId?: string) {
    const membership = await this.prisma.client.membership.findFirst({
      where: { userId, active: true, ...(organizationId ? { organizationId } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    if (!membership) throw new ForbiddenException('You have no access to that workshop');
    return membership;
  }

  async me(user: AuthUser): Promise<MeResponse> {
    const memberships = await this.prisma.client.membership.findMany({
      where: { userId: user.id, active: true },
      include: { organization: { include: { logo: { select: { updatedAt: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const current = memberships.find((m) => m.organizationId === user.organizationId)!.organization;
    return {
      user: { id: user.id, email: user.email, name: user.name },
      organization: {
        id: current.id,
        name: current.name,
        timezone: current.timezone,
        currency: current.currency,
        logo: current.logo?.updatedAt.getTime().toString() ?? null,
      },
      role: user.role,
      roleName: user.roleName,
      permissions: user.permissions,
      memberships: memberships.map((m) => ({
        organizationId: m.organizationId,
        organizationName: m.organization.name,
      })),
    };
  }
}
