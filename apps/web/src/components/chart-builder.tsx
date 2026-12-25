"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Plus, X } from "lucide-react";
import {
  CHART_TYPES,
  datasetDef,
  PRESET_WIDGETS,
  TIME,
  WIDGET_SPANS,
  type ChartType,
  type DatasetKey,
  type MetricPeriod,
  type MetricQuery,
  type MetricResultDto,
  type PresetWidget,
  type VisibleDataset,
  type WidgetDto,
} from "@motorops/shared";
import { EntityPicker, type PickerName } from "@/components/entity-picker";
import { FormField } from "@/components/form-field";
import { MetricChart } from "@/components/metric-chart";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { useApiAction } from "@/hooks/use-api-action";
import { apiSend } from "@/lib/api.client";
import { useMetricLabels } from "@/lib/metric-labels";

interface Draft extends MetricQuery {
  /** A ready-made chart instead of a catalogue data set. */
  preset: PresetWidget | null;
  title: string;
  span: number;
  chart: ChartType;
}

const PICKER: Record<string, PickerName> = {
  customer: "customer",
  employee: "employee",
  "appointments.employee": "agendaEmployee",
  supplier: "supplier",
  product: "product",
  vehicle: "vehicle",
  lift: "lift",
  machine: "machine",
  courtesyVehicle: "courtesyVehicle",
};

/** What each chart type allows with the chosen data: the same rules as `chartWidgetSchema`. */
function options(d: Pick<Draft, "dataset" | "measure" | "chart" | "groupBy">, catalog: VisibleDataset[]) {
  const set = catalog.find((c) => c.key === d.dataset) ?? catalog[0];
  const charts = CHART_TYPES.filter((c) => (c === "columns" || c === "line" ? !set.snapshot : c === "bars" ? set.dimensions.length > 0 : c === "table" ? !set.snapshot || set.dimensions.length > 0 : true));
  const groups = d.chart === "stat" ? [] : d.chart === "columns" || d.chart === "line" ? [TIME] : d.chart === "bars" || set.snapshot ? set.dimensions : [TIME, ...set.dimensions];
  const stackable = datasetDef(set.key).measures[d.measure]?.additive !== false;
  const splits = d.chart === "line" || d.chart === "table" || (d.chart === "columns" && stackable) ? set.dimensions.filter((s) => s !== d.groupBy) : [];
  return { set, charts, groups, splits };
}

/** After a change, whatever no longer fits goes back to its first valid option: the draft can always be drawn. */
function fix(d: Draft, catalog: VisibleDataset[]): Draft {
  const { set, charts } = options(d, catalog);
  const measure = set.measures.includes(d.measure) ? d.measure : set.measures[0];
  const chart = charts.includes(d.chart) ? d.chart : charts[0];
  const { groups } = options({ ...d, chart, measure }, catalog);
  const groupBy = d.groupBy && groups.includes(d.groupBy) ? d.groupBy : (groups[0] ?? null);
  const { splits } = options({ ...d, chart, measure, groupBy }, catalog);
  return {
    ...d,
    dataset: set.key,
    measure,
    chart,
    groupBy,
    splitBy: d.splitBy && splits.includes(d.splitBy) ? d.splitBy : null,
    filters: d.filters.filter((f) => set.dimensions.includes(f.dimension)),
  };
}

/** Creating and editing a dashboard card, with a preview of the real data while choosing. */
export function ChartBuilder({
  dashboardId,
  catalog,
  period,
  widget,
  filterLabels = [],
}: {
  dashboardId: string;
  /** The data this user can see. */
  catalog: VisibleDataset[];
  period: MetricPeriod;
  /** Without a card, it is a new one. */
  widget?: WidgetDto;
  filterLabels?: (string | null)[];
}) {
  const t = useTranslations("dashboards");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={widget ? "ghost" : "default"} onClick={() => setOpen(true)}>
        {widget ? <Pencil strokeWidth={1.5} aria-hidden /> : <Plus strokeWidth={1.5} aria-hidden />}
        {widget ? t("editChart") : t("addChart")}
      </Button>
      <SideModal open={open} title={widget ? t("editChart") : t("addChart")} onClose={() => setOpen(false)}>
        <Editor dashboardId={dashboardId} catalog={catalog} period={period} widget={widget} filterLabels={filterLabels} onDone={() => setOpen(false)} />
      </SideModal>
    </>
  );
}

function Editor({ dashboardId, catalog, period, widget, filterLabels, onDone }: Parameters<typeof ChartBuilder>[0] & { filterLabels: (string | null)[]; onDone: () => void }) {
  const t = useTranslations("dashboards");
  const common = useTranslations("common");
  const names = useMetricLabels();
  const { run, pending } = useApiAction();
  const [draft, setDraft] = useState<Draft>(() => {
    const empty: MetricQuery = { dataset: catalog[0].key, measure: "", groupBy: null, splitBy: null, filters: [], limit: 10 };
    const base = { preset: null, title: widget?.title ?? "", span: widget?.span ?? 3 };
    if (widget?.kind === "preset") return fix({ ...base, ...empty, chart: "columns", preset: widget.preset }, catalog);
    return fix(widget ? { ...base, ...widget.query, chart: widget.chart } : { ...base, ...empty, chart: "columns" }, catalog);
  });
  const set = (change: Partial<Draft>) => setDraft((d) => fix({ ...d, ...change }, catalog));
  const { set: data, charts, groups, splits } = options(draft, catalog);

  const { preset, title, span, chart, ...fields } = draft;
  // A half-chosen filter does not count yet.
  const query: MetricQuery = { ...fields, filters: fields.filters.filter((f) => f.value) };
  const by = (d: string) => (d === TIME ? t("byTime") : names.dimension(d));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = preset ? { kind: "preset", title, span, preset } : { kind: "chart", title, span, chart, query };
    const path = `/dashboards/${dashboardId}/widgets`;
    const res = await run(widget ? "PUT" : "POST", widget ? `${path}/${widget.id}` : path, body, { success: widget ? t("chartSaved") : t("chartAdded") });
    if (res.ok) onDone();
  };

  return (
    <form onSubmit={save} className="grid gap-5">
      {!preset && <Preview chart={chart} query={query} period={period} title={title || names.title(query)} />}

      <FormField name="dataset" label={t("fields.dataset")}>
        <NativeSelect
          name="dataset"
          className="w-full"
          value={preset ? `preset:${preset}` : draft.dataset}
          onChange={(e) => {
            const v = e.target.value;
            set(v.startsWith("preset:") ? { preset: v.slice(7) as PresetWidget } : { preset: null, dataset: v as DatasetKey });
          }}
        >
          {catalog.map((c) => (
            <NativeSelectOption key={c.key} value={c.key}>
              {names.dataset(c.key)}
            </NativeSelectOption>
          ))}
          <NativeSelectOptGroup label={t("ready")}>
            {PRESET_WIDGETS.map((p) => (
              <NativeSelectOption key={p} value={`preset:${p}`}>
                {names.preset(p)}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        </NativeSelect>
      </FormField>

      {!preset && (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField name="measure" label={t("fields.measure")}>
              <NativeSelect name="measure" className="w-full" value={draft.measure} onChange={(e) => set({ measure: e.target.value })}>
                {data.measures.map((m) => (
                  <NativeSelectOption key={m} value={m}>
                    {names.measure(draft.dataset, m)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <FormField name="chart" label={t("fields.chart")}>
              <NativeSelect name="chart" className="w-full" value={chart} onChange={(e) => set({ chart: e.target.value as ChartType })}>
                {charts.map((c) => (
                  <NativeSelectOption key={c} value={c}>
                    {t(`charts.${c}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            {groups.length > 1 && (
              <FormField name="groupBy" label={t("fields.groupBy")}>
                <NativeSelect name="groupBy" className="w-full" value={draft.groupBy ?? ""} onChange={(e) => set({ groupBy: e.target.value })}>
                  {groups.map((g) => (
                    <NativeSelectOption key={g} value={g}>
                      {by(g)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormField>
            )}
            {splits.length > 0 && (
              <FormField name="splitBy" label={t("fields.splitBy")}>
                <NativeSelect name="splitBy" className="w-full" value={draft.splitBy ?? ""} onChange={(e) => set({ splitBy: e.target.value || null })}>
                  <NativeSelectOption value="">{t("noSplit")}</NativeSelectOption>
                  {splits.map((g) => (
                    <NativeSelectOption key={g} value={g}>
                      {by(g)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormField>
            )}
            {draft.groupBy !== null && draft.groupBy !== TIME && draft.groupBy !== "weekday" && (
              <FormField name="limit" label={t("fields.limit")}>
                <NativeSelect name="limit" className="w-full" value={String(draft.limit)} onChange={(e) => set({ limit: Number(e.target.value) })}>
                  {[...new Set([5, 8, 10, 20, 50, draft.limit])]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <NativeSelectOption key={n} value={String(n)}>
                        {t("biggest", { n })}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
              </FormField>
            )}
          </div>

          {data.dimensions.length > 0 && (
            <fieldset className="grid gap-3">
              <legend className="mb-2 text-sm font-medium">{t("fields.filters")}</legend>
              {draft.filters.map((f, i) => {
                const change = (next: Partial<typeof f>) => set({ filters: draft.filters.with(i, { ...f, ...next }) });
                return (
                  <div key={`${i}-${f.dimension}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-start gap-2">
                    <NativeSelect aria-label={t("filterBy")} className="w-full" value={f.dimension} onChange={(e) => change({ dimension: e.target.value, value: "" })}>
                      {data.dimensions.map((d) => (
                        <NativeSelectOption key={d} value={d}>
                          {names.dimension(d)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <FilterValue dataset={draft.dataset} dimension={f.dimension} value={f.value} label={filterLabels[i] ?? undefined} period={period} onChange={(value) => change({ value })} />
                    <Button type="button" variant="ghost" aria-label={t("removeFilter")} onClick={() => set({ filters: draft.filters.toSpliced(i, 1) })}>
                      <X strokeWidth={1.5} aria-hidden />
                    </Button>
                  </div>
                );
              })}
              {draft.filters.length < 3 && (
                <Button type="button" variant="outline" className="w-fit" onClick={() => set({ filters: [...draft.filters, { dimension: data.dimensions[0], value: "" }] })}>
                  <Plus strokeWidth={1.5} aria-hidden />
                  {t("addFilter")}
                </Button>
              )}
            </fieldset>
          )}
        </>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField name="title" label={t("fields.title")}>
          <Input name="title" maxLength={80} value={title} placeholder={preset ? names.preset(preset) : names.title(query)} onChange={(e) => set({ title: e.target.value })} />
        </FormField>
        <FormField name="span" label={t("fields.span")}>
          <NativeSelect name="span" className="w-full" value={String(span)} onChange={(e) => set({ span: Number(e.target.value) })}>
            {WIDGET_SPANS.map((s) => (
              <NativeSelectOption key={s} value={String(s)}>
                {t(`spans.${s}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="submit" disabled={pending}>
          {pending ? common("saving") : common("save")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {common("cancel")}
        </Button>
      </div>
    </form>
  );
}

/** A filter's value: a record is searched, an enum is chosen and a text comes from those present in the period. */
function FilterValue({
  dataset,
  dimension,
  value,
  label,
  period,
  onChange,
}: {
  dataset: DatasetKey;
  dimension: string;
  value: string;
  label?: string;
  period: MetricPeriod;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("dashboards");
  const names = useMetricLabels();
  const def = datasetDef(dataset);
  const { kind, values } = def.dimensions[dimension];
  const [found, setFound] = useState<string[]>([]);
  const measure = Object.keys(def.measures).find((m) => !def.measures[m].permission)!;
  const { from, to, bucket } = period;

  useEffect(() => {
    if (kind !== "text") return;
    let live = true;
    void apiSend<MetricResultDto>("POST", "/analytics/query", { period: { from, to, bucket }, query: { dataset, measure, groupBy: dimension, limit: 50 } }).then((res) => {
      if (live && res.ok) setFound(res.data!.groups.map((g) => g.key).filter(Boolean));
    });
    return () => {
      live = false;
    };
  }, [kind, dataset, dimension, measure, from, to, bucket]);

  if (kind === "entity") {
    return <EntityPicker name="filter" aria-label={t("filterValue")} picker={PICKER[`${dataset}.${dimension}`] ?? PICKER[dimension]} value={value} label={value ? (label ?? t("chosen")) : undefined} required onChange={onChange} />;
  }
  const choices = values ?? [...new Set([...found, ...(value ? [value] : [])])];
  return (
    <NativeSelect aria-label={t("filterValue")} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
      <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
      {choices.map((v) => (
        <NativeSelectOption key={v} value={v}>
          {names.value(dataset, dimension, { key: v, label: null })}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function Preview({ chart, query, period, title }: { chart: ChartType; query: MetricQuery; period: MetricPeriod; title: string }) {
  const t = useTranslations("dashboards");
  // The result goes with the query that requested it: while the next one arrives, the previous one is still shown with its names.
  const [shown, setShown] = useState<{ chart: ChartType; query: MetricQuery; result: MetricResultDto } | null>(null);
  const [failed, setFailed] = useState(false);
  const request = JSON.stringify({ period, query, chart });

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      const { chart, ...body } = JSON.parse(request) as { chart: ChartType; query: MetricQuery; period: MetricPeriod };
      const res = await apiSend<MetricResultDto>("POST", "/analytics/query", body);
      if (!live) return;
      setFailed(!res.ok);
      if (res.ok) setShown({ chart, query: body.query, result: res.data! });
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [request]);

  return (
    <section aria-label={t("preview")} aria-live="polite" className="grid min-h-40 min-w-0 content-start gap-4 rounded-xl bg-background p-4 ring-1 ring-border">
      <h3 className="text-base font-medium">{title}</h3>
      {failed ? <p className="text-sm text-destructive">{t("previewFailed")}</p> : shown ? <MetricChart {...shown} /> : <p className="text-sm text-muted-foreground">{t("loading")}</p>}
    </section>
  );
}
