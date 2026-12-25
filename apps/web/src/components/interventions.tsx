"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import type { InterventionDto, MachineDto } from "@motorops/shared";
import { formatDay } from "@/lib/format";
import { DotBadge } from "@/components/dot-badge";
import { EntityPicker } from "@/components/entity-picker";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";

/** When the next maintenance is due, by date or by hours, and how much is left. */
export function NextService({ machine: m }: { machine: MachineDto }) {
  const t = useTranslations("interventions");
  const locale = useLocale();
  const s = m.nextService;
  if (!s) return null;
  const left = s.dueHours !== null && m.hourMeter !== null ? s.dueHours - m.hourMeter : null;
  const parts = [
    s.plannedFor && t("nextService", { date: formatDay(s.plannedFor, locale) }),
    s.dueHours !== null && t("nextServiceHours", { n: s.dueHours }) + (left === null ? "" : ` (${left > 0 ? t("hoursLeft", { n: left }) : t("hoursOver", { n: -left })})`),
  ].filter(Boolean);
  return <span className={s.due === "OVERDUE" ? "text-destructive" : s.due ? "text-signal" : "text-muted-foreground"}>{parts.join(" · ") || t("nextServiceUnset")}</span>;
}

/** Status of a repair or maintenance and, if the date has passed, the warning. */
export function InterventionBadge({ intervention: i }: { intervention: InterventionDto }) {
  const t = useTranslations();
  return (
    <>
      <DotBadge tone={i.status === "DONE" ? "done" : i.status === "CANCELLED" ? "off" : i.status === "IN_PROGRESS" ? "busy" : "idle"}>{t(`enums.interventionStatus.${i.status}`)}</DotBadge>
      {i.overdue && <DotBadge tone="error">{t("interventions.overdue")}</DotBadge>}
    </>
  );
}

/**
 * Who did the job: several employees per intervention. Each change sends the whole list by PATCH,
 * which is what the API expects.
 */
export function InterventionTechnicians({ intervention, editable }: { intervention: InterventionDto; editable: boolean }) {
  const t = useTranslations("interventions");
  const { run, pending } = useApiAction();
  const [adding, setAdding] = useState(false);
  const ids = intervention.technicians.map((x) => x.employeeId);

  const save = (next: string[]) => run("PATCH", `/fleet/interventions/${intervention.id}`, { technicianIds: next }, { success: t("updated") });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {intervention.technicians.map((x) => (
        <span key={x.employeeId} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
          {x.name}
          {editable && (
            <button
              type="button"
              aria-label={`${t("removePart")} ${x.name}`}
              disabled={pending}
              onClick={() => void save(ids.filter((id) => id !== x.employeeId))}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" strokeWidth={1.5} aria-hidden />
            </button>
          )}
        </span>
      ))}
      {!intervention.technicians.length && <span className="text-sm text-muted-foreground">—</span>}
      {editable &&
        (adding ? (
          <span className="min-w-56">
            <EntityPicker
              name="technician"
              picker="employee"
              value=""
              onChange={(id) => {
                if (id && !ids.includes(id)) void save([...ids, id]);
                setAdding(false);
              }}
            />
          </span>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setAdding(true)} className="h-7 px-2 text-xs">
            <Plus className="size-3.5" strokeWidth={1.5} aria-hidden />
            {t("addTechnician")}
          </Button>
        ))}
    </div>
  );
}

/** Recorded parts: they leave the warehouse when the intervention is closed. */
export function InterventionParts({ intervention, editable, showCost }: { intervention: InterventionDto; editable: boolean; showCost: boolean }) {
  const t = useTranslations("interventions");
  const { run, pending } = useApiAction();
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");

  async function add() {
    if (!productId) return;
    const res = await run("POST", `/fleet/interventions/${intervention.id}/parts`, { productId, quantity }, { success: t("partAdded") });
    if (res.ok) {
      setProductId("");
      setQuantity("1");
    }
  }

  return (
    <div className="grid gap-2">
      {intervention.parts.length ? (
        <ul className="grid gap-1 text-sm">
          {intervention.parts.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{p.sku}</span>
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="tabular-nums">
                {p.quantity} {p.unit}
              </span>
              {showCost && p.unitCost && <span className="tabular-nums text-muted-foreground">{p.unitCost} €</span>}
              {editable && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => void run("DELETE", `/fleet/interventions/${intervention.id}/parts/${p.id}`, undefined, { success: t("partRemoved") })}
                  className="h-7 px-2 text-xs"
                >
                  {t("removePart")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noParts")}</p>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <span className="min-w-64 flex-1">
            <EntityPicker name="productId" picker="product" value={productId} onChange={setProductId} />
          </span>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t("quantity")}
            <input
              value={quantity}
              inputMode="decimal"
              onChange={(e) => setQuantity(e.target.value)}
              className="h-9 w-24 rounded-md border bg-transparent px-2 text-sm tabular-nums text-foreground"
            />
          </label>
          <Button type="button" variant="outline" disabled={pending || !productId} onClick={() => void add()}>
            {t("addPart")}
          </Button>
        </div>
      )}
    </div>
  );
}
