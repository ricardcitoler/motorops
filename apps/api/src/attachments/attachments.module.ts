import {
  Body, ConflictException, Controller, Delete, ForbiddenException, Get, Header, HttpCode, Injectable, Module, NotFoundException,
  Param, ParseUUIDPipe, Post, Query, StreamableFile, UnprocessableEntityException, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can, Policy } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Prisma } from '@motorops/db';
import {
  ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_COUNT, attachmentOwnerSchema, can, createAttachmentSchema, sniffAttachment, workOrderCode,
  type AttachmentDto, type AttachmentOwner, type AttachmentType, type CreateAttachmentInput,
} from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { workOrderScope } from '../work-orders/work-order.scope.js';

@Policy()
export class AttachmentPolicy {
  view(user: AuthUser | null) {
    return can(user, 'workOrders.view') || can(user, 'vehicles.view') || can(user, 'fleet.view');
  }

  manage(user: AuthUser | null) {
    return can(user, 'attachments.manage');
  }
}

/** What is used from multer (its types package is not published). */
interface Upload {
  originalname: string;
  size: number;
  buffer: Buffer<ArrayBuffer>;
}

const include = { uploadedBy: { select: { name: true } }, workOrder: { select: { number: true } } } satisfies Prisma.AttachmentInclude;
type Row = Prisma.AttachmentGetPayload<{ include: typeof include; omit: { data: true } }>;

const SIGNED = 'The customer has already signed: the photos cannot be changed';

// ponytail: files go in PostgreSQL (a single backup, no orphans or separate volume);
// move to an object store when they weigh more than the rest of the database.
@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  /** Those of the work orders they can see (the mechanic, their own), of vehicles if they can see their records and of the fleet if they can see it. */
  private scope(): Prisma.AttachmentWhereInput {
    const vehicles = can(this.user, 'vehicles.view') ? [{ vehicleId: { not: null } }] : [];
    const interventions = can(this.user, 'fleet.view') ? [{ interventionId: { not: null } }] : [];
    const handovers = can(this.user, 'fleet.viewContracts') ? [{ handoverId: { not: null } }] : [];
    return { organizationId: this.user.organizationId, OR: [{ workOrder: workOrderScope(this.user) }, ...vehicles, ...interventions, ...handovers] };
  }

  /** The work order, vehicle or intervention must exist in the workshop and be visible to the user. */
  private async requireOwner({ workOrderId, vehicleId, interventionId, handoverId }: AttachmentOwner) {
    if (workOrderId) {
      if (!(await this.prisma.client.workOrder.count({ where: { AND: [workOrderScope(this.user), { id: workOrderId }] } }))) throw new NotFoundException('Work order not found');
      return;
    }
    if (interventionId) {
      if (!can(this.user, 'fleet.view')) throw new ForbiddenException('Your role cannot see the fleet');
      if (!(await this.prisma.client.machineIntervention.count({ where: { organizationId: this.user.organizationId, id: interventionId } }))) throw new NotFoundException('Job not found');
      return;
    }
    if (handoverId) {
      if (!can(this.user, 'fleet.viewContracts')) throw new ForbiddenException('Your role cannot see the fleet contracts');
      if (!(await this.prisma.client.fleetHandover.count({ where: { organizationId: this.user.organizationId, id: handoverId } }))) throw new NotFoundException('Handover not found');
      return;
    }
    if (!can(this.user, 'vehicles.view')) throw new ForbiddenException('Your role cannot see the vehicle records');
    if (!(await this.prisma.client.vehicle.count({ where: { organizationId: this.user.organizationId, id: vehicleId } }))) throw new NotFoundException('Vehicle not found');
  }

  async list(owner: AttachmentOwner): Promise<AttachmentDto[]> {
    await this.requireOwner(owner);
    const { workOrderId, vehicleId, interventionId, handoverId } = owner;
    const rows = await this.prisma.client.attachment.findMany({
      where: { AND: [this.scope(), workOrderId ? { workOrderId } : interventionId ? { interventionId } : handoverId ? { handoverId } : { OR: [{ vehicleId }, { workOrder: { vehicleId } }] }] },
      include,
      omit: { data: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 200,
    });
    return rows.map((r) => this.toDto(r));
  }

  async create({ inspectionItemId, ...owner }: CreateAttachmentInput, file: Upload | undefined): Promise<AttachmentDto> {
    if (!file?.size) throw new UnprocessableEntityException('The file is missing');
    const mimeType = sniffAttachment(file.buffer);
    if (!mimeType) throw new UnprocessableEntityException('Only photos (JPG, PNG or WebP) and PDFs are accepted');
    await this.requireOwner(owner);
    const { organizationId, id: uploadedByUserId } = this.user;
    // The photos are part of what the customer signed.
    if (owner.handoverId && (await this.prisma.client.fleetHandover.count({ where: { organizationId, id: owner.handoverId, signedAt: { not: null } } }))) throw new ConflictException(SIGNED);
    if (inspectionItemId) {
      // The customer will see it through their link: photos only, and only while the inspection is being done.
      if (mimeType === 'application/pdf') throw new UnprocessableEntityException('Only photos are accepted in the inspection');
      const item = await this.prisma.client.inspectionItem.findFirst({ where: { organizationId, workOrderId: owner.workOrderId, id: inspectionItemId }, select: { inspection: { select: { finishedAt: true } } } });
      if (!item) throw new NotFoundException('Inspection point not found');
      if (item.inspection.finishedAt) throw new ConflictException('The inspection is finished: reopen it to change it');
    }
    if ((await this.prisma.client.attachment.count({ where: { organizationId, ...owner } })) >= ATTACHMENT_MAX_COUNT) {
      throw new ConflictException(`There are already ${ATTACHMENT_MAX_COUNT} files: delete one first`);
    }
    const row = await this.prisma.client.attachment.create({
      data: { ...owner, inspectionItemId, organizationId, uploadedByUserId, mimeType, size: file.size, filename: cleanName(file.originalname), data: file.buffer },
      include,
      omit: { data: true },
    });
    return this.toDto(row);
  }

  async file(id: string) {
    const row = await this.prisma.client.attachment.findFirst({ where: { AND: [this.scope(), { id }] } });
    if (!row) throw new NotFoundException('File not found');
    return row;
  }

  async remove(id: string) {
    const row = await this.prisma.client.attachment.findFirst({ where: { AND: [this.scope(), { id }] }, omit: { data: true }, include: { handover: { select: { signedAt: true } }, inspectionItem: { select: { inspection: { select: { finishedAt: true } } } } } });
    if (!row) throw new NotFoundException('File not found');
    if (row.inspectionItem?.inspection.finishedAt) throw new ConflictException('It belongs to a finished inspection: reopen it to change it');
    if (row.handover?.signedAt) throw new ConflictException(SIGNED);
    if (!this.canDelete(row)) throw new ForbiddenException('Only the person who uploaded it or a manager can delete it');
    const { organizationId, id: actorUserId } = this.user;
    await this.prisma.client.$transaction([
      this.prisma.client.attachment.deleteMany({ where: { organizationId, id } }),
      this.prisma.client.auditEvent.create({
        data: { organizationId, actorUserId, action: 'attachment.delete', resourceType: 'Attachment', resourceId: id, before: { filename: row.filename, workOrderId: row.workOrderId, vehicleId: row.vehicleId, interventionId: row.interventionId, handoverId: row.handoverId } },
      }),
    ]);
  }

  private canDelete(row: { uploadedByUserId: string }) {
    return can(this.user, 'attachments.manage') && (row.uploadedByUserId === this.user.id || can(this.user, 'workOrders.manage'));
  }

  private toDto(r: Row): AttachmentDto {
    return {
      id: r.id,
      filename: r.filename,
      mimeType: r.mimeType as AttachmentType,
      size: r.size,
      uploadedByName: r.uploadedBy.name,
      createdAt: r.createdAt.toISOString(),
      workOrderId: r.workOrderId,
      workOrderCode: r.workOrder && workOrderCode(r.workOrder.number),
      canDelete: this.canDelete(r),
    };
  }
}

/** multer reads the name as latin1; UTF-8 is recovered, and paths and control characters are removed. */
const cleanName = (name: string) =>
  Buffer.from(name, 'latin1').toString('utf8').replace(/^.*[\\/]/, '').replace(/[\p{C}"]/gu, '').trim().slice(-150) || 'archivo';

@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  @Can(AttachmentPolicy, 'view')
  list(@Query({ schema: attachmentOwnerSchema }) owner: AttachmentOwner) {
    return this.attachments.list(owner);
  }

  @Post()
  @Can(AttachmentPolicy, 'manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1, fields: 5, fieldSize: 1000 } }))
  create(@Body({ schema: createAttachmentSchema }) owner: CreateAttachmentInput, @UploadedFile() file: Upload | undefined) {
    return this.attachments.create(owner, file);
  }

  @Get(':id')
  @Can(AttachmentPolicy, 'view')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=300')
  async file(@Param('id', ParseUUIDPipe) id: string) {
    const { data, mimeType, filename } = await this.attachments.file(id);
    return new StreamableFile(data, { type: mimeType, length: data.length, disposition: `inline; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` });
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(AttachmentPolicy, 'manage')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.attachments.remove(id);
  }
}

@Module({ controllers: [AttachmentsController], providers: [AttachmentsService, AttachmentPolicy] })
export class AttachmentsModule {}
