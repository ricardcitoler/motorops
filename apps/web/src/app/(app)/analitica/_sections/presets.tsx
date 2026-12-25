import { useTranslations } from "next-intl";
import type { AnalyticsDto, PresetWidget } from "@motorops/shared";
import { BarList, ColumnChart, LineChart, MeterList, type AxisLabel } from "@/components/charts";
import { AXIS_LABELS } from "@/components/metric-chart";
import { Panel } from "@/components/section";
import { formatValue } from "@/lib/chart-format";

export const SPAN: Record<number, string> = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" };

/** Block of a chart; `span` is how many of the grid's six columns it takes. */
export function ChartPanel({ span, ...panel }: Omit<React.ComponentProps<typeof Panel>, "className"> & { span: number }) {
  return <Panel as="h3" {...panel} className={SPAN[span]} />;
}

/** A ready-made chart in its block, for the general analytics. */
export function Preset({ name, span, data, labels }: { name: PresetWidget; span: number; data: AnalyticsDto; labels: AxisLabel[] }) {
  const title = useTranslations("metrics.presets");
  const content = usePreset(name, span, data, labels);
  return (
    <ChartPanel span={span} title={title(name)} note={content?.note}>
      {content?.chart}
    </ChartPanel>
  );
}

/** Charts comparing two data sets at once that do not come from the catalogue. Null if the viewer cannot see the data. */
export function usePreset(name: PresetWidget, span: number, { customers, vehicles, workOrders, employees }: AnalyticsDto, labels: AxisLabel[]): { chart: React.ReactNode; note: string } | null {
  const t = useTranslations("analytics");
  const title = useTranslations("metrics.presets")(name);
  const maxLabels = AXIS_LABELS[span];
  switch (name) {
    case "returningCustomers":
      return (
        customers && {
          note: t("customers.note", {
            returning: customers.returning,
            active: customers.active,
            pct: customers.active ? Math.round((customers.returning / customers.active) * 100) : 0,
          }),
          chart: (
            <ColumnChart
              label={title}
              labels={labels}
              maxLabels={maxLabels}
              unit="count"
              stacked
              series={[
                { name: t("customers.new"), values: customers.newByBucket },
                { name: t("customers.returning"), values: customers.returningByBucket },
              ]}
            />
          ),
        }
      );
    case "vehicleAge":
      return (
        vehicles && {
          note: t("vehicles.byAgeNote"),
          chart: <BarList unit="count" empty={t("empty")} rows={vehicles.byAge.map((a) => ({ label: t(`vehicles.age.${a.band}`), value: a.count }))} />,
        }
      );
    case "workOrderFlow":
      return {
        note: t("workshop.flowNote"),
        chart: (
          <LineChart
            label={title}
            labels={labels}
            maxLabels={maxLabels}
            unit="count"
            series={[
              { name: t("workshop.opened"), values: workOrders.openedByBucket },
              { name: t("workshop.closed"), values: workOrders.closedByBucket },
            ]}
          />
        ),
      };
    case "workerUse":
      return (
        employees && {
          note: t("employees.byWorkerNote"),
          chart: (
            <MeterList
              empty={t("empty")}
              rows={employees.rows.map((r) => ({
                label: r.name,
                value: r.workedMinutes,
                total: r.presenceMinutes,
                detail: t("employees.detail", { worked: formatValue(r.workedMinutes, "hours"), presence: formatValue(r.presenceMinutes, "hours"), tasks: r.tasksDone }),
              }))}
            />
          ),
        }
      );
  }
}
