import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { can, CLOSED_WORK_ORDER_STATUSES, type InspectionDto, type WorkOrderDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { BackLink } from "@/components/back-link";
import { EmptyState } from "@/components/empty-state";
import { InspectionCounts, InspectionReport } from "@/components/inspection";
import { InspectionSheet } from "@/components/inspection-sheet";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { Plate } from "@/components/plate";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("inspection");

export default async function InspectionPage({ params }: PageProps<"/ordenes/[id]/inspeccion">) {
  const t = await getTranslations("inspection");
  return (
    <section className="grid max-w-4xl gap-6">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Inspection params={params} />
      </Suspense>
    </section>
  );
}

async function Inspection({ params }: Pick<PageProps<"/ordenes/[id]/inspeccion">, "params">) {
  const { id } = await params;
  const me = await getMe();
  if (!can(me, "workOrders.view")) return <Forbidden what="workOrders" />;
  const [t, locale] = await Promise.all([getTranslations("inspection"), getLocale()]);
  let wo: WorkOrderDto;
  let inspection: InspectionDto;
  try {
    const path = `/work-orders/${encodeURIComponent(id)}`;
    [wo, inspection] = await Promise.all([apiGet<WorkOrderDto>(path), apiGet<InspectionDto>(`${path}/inspection`)]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const { items, finishedAt } = inspection;
  const canFill = can(me, "workOrders.work") && !CLOSED_WORK_ORDER_STATUSES.includes(wo.status);
  const path = `/work-orders/${wo.id}/inspection`;

  return (
    <>
      <BackLink href={`/ordenes/${wo.id}`}>{wo.code}</BackLink>
      <div className="grid gap-3">
        <PageTitle>{t("title")}</PageTitle>
        <p className="flex flex-wrap items-center gap-2">
          <Plate plate={wo.plate} serial={wo.serial} /> {wo.vehicleLabel} <span className="text-muted-foreground">{wo.customerName}</span>
        </p>
      </div>

      {finishedAt ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid gap-2">
              <InspectionCounts items={items} />
              <p className="text-sm text-muted-foreground">{t("finishedBy", { name: inspection.finishedByName ?? "", date: formatDateTime(finishedAt, me.organization.timezone) })}</p>
            </div>
            {canFill && !inspection.locked && <ActionButton method="POST" path={`${path}/reopen`} label={t("reopen")} icon="restore" confirmText={t("reopenConfirm")} successText={t("reopened")} />}
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">{t(inspection.locked ? "lockedNote" : "customerSees")}</p>
          <InspectionReport items={items.filter((i) => i.result)} photoPath="/api/v1/attachments" locale={locale} />
        </>
      ) : !canFill ? (
        <EmptyState>{t(items.length ? "notFinished" : "none")}</EmptyState>
      ) : items.length ? (
        <>
          <p className="max-w-3xl text-muted-foreground">{t("intro")}</p>
          <InspectionSheet workOrderId={wo.id} initial={items} canPhoto={can(me, "attachments.manage")} />
        </>
      ) : (
        <div className="grid justify-items-start gap-4">
          <p className="max-w-3xl text-muted-foreground">{t("intro")}</p>
          <ActionButton method="POST" path={path} label={t("start")} icon="plus" variant="default" successText={t("started")} />
        </div>
      )}
    </>
  );
}
