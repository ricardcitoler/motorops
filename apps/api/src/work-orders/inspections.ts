import { Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  CLOSED_WORK_ORDER_STATUSES,
  createInspectionItemSchema,
  INSPECTION_POINTS,
  updateInspectionItemSchema,
  type CreateInspectionItemInput,
  type InspectionDto,
  type UpdateInspectionItemInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { inspectionItemsInclude, toInspectionItem } from './inspection.mapper.js';
import { WorkOrderPolicy } from './work-order.policy.js';
import { workOrderScope } from './work-order.scope.js';

/**
 * Inspection sheet of a work order: points in green, amber or red, with a note and photos. Once finished, the customer sees it in
 * their quote's link and it only changes by reopening it. See docs/adr/0041.
 */
@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  async get(workOrderId: string): Promise<InspectionDto> {
    await this.workOrder(workOrderId);
    const { organizationId } = this.auth.requireUser();
    const inspection = await this.prisma.client.inspection.findUnique({
      where: { organizationId_workOrderId: { organizationId, workOrderId } },
      include: { items: inspectionItemsInclude, finishedBy: { select: { name: true } } },
    });
    return {
      items: inspection?.items.map(toInspectionItem) ?? [],
      finishedAt: inspection?.finishedAt?.toISOString() ?? null,
      finishedByName: inspection?.finishedBy?.name ?? null,
      locked: !!inspection?.finishedAt && (await this.approved(this.prisma.client, workOrderId, inspection.finishedAt)),
    };
  }

  /** Starts the sheet with the built-in points, all unchecked. */
  async start(workOrderId: string) {
    const { organizationId } = await this.openWorkOrder(workOrderId);
    await this.prisma.client.inspection.create({
      data: { organizationId, workOrderId, items: { create: INSPECTION_POINTS.map((point, position) => ({ point, position })) } },
    });
    return this.get(workOrderId);
  }

  async addItem(workOrderId: string, { name }: CreateInspectionItemInput) {
    const { organizationId } = await this.openWorkOrder(workOrderId);
    await this.prisma.client.$transaction(async (tx) => {
      await this.lock(tx, workOrderId);
      const last = await tx.inspectionItem.aggregate({ where: { organizationId, workOrderId }, _max: { position: true } });
      await tx.inspectionItem.create({ data: { organizationId, workOrderId, name, position: (last._max.position ?? -1) + 1 } });
    });
    return this.get(workOrderId);
  }

  async updateItem(workOrderId: string, itemId: string, input: UpdateInspectionItemInput) {
    const { organizationId } = await this.openWorkOrder(workOrderId);
    await this.prisma.client.$transaction(async (tx) => {
      await this.lock(tx, workOrderId);
      const changed = await tx.inspectionItem.updateMany({ where: { organizationId, workOrderId, id: itemId }, data: input });
      if (!changed.count) throw new NotFoundException('Inspection point not found');
    });
    return this.get(workOrderId);
  }

  async finish(workOrderId: string) {
    const { organizationId, id: finishedByUserId } = await this.openWorkOrder(workOrderId);
    await this.prisma.client.$transaction(async (tx) => {
      await this.lock(tx, workOrderId);
      if (!(await tx.inspectionItem.count({ where: { organizationId, workOrderId, result: { not: null } } }))) throw new ConflictException('Check at least one point before finishing');
      await tx.inspection.update({ where: { organizationId_workOrderId: { organizationId, workOrderId } }, data: { finishedAt: new Date(), finishedByUserId } });
      await this.audit(tx, 'inspection.finish', workOrderId);
    });
    return this.get(workOrderId);
  }

  /** The customer stops seeing it until it is finished again. If they have already accepted a quote with it, it is their proof and is not touched. */
  async reopen(workOrderId: string) {
    const { organizationId } = await this.openWorkOrder(workOrderId);
    await this.prisma.client.$transaction(async (tx) => {
      const { finishedAt } = await this.lock(tx, workOrderId, true);
      if (await this.approved(tx, workOrderId, finishedAt!)) throw new ConflictException('The customer has already accepted a quote with this inspection: it cannot be changed');
      await tx.inspection.update({ where: { organizationId_workOrderId: { organizationId, workOrderId } }, data: { finishedAt: null, finishedByUserId: null } });
      await this.audit(tx, 'inspection.reopen', workOrderId);
    });
    return this.get(workOrderId);
  }

  private async approved(db: Prisma.TransactionClient, workOrderId: string, finishedAt: Date) {
    const { organizationId } = this.auth.requireUser();
    return (await db.quote.count({ where: { organizationId, workOrderId, status: 'ACCEPTED', decidedAt: { gte: finishedAt } } })) > 0;
  }

  /** Locks the sheet: finishing it and changing a point at the same time do not cross. */
  private async lock(tx: Prisma.TransactionClient, workOrderId: string, finished = false) {
    const { organizationId } = this.auth.requireUser();
    await tx.$queryRaw`SELECT 1 FROM "Inspection" WHERE "organizationId" = ${organizationId}::uuid AND "workOrderId" = ${workOrderId}::uuid FOR UPDATE`;
    const inspection = await tx.inspection.findUnique({ where: { organizationId_workOrderId: { organizationId, workOrderId } } });
    if (!inspection) throw new NotFoundException('The inspection has not been started');
    if (!!inspection.finishedAt !== finished) throw new ConflictException(finished ? 'The inspection is not finished' : 'The inspection is finished: reopen it to change it');
    return inspection;
  }

  private audit(tx: Prisma.TransactionClient, action: string, workOrderId: string) {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType: 'WorkOrder', resourceId: workOrderId } });
  }

  private async workOrder(id: string) {
    const workOrder = await this.prisma.client.workOrder.findFirst({ where: { AND: [workOrderScope(this.auth.requireUser()), { id }] }, select: { status: true } });
    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }

  private async openWorkOrder(id: string) {
    if (CLOSED_WORK_ORDER_STATUSES.includes((await this.workOrder(id)).status)) throw new ConflictException('The work order is closed');
    return this.auth.requireUser();
  }
}

@Controller('work-orders/:id/inspection')
export class InspectionsController {
  constructor(private readonly inspections: InspectionsService) {}

  @Get()
  @Can(WorkOrderPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.inspections.get(id);
  }

  @Post()
  @Can(WorkOrderPolicy, 'work')
  start(@Param('id', ParseUUIDPipe) id: string) {
    return this.inspections.start(id);
  }

  @Post('items')
  @Can(WorkOrderPolicy, 'work')
  addItem(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createInspectionItemSchema }) body: CreateInspectionItemInput) {
    return this.inspections.addItem(id, body);
  }

  @Patch('items/:itemId')
  @Can(WorkOrderPolicy, 'work')
  updateItem(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body({ schema: updateInspectionItemSchema }) body: UpdateInspectionItemInput) {
    return this.inspections.updateItem(id, itemId, body);
  }

  @Post('finish')
  @HttpCode(200)
  @Can(WorkOrderPolicy, 'work')
  finish(@Param('id', ParseUUIDPipe) id: string) {
    return this.inspections.finish(id);
  }

  @Post('reopen')
  @HttpCode(200)
  @Can(WorkOrderPolicy, 'work')
  reopen(@Param('id', ParseUUIDPipe) id: string) {
    return this.inspections.reopen(id);
  }
}
