import { useTranslations } from "next-intl";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { formatValue, type ChartUnit } from "@/lib/chart-format";

/**
 * Large figure and its change versus the previous period of the same length. `good` says whether going up is good (green) or whether the
 * change is neutral (without `good`, grey): the arrow and the text tell it, not only the colour. Without `previous`, it does not compare.
 */
export function Figure({
  current,
  previous,
  unit,
  format,
  good,
  detail,
}: {
  current: number | null;
  previous?: number | null;
  unit: ChartUnit;
  format?: (v: number) => string;
  good?: "up";
  detail?: string;
}) {
  const t = useTranslations("analytics.kpi");
  const change = previous ? ((current ?? 0) - previous) / previous : null;
  const tone = change === null || change === 0 || !good ? "text-muted-foreground" : change > 0 ? "text-[#006c10] dark:text-[#53c556]" : "text-destructive";
  const Arrow = change !== null && change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div className="grid gap-1">
      <p className="text-[28px] leading-none font-medium">{current !== null && format ? format(current) : formatValue(current, unit)}</p>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        {previous !== undefined &&
          (change === null ? (
            <span>{t("noPrevious")}</span>
          ) : (
            <span className={`flex items-center gap-0.5 tabular-nums ${tone}`}>
              {change !== 0 && <Arrow className="size-3.5" strokeWidth={1.5} aria-hidden />}
              {t("change", { pct: `${change > 0 ? "+" : ""}${Math.round(change * 100)}` })}
            </span>
          ))}
        {detail && <span>{detail}</span>}
      </p>
    </div>
  );
}
