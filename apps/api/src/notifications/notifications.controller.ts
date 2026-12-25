import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createBroadcastSchema,
  type CreateBroadcastInput,
  consentSchema,
  createRuleSchema,
  createTemplateSchema,
  deliveryQuerySchema,
  previewTemplateSchema,
  ruleOverrideSchema,
  templateQuerySchema,
  updateRuleSchema,
  updateTemplateSchema,
  type ConsentInput,
  type CreateRuleInput,
  type CreateTemplateInput,
  type DeliveryQuery,
  type PreviewTemplateInput,
  type RuleOverrideInput,
  type TemplateQuery,
  type UpdateRuleInput,
  type UpdateTemplateInput,
} from '@motorops/shared';
import { BroadcastsService } from './broadcasts.service.js';
import { NotificationPolicy } from './notification.policy.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notification-rules')
export class NotificationRulesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Can(NotificationPolicy, 'view')
  list() {
    return this.notifications.listRules();
  }

  @Post()
  @Can(NotificationPolicy, 'manage')
  create(@Body({ schema: createRuleSchema }) body: CreateRuleInput) {
    return this.notifications.createRule(body);
  }

  @Patch(':id')
  @Can(NotificationPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateRuleSchema }) body: UpdateRuleInput) {
    return this.notifications.updateRule(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(NotificationPolicy, 'manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.deleteRule(id);
  }
}

@Controller('message-templates')
export class MessageTemplatesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Can(NotificationPolicy, 'view')
  list(@Query({ schema: templateQuerySchema }) query: TemplateQuery) {
    return this.notifications.listTemplates(query);
  }

  @Post()
  @Can(NotificationPolicy, 'manage')
  create(@Body({ schema: createTemplateSchema }) body: CreateTemplateInput) {
    return this.notifications.createTemplate(body);
  }

  /** Preview without saving, with a real customer's data. */
  @Post('preview')
  @HttpCode(200)
  @Can(NotificationPolicy, 'view')
  preview(@Body({ schema: previewTemplateSchema }) body: PreviewTemplateInput) {
    return this.notifications.preview(body);
  }

  @Patch(':id')
  @Can(NotificationPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateTemplateSchema }) body: UpdateTemplateInput) {
    return this.notifications.updateTemplate(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(NotificationPolicy, 'manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.deleteTemplate(id);
  }
}

@Controller('customers/:id')
export class CustomerCommunicationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('communications')
  @Can(NotificationPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.communications(id);
  }

  @Put('consents')
  @Can(NotificationPolicy, 'consent')
  consent(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: consentSchema }) body: ConsentInput) {
    return this.notifications.setConsent(id, body);
  }

  @Put('rule-overrides/:ruleId')
  @Can(NotificationPolicy, 'consent')
  override(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body({ schema: ruleOverrideSchema }) body: RuleOverrideInput,
  ) {
    return this.notifications.setOverride(id, ruleId, body);
  }
}

@Controller('message-deliveries')
export class MessageDeliveriesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Can(NotificationPolicy, 'view')
  list(@Query({ schema: deliveryQuerySchema }) query: DeliveryQuery) {
    return this.notifications.listDeliveries(query);
  }

  @Post(':id/retry')
  @HttpCode(204)
  @Can(NotificationPolicy, 'retry')
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.retry(id);
  }
}

@Controller('broadcasts')
export class BroadcastsController {
  constructor(private readonly broadcasts: BroadcastsService) {}

  @Get()
  @Can(NotificationPolicy, 'view')
  list() {
    return this.broadcasts.list();
  }

  @Post()
  @Can(NotificationPolicy, 'manage')
  create(@Body({ schema: createBroadcastSchema }) body: CreateBroadcastInput) {
    return this.broadcasts.create(body);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Can(NotificationPolicy, 'manage')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.broadcasts.cancel(id);
  }
}
