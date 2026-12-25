import { Check, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import type { WorkOrderStatus } from "@motorops/shared";
import { cn } from "@/lib/utils";

const STEPS = ["diagnosis", "approval", "work", "check", "ready", "delivered"] as const;
const STEP_OF: Record<Exclude<WorkOrderStatus, "CANCELLED">, number> = {
  DRAFT: 0,
  DIAGNOSIS: 0,
  PENDING_APPROVAL: 1,
  APPROVED: 1,
  IN_PROGRESS: 2,
  ON_HOLD: 2,
  QUALITY_CHECK: 3,
  COMPLETED: 4,
  DELIVERED: 5,
};

/** The order's path: what is done, where it is and what is left. A cancelled one does not show it. */
export function Steps({ status }: { status: WorkOrderStatus }) {
  const t = useTranslations("workOrder.steps");
  if (status === "CANCELLED") return null;
  const at = STEP_OF[status];
  const waiting = status === "PENDING_APPROVAL" || status === "ON_HOLD";
  return (
    // Six in a row only if they really fit: on a tablet, the side menu takes part of the width.
    <div className="@container rounded-xl bg-card p-4 ring-1 ring-border">
    <ol aria-label={t("label")} className="grid grid-cols-3 gap-x-1.5 gap-y-3 @min-[41rem]:grid-cols-6">
      {STEPS.map((step, i) => {
        const current = i === at && status !== "DELIVERED";
        const done = i < at || status === "DELIVERED";
        return (
          <li key={step} aria-current={current ? "step" : undefined} className="grid content-start gap-2">
            <span aria-hidden className={cn("h-1.5 rounded-full", done ? "bg-positive" : current ? (waiting ? "bg-signal" : "bg-primary") : "bg-foreground/12")} />
            <span className={cn("flex items-center gap-1.5 text-sm", current ? "font-semibold" : done ? "text-foreground" : "text-muted-foreground")}>
              {done ? (
                <Check className="size-4 shrink-0 text-positive" strokeWidth={2.5} aria-hidden />
              ) : current && waiting ? (
                <Hourglass className="size-4 shrink-0 text-signal" strokeWidth={2} aria-hidden />
              ) : null}
              {t(step)}
              {done && <span className="sr-only">{t("done")}</span>}
            </span>
          </li>
        );
      })}
    </ol>
    </div>
  );
}
