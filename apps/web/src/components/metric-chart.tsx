import { useLocale, useTranslations } from "next-intl";
import { datasetDef, OTHER, TIME, type ChartType, type MetricQuery, type MetricResultDto } from "@motorops/shared";
import { BarList, ColumnChart, LineChart, type ChartSeries } from "@/components/charts";
import { Figure } from "@/components/figure";
import type { Locale } from "@/i18n/config";
import { chartUnit, formatValue } from "@/lib/chart-format";
import { bucketLabels, useMetricLabels } from "@/lib/metric-labels";

/** Axis labels that fit according to the card's width (columns out of six). */
export const AXIS_LABELS: Record<number, number> = { 2: 4, 3: 6, 4: 8, 6: 12 };

/** Draws a catalogue query. It is the same one in a dashboard, in the editor's preview and in an assistant's answer. */
export function MetricChart({ chart, query, result, span = 3 }: { chart: ChartType; query: MetricQuery; result: MetricResultDto; span?: number }) {
  const t = useTranslations("dashboards");
  const analytics = useTranslations("analytics");
  const locale = useLocale() as Locale;
  const names = useMetricLabels();
  const { dataset, measure, groupBy, splitBy } = query;
  const unit = chartUnit(result.unit);
  const { snapshot, measures } = datasetDef(dataset);
  const num = (v: string | null) => (v === null ? null : Number(v));

  const notes = [
    names.filters(query, result.filterLabels),
    snapshot && t("snapshot"),
    result.truncated && t("truncated", { n: result.groups.length }),
  ].filter(Boolean);
  const note = notes.length > 0 && <p className="text-xs text-muted-foreground">{notes.join(" · ")}</p>;

  if (chart === "stat") {
    return (
      <>
        <Figure current={num(result.total)} previous={snapshot ? undefined : num(result.previous)} unit={unit} />
        {note}
      </>
    );
  }

  const label = names.title(query);
  const series: ChartSeries[] = result.series.map((s) => ({
    name: splitBy ? names.value(dataset, splitBy, s) : names.measure(dataset, measure),
    values: s.values.map(num),
    other: s.key === OTHER,
  }));
  const labels =
    groupBy === TIME
      ? bucketLabels(
          result.groups.map((g) => g.key),
          result.bucket ?? "month",
          locale,
          (date) => analytics("weekOf", { date }),
        )
      : result.groups.map((g) => ({ short: "", long: names.value(dataset, groupBy!, g) }));

  if (!series.some((s) => s.values.some((v) => v))) {
    return (
      <>
        <p className="text-sm text-muted-foreground">{analytics("empty")}</p>
        {note}
      </>
    );
  }
  const axis = { label, labels, unit, series, maxLabels: AXIS_LABELS[span] };
  return (
    <>
      {chart === "columns" && <ColumnChart {...axis} stacked />}
      {chart === "line" && <LineChart {...axis} totals={measures[measure].additive !== false} />}
      {chart === "bars" && <BarList unit={unit} empty={analytics("empty")} rows={labels.map((l, i) => ({ label: l.long, value: series[0].values[i] ?? 0 }))} />}
      {chart === "table" && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums" aria-label={label}>
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 pr-3 text-left font-normal">
                  {groupBy === TIME ? analytics("period") : names.dimension(groupBy!)}
                </th>
                {series.map((s, i) => (
                  <th key={i} scope="col" className="py-2 pl-3 text-right font-normal">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={i} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    {l.long}
                  </th>
                  {series.map((s, j) => (
                    <td key={j} className="py-2 pl-3 text-right">
                      {formatValue(s.values[i], unit, locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {note}
    </>
  );
}
