import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  channelOrder,
  CHANNELS,
  consentAllowed,
  decideDelivery,
  destinationFor,
  localeOf,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY,
  NOTIFICATION_LOCALES,
  NOTIFICATION_TYPES,
  renderHtml,
  renderSubject,
  renderTemplate,
  ruleIssues,
  unknownVariables,
  WHATSAPP_MAX_LENGTH,
  type Channel,
  type ConsentInput,
  type CreateRuleInput,
  type CreateTemplateInput,
  type CustomerCommunicationsDto,
  type DeliveryQuery,
  type MessageDeliveryDto,
  type MessageTemplateDto,
  type NotificationRuleDto,
  type NotificationType,
  type Page,
  type PreviewTemplateInput,
  type RuleOverrideInput,
  type SkipReason,
  type TemplatePreviewDto,
  type TemplateQuery,
  type UpdateRuleInput,
  type UpdateTemplateInput,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { buildNotification, hideQuoteToken, latestEntity, orgSelect, sampleVariables, vehicleSelect } from './builders.js';
import { whatsappConfigured } from './whatsapp.js';
import { DEFAULT_REMINDERS, DEFAULT_TEMPLATES, DEFAULT_WHATSAPP_TEMPLATES } from './defaults.js';

type Tx = Prisma.TransactionClient;

/** MessageDelivery column with the entity that triggers each type. */
const ENTITY_KEY = {
  INVOICE_ISSUED: 'invoiceId',
  INVOICE_OVERDUE: 'invoiceId',
  QUOTE_SENT: 'quoteId',
  VEHICLE_READY: 'workOrderId',
  APPOINTMENT_CONFIRMED: 'appointmentId',
  APPOINTMENT_REMINDER: 'appointmentId',
  ITV_DUE: 'vehicleId',
  SERVICE_DUE: 'vehicleId',
} as const satisfies Record<NotificationType, string>;

const ruleInclude = { primaryTemplate: { select: { name: true } }, fallbackTemplate: { select: { name: true } } } as const satisfies Prisma.NotificationRuleInclude;
const deliveryInclude = { customer: { select: { name: true } }, rule: { select: { name: true } } } as const satisfies Prisma.MessageDeliveryInclude;

/**
 * Customer notifications (docs/adr/0009): templates, rules, consents and the MessageDelivery outbox. `enqueue` is
 * called within the transaction of the service that triggers the notification; the worker does the checks and the sending.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  /**
   * Templates (one per language) and one rule per type, only once per workshop; a workshop older than a new type or language
   * only gets what it lacks (default templates are not deleted: if they are missing, they have not been created yet). Types with a
   * WhatsApp template use it as the main channel, with email as fallback.
   */
  async ensureDefaults(tx: Tx, organizationId: string) {
    const missing = async () => {
      const rows = await tx.messageTemplate.findMany({ where: { organizationId, isDefault: true, channel: 'EMAIL' }, select: { type: true, locale: true } });
      return NOTIFICATION_TYPES.map((type) => ({ type, locales: NOTIFICATION_LOCALES.filter((l) => !rows.some((r) => r.type === type && r.locale === l)) })).filter((m) => m.locales.length);
    };
    if (!(await missing()).length) return;
    // Locks the workshop and looks again: two simultaneous requests do not create two sets.
    await tx.organization.update({ where: { id: organizationId }, data: { notificationDefaultsAt: new Date() } });
    for (const { type, locales } of await missing()) {
      const texts = DEFAULT_TEMPLATES[type];
      const whatsapp = DEFAULT_WHATSAPP_TEMPLATES[type];
      const ids: Partial<Record<Channel, string>> = {};
      for (const locale of locales) {
        const t = await tx.messageTemplate.create({ data: { organizationId, type, channel: 'EMAIL', locale, isDefault: true, ...texts[locale] } });
        if (whatsapp) {
          const w = await tx.messageTemplate.create({ data: { organizationId, type, channel: 'WHATSAPP', locale, isDefault: true, ...whatsapp[locale] } });
          if (locale === 'es') ids.WHATSAPP = w.id;
        }
        if (locale === 'es') ids.EMAIL = t.id;
      }
      if (locales.length < NOTIFICATION_LOCALES.length) continue; // only a new language: the type already has its rule
      await tx.notificationRule.create({
        data: {
          organizationId,
          type,
          name: texts.rule,
          ...(DEFAULT_REMINDERS[type] ?? { trigger: 'EVENT' }),
          ...(whatsapp
            ? { primaryChannel: 'WHATSAPP', primaryTemplateId: ids.WHATSAPP!, fallbackChannel: 'EMAIL', fallbackTemplateId: ids.EMAIL! }
            : { primaryChannel: 'EMAIL', primaryTemplateId: ids.EMAIL! }),
        },
      });
    }
  }

  /**
   * One delivery per EVENT/OFFSET rule of the type, with the variables computed now. The dedupeKey (type, entity and
   * rule) means repeating the event does not create another. Returns how many were created.
   * `resend`: resend number when a person sends it again; it only repeats the immediate notification.
   */
  async enqueue(tx: Tx, organizationId: string, type: NotificationType, entityId: string, resend = 0) {
    await this.ensureDefaults(tx, organizationId);
    const rules = await tx.notificationRule.findMany({ where: { organizationId, type, trigger: { in: resend ? ['EVENT'] : ['EVENT', 'OFFSET'] } } });
    if (!rules.length) return 0;
    const built = await buildNotification(tx, organizationId, type, entityId);
    if (!built) return 0;
    const now = new Date();
    const { count } = await tx.messageDelivery.createMany({
      skipDuplicates: true,
      data: rules.map((r) => {
        const scheduledFor = r.trigger === 'OFFSET' ? new Date(now.getTime() + (r.offsetMinutes ?? 0) * 60_000) : now;
        return {
          organizationId,
          channel: r.primaryChannel,
          type,
          ruleId: r.id,
          templateId: r.primaryTemplateId,
          customerId: built.customerId,
          vehicleId: built.vehicleId,
          ...built.links,
          dedupeKey: `${type}:${entityId}:${r.id}${resend ? `:${resend}` : ''}`,
          variables: built.variables,
          ...(built.attachments && { attachments: built.attachments }),
          scheduledFor,
          status: scheduledFor > now ? ('SCHEDULED' as const) : ('PENDING' as const),
        };
      }),
    });
    return count;
  }

  /** Where this type's immediate notification to this customer would go now, or why it would not go out: the same decision the worker makes when sending. */
  async recipient(type: NotificationType, customerId: string) {
    const { organizationId } = this.user;
    await this.db.$transaction((tx) => this.ensureDefaults(tx, organizationId));
    const category = NOTIFICATION_CATEGORY[type];
    const [rules, customer, consents, org] = await Promise.all([
      this.db.notificationRule.findMany({
        where: { organizationId, type, trigger: 'EVENT' },
        include: { primaryTemplate: { select: { waTemplateName: true } }, fallbackTemplate: { select: { waTemplateName: true } }, overrides: { where: { customerId } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.findCustomer(customerId),
      this.db.customerChannelConsent.findMany({ where: { organizationId, customerId, category } }),
      this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { whatsappPhoneNumberId: true } }),
    ]);
    let blocked: SkipReason = 'RULE_DISABLED';
    for (const r of rules) {
      const whatsapp = whatsappConfigured() && org.whatsappPhoneNumberId && (r.primaryChannel === 'WHATSAPP' ? r.primaryTemplate : r.fallbackTemplate)?.waTemplateName;
      const decision = decideDelivery({
        ruleEnabled: r.enabled,
        override: r.overrides[0]?.enabled ?? null,
        category,
        channels: channelOrder(r.primaryChannel, r.fallbackChannel, customer.preferredChannel),
        consents: Object.fromEntries(consents.map((c) => [c.channel, c.allowed])),
        destinations: { EMAIL: destinationFor('EMAIL', customer), WHATSAPP: destinationFor('WHATSAPP', customer) },
        available: whatsapp ? CHANNELS : ['EMAIL'],
        conditionValid: true,
      });
      if (decision.send) return { channel: decision.channel, to: decision.to, blocked: null };
      blocked = decision.reason;
    }
    return { channel: null, to: null, blocked };
  }

  // Rules

  async listRules(): Promise<NotificationRuleDto[]> {
    const { organizationId } = this.user;
    await this.db.$transaction((tx) => this.ensureDefaults(tx, organizationId));
    const rules = await this.db.notificationRule.findMany({ where: { organizationId }, include: ruleInclude, orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] });
    return rules.map(toRuleDto);
  }

  async createRule(input: CreateRuleInput) {
    const { organizationId } = this.user;
    await this.checkTemplates(input);
    const rule = await this.db.notificationRule.create({ data: { ...input, organizationId }, include: ruleInclude });
    return toRuleDto(rule);
  }

  async updateRule(id: string, input: UpdateRuleInput) {
    const { organizationId } = this.user;
    const current = await this.findRule(id);
    const merged = { ...current, ...input };
    const issues = ruleIssues(merged);
    if (issues.length) throw new UnprocessableEntityException(issues.map((i) => i.message).join('. '));
    await this.checkTemplates(merged);
    const rule = await this.db.notificationRule.update({ where: { organizationId_id: { organizationId, id } }, data: input, include: ruleInclude });
    return toRuleDto(rule);
  }

  /** Only if it has no deliveries (FK Restrict → 409); if it has any, it is disabled. */
  async deleteRule(id: string) {
    const { organizationId } = this.user;
    await this.findRule(id);
    await this.db.notificationRule.delete({ where: { organizationId_id: { organizationId, id } } });
  }

  // Templates

  async listTemplates(query: TemplateQuery): Promise<MessageTemplateDto[]> {
    const { organizationId } = this.user;
    await this.db.$transaction((tx) => this.ensureDefaults(tx, organizationId));
    const rows = await this.db.messageTemplate.findMany({
      where: { organizationId, ...(query.type && { type: query.type }), ...(query.channel && { channel: query.channel }) },
      orderBy: [{ type: 'asc' }, { channel: 'asc' }, { locale: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toTemplateDto);
  }

  async createTemplate(input: CreateTemplateInput) {
    assertKnownVariables(input.type, input.subject, input.body);
    const row = await this.db.messageTemplate.create({
      data: { ...input, subject: input.channel === 'EMAIL' ? input.subject : null, organizationId: this.user.organizationId },
    });
    return toTemplateDto(row);
  }

  /** Each edit is a new version: `version` goes up and the previous text stays in the audit log. */
  async updateTemplate(id: string, input: UpdateTemplateInput) {
    const { organizationId } = this.user;
    const current = await this.findTemplate(id);
    const next = {
      name: input.name ?? current.name,
      subject: current.channel === 'EMAIL' ? (input.subject === undefined ? current.subject : input.subject) : null,
      body: input.body ?? current.body,
      waTemplateName: input.waTemplateName === undefined ? current.waTemplateName : input.waTemplateName,
    };
    if (current.channel === 'EMAIL' && !next.subject) throw new UnprocessableEntityException('The email needs a subject');
    if (current.channel === 'WHATSAPP' && next.body.length > WHATSAPP_MAX_LENGTH) throw new UnprocessableEntityException(`WhatsApp allows up to ${WHATSAPP_MAX_LENGTH} characters`);
    assertKnownVariables(current.type as NotificationType, next.subject, next.body);
    const row = await this.db.$transaction(async (tx) => {
      const changed = await tx.messageTemplate.updateMany({
        where: { organizationId, id, version: current.version },
        data: { ...next, version: current.version + 1 },
      });
      if (!changed.count) throw new ConflictException('Someone else has edited the template in the meantime; reload the page');
      await this.audit(tx, 'template.update', 'MessageTemplate', id, {
        before: { version: current.version, subject: current.subject, body: current.body },
        after: { version: current.version + 1, subject: next.subject, body: next.body },
      });
      return tx.messageTemplate.findUniqueOrThrow({ where: { organizationId_id: { organizationId, id } } });
    });
    return toTemplateDto(row);
  }

  async deleteTemplate(id: string) {
    const { organizationId } = this.user;
    const current = await this.findTemplate(id);
    if (current.isDefault) throw new ConflictException('The default template cannot be deleted: edit it');
    await this.db.messageTemplate.delete({ where: { organizationId_id: { organizationId, id } } });
  }

  /** Preview with the customer's latest document of that type or, if there is none, with sample data. */
  async preview(input: PreviewTemplateInput): Promise<TemplatePreviewDto> {
    const { organizationId } = this.user;
    assertKnownVariables(input.type, input.subject, input.body);
    const customer = await this.db.customer.findUnique({ where: { organizationId_id: { organizationId, id: input.customerId } } });
    if (!customer) throw new NotFoundException('Customer not found');
    const entityId = await latestEntity(this.db, organizationId, input.type, customer.id);
    const built = entityId ? await buildNotification(this.db, organizationId, input.type, entityId) : null;
    let variables = built?.variables;
    if (!variables) {
      const [org, vehicle] = await Promise.all([
        this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: orgSelect }),
        this.db.vehicle.findFirst({ where: { organizationId, customerId: customer.id }, select: vehicleSelect, orderBy: { createdAt: 'asc' } }),
      ]);
      variables = sampleVariables(org, customer, vehicle);
    }
    return {
      subject: input.subject ? hideQuoteToken(renderSubject(input.subject, variables)) : null,
      body: hideQuoteToken(renderTemplate(input.body, variables)),
      html: hideQuoteToken(renderHtml(input.body, variables)),
      sample: !built,
    };
  }

  // A customer's preferences

  async communications(customerId: string): Promise<CustomerCommunicationsDto> {
    const { organizationId } = this.user;
    const customer = await this.findCustomer(customerId);
    await this.db.$transaction((tx) => this.ensureDefaults(tx, organizationId));
    const [consents, rules, overrides] = await Promise.all([
      this.db.customerChannelConsent.findMany({ where: { organizationId, customerId }, include: { recordedBy: { select: { name: true } } } }),
      this.db.notificationRule.findMany({ where: { organizationId }, orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] }),
      this.db.customerRuleOverride.findMany({ where: { organizationId, customerId } }),
    ]);
    return {
      preferredChannel: customer.preferredChannel,
      locale: localeOf(customer.locale),
      consents: NOTIFICATION_CATEGORIES.flatMap((category) =>
        CHANNELS.map((channel) => {
          const stored = consents.find((c) => c.channel === channel && c.category === category);
          return {
            channel,
            category,
            allowed: consentAllowed(category, stored?.allowed),
            stored: !!stored,
            source: stored?.source ?? null,
            recordedAt: stored?.recordedAt.toISOString() ?? null,
            recordedByName: stored?.recordedBy?.name ?? null,
          };
        }),
      ),
      rules: rules.map((r) => ({
        ruleId: r.id,
        name: r.name,
        type: r.type as NotificationType,
        ruleEnabled: r.enabled,
        override: overrides.find((o) => o.ruleId === r.id)?.enabled ?? null,
      })),
    };
  }

  /** Each consent change is audited with the previous value. */
  async setConsent(customerId: string, input: ConsentInput) {
    const { organizationId, id: userId } = this.user;
    await this.findCustomer(customerId);
    const key = { organizationId_customerId_channel_category: { organizationId, customerId, channel: input.channel, category: input.category } };
    await this.db.$transaction(async (tx) => {
      const before = await tx.customerChannelConsent.findUnique({ where: key });
      const data = { allowed: input.allowed, source: input.source, recordedAt: new Date(), recordedById: userId };
      await tx.customerChannelConsent.upsert({ where: key, create: { organizationId, customerId, channel: input.channel, category: input.category, ...data }, update: data });
      await this.audit(tx, 'consent.update', 'Customer', customerId, {
        before: { channel: input.channel, category: input.category, allowed: before ? before.allowed : consentAllowed(input.category, undefined) },
        after: { channel: input.channel, category: input.category, allowed: input.allowed, source: input.source },
      });
    });
    return this.communications(customerId);
  }

  async setOverride(customerId: string, ruleId: string, input: RuleOverrideInput) {
    const { organizationId } = this.user;
    await Promise.all([this.findCustomer(customerId), this.findRule(ruleId)]);
    const key = { organizationId_customerId_ruleId: { organizationId, customerId, ruleId } };
    await this.db.$transaction(async (tx) => {
      if (input.enabled === null) await tx.customerRuleOverride.deleteMany({ where: { organizationId, customerId, ruleId } });
      else await tx.customerRuleOverride.upsert({ where: key, create: { organizationId, customerId, ruleId, enabled: input.enabled }, update: { enabled: input.enabled } });
      await this.audit(tx, 'ruleOverride.update', 'Customer', customerId, { after: { ruleId, enabled: input.enabled } });
    });
    return this.communications(customerId);
  }

  // History

  async listDeliveries(query: DeliveryQuery): Promise<Page<MessageDeliveryDto>> {
    const { page, pageSize, status, channel, type, customerId, broadcastId } = query;
    const where: Prisma.MessageDeliveryWhereInput = {
      organizationId: this.user.organizationId,
      ...(status && { status }),
      ...(channel && { channel }),
      ...(type && { type }),
      ...(customerId && { customerId }),
      ...(broadcastId && { broadcastId }),
    };
    const [total, rows] = await Promise.all([
      this.db.messageDelivery.count({ where }),
      this.db.messageDelivery.findMany({ where, include: deliveryInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { items: rows.map(toDeliveryDto), total, page, pageSize };
  }

  /**
   * Puts a failed or unsent notification back in the queue (e.g. after adding the customer's email), without creating another.
   * Deliveries migrated from the old outbox have no variables: they are computed now.
   */
  async retry(id: string) {
    const { organizationId } = this.user;
    await this.db.$transaction(async (tx) => {
      const d = await tx.messageDelivery.findFirst({ where: { organizationId, id } });
      if (!d) throw new NotFoundException('Notice not found');
      const type = (NOTIFICATION_TYPES as string[]).includes(d.type) ? (d.type as NotificationType) : null;
      const entityId = type && d[ENTITY_KEY[type]];
      const built = d.variables === null && type && entityId ? await buildNotification(tx, organizationId, type, entityId) : null;
      const changed = await tx.messageDelivery.updateMany({
        where: { organizationId, id, status: { in: ['FAILED', 'SKIPPED'] } },
        data: { status: 'PENDING', attempts: 0, lastError: null, skipReason: null, scheduledFor: new Date(), ...(built && { variables: built.variables }) },
      });
      if (!changed.count) throw new ConflictException('Only a notice that failed or was not sent can be retried');
      await this.audit(tx, 'message.retry', 'MessageDelivery', id);
    });
  }

  // Internal pieces

  private audit(tx: Tx, action: string, resourceType: string, resourceId: string, extra: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue } = {}) {
    const { organizationId, id: actorUserId } = this.user;
    return tx.auditEvent.create({ data: { organizationId, actorUserId, action, resourceType, resourceId, ...extra } });
  }

  /** The rule's templates belong to the workshop, the same type and the channel they are used on. */
  private async checkTemplates(r: { type: string; primaryChannel: Channel; primaryTemplateId: string; fallbackChannel?: Channel | null; fallbackTemplateId?: string | null }) {
    const pairs: [Channel, string][] = [[r.primaryChannel, r.primaryTemplateId]];
    if (r.fallbackChannel && r.fallbackTemplateId) pairs.push([r.fallbackChannel, r.fallbackTemplateId]);
    for (const [channel, id] of pairs) {
      const t = await this.db.messageTemplate.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
      if (!t) throw new NotFoundException('Template not found');
      if (t.type !== r.type || t.channel !== channel) throw new UnprocessableEntityException('The template has to be for that notice and that channel');
    }
  }

  private async findRule(id: string) {
    const rule = await this.db.notificationRule.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!rule) throw new NotFoundException('Rule not found');
    return rule;
  }

  private async findTemplate(id: string) {
    const t = await this.db.messageTemplate.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!t) throw new NotFoundException('Template not found');
    return t;
  }

  private async findCustomer(id: string) {
    const c = await this.db.customer.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } } });
    if (!c) throw new NotFoundException('Customer not found');
    return c;
  }
}

function assertKnownVariables(type: NotificationType, ...texts: (string | null | undefined)[]) {
  const unknown = unknownVariables(type, ...texts);
  if (unknown.length) throw new UnprocessableEntityException(`Unknown variables: ${unknown.map((v) => `{{${v}}}`).join(', ')}`);
}

const toRuleDto = (r: Prisma.NotificationRuleGetPayload<{ include: typeof ruleInclude }>): NotificationRuleDto => ({
  id: r.id,
  type: r.type as NotificationType,
  name: r.name,
  trigger: r.trigger,
  offsetMinutes: r.offsetMinutes,
  primaryChannel: r.primaryChannel,
  primaryTemplateId: r.primaryTemplateId,
  primaryTemplateName: r.primaryTemplate.name,
  fallbackChannel: r.fallbackChannel,
  fallbackTemplateId: r.fallbackTemplateId,
  fallbackTemplateName: r.fallbackTemplate?.name ?? null,
  sendFrom: r.sendFrom,
  sendUntil: r.sendUntil,
  skipWeekends: r.skipWeekends,
  enabled: r.enabled,
});

const toTemplateDto = (t: Prisma.MessageTemplateGetPayload<object>): MessageTemplateDto => ({
  id: t.id,
  type: t.type as NotificationType,
  channel: t.channel,
  locale: localeOf(t.locale),
  name: t.name,
  subject: t.subject,
  body: t.body,
  version: t.version,
  isDefault: t.isDefault,
  waTemplateName: t.waTemplateName,
  waStatus: t.waStatus,
  waCategory: t.waCategory,
  updatedAt: t.updatedAt.toISOString(),
});

export const toDeliveryDto = (d: Prisma.MessageDeliveryGetPayload<object> & { customer?: { name: string } | null; rule?: { name: string } | null }): MessageDeliveryDto => ({
  id: d.id,
  channel: d.channel,
  type: d.type,
  status: d.status,
  skipReason: d.skipReason as SkipReason | null,
  to: d.to,
  subject: d.subject && hideQuoteToken(d.subject),
  body: d.body && hideQuoteToken(d.body),
  customerId: d.customerId,
  customerName: d.customer?.name ?? null,
  ruleName: d.rule?.name ?? null,
  templateVersion: d.templateVersion,
  attempts: d.attempts,
  lastError: d.lastError,
  scheduledFor: d.scheduledFor.toISOString(),
  sentAt: d.sentAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
  invoiceId: d.invoiceId,
  quoteId: d.quoteId,
  workOrderId: d.workOrderId,
  appointmentId: d.appointmentId,
  broadcastId: d.broadcastId,
  providerMessageId: d.providerMessageId,
  fallbackFrom: d.fallbackFrom,
  fallbackReason: d.fallbackReason as SkipReason | null,
});
