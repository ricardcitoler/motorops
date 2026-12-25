import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  sumMoney,
  type CreateJobTemplateInput,
  type JobTemplateDto,
  type JobTemplatePartInput,
  type JobTemplateSummaryDto,
  type JobTemplateTaskInput,
  type ListQuery,
  type Page,
  type UpdateJobTemplateInput,
} from '@motorops/shared';
import { DocumentLinesService, laborLine, partLine } from '../billing/document-lines.service.js';
import { QuotesService } from '../billing/quotes.service.js';
import { orderOf, type SortMap } from '../database/list-query.js';
import { PrismaService } from '../database/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { workOrderScope } from '../work-orders/work-order.scope.js';
import { LOCKED } from '../work-orders/work-orders.service.js';

const include = {
  tasks: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  parts: { include: { product: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} as const satisfies Prisma.JobTemplateInclude;
type Row = Prisma.JobTemplateGetPayload<{ include: typeof include }>;
type Rates = Parameters<typeof laborLine>[0];

const SORTS: SortMap<Prisma.JobTemplateOrderByWithRelationInput> = { name: (dir) => [{ name: dir }, { id: 'asc' }] };

/** Starter jobs, without parts: each workshop adds its own. Indicative times to be adjusted. */
const BASE: { name: string; tasks: [string, number][] }[] = [
  { name: 'Cambio de aceite y filtro', tasks: [['Cambiar aceite y filtro de aceite', 45]] },
  { name: 'Frenos delanteros', tasks: [['Cambiar pastillas delanteras', 60], ['Cambiar discos delanteros', 60]] },
  { name: 'Revisión de mantenimiento', tasks: [['Cambiar aceite y filtro de aceite', 45], ['Cambiar filtro de aire', 15], ['Cambiar filtro de habitáculo', 15], ['Revisar niveles, frenos, luces y neumáticos', 30]] },
];

/** The workshop's job templates and how they become a work order with a quote. See docs/adr/0040. */
@Injectable()
export class JobTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly quotes: QuotesService,
    private readonly lines: DocumentLinesService,
    private readonly inventory: InventoryService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  private rates() {
    return this.db.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { laborRate: true, defaultTaxRate: true } });
  }

  async list(query: ListQuery): Promise<Page<JobTemplateSummaryDto>> {
    const { q, page, pageSize } = query;
    const contains = { contains: q, mode: 'insensitive' } as const;
    const where: Prisma.JobTemplateWhereInput = {
      organizationId: this.user.organizationId,
      ...(q && { OR: [{ name: contains }, { description: contains }, { tasks: { some: { description: contains } } }] }),
    };
    const [rates, items, total] = await Promise.all([
      this.rates(),
      this.db.jobTemplate.findMany({ where, include, orderBy: orderOf(SORTS, query, [{ name: 'asc' }, { id: 'asc' }]), skip: (page - 1) * pageSize, take: pageSize }),
      this.db.jobTemplate.count({ where }),
    ]);
    return { items: items.map((t) => toSummary(t, rates)), total, page, pageSize };
  }

  async get(id: string): Promise<JobTemplateDto> {
    const [template, rates] = await Promise.all([this.find(id), this.rates()]);
    return {
      ...toSummary(template, rates),
      tasks: template.tasks.map((t) => ({ id: t.id, description: t.description, estimatedMinutes: t.estimatedMinutes, net: laborLine(rates, t).net as string })),
      parts: template.parts.map(({ id: partId, product: p, quantity }) => ({
        id: partId,
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        active: p.active,
        quantity: quantity.toString(),
        sellPrice: p.sellPrice.toFixed(2),
        net: partLine(rates, p, quantity).net as string,
      })),
    };
  }

  async create(input: CreateJobTemplateInput) {
    const { id } = await this.db.jobTemplate.create({ data: { ...input, organizationId: this.user.organizationId } });
    return this.get(id);
  }

  async update(id: string, input: UpdateJobTemplateInput) {
    await this.find(id);
    await this.db.jobTemplate.update({ where: this.key(id), data: input });
    return this.get(id);
  }

  /** Work orders that used it keep their tasks and quote: they are copies. */
  async remove(id: string) {
    await this.find(id);
    await this.db.jobTemplate.delete({ where: this.key(id) });
  }

  /** Loads the missing starter jobs (by name); those already there are left alone. */
  async loadBase() {
    const { organizationId } = this.user;
    const mine = new Set((await this.db.jobTemplate.findMany({ where: { organizationId }, select: { name: true } })).map((t) => t.name.toLowerCase()));
    const missing = BASE.filter((t) => !mine.has(t.name.toLowerCase()));
    await this.db.$transaction(
      missing.map(({ name, tasks }) =>
        this.db.jobTemplate.create({
          // With different instants: it is the order in which they are shown.
          data: { organizationId, name, tasks: { create: tasks.map(([description, estimatedMinutes], i) => ({ description, estimatedMinutes, createdAt: new Date(Date.now() + i) })) } },
        }),
      ),
    );
    return { created: missing.length };
  }

  async addTask(id: string, input: JobTemplateTaskInput) {
    await this.find(id);
    await this.db.jobTemplateTask.create({ data: { ...input, organizationId: this.user.organizationId, templateId: id } });
    return this.get(id);
  }

  async updateTask(id: string, taskId: string, input: JobTemplateTaskInput) {
    const changed = await this.db.jobTemplateTask.updateMany({ where: this.child(id, taskId), data: input });
    if (!changed.count) throw new NotFoundException('Task not found');
    return this.get(id);
  }

  async removeTask(id: string, taskId: string) {
    if (!(await this.db.jobTemplateTask.deleteMany({ where: this.child(id, taskId) })).count) throw new NotFoundException('Task not found');
  }

  async addPart(id: string, input: JobTemplatePartInput) {
    await this.find(id);
    await this.assertProduct(input.productId);
    await this.db.jobTemplatePart.create({ data: { ...input, organizationId: this.user.organizationId, templateId: id } });
    return this.get(id);
  }

  async updatePart(id: string, partId: string, input: JobTemplatePartInput) {
    await this.assertProduct(input.productId);
    const changed = await this.db.jobTemplatePart.updateMany({ where: this.child(id, partId), data: input });
    if (!changed.count) throw new NotFoundException('Part not found');
    return this.get(id);
  }

  async removePart(id: string, partId: string) {
    if (!(await this.db.jobTemplatePart.deleteMany({ where: this.child(id, partId) })).count) throw new NotFoundException('Part not found');
  }

  /**
   * Adds the job to the work order in one transaction: creates its tasks, reserves the parts in the warehouse and adds
   * everything to the draft quote (or to a new version). What is not in the warehouse is quoted all the same and the
   * quote warns that it is missing. Returns the quote.
   */
  async apply(workOrderId: string, templateId: string) {
    const user = this.user;
    const { organizationId } = user;
    const [template, rates] = await Promise.all([this.find(templateId), this.rates()]);
    if (!template.tasks.length && !template.parts.length) throw new ConflictException('That job is empty: add tasks or parts to it');
    const retired = template.parts.find((p) => !p.product.active);
    if (retired) throw new ConflictException(`“${retired.product.name}” is no longer active: change it in the job template`);

    const quoteId = await this.db.$transaction(async (tx) => {
      // With the work order locked, two quick presses do not add the job twice.
      await tx.$queryRaw`SELECT 1 FROM "WorkOrder" WHERE "organizationId" = ${organizationId}::uuid AND id = ${workOrderId}::uuid FOR UPDATE`;
      const workOrder = await tx.workOrder.findFirst({ where: { AND: [workOrderScope(user), { id: workOrderId }] }, select: { status: true } });
      if (!workOrder) throw new NotFoundException('Work order not found');
      if (LOCKED.includes(workOrder.status)) throw new ConflictException('Reopen the work order to add jobs');
      if (await tx.workTask.count({ where: { organizationId, workOrderId, jobTemplateId: templateId } })) throw new ConflictException('That job is already in the work order');

      // The draft is opened before touching the work order: if it is a new version, it comes out with what was there and does not repeat what is added now.
      const id = await this.quotes.openDraft(tx, workOrderId);
      const now = Date.now();
      const lines = [];
      for (const [i, { description, estimatedMinutes }] of template.tasks.entries()) {
        const task = await tx.workTask.create({ data: { organizationId, workOrderId, description, estimatedMinutes, jobTemplateId: templateId, createdAt: new Date(now + i) } });
        lines.push(laborLine(rates, task));
      }
      // Always in the same product order: two simultaneous work orders do not deadlock.
      for (const p of [...template.parts].sort((a, b) => a.productId.localeCompare(b.productId))) await this.inventory.reserveAvailable(tx, workOrderId, p.productId, p.quantity.toString());
      lines.push(...template.parts.map((p) => partLine(rates, p.product, p.quantity)));
      await this.lines.appendLines(tx, { quoteId: id }, lines);
      return id;
    });
    return this.quotes.getQuote(quoteId);
  }

  private key(id: string) {
    return { organizationId_id: { organizationId: this.user.organizationId, id } };
  }

  private child(templateId: string, id: string) {
    return { organizationId: this.user.organizationId, templateId, id };
  }

  private async find(id: string) {
    const template = await this.db.jobTemplate.findUnique({ where: this.key(id), include });
    if (!template) throw new NotFoundException('Job template not found');
    return template;
  }

  private async assertProduct(id: string) {
    const product = await this.db.product.findUnique({ where: this.key(id), select: { active: true } });
    if (!product) throw new NotFoundException('Product not found');
    if (!product.active) throw new ConflictException('The product is no longer active');
  }
}

const toSummary = (t: Row, rates: Rates): JobTemplateSummaryDto => ({
  id: t.id,
  name: t.name,
  description: t.description,
  taskCount: t.tasks.length,
  partCount: t.parts.length,
  minutes: t.tasks.reduce((sum, x) => sum + x.estimatedMinutes, 0),
  price: sumMoney([...t.tasks.map((x) => laborLine(rates, x)), ...t.parts.map((x) => partLine(rates, x.product, x.quantity))].map((l) => l.net as string)),
});
