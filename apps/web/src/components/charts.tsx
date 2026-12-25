"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatTick, formatValue, type ChartUnit } from "@/lib/chart-format";

/**
 * Analytics charts, in HTML/SVG without a library: columns (stacked or grouped), lines, horizontal bars and
 * meters. Rules (dataviz skill): series with fixed colours by order (`--series-n`, validated together), thin marks
 * (columns ≤ 24 px, 2 px line, 4 px rounded end and straight base), 2 px gap between segments, legend
 * with two or more series, tooltip on hover or focus and always the data table below ("See the data").
 * Values arrive as numbers; the unit decides the format (Server Components cannot pass functions).
 */

export type AxisLabel = { short: string; long: string };
/** `null` in a bucket means there is no data (an average with nothing to average): the line breaks. `other` is the grouped remainder, in grey. */
export type ChartSeries = { name: string; values: (number | null)[]; other?: boolean };

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
const color = (i: number, s?: ChartSeries) => (s?.other ? "var(--series-other)" : (SERIES[i] ?? SERIES[SERIES.length - 1]));

/** Round maximum of the axis and its ticks (0 and four steps of 1, 2, 2.5 or 5 × 10^n). */
function niceScale(max: number, unit: ChartUnit) {
  // Hours are rounded in hours (the data is in minutes).
  const scale = unit === "hours" ? 60 : 1;
  const raw = Math.max(max / scale, unit === "count" ? 4 : 1) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow * scale;
  return { max: step * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * step) };
}

function Legend({ series, unit, totals }: { series: ChartSeries[]; unit: ChartUnit; totals?: boolean }) {
  const locale = useLocale();
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {series.map((s, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color(i, s) }} />
          {s.name}
          {totals && <span className="text-foreground tabular-nums">{formatValue(s.values.reduce<number>((a, b) => a + (b ?? 0), 0), unit, locale)}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Table with the same data: the accessible alternative and the way to read exact figures. */
function DataView({ labels, series, unit, total }: { labels: AxisLabel[]; series: ChartSeries[]; unit: ChartUnit; total: boolean }) {
  const locale = useLocale();
  const t = useTranslations("charts");
  return (
    <details className="group text-xs">
      <summary className="w-fit cursor-pointer text-muted-foreground select-none hover:text-foreground">{t("showData")}</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full tabular-nums">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-1.5 pr-3 text-left font-normal">{t("period")}</th>
              {series.map((s, j) => (
                <th key={j} className="py-1.5 pl-3 text-right font-normal">
                  {s.name}
                </th>
              ))}
              {total && <th className="py-1.5 pl-3 text-right font-normal">{t("total")}</th>}
            </tr>
          </thead>
          <tbody>
            {labels.map((l, i) => (
              <tr key={l.long} className="border-b border-border/60">
                <td className="py-1.5 pr-3">{l.long}</td>
                {series.map((s, j) => (
                  <td key={j} className="py-1.5 pl-3 text-right">
                    {formatValue(s.values[i] ?? null, unit, locale)}
                  </td>
                ))}
                {total && <td className="py-1.5 pl-3 text-right">{formatValue(series.reduce((a, s) => a + (s.values[i] ?? 0), 0), unit, locale)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Tooltip({ label, series, index, unit, total, count }: { label: string; series: ChartSeries[]; index: number; unit: ChartUnit; total: boolean; count: number }) {
  const locale = useLocale();
  const t = useTranslations("charts");
  // It is anchored to the bucket's centre and turns inwards near the edges.
  const x = ((index + 0.5) / count) * 100;
  const align = x < 20 ? "translate-x-0" : x > 80 ? "-translate-x-full" : "-translate-x-1/2";
  return (
    <div
      role="status"
      className={`pointer-events-none absolute top-0 z-10 grid min-w-36 gap-1 rounded-lg bg-popover px-3 py-2 text-xs shadow-md ring-1 ring-border ${align}`}
      style={{ left: `${x}%` }}
    >
      <p className="font-medium">{label}</p>
      {series.map((s, i) => (
        <p key={i} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2 rounded-[2px]" style={{ background: color(i, s) }} />
            {s.name}
          </span>
          <span className="tabular-nums">{formatValue(s.values[index] ?? null, unit, locale)}</span>
        </p>
      ))}
      {total && (
        <p className="flex justify-between gap-4 border-t pt-1">
          <span className="text-muted-foreground">{t("total")}</span>
          <span className="tabular-nums">{formatValue(series.reduce((a, s) => a + (s.values[index] ?? 0), 0), unit, locale)}</span>
        </p>
      )}
    </div>
  );
}

/** Axes, grid, bucket labels, tooltip and hover areas shared by columns and lines. */
function Frame({
  labels,
  series,
  unit,
  stacked,
  label,
  maxLabels,
  totals = true,
  children,
}: {
  labels: AxisLabel[];
  series: ChartSeries[];
  unit: ChartUnit;
  stacked: boolean;
  label: string;
  maxLabels: number;
  totals?: boolean;
  children: (scaleMax: number, active: number | null) => React.ReactNode;
}) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const n = labels.length;
  const max = stacked ? Math.max(0, ...labels.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i] ?? 0), 0))) : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const scale = niceScale(max, unit);
  // With many buckets one in every `every` is labelled so that they do not clash (the block's width decides how many fit).
  const every = Math.ceil(n / maxLabels);
  const total = stacked && series.length > 1;
  return (
    <figure className="grid gap-3" aria-label={label}>
      <Legend series={series} unit={unit} totals={!stacked && totals} />
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="relative h-52 w-12 text-[11px] text-muted-foreground tabular-nums" aria-hidden>
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(tick / scale.max) * 100}%` }}>
              {formatTick(tick, unit, locale)}
            </span>
          ))}
        </div>
        <div className="relative h-52" onMouseLeave={() => setActive(null)}>
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className="absolute inset-x-0 h-px"
              style={{ bottom: `${(tick / scale.max) * 100}%`, background: tick === 0 ? "var(--chart-axis)" : "var(--chart-grid)" }}
            />
          ))}
          {active !== null && <Tooltip label={labels[active].long} series={series} index={active} unit={unit} total={total} count={n} />}
          {children(scale.max, active)}
          {/* Hover and focus areas: the whole bucket, larger than the mark. */}
          <div className="absolute inset-0 flex">
            {labels.map((l, i) => (
              <button
                key={l.long}
                type="button"
                className="flex-1 cursor-default rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${l.long}: ${series.map((s) => `${s.name} ${formatValue(s.values[i] ?? null, unit, locale)}`).join(", ")}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            ))}
          </div>
        </div>
        <span />
        <div className="flex pt-1.5 text-[11px] text-muted-foreground" aria-hidden>
          {labels.map((l, i) => (
            <span key={l.long} className="flex-1 overflow-visible text-center whitespace-nowrap">
              {i % every === 0 ? l.short : ""}
            </span>
          ))}
        </div>
      </div>
      <DataView labels={labels} series={series} unit={unit} total={total} />
    </figure>
  );
}

/** Columns per bucket: stacked (parts of a total) or grouped (comparable magnitudes side by side). */
export function ColumnChart({
  labels,
  series,
  unit,
  stacked = false,
  label,
  maxLabels = 8,
}: {
  labels: AxisLabel[];
  series: ChartSeries[];
  unit: ChartUnit;
  stacked?: boolean;
  label: string;
  maxLabels?: number;
}) {
  return (
    <Frame labels={labels} series={series} unit={unit} stacked={stacked} label={label} maxLabels={maxLabels}>
      {(max, active) => (
        <div className="absolute inset-0 flex" aria-hidden>
          {labels.map((l, i) => (
            <div key={l.long} className={`flex flex-1 items-end justify-center gap-[2px] rounded-sm transition-colors ${active === i ? "bg-muted/60" : ""}`}>
              {stacked ? (
                <div className="flex h-full w-[min(24px,60%)] flex-col-reverse">
                  {series.map((s, k) => {
                    const v = Math.max(0, s.values[i] ?? 0);
                    if (!v) return null;
                    const top = series.slice(k + 1).every((o) => !(o.values[i] ?? 0));
                    return (
                      <div
                        key={k}
                        className={`shrink-0 ${top ? "rounded-t-[4px]" : ""} ${k > 0 ? "border-b-2 border-card" : ""}`}
                        style={{ height: `${(v / max) * 100}%`, background: color(k, s), backgroundClip: "padding-box" }}
                      />
                    );
                  })}
                </div>
              ) : (
                series.map((s, k) => (
                  <div
                    key={k}
                    className="w-[min(24px,40%)] rounded-t-[4px]"
                    style={{ height: `${(Math.max(0, s.values[i] ?? 0) / max) * 100}%`, background: color(k, s) }}
                  />
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}

/** Consecutive pieces of a series: the line breaks where there is no data. */
function segments(values: (number | null)[]) {
  const out: [number, number][][] = [[]];
  values.forEach((v, i) => (v === null ? out.push([]) : out.at(-1)!.push([i, v])));
  return out.filter((s) => s.length > 1);
}

/** Lines per bucket to compare the evolution of two or three series of the same unit. */
export function LineChart({ labels, series, unit, label, maxLabels = 8, totals = true }: { labels: AxisLabel[]; series: ChartSeries[]; unit: ChartUnit; label: string; maxLabels?: number; /** false: averages or percentages, which are not added up in the legend. */ totals?: boolean }) {
  const n = labels.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  return (
    <Frame labels={labels} series={series} unit={unit} stacked={false} label={label} maxLabels={maxLabels} totals={totals}>
      {(max, active) => (
        <div className="absolute inset-0" aria-hidden>
          {active !== null && <span className="absolute inset-y-0 w-px bg-[var(--chart-axis)]" style={{ left: `${x(active)}%` }} />}
          <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            {series.flatMap((s, k) => segments(s.values).map((points, j) => (
              <polyline
                key={`${k}-${j}`}
                fill="none"
                stroke={color(k, s)}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                points={points.map(([i, v]) => `${x(i)},${100 - (v / max) * 100}`).join(" ")}
              />
            )))}
          </svg>
          {/* Points in HTML so that they are not distorted: the end of each series, those of the active bucket and those isolated between gaps. */}
          {series.flatMap((s, k) =>
            s.values.map((v, i) =>
              v !== null && (i === n - 1 || i === active || (s.values[i - 1] ?? s.values[i + 1] ?? null) === null) ? (
                <span
                  key={`${k}-${i}`}
                  className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-card"
                  style={{ left: `${x(i)}%`, bottom: `${(v / max) * 100}%`, background: color(k, s) }}
                />
              ) : null,
            ),
          )}
        </div>
      )}
    </Frame>
  );
}

/** Ranking or breakdown in horizontal bars of a single series; the value goes at the end of the row. */
export function BarList({ rows, unit, empty }: { rows: { label: string; value: number; detail?: string }[]; unit: ChartUnit; empty: string }) {
  const locale = useLocale();
  if (!rows.length || rows.every((r) => !r.value)) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <ul className="grid gap-2.5 text-sm">
      {rows.map((r, i) => (
        <li key={i} className="grid grid-cols-[minmax(6rem,11rem)_1fr_auto] items-center gap-3" title={r.detail ?? r.label}>
          <span className="truncate">{r.label}</span>
          <span className="h-3 rounded-r-[4px]" aria-hidden>
            {r.value > 0 && <span className="block h-3 rounded-r-[4px]" style={{ width: `${(r.value / max) * 100}%`, background: color(0) }} />}
          </span>
          <span className="text-right tabular-nums">{formatValue(r.value, unit, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Part of a total per row (logged over attendance): the track is attendance, the fill is what was logged. */
export function MeterList({ rows, empty }: { rows: { label: string; value: number; total: number; detail: string }[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.total, r.value)));
  return (
    <ul className="grid gap-3 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(6rem,11rem)_1fr_auto] items-center gap-3">
          <span className="truncate">{r.label}</span>
          <span className="relative h-3" aria-hidden>
            <span className="absolute inset-y-0 left-0 rounded-r-[4px] opacity-25" style={{ width: `${(r.total / max) * 100}%`, background: color(0) }} />
            <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${(r.value / max) * 100}%`, background: color(0) }} />
          </span>
          <span className="text-right text-xs text-muted-foreground tabular-nums">{r.detail}</span>
        </li>
      ))}
    </ul>
  );
}
