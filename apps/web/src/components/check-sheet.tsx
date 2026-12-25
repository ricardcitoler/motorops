"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck } from "lucide-react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { cn } from "@/lib/utils";

type Check = { result: string; note?: string | null };
interface Zone {
  label?: string;
  /** `before`: how it was the previous time, as text. */
  points: { key: string; label: string; before?: string }[];
}

/**
 * Checklist for the tablet: hours, points good or bad, and remarks, in one PUT. Used by rental delivery and
 * return and by the periodic review.
 */
export function CheckSheet({
  path,
  zones,
  bad,
  okLabel,
  badLabel,
  hourMeter,
  saved,
  next,
}: {
  path: string;
  zones: Zone[];
  /** Result of a point that is not right (`OK` is the other one). */
  bad: string;
  okLabel: string;
  badLabel: string;
  hourMeter: number | null;
  saved?: { checks: (Check & { point: string })[]; remarks: string | null };
  /** What follows once saved: signing or finishing. */
  next?: ReactNode;
}) {
  const t = useTranslations("handover");
  const points = zones.flatMap((z) => z.points);
  const [checks, setChecks] = useState<Record<string, Check | undefined>>(() => Object.fromEntries((saved?.checks ?? []).map(({ point, ...rest }) => [point, rest])));
  const [hours, setHours] = useState(hourMeter?.toString() ?? "");
  const [remarks, setRemarks] = useState(saved?.remarks ?? "");
  const [dirty, setDirty] = useState(false);
  const { run, pending } = useApiAction();
  const set = (point: string, check: Check | undefined) => {
    setChecks((all) => ({ ...all, [point]: check }));
    setDirty(true);
  };
  const done = points.filter((p) => checks[p.key]);

  async function save() {
    const body = {
      hourMeter: hours.trim() || null,
      remarks: remarks.trim() || null,
      checks: done.map(({ key }) => ({ point: key, result: checks[key]!.result, note: checks[key]!.note?.trim() || null })),
    };
    const res = await run("PUT", path, body, { success: t("saved") });
    if (res.ok) setDirty(false);
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormField name="hourMeter" label={t("hourMeter")} className="max-w-xs">
          <Input
            value={hours}
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => {
              setHours(e.target.value);
              setDirty(true);
            }}
          />
        </FormField>

        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{t("pointsHint")}</p>
            {done.length < points.length && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setChecks((all) => Object.fromEntries(points.map((p) => [p.key, all[p.key] ?? { result: "OK", note: null }])));
                  setDirty(true);
                }}
              >
                {t("restOk")}
              </Button>
            )}
          </div>
          {zones.map((zone, i) => (
            <div key={zone.label ?? i} className="grid gap-2">
              {zone.label && <h2 className="mt-2 text-base font-medium">{zone.label}</h2>}
              <ul className="divide-y rounded-xl bg-card ring-1 ring-border">
                {zone.points.map(({ key, label, before }) => {
                  const check = checks[key];
                  return (
                    <li key={key}>
                      <div role="group" aria-label={label} className="grid gap-3 px-5 py-4">
                        <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <div>
                            <p className="text-base font-medium">{label}</p>
                            {before && <p className="text-sm text-muted-foreground">{before}</p>}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {["OK", bad].map((r) => {
                              const Icon = r === "OK" ? CircleCheck : CircleAlert;
                              const active = check?.result === r;
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => set(key, active ? undefined : { result: r, note: check?.note ?? null })}
                                  className={cn(
                                    "flex h-12 items-center justify-center gap-2 rounded-lg border px-3 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-w-32",
                                    !active
                                      ? "border-input/60 bg-card text-muted-foreground hover:bg-muted"
                                      : r === "OK"
                                        ? "border-positive bg-positive-soft text-positive"
                                        : "border-destructive bg-destructive/10 text-destructive",
                                  )}
                                >
                                  <Icon className="size-5 shrink-0" strokeWidth={2} aria-hidden />
                                  {r === "OK" ? okLabel : badLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        {check?.result === bad && (
                          <Textarea aria-label={t("noteFor", { name: label })} placeholder={t("notePlaceholder")} value={check.note ?? ""} rows={2} maxLength={300} onChange={(e) => set(key, { ...check, note: e.target.value })} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <FormField name="remarks" label={t("remarks")}>
          <Textarea
            value={remarks}
            rows={3}
            maxLength={2000}
            onChange={(e) => {
              setRemarks(e.target.value);
              setDirty(true);
            }}
          />
        </FormField>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending || !done.length || (!dirty && !!saved)}>
            {t("save")}
          </Button>
          <p role="status" className="text-sm text-muted-foreground tabular-nums">
            {dirty ? t("unsaved") : t("progress", { done: done.length, total: points.length })}
          </p>
        </div>
      </form>
      {saved && !dirty && next}
    </div>
  );
}
