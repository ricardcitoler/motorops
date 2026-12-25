import { Body, Controller, Get, HttpCode, Injectable, Module, Post, Put } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  readStaffNoticesSchema,
  STAFF_NOTICES_SHOWN,
  staffNoticeSettingSchema,
  type ReadStaffNoticesInput,
  type StaffNoticeDto,
  type StaffNoticeKind,
  type StaffNoticesDto,
  type StaffNoticeSettingInput,
  type StaffNoticeSettingsDto,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationPolicy } from '../notifications/notification.policy.js';

@Injectable()
export class StaffNoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  /** Only this person's, in the workshop they are in now. */
  private get mine() {
    const { id: userId, organizationId } = this.auth.requireUser();
    return { organizationId, membership: { userId } };
  }

  async list(): Promise<StaffNoticesDto> {
    const [rows, unread] = await Promise.all([
      this.prisma.client.staffNotice.findMany({ where: this.mine, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: STAFF_NOTICES_SHOWN }),
      this.prisma.client.staffNotice.count({ where: { ...this.mine, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map((n) => ({
        id: n.id,
        kind: n.kind as StaffNoticeKind,
        workOrderId: n.workOrderId,
        ...(n.data as unknown as Pick<StaffNoticeDto, 'tag' | 'who'>),
        createdAt: n.createdAt.toISOString(),
        read: !!n.readAt,
      })),
    };
  }

  async read({ ids }: ReadStaffNoticesInput) {
    await this.prisma.client.staffNotice.updateMany({ where: { ...this.mine, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
  }

  async settings(): Promise<StaffNoticeSettingsDto> {
    const rows = await this.prisma.client.staffNoticeMute.findMany({ where: { organizationId: this.auth.requireUser().organizationId } });
    return { muted: rows.map((r) => r.kind as StaffNoticeKind) };
  }

  async configure({ kind, enabled }: StaffNoticeSettingInput) {
    const { organizationId } = this.auth.requireUser();
    if (enabled) await this.prisma.client.staffNoticeMute.deleteMany({ where: { organizationId, kind } });
    else await this.prisma.client.staffNoticeMute.createMany({ data: { organizationId, kind }, skipDuplicates: true });
    return this.settings();
  }
}

@Controller('staff-notices')
export class StaffNoticesController {
  constructor(private readonly notices: StaffNoticesService) {}

  @Get()
  @Can.Anyone()
  list() {
    return this.notices.list();
  }

  @Post('read')
  @HttpCode(204)
  @Can.Anyone()
  read(@Body({ schema: readStaffNoticesSchema }) body: ReadStaffNoticesInput) {
    return this.notices.read(body);
  }

  @Get('settings')
  @Can(NotificationPolicy, 'view')
  settings() {
    return this.notices.settings();
  }

  @Put('settings')
  @Can(NotificationPolicy, 'manage')
  configure(@Body({ schema: staffNoticeSettingSchema }) body: StaffNoticeSettingInput) {
    return this.notices.configure(body);
  }
}

@Module({ controllers: [StaffNoticesController], providers: [StaffNoticesService] })
export class StaffNoticesModule {}
