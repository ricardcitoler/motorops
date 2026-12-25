import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, SessionCookieProvider, type SessionRecord } from '@nestjs/authentication';
import { PrismaService } from '../database/prisma.service.js';
import { authUserInclude, toAuthUser, type AuthUser } from './auth-user.js';

@Injectable()
export class SessionAuth extends SessionCookieProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  // On every request: if the user or their membership in the active workshop is no longer active,
  // returning null closes the session at once.
  async validate(session: SessionRecord): Promise<AuthUser | null> {
    const organizationId = session.metadata?.organizationId;
    if (typeof organizationId !== 'string') return null;
    const membership = await this.prisma.client.membership.findFirst({
      where: { userId: session.userId, organizationId, active: true, user: { active: true } },
      include: authUserInclude,
    });
    return membership && toAuthUser(membership);
  }
}
