import { Module } from '@nestjs/common';
import {
  BroadcastsController,
  CustomerCommunicationsController,
  MessageDeliveriesController,
  MessageTemplatesController,
  NotificationRulesController,
} from './notifications.controller.js';
import { BroadcastsService } from './broadcasts.service.js';
import { NotificationPolicy } from './notification.policy.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationChannelsController, WhatsappWebhookController } from './whatsapp.controller.js';

@Module({
  controllers: [
    NotificationRulesController,
    MessageTemplatesController,
    CustomerCommunicationsController,
    MessageDeliveriesController,
    BroadcastsController,
    NotificationChannelsController,
    WhatsappWebhookController,
  ],
  providers: [NotificationsService, BroadcastsService, NotificationPolicy],
  exports: [NotificationsService],
})
export class NotificationsModule {}
