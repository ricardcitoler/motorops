import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '@motorops/db';
import {
  can,
  GENERAL_WIDGETS,
  MAX_DASHBOARDS,
  MAX_WIDGETS,
  widgetSchema,
  type CreateDashboardInput,
  type DashboardDataDto,
  type DashboardDto,
  type DashboardSummaryDto,
  type MetricPeriod,
  type UpdateDashboardInput,
  type Widget,
  type WidgetDto,
} from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { MetricsService } from './metrics.service.js';

const include = { owner: { select: { name: true } } } satisfies Prisma.DashboardInclude;
type Row = Prisma.DashboardGetPayload<{ include: typeof include }>;

/** A card that no longer fits the catalogue (a data field was removed) is hidden instead of breaking the dashboard. */
const readWidgets = (json: Prisma.JsonValue): WidgetDto[] =>
  (json as { id: string }[]).flatMap((w) => {
    const parsed = widgetSchema.safeParse(w);
    return parsed.success ? [{ ...parsed.data, id: w.id }] : [];
  });
const withIds = (widgets: Widget[]): WidgetDto[] => widgets.map((w) => ({ ...w, id: randomUUID() }));
const toJson = (widgets: WidgetDto[]) => widgets as unknown as Prisma.InputJsonValue;

/** Custom analytics dashboards. Everyone sees their own and the ones shared in their workshop, and only edits their own. */
@Injectable()
export class DashboardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly metrics: MetricsService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get visible(): Prisma.DashboardWhereInput {
    const { organizationId, id } = this.user;
    return { organizationId, OR: [{ ownerUserId: id }, { shared: true }] };
  }

  private summary(d: Row): DashboardSummaryDto {
    const mine = d.ownerUserId === this.user.id;
    return { id: d.id, name: d.name, shared: d.shared, isHome: mine && d.isHome, mine, ownerName: d.owner.name };
  }

  async list(): Promise<DashboardSummaryDto[]> {
    const rows = await this.prisma.client.dashboard.findMany({ where: this.visible, include, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return rows.map((d) => this.summary(d)).sort((a, b) => Number(b.mine) - Number(a.mine));
  }

  async get(id: string): Promise<DashboardDto> {
    const row = await this.prisma.client.dashboard.findFirst({ where: { ...this.visible, id }, include });
    if (!row) throw new NotFoundException();
    return { ...this.summary(row), widgets: readWidgets(row.widgets) };
  }

  /** The cards' figures, always with the permissions of the viewer even if the dashboard belongs to someone else. */
  async data(id: string, period: MetricPeriod): Promise<DashboardDataDto> {
    const { widgets } = await this.get(id);
    const entries = await Promise.all(
      widgets.map(async (w) => (w.kind === 'preset' ? [] : [[w.id, this.metrics.allowed(w.query) ? await this.metrics.query(w.query, period) : null] as const])),
    );
    return Object.fromEntries(entries.flat());
  }

  async create({ name, from }: CreateDashboardInput) {
    const { organizationId, id: ownerUserId } = this.user;
    const widgets = from === 'empty' ? [] : withIds(from === 'general' ? GENERAL_WIDGETS.filter((w) => w.kind === 'preset' || this.metrics.allowed(w.query)) : (await this.get(from)).widgets);
    // ponytail: two simultaneous creations can exceed the limit by one; it only prevents endless growth.
    if ((await this.prisma.client.dashboard.count({ where: { organizationId, ownerUserId } })) >= MAX_DASHBOARDS) {
      throw new ConflictException(`You can have ${MAX_DASHBOARDS} dashboards at most: delete one you do not use`);
    }
    const { id } = await this.prisma.client.dashboard.create({ data: { organizationId, ownerUserId, name, widgets: toJson(widgets) } });
    return { id };
  }

  async update(id: string, input: UpdateDashboardInput) {
    const { organizationId, id: ownerUserId } = this.user;
    if (input.shared && !can(this.user, 'dashboards.share')) throw new ForbiddenException();
    return this.change(id, async (tx) => {
      // There is only one home dashboard: the previous one stops being it.
      if (input.isHome) await tx.dashboard.updateMany({ where: { organizationId, ownerUserId, isHome: true, id: { not: id } }, data: { isHome: false } });
      return { data: input, result: { id } };
    });
  }

  async remove(id: string) {
    const { organizationId, id: ownerUserId } = this.user;
    const { count } = await this.prisma.client.dashboard.deleteMany({ where: { organizationId, ownerUserId, id } });
    if (!count) throw new NotFoundException();
  }

  addWidget(id: string, widget: Widget) {
    this.check(widget);
    return this.change(id, (_, widgets) => {
      if (widgets.length >= MAX_WIDGETS) throw new ConflictException(`A dashboard can have ${MAX_WIDGETS} charts at most`);
      const added = { ...widget, id: randomUUID() };
      return { widgets: [...widgets, added], result: { id: added.id } };
    });
  }

  updateWidget(id: string, widgetId: string, widget: Widget) {
    this.check(widget);
    return this.change(id, (_, widgets) => ({ widgets: widgets.with(indexOf(widgets, widgetId), { ...widget, id: widgetId }), result: { id: widgetId } }));
  }

  moveWidget(id: string, widgetId: string, position: number) {
    return this.change(id, (_, widgets) => {
      const at = indexOf(widgets, widgetId);
      return { widgets: widgets.toSpliced(at, 1).toSpliced(position, 0, widgets[at]), result: { id: widgetId } };
    });
  }

  removeWidget(id: string, widgetId: string) {
    return this.change(id, (_, widgets) => ({ widgets: widgets.toSpliced(indexOf(widgets, widgetId), 1), result: undefined }));
  }

  private check(widget: Widget) {
    if (widget.kind !== 'preset' && !this.metrics.allowed(widget.query)) throw new ForbiddenException('Your role cannot see that data');
  }

  /** Edits an own dashboard with the row locked: two simultaneous changes (two tabs, the assistant) do not overwrite each other. */
  private async change<T>(
    id: string,
    apply: (tx: Prisma.TransactionClient, widgets: WidgetDto[]) => Change<T> | Promise<Change<T>>,
  ): Promise<T> {
    const { organizationId, id: ownerUserId } = this.user;
    return this.prisma.client.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ widgets: Prisma.JsonValue }[]>`
        SELECT widgets FROM "Dashboard" WHERE "organizationId" = ${organizationId}::uuid AND "ownerUserId" = ${ownerUserId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      if (!row) throw new NotFoundException();
      const { data, widgets, result } = await apply(tx, readWidgets(row.widgets));
      await tx.dashboard.update({ where: { organizationId_id: { organizationId, id } }, data: { ...data, ...(widgets && { widgets: toJson(widgets) }) } });
      return result;
    });
  }
}

type Change<T> = { data?: Prisma.DashboardUpdateInput; widgets?: WidgetDto[]; result: T };

function indexOf(widgets: WidgetDto[], id: string) {
  const at = widgets.findIndex((w) => w.id === id);
  if (at < 0) throw new NotFoundException();
  return at;
}
