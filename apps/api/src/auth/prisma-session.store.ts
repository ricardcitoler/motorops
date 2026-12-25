import { Injectable } from '@nestjs/common';
import { AuthenticationStorage, type SessionRecord, type SessionStore } from '@nestjs/authentication';
import type { AuthSession, Prisma } from '@motorops/db';
import { PrismaService } from '../database/prisma.service.js';

/**
 * @nestjs/authentication sessions in PostgreSQL. touchSession and deleteSession
 * are a single conditional statement, as the package's contract requires.
 */
@Injectable()
export class PrismaSessionStore implements SessionStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this });
  }

  async getSession(id: string) {
    const row = await this.prisma.client.authSession.findUnique({ where: { id } });
    return row ? toRecord(row) : undefined;
  }

  async createSession(record: SessionRecord) {
    const { extra: _, metadata, ...rest } = record;
    await this.prisma.client.authSession.create({
      data: { ...rest, metadata: metadata as Prisma.InputJsonValue | undefined },
    });
    await this.prisma.client.authSession.deleteMany({ where: { expiresAt: { lte: record.createdAt } } });
  }

  async touchSession(id: string, lastActiveAt: Date) {
    await this.prisma.client.authSession.updateMany({
      where: { id, lastActiveAt: { lt: lastActiveAt } },
      data: { lastActiveAt },
    });
  }

  async deleteSession(id: string) {
    const { count } = await this.prisma.client.authSession.deleteMany({ where: { id } });
    return count > 0;
  }

  async listUserSessions(userId: string) {
    const rows = await this.prisma.client.authSession.findMany({ where: { userId } });
    return rows.map(toRecord);
  }

  async deleteUserSessions(userId: string) {
    await this.prisma.client.authSession.deleteMany({ where: { userId } });
  }
}

const toRecord = ({ mfa, metadata, ...row }: AuthSession): SessionRecord => ({
  ...row,
  ...(mfa ? { mfa: mfa as SessionRecord['mfa'] } : {}),
  ...(metadata ? { metadata: metadata as Record<string, unknown> } : {}),
});
