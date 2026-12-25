import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Logger, NotFoundException, Patch, Post, Query, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AuthenticationContext, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { minutes, Throttle } from '@nestjs/throttler';
import { whatsappSettingsSchema, type NotificationChannelsDto, type WhatsappSettingsInput } from '@motorops/shared';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationPolicy } from './notification.policy.js';
import { FROM_STATUSES, safeEqual, statusUpdates, validSignature, whatsappConfigured } from './whatsapp.js';

/** Channels the workshop can notify through. Email is always there; WhatsApp has to be connected (docs/adr/0015). */
@Controller('notification-channels')
export class NotificationChannelsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  @Get()
  @Can(NotificationPolicy, 'view')
  async get(): Promise<NotificationChannelsDto> {
    const { whatsappPhoneNumberId: phoneNumberId } = await this.prisma.client.organization.findUniqueOrThrow({
      where: { id: this.auth.requireUser().organizationId },
      select: { whatsappPhoneNumberId: true },
    });
    const configured = whatsappConfigured();
    return { whatsapp: { configured, phoneNumberId, connected: configured && !!phoneNumberId } };
  }

  @Patch('whatsapp')
  @Can(NotificationPolicy, 'manage')
  async update(@Body({ schema: whatsappSettingsSchema }) { phoneNumberId }: WhatsappSettingsInput) {
    const { organizationId, id: actorUserId } = this.auth.requireUser();
    await this.prisma.client.$transaction([
      this.prisma.client.organization.update({ where: { id: organizationId }, data: { whatsappPhoneNumberId: phoneNumberId } }),
      this.prisma.client.auditEvent.create({
        data: { organizationId, actorUserId, action: 'whatsapp.update', resourceType: 'Organization', resourceId: organizationId, after: { phoneNumberId } },
      }),
    ]);
    return this.get();
  }
}

/** Meta reports here whether each message was delivered, read or failed. Without the secrets in .env, the route does not exist. */
@ApiExcludeController()
@Public()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  private readonly logger = new Logger(WhatsappWebhookController.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Webhook registration: Meta sends the agreed text and expects the `challenge` back. */
  @Get()
  verify(@Query('hub.mode') mode: unknown, @Query('hub.verify_token') token: unknown, @Query('hub.challenge') challenge: unknown) {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN;
    if (!expected) throw new NotFoundException();
    // Digits only: that is what Meta sends, and that way nothing a browser could interpret is returned.
    if (mode !== 'subscribe' || typeof token !== 'string' || !safeEqual(token, expected) || typeof challenge !== 'string' || !/^\d{1,40}$/.test(challenge)) {
      throw new ForbiddenException();
    }
    return challenge;
  }

  // ponytail: 100 KB body limit (Express's); Meta groups up to 1,000 changes at high volume: raise it then.
  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 3000, ttl: minutes(1) } })
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string | undefined) {
    const secret = process.env.WHATSAPP_APP_SECRET;
    if (!secret) throw new NotFoundException();
    if (!req.rawBody || !validSignature(req.rawBody, signature, secret)) throw new ForbiddenException();
    for (const u of statusUpdates(req.body)) {
      const { count } = await this.prisma.client.messageDelivery.updateMany({
        where: { channel: 'WHATSAPP', providerMessageId: u.id, status: { in: FROM_STATUSES[u.status] } },
        data: {
          status: u.status,
          ...(u.status === 'DELIVERED' && { deliveredAt: u.at }),
          ...(u.status === 'READ' && { readAt: u.at }),
          ...(u.status === 'FAILED' && { lastError: u.error ?? 'WhatsApp no ha podido entregarlo' }),
        },
      });
      if (count && u.status === 'FAILED') this.logger.warn(`WhatsApp not delivered: ${u.error ?? 'no details'}`);
    }
  }
}
