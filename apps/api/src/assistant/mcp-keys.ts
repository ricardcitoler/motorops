import { ConflictException, type ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { ApiKeyProvider, AuthenticationContext, AuthenticationRegistry } from '@nestjs/authentication';
import type { McpKey } from '@motorops/db';
import { can, type CreatedMcpKeyDto, type CreateMcpKeyInput, type McpKeyDto, type WorkshopMcpKeyDto } from '@motorops/shared';
import { authUserInclude, toAuthUser, type AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';

const MAX_KEYS = 10;
const MCP_ROUTE = /^\/api\/v1\/mcp\/?$/;

/**
 * Personal keys for the MCP server. Whoever brings one is its user in its workshop, with the permissions they have at that moment:
 * if they are deactivated, lose the permission or the workshop turns MCP off, the key stops working on the next request.
 */
@Injectable()
export class McpKeyAuth extends ApiKeyProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super({ prefix: 'motorops', realm: 'mcp' });
    // Before the session: on the MCP route the key rules even if a cookie arrives too.
    registry.registerProvider(this, { order: -1 });
  }

  override async authenticate(context: ExecutionContext) {
    // It only opens the MCP server (and the tools called from it): in the rest of the API it is not a credential.
    const type = context.getType<string>();
    if (type !== 'mcp' && !(type === 'http' && MCP_ROUTE.test(context.switchToHttp().getRequest<{ path: string }>().path))) return null;
    const result = await super.authenticate(context);
    if (result && type === 'http') {
      const minuteAgo = new Date(Date.now() - 60_000);
      await this.prisma.client.mcpKey.updateMany({ where: { id: result.session!.keyId, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: minuteAgo } }] }, data: { lastUsedAt: new Date() } });
    }
    return result;
  }

  protected async findKey(id: string) {
    const key = await this.prisma.client.mcpKey.findUnique({
      where: { id },
      include: { membership: { include: { ...authUserInclude, organization: { select: { aiSettings: { select: { mcpEnabled: true } } } } } } },
    });
    if (!key) return null;
    const { membership } = key;
    const user = toAuthUser(membership);
    const open = membership.active && membership.user.active && membership.organization.aiSettings?.mcpEnabled && can(user, 'assistant.use');
    return open ? { hash: key.hash, user, expiresAt: key.expiresAt } : null;
  }
}

const toDto = (k: McpKey): McpKeyDto => ({ id: k.id, name: k.name, createdAt: k.createdAt.toISOString(), expiresAt: k.expiresAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() ?? null });

/** Each user creates and revokes their own, in their active workshop; whoever manages connections sees and revokes everyone's. */
@Injectable()
export class McpKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly keys: McpKeyAuth,
  ) {}

  private get mine() {
    const { organizationId, id: userId } = this.auth.requireUser();
    return { organizationId, userId };
  }

  async list(): Promise<McpKeyDto[]> {
    return (await this.prisma.client.mcpKey.findMany({ where: this.mine, orderBy: { createdAt: 'desc' } })).map(toDto);
  }

  async create({ name, days }: CreateMcpKeyInput): Promise<CreatedMcpKeyDto> {
    const mine = this.mine;
    const settings = await this.prisma.client.aiSettings.findUnique({ where: { organizationId: mine.organizationId } });
    if (!settings?.mcpEnabled) throw new ConflictException('The workshop has not turned on the MCP connection');
    // ponytail: two simultaneous creations can exceed by one; it only prevents endless growth.
    if ((await this.prisma.client.mcpKey.count({ where: mine })) >= MAX_KEYS) throw new ConflictException(`You can have ${MAX_KEYS} keys at most: revoke one you do not use`);
    const { key, id, hash } = this.keys.generate();
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const [row] = await this.prisma.client.$transaction([
      this.prisma.client.mcpKey.create({ data: { ...mine, id, hash, name, expiresAt } }),
      this.prisma.client.auditEvent.create({
        data: { organizationId: mine.organizationId, actorUserId: mine.userId, action: 'mcpKey.create', resourceType: 'McpKey', resourceId: mine.userId, after: { name, expiresAt: expiresAt.toISOString() } },
      }),
    ]);
    return { ...toDto(row), key };
  }

  async listAll(): Promise<WorkshopMcpKeyDto[]> {
    const { organizationId } = this.mine;
    const rows = await this.prisma.client.mcpKey.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, include: { membership: { select: { user: { select: { name: true } } } } } });
    return rows.map((k) => ({ ...toDto(k), userName: k.membership.user.name }));
  }

  revoke(id: string) {
    return this.remove({ ...this.mine, id });
  }

  revokeAny(id: string) {
    return this.remove({ organizationId: this.mine.organizationId, id });
  }

  private async remove(where: { organizationId: string; userId?: string; id: string }) {
    const { organizationId, userId } = this.mine;
    await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.mcpKey.findFirst({ where });
      const { count } = await tx.mcpKey.deleteMany({ where });
      if (!row || !count) throw new NotFoundException();
      await tx.auditEvent.create({
        data: { organizationId, actorUserId: userId, action: 'mcpKey.revoke', resourceType: 'McpKey', resourceId: row.userId, before: { name: row.name } },
      });
    });
  }
}
