import Link from "next/link";
import { useTranslations } from "next-intl";
import { WORK_ORDER_STATUSES, type Page, type WorkOrderSummaryDto } from "@motorops/shared";
import { Plate } from "@/components/plate";
import { StatusBadge } from "@/components/status-badge";
import { PriorityLabel, Promised, Team } from "@/components/work-orders";

/**
 * Open orders by status, most urgent on top; a status without orders takes no column. They are not dragged: each status change has its rules
 * (reason, finished tasks, approval) and is made on the order's page.
 */
export function Board({ data, timeZone }: { data: Page<WorkOrderSummaryDto>; timeZone: string }) {
  const t = useTranslations("workOrders");
  const hold = useTranslations("enums.holdReason");
  return (
    <div className="grid gap-3">
      {data.total > data.items.length && <p className="text-sm text-muted-foreground">{t("boardLimit", { shown: data.items.length, total: data.total })}</p>}
      <div className="grid auto-cols-[minmax(15.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto p-px pb-3" role="group" aria-label={t("board")} tabIndex={0}>
        {WORK_ORDER_STATUSES.map((status) => {
          const items = data.items.filter((w) => w.status === status);
          if (!items.length) return null;
          return (
            <section key={status} className="grid content-start gap-2 rounded-xl p-2 ring-1 ring-border">
              <h2 className="flex items-center justify-between gap-2 px-1 py-1">
                <StatusBadge status={status} />
                <span className="font-mono text-sm text-muted-foreground">{items.length}</span>
              </h2>
              {items.map((w) => (
                <Link
                  key={w.id}
                  href={`/ordenes/${w.id}`}
                  className="grid gap-1.5 rounded-lg bg-card p-3 text-sm ring-1 ring-border transition-shadow hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center justify-between gap-2">
                    <Plate plate={w.plate} serial={w.serial} />
                    <span className="font-mono text-xs text-muted-foreground">{w.code}</span>
                  </span>
                  <span className="font-medium">{w.vehicleLabel}</span>
                  <span className="text-muted-foreground">{w.customerName}</span>
                  <span className="line-clamp-2">{w.complaint}</span>
                  {w.holdReason && <span className="text-signal">{hold(w.holdReason)}</span>}
                  {w.promisedAt && (
                    <span className="tabular-nums">
                      <span className="text-xs text-muted-foreground">{t("promisedShort")}</span> <Promised item={w} timeZone={timeZone} />
                    </span>
                  )}
                  {w.team.length || w.workingNow.length ? <span><Team item={w} /></span> : <span className="text-muted-foreground">{t("unassigned")}</span>}
                  {(w.priority === "HIGH" || w.priority === "URGENT") && <span><span className="text-xs text-muted-foreground">{t("priority")}:</span> <PriorityLabel priority={w.priority} /></span>}
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
