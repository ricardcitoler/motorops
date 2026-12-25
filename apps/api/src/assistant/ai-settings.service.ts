import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { decryptSecret, encryptSecret, type AiSettings, type Prisma } from '@motorops/db';
import type { AiModelsInput, AiProvider, AiSettingsDto, AiSettingsInput, McpSettingsInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AiProviders, aiSecret, type AiConnection } from './ai-providers.js';

/** Which AI each workshop uses. Off until someone with access to settings picks a provider; their key never leaves here again. */
@Injectable()
export class AiSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly providers: AiProviders,
  ) {}

  private find() {
    return this.prisma.client.aiSettings.findUnique({ where: { organizationId: this.auth.requireUser().organizationId } });
  }

  async get(): Promise<AiSettingsDto> {
    return this.toDto(await this.find());
  }

  private toDto(s: AiSettings | null): AiSettingsDto {
    return { provider: (s?.provider as AiProvider) ?? null, model: s?.model ?? null, hasKey: !!s?.encryptedKey, mcpEnabled: !!s?.mcpEnabled, available: this.providers.available() };
  }

  /** What the workshop's assistant answers with, or null if it is off or this server can no longer use it. */
  async current() {
    const s = await this.find();
    if (!s?.provider || !s.model || !this.providers.available().includes(s.provider as AiProvider)) return null;
    return { ...this.connection(s), model: s.model };
  }

  private connection(s: AiSettings): AiConnection {
    return { provider: s.provider as AiProvider, key: s.encryptedKey && this.decrypt(s.encryptedKey) };
  }

  private decrypt(encrypted: string) {
    try {
      return decryptSecret(encrypted, aiSecret()!);
    } catch {
      throw new ConflictException('The saved AI key can no longer be read: type it again in AI connections');
    }
  }

  /** The key entered or, if none is entered, the stored one; never another provider's. */
  private async resolve({ provider, apiKey }: AiModelsInput): Promise<AiConnection> {
    if (!this.providers.available().includes(provider)) throw new UnprocessableEntityException('This server is not set up for that provider');
    if (provider === 'local') return { provider, key: null };
    if (apiKey) return { provider, key: apiKey };
    const saved = await this.find();
    if (saved?.provider !== provider || !saved.encryptedKey) throw new UnprocessableEntityException('Type that provider\'s API key');
    return this.connection(saved);
  }

  async models(input: AiModelsInput) {
    return this.providers.models(await this.resolve(input));
  }

  async update(input: AiSettingsInput) {
    const connection = await this.resolve(input);
    if (!(await this.providers.models(connection)).includes(input.model)) throw new UnprocessableEntityException('That key gives no access to that model: choose one from the list');
    return this.save('ai.update', {
      provider: input.provider,
      model: input.model,
      encryptedKey: connection.key && encryptSecret(connection.key, aiSecret()!),
    }, { newKey: !!input.apiKey });
  }

  /** Turns the assistant off and deletes the key. */
  disable() {
    return this.save('ai.disable', { provider: null, model: null, encryptedKey: null });
  }

  setMcp({ enabled }: McpSettingsInput) {
    return this.save('mcp.update', { mcpEnabled: enabled });
  }

  private async save(action: string, data: Partial<Pick<AiSettings, 'provider' | 'model' | 'encryptedKey' | 'mcpEnabled'>>, extra: Prisma.InputJsonObject = {}): Promise<AiSettingsDto> {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    // In the audit log, what was chosen; about the key, only whether it changed.
    const audited = (s: AiSettings | null): Prisma.InputJsonObject => (action === 'mcp.update' ? { enabled: !!s?.mcpEnabled } : { provider: s?.provider ?? null, model: s?.model ?? null });
    return this.prisma.client.$transaction(async (tx) => {
      const before = await tx.aiSettings.findUnique({ where: { organizationId } });
      const after = await tx.aiSettings.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId, action, resourceType: 'AiSettings', resourceId: organizationId, before: audited(before), after: { ...audited(after), ...extra } },
      });
      return this.toDto(after);
    });
  }
}
