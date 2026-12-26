import { Body, Controller, Delete, Get, Header, HttpCode, Injectable, Module, NotFoundException, Patch, Put, StreamableFile, UnprocessableEntityException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can, Policy } from '@nestjs/authorization';
import type { Organization, Prisma } from '@motorops/db';
import { BACKUP_LATE_HOURS, can, LOGO_MAX_BYTES, updateOrganizationSchema, type BackupStatusDto, type OrganizationDto, type UpdateOrganizationInput } from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { isUsableLogo } from './logo.js';

@Policy()
export class OrganizationPolicy {
  manage(user: AuthUser | null) {
    return can(user, 'settings.manage');
  }
}

/** Settings of the session's workshop. What has already been issued does not change: each invoice carries a copy of the issuer's data. */
@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  async get(): Promise<OrganizationDto> {
    return toDto(await this.prisma.client.organization.findUniqueOrThrow({ where: { id: this.auth.requireUser().organizationId } }));
  }

  async update(input: UpdateOrganizationInput): Promise<OrganizationDto> {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    return this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const before = toDto(await tx.organization.findUniqueOrThrow({ where: { id: organizationId } }));
      const after = toDto(await tx.organization.update({ where: { id: organizationId }, data: input }));
      // In the audit log, only what changes.
      const changed = (Object.keys(after) as (keyof OrganizationDto)[]).filter((k) => before[k] !== after[k]);
      if (changed.length) {
        const pick = (o: OrganizationDto): Prisma.InputJsonObject => Object.fromEntries(changed.map((k) => [k, o[k]]));
        await tx.auditEvent.create({
          data: { organizationId, actorUserId, action: 'settings.update', resourceType: 'Organization', resourceId: organizationId, before: pick(before), after: pick(after) },
        });
      }
      return after;
    });
  }

  /** Backups are for the whole server, not one workshop: it only says when, where and how much space they take. */
  async backups(): Promise<BackupStatusDto> {
    const s = await this.prisma.client.backupStatus.findUnique({ where: { id: 1 } });
    return {
      installed: !!s,
      lastOkAt: s?.lastOkAt?.toISOString() ?? null,
      lastSize: s?.lastSize == null ? null : Number(s.lastSize),
      lastErrorAt: s?.lastErrorAt?.toISOString() ?? null,
      late: !!s && (s.lastOkAt?.getTime() ?? 0) < Date.now() - BACKUP_LATE_HOURS * 3_600_000,
      folder: s?.folder ?? null,
      program: s?.program ?? null,
      button: s?.button ?? false,
    };
  }

  async logo() {
    const logo = await this.prisma.client.organizationLogo.findUnique({ where: { organizationId: this.auth.requireUser().organizationId } });
    if (!logo) throw new NotFoundException('The workshop has no logo');
    return logo;
  }

  /** Always JPEG: the web app converts whatever is chosen. It shows on new documents; an issued invoice keeps its PDF. */
  async setLogo(file: { buffer: Buffer } | undefined) {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    if (!file || !isUsableLogo(file.buffer)) throw new UnprocessableEntityException('The logo is not a valid JPEG image');
    const image = { mimeType: 'image/jpeg', data: new Uint8Array(file.buffer) };
    await this.prisma.client.$transaction([
      this.prisma.client.organizationLogo.upsert({ where: { organizationId }, create: { organizationId, ...image }, update: image }),
      this.prisma.client.auditEvent.create({ data: { organizationId, actorUserId, action: 'logo.update', resourceType: 'Organization', resourceId: organizationId } }),
    ]);
  }

  async removeLogo() {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.organizationLogo.deleteMany({ where: { organizationId } });
      if (count) await tx.auditEvent.create({ data: { organizationId, actorUserId, action: 'logo.delete', resourceType: 'Organization', resourceId: organizationId } });
    });
  }
}

const toDto = (o: Organization): OrganizationDto => ({
  name: o.name,
  legalName: o.legalName,
  taxId: o.taxId,
  address: o.address,
  email: o.email,
  timezone: o.timezone,
  laborRate: o.laborRate.toFixed(2),
  defaultTaxRate: o.defaultTaxRate.toString(),
  paymentTermsDays: o.paymentTermsDays,
  quoteValidityDays: o.quoteValidityDays,
});

@Controller('organization')
export class OrganizationController {
  constructor(private readonly organization: OrganizationService) {}

  @Get()
  @Can(OrganizationPolicy, 'manage')
  get() {
    return this.organization.get();
  }

  @Patch()
  @Can(OrganizationPolicy, 'manage')
  update(@Body({ schema: updateOrganizationSchema }) body: UpdateOrganizationInput) {
    return this.organization.update(body);
  }

  @Get('backups')
  @Can(OrganizationPolicy, 'manage')
  backups() {
    return this.organization.backups();
  }

  /** Anyone in the workshop sees it: it is in the sidebar. The web app changes `?v=` with each new logo. */
  @Get('logo')
  @Can.Anyone()
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=86400')
  async logo() {
    const { data, mimeType } = await this.organization.logo();
    return new StreamableFile(data, { type: mimeType, length: data.length });
  }

  @Put('logo')
  @HttpCode(204)
  @Can(OrganizationPolicy, 'manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LOGO_MAX_BYTES, files: 1, fields: 0 } }))
  async setLogo(@UploadedFile() file: { buffer: Buffer } | undefined) {
    await this.organization.setLogo(file);
  }

  @Delete('logo')
  @HttpCode(204)
  @Can(OrganizationPolicy, 'manage')
  async removeLogo() {
    await this.organization.removeLogo();
  }
}

@Module({ controllers: [OrganizationController], providers: [OrganizationService, OrganizationPolicy] })
export class OrganizationModule {}
