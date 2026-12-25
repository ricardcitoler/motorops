import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  BROADCAST_TYPE,
  channelOrder,
  CHANNELS,
  CLOSED_WORK_ORDER_STATUSES,
  commonVariables,
  decideDelivery,
  destinationFor,
  type BroadcastCategory,
  type BroadcastDto,
  type BroadcastSegment,
  type CreateBroadcastInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { orgSelect, vehicleSelect } from './builders.js';

const include = { createdBy: { select: { name: true } } } as const satisfies Prisma.BroadcastInclude;
type Row = Prisma.BroadcastGetPayload<{ include: typeof include }>;

/**
 * Broadcasts (ADR 0009): a one-off message to a segment of customers, without an event. Scheduling it creates one
 * MessageDelivery per customer; whoever lacks consent for the category or a destination on any channel is already left as
 * SKIPPED, so the broadcast shows how many are left out. The worker checks everything again when sending.
 */
@Injectable()
export class BroadcastsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  async list(): Promise<BroadcastDto[]> {
    const { organizationId } = this.user;
    const rows = await this.prisma.client.broadcast.findMany({ where: { organizationId }, include, orderBy: { scheduledFor: 'desc' }, take: 100 });
    const counts = await this.counts(rows.map((r) => r.id));
    return rows.map((r) => toDto(r, counts.get(r.id)));
  }

  async create(input: CreateBroadcastInput): Promise<BroadcastDto> {
    const { organizationId, id: userId } = this.user;
    const scheduledFor = new Date(input.scheduledFor);
    if (scheduledFor.getTime() < Date.now() - 5 * 60_000) throw new UnprocessableEntityException('The sending date has already passed');
    const db = this.prisma.client;
    const id = await db.$transaction(async (tx) => {
      const customers = await tx.customer.findMany({
        where: { organizationId, ...segmentWhere(input.segment, input.recentMonths ?? null, input.customerIds ?? []) },
        include: {
          channelConsents: { where: { category: input.category } },
          vehicles: { select: vehicleSelect, orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { name: 'asc' },
      });
      if (input.segment === 'SELECTED' && customers.length !== new Set(input.customerIds).size) throw new NotFoundException('Customer not found');
      if (!customers.length) throw new UnprocessableEntityException('The segment has no customers');
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: orgSelect });
      const broadcast = await tx.broadcast.create({
        data: {
          organizationId,
          category: input.category,
          subject: input.subject ?? null,
          body: input.body,
          channel: input.channel,
          fallbackChannel: input.fallbackChannel ?? null,
          segment: input.segment,
          recentMonths: input.segment === 'RECENT' ? (input.recentMonths ?? null) : null,
          scheduledFor,
          sendFrom: input.sendFrom ?? null,
          sendUntil: input.sendUntil ?? null,
          skipWeekends: input.skipWeekends,
          createdById: userId,
        },
      });
      await tx.messageDelivery.createMany({
        data: customers.map((c) => {
          // When scheduling it does not matter whether the channel is connected: the worker decides that when sending.
          const decision = decideDelivery({
            ruleEnabled: null,
            override: null,
            category: input.category,
            channels: channelOrder(input.channel, input.fallbackChannel ?? null, c.preferredChannel),
            consents: Object.fromEntries(c.channelConsents.map((x) => [x.channel, x.allowed])),
            destinations: { EMAIL: destinationFor('EMAIL', c), WHATSAPP: destinationFor('WHATSAPP', c) },
            available: CHANNELS,
            conditionValid: true,
          });
          const vehicle = c.vehicles[0] ?? null;
          return {
            organizationId,
            channel: decision.send ? decision.channel : input.channel,
            type: BROADCAST_TYPE,
            broadcastId: broadcast.id,
            customerId: c.id,
            vehicleId: vehicle?.id ?? null,
            dedupeKey: `${BROADCAST_TYPE}:${broadcast.id}:${c.id}`,
            variables: commonVariables(org, c, vehicle),
            scheduledFor,
            status: decision.send ? ('SCHEDULED' as const) : ('SKIPPED' as const),
            skipReason: decision.send ? null : decision.reason,
          };
        }),
      });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId: userId, action: 'broadcast.create', resourceType: 'Broadcast', resourceId: broadcast.id, after: { category: input.category, segment: input.segment, recipients: customers.length } },
      });
      return broadcast.id;
    });
    return this.get(id);
  }

  /** Cancels what has not gone out yet; what was sent stays in the history. */
  async cancel(id: string): Promise<BroadcastDto> {
    const { organizationId, id: userId } = this.user;
    await this.prisma.client.$transaction(async (tx) => {
      const b = await tx.broadcast.findUnique({ where: { organizationId_id: { organizationId, id } } });
      if (!b) throw new NotFoundException('Broadcast not found');
      if (b.cancelledAt) throw new ConflictException('The broadcast is already cancelled');
      const { count } = await tx.messageDelivery.updateMany({ where: { organizationId, broadcastId: id, status: { in: ['SCHEDULED', 'PENDING'] } }, data: { status: 'CANCELLED' } });
      if (!count) throw new ConflictException('The broadcast has already been sent');
      await tx.broadcast.update({ where: { organizationId_id: { organizationId, id } }, data: { cancelledAt: new Date() } });
      await tx.auditEvent.create({ data: { organizationId, actorUserId: userId, action: 'broadcast.cancel', resourceType: 'Broadcast', resourceId: id, after: { cancelled: count } } });
    });
    return this.get(id);
  }

  private async get(id: string) {
    const row = await this.prisma.client.broadcast.findUniqueOrThrow({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, include });
    return toDto(row, (await this.counts([id])).get(id));
  }

  private async counts(ids: string[]) {
    const groups = await this.prisma.client.messageDelivery.groupBy({
      by: ['broadcastId', 'status', 'skipReason'],
      where: { organizationId: this.user.organizationId, broadcastId: { in: ids } },
      _count: true,
    });
    const map = new Map<string, BroadcastDto['counts']>();
    for (const g of groups) {
      const c = map.get(g.broadcastId!) ?? { total: 0, pending: 0, sent: 0, failed: 0, cancelled: 0, noConsent: 0, noDestination: 0, otherSkipped: 0 };
      const n = g._count;
      c.total += n;
      if (['SCHEDULED', 'PENDING', 'SENDING'].includes(g.status)) c.pending += n;
      else if (['SENT', 'DELIVERED', 'READ'].includes(g.status)) c.sent += n;
      else if (g.status === 'FAILED') c.failed += n;
      else if (g.status === 'CANCELLED') c.cancelled += n;
      else if (g.skipReason === 'NO_CONSENT') c.noConsent += n;
      else if (g.skipReason === 'NO_DESTINATION') c.noDestination += n;
      else c.otherSkipped += n;
      map.set(g.broadcastId!, c);
    }
    return map;
  }
}

/** Customers in each segment. "Have been to the workshop": a work order opened in the last N months. */
function segmentWhere(segment: BroadcastSegment, months: number | null, ids: string[]): Prisma.CustomerWhereInput {
  switch (segment) {
    case 'ALL':
      return {};
    case 'OPEN_WORK_ORDER':
      return { workOrders: { some: { status: { notIn: [...CLOSED_WORK_ORDER_STATUSES] } } } };
    case 'RECENT': {
      const since = new Date();
      since.setMonth(since.getMonth() - (months ?? 0));
      return { workOrders: { some: { createdAt: { gte: since } } } };
    }
    case 'SELECTED':
      return { id: { in: ids } };
  }
}

const toDto = (b: Row, counts?: BroadcastDto['counts']): BroadcastDto => ({
  id: b.id,
  category: b.category as BroadcastCategory,
  subject: b.subject,
  body: b.body,
  channel: b.channel,
  fallbackChannel: b.fallbackChannel,
  segment: b.segment as BroadcastSegment,
  recentMonths: b.recentMonths,
  scheduledFor: b.scheduledFor.toISOString(),
  sendFrom: b.sendFrom,
  sendUntil: b.sendUntil,
  skipWeekends: b.skipWeekends,
  cancelledAt: b.cancelledAt?.toISOString() ?? null,
  createdByName: b.createdBy?.name ?? null,
  createdAt: b.createdAt.toISOString(),
  counts: counts ?? { total: 0, pending: 0, sent: 0, failed: 0, cancelled: 0, noConsent: 0, noDestination: 0, otherSkipped: 0 },
});
