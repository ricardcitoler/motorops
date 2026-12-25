import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, CLOSED_WORK_ORDER_STATUSES, type InspectionDto, type MeResponse, type WorkOrderDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { InspectionCounts } from "@/components/inspection";
import { SectionHead } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api.server";

/** Summary of the inspection sheet, with the way in to fill it on the tablet. */
export async function Inspection({ wo, me }: { wo: WorkOrderDto; me: MeResponse }) {
  const [{ items, finishedAt }, t] = await Promise.all([apiGet<InspectionDto>(`/work-orders/${wo.id}/inspection`), getTranslations("inspection")]);
  const canFill = can(me, "workOrders.work") && !CLOSED_WORK_ORDER_STATUSES.includes(wo.status);
  const href = `/ordenes/${wo.id}/inspeccion`;
  return (
    <div className="grid gap-3">
      <SectionHead title={t("title")} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
        {finishedAt ? <InspectionCounts items={items} /> : <span className="text-muted-foreground">{items.length ? t("progress", { done: items.filter((i) => i.result).length, total: items.length }) : t("none")}</span>}
        {finishedAt || (items.length > 0 && canFill) ? (
          <Link href={href} className={buttonVariants({ variant: finishedAt ? "outline" : "default" })}>
            {t(finishedAt ? "view" : "continue")}
          </Link>
        ) : (
          canFill && <ActionButton method="POST" path={`/work-orders/${wo.id}/inspection`} label={t("start")} redirectTo={href} successText={t("started")} />
        )}
      </div>
    </div>
  );
}
