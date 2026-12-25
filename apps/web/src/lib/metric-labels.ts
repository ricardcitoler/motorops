import { useLocale, useTranslations } from "next-intl";
import { OTHER, TIME, type DatasetKey, type MetricKey, type MetricQuery, type PresetWidget } from "@motorops/shared";
import type { AxisLabel } from "@/components/charts";
import type { Locale } from "@/i18n/config";
import { formatLongDate } from "@/lib/format";

/** Namespace in `enums` with the name of each value; `status` and `kind` depend on the data set. */
const ENUMS: Record<string, string> = {
  "invoiceLines.kind": "lineKind",
  "interventions.kind": "interventionKind",
  "quotes.status": "quoteStatus",
  "workOrders.status": "workOrderStatus",
  "appointments.status": "appointmentStatus",
  method: "paymentMethod",
  priority: "priority",
  place: "interventionPlace",
  channel: "channel",
};

const capital = (s: string) => s.charAt(0).toLocaleUpperCase("es") + s.slice(1);

/** Names of the data catalogue in the interface's language; works on the server and in the browser. */
export function useMetricLabels() {
  const locale = useLocale() as Locale;
  // The keys come from the catalogue (scripts/check-messages.mjs checks they are all there), not from a literal TypeScript can follow.
  const t = useTranslations("metrics") as unknown as (key: string, values?: Record<string, string>) => string;
  const enums = useTranslations("enums") as unknown as (key: string) => string;

  const dimension = (name: string) => t(`dimensions.${name}`);
  const measure = (dataset: DatasetKey, name: string) => t(`datasets.${dataset}.measures.${name}`);
  /** A value of a dimension: the record's name, the enum's or the text itself. */
  const value = (dataset: DatasetKey, name: string, { key, label }: MetricKey) => {
    if (key === OTHER) return t("other");
    if (!key) return t("none");
    if (label) return label;
    if (name === "weekday") return capital(formatLongDate(`2024-01-0${key}`, locale, { weekday: "long" }));
    const space = ENUMS[`${dataset}.${name}`] ?? ENUMS[name];
    return space ? enums(`${space}.${key}`) : key;
  };
  return {
    dataset: (key: DatasetKey) => t(`datasets.${key}.name`),
    dimension: (name: string) => capital(dimension(name)),
    measure,
    value,
    preset: (name: PresetWidget) => t(`presets.${name}`),
    /** Title of a chart without its own: "Tax base invoiced by line type". */
    title: ({ dataset, measure: m, groupBy, splitBy }: Pick<MetricQuery, "dataset" | "measure" | "groupBy" | "splitBy">) => {
      const by = [groupBy, splitBy].filter((d): d is string => d !== null && d !== TIME).map(dimension);
      const name = measure(dataset, m);
      return by.length === 2 ? t("byTwo", { name, a: by[0], b: by[1] }) : by.length ? t("by", { name, a: by[0] }) : name;
    },
    /** What trims the data, so that a filtered chart does not look like the total. */
    filters: (query: MetricQuery, labels: (string | null)[]) =>
      query.filters.map((f, i) => `${capital(dimension(f.dimension))}: ${value(query.dataset, f.dimension, { key: f.value, label: labels[i] ?? null })}`).join(" · "),
  };
}

/** Labels of the time axis from the first day of each bucket. */
export function bucketLabels(keys: string[], bucket: "week" | "month", locale: Locale, weekOf: (date: string) => string): AxisLabel[] {
  return keys.map((key) =>
    bucket === "week"
      ? { short: formatLongDate(key, locale, { day: "numeric", month: "short" }), long: weekOf(formatLongDate(key, locale, { day: "numeric", month: "short", year: "numeric" })) }
      : { short: formatLongDate(key, locale, { month: "short" }), long: formatLongDate(key, locale, { month: "long", year: "numeric" }) },
  );
}
