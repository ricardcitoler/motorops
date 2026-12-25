import { useTranslations } from "next-intl";
import type { AnalyticsDto, DashboardDataDto, DashboardDto, MetricPeriod, MetricResultDto, VisibleDataset, WidgetDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { ChartBuilder } from "@/components/chart-builder";
import type { AxisLabel } from "@/components/charts";
import { MetricChart } from "@/components/metric-chart";
import { RowMenu } from "@/components/row-menu";
import { SectionTitle } from "@/components/section";
import { useMetricLabels } from "@/lib/metric-labels";
import { SPAN, usePreset } from "./presets";

type Shared = { dashboard: DashboardDto; catalog: VisibleDataset[]; period: MetricPeriod };

/** A custom or shared dashboard. Each card has its actions if the dashboard belongs to the viewer. */
export function DashboardGrid({ dashboard, data, general, labels, catalog, period }: Shared & { data: DashboardDataDto; general: AnalyticsDto | null; labels: AxisLabel[] }) {
  const t = useTranslations("dashboards");
  if (dashboard.widgets.length === 0) {
    return (
      <div className="grid justify-items-start gap-2 rounded-xl border border-dashed p-8">
        <SectionTitle>{t("emptyTitle")}</SectionTitle>
        {dashboard.mine && <p className="text-sm text-muted-foreground">{t("emptyHint")}</p>}
      </div>
    );
  }
  return (
    <div className="grid gap-3 lg:grid-cols-6">
      {dashboard.widgets.map((widget, position) => {
        const card = { widget, position, dashboard, catalog, period };
        return widget.kind === "preset" ? (
          <PresetCard key={widget.id} {...card} widget={widget} general={general} labels={labels} />
        ) : (
          <ChartCard key={widget.id} {...card} widget={widget} result={data[widget.id] ?? null} />
        );
      })}
    </div>
  );
}

type CardProps<K extends WidgetDto["kind"]> = Shared & { widget: Extract<WidgetDto, { kind: K }>; position: number };

function ChartCard({ result, ...card }: CardProps<"chart"> & { result: MetricResultDto | null }) {
  const names = useMetricLabels();
  const { widget } = card;
  return (
    <Card {...card} name={widget.title ?? names.title(widget.query)} filterLabels={result?.filterLabels}>
      {result && <MetricChart chart={widget.chart} query={widget.query} result={result} span={widget.span} />}
    </Card>
  );
}

function PresetCard({ general, labels, ...card }: CardProps<"preset"> & { general: AnalyticsDto | null; labels: AxisLabel[] }) {
  const names = useMetricLabels();
  const { widget } = card;
  return (
    <Card {...card} name={widget.title ?? names.preset(widget.preset)}>
      {general && <PresetContent name={widget.preset} span={widget.span} general={general} labels={labels} />}
    </Card>
  );
}

function PresetContent({ name, span, general, labels }: { name: Extract<WidgetDto, { kind: "preset" }>["preset"]; span: number; general: AnalyticsDto; labels: AxisLabel[] }) {
  const content = usePreset(name, span, general, labels);
  if (!content) return <NoPermission />;
  return (
    <>
      {content.chart}
      <p className="text-xs text-muted-foreground">{content.note}</p>
    </>
  );
}

function NoPermission() {
  const t = useTranslations("dashboards");
  return <p className="text-sm text-muted-foreground">{t("noPermission")}</p>;
}

function Card({
  widget,
  position,
  dashboard,
  catalog,
  period,
  name,
  filterLabels,
  children,
}: Shared & { widget: WidgetDto; position: number; name: string; filterLabels?: (string | null)[]; children: React.ReactNode }) {
  const t = useTranslations("dashboards");
  const path = `/dashboards/${dashboard.id}/widgets/${widget.id}`;
  return (
    <section aria-label={name} className={`grid min-w-0 content-start gap-4 rounded-xl bg-card p-5 ring-1 ring-border ${SPAN[widget.span]}`}>
      <div className="flex min-h-9 items-start justify-between gap-3">
        <div className="pt-1.5">
          <SectionTitle>{name}</SectionTitle>
        </div>
        {dashboard.mine && (
          <RowMenu label={name}>
            <ChartBuilder dashboardId={dashboard.id} catalog={catalog} period={period} widget={widget} filterLabels={filterLabels} />
            {position > 0 && <ActionButton method="POST" path={`${path}/move`} body={{ position: position - 1 }} label={t("moveBefore")} variant="ghost" />}
            {position < dashboard.widgets.length - 1 && <ActionButton method="POST" path={`${path}/move`} body={{ position: position + 1 }} label={t("moveAfter")} variant="ghost" />}
            <ActionButton method="DELETE" path={path} label={t("remove")} danger confirmText={t("removeConfirm", { name })} successText={t("removed")} />
          </RowMenu>
        )}
      </div>
      {children || <NoPermission />}
    </section>
  );
}
