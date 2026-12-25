import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { WorkOrderEdit } from "@/components/entity-actions";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, CLOSED_WORK_ORDER_STATUSES, formatDuration, WORK_ORDER_TRANSITIONS, type WorkOrderDto } from "@motorops/shared";
import { DiagnosisEditor, TransitionBar } from "@/components/actions";
import { Forbidden } from "@/components/list-page";
import { StatusBadge } from "@/components/status-badge";
import { PriorityLabel, Promised } from "@/components/work-orders";
import { Steps } from "./_sections/steps";
import { numberFormat } from "@/lib/current-locale";
import { apiGet, ApiError, getMe } from "@/lib/api.server";
import { formatDateTime, formatMinutes } from "@/lib/format";
import { Plate } from "@/components/plate";
import { pageTitle } from "@/i18n/metadata";
import { Fact, Facts } from "@/components/section";
import { Attachments } from "@/components/attachments";
import { Tasks } from "./_sections/tasks";
import { Assignments } from "./_sections/assignments";
import { Parts } from "./_sections/parts";
import { Billing } from "./_sections/billing";
import { Inspection } from "./_sections/inspection";
import { Signatures } from "./_sections/signatures";
import { History } from "./_sections/history";

export const generateMetadata = pageTitle("workOrder");

// ponytail: es-ES groups thousands the same as ca-ES.
const km = numberFormat();

export default async function WorkOrderPage({ params }: PageProps<"/ordenes/[id]">) {
  const tr = await getTranslations("workOrder");
  return (
    <section className="grid gap-8">
      <BackLink href="/ordenes">{tr("back")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{tr("loading")}</p>}>
        <WorkOrder params={params} />
      </Suspense>
    </section>
  );
}

async function WorkOrder({ params }: Pick<PageProps<"/ordenes/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  if (!can(me, "workOrders.view")) return <Forbidden what="workOrders" />;
  const [tr, enums] = await Promise.all([getTranslations("workOrder"), getTranslations("enums")]);

  let wo: WorkOrderDto;
  try {
    wo = await apiGet<WorkOrderDto>(`/work-orders/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "workOrders.manage");
  const closed = CLOSED_WORK_ORDER_STATUSES.includes(wo.status);
  const tasksLocked = closed || wo.status === "QUALITY_CHECK";
  const done = wo.tasks.filter((t) => t.status === "DONE").length;
  const estimated = wo.tasks.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0);
  const transitions = WORK_ORDER_TRANSITIONS.filter((t) => t.from.includes(wo.status) && can(me, t.permission)).map((t) => ({
    to: t.to,
    label: tr(`transitions.${t.from[0]}_${t.to}` as never),
    reason: !!t.reason,
  }));

  return (
    <>
      <header className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle className="font-mono">{wo.code}</PageTitle>
          <StatusBadge status={wo.status} />
          {wo.priority !== "NORMAL" && (
            <span className="text-sm text-muted-foreground">
              {tr("priority")} <PriorityLabel priority={wo.priority} />
            </span>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {can(me, "vehicles.view") ? (
            <Link href={`/vehiculos/${wo.vehicleId}`} className="rounded-[4px] transition-opacity hover:opacity-80">
              <Plate plate={wo.plate} serial={wo.serial} />
            </Link>
          ) : (
            <Plate plate={wo.plate} serial={wo.serial} />
          )}
          <span>{wo.vehicleLabel}</span>
          <span className="text-muted-foreground">·</span>
          {can(me, "customers.view") ? (
            <Link href={`/clientes/${wo.customerId}`} className="underline-offset-4 hover:underline">
              {wo.customerName}
            </Link>
          ) : (
            wo.customerName
          )}
        </p>
        {wo.status === "ON_HOLD" && wo.holdReason && (
          <p className="w-fit rounded-lg bg-signal-soft px-3 py-2 text-sm text-signal">
            {tr("onHold", { reason: enums(`holdReason.${wo.holdReason}`) })}
            {wo.transitions.at(-1)?.reason ? ` · ${wo.transitions.at(-1)?.reason}` : ""}
          </p>
        )}
        <div className="flex flex-wrap items-start gap-2">
          <TransitionBar workOrderId={wo.id} options={transitions} />
          {manage && !closed && <WorkOrderEdit item={wo} timeZone={timeZone} />}
        </div>
        <Steps status={wo.status} />
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-8">
          <div className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-border">
            <div>
              <h2 className="text-sm text-muted-foreground">{tr("complaint")}</h2>
              <p className="mt-1 whitespace-pre-wrap">{wo.complaint}</p>
            </div>
            <div className="grid gap-2 border-t pt-4">
              <h2 className="text-sm text-muted-foreground">{tr("diagnosis")}</h2>
              {manage && !closed ? (
                <DiagnosisEditor workOrderId={wo.id} diagnosis={wo.diagnosis} />
              ) : (
                <p className="whitespace-pre-wrap">{wo.diagnosis ?? <span className="text-muted-foreground">{tr("noDiagnosis")}</span>}</p>
              )}
            </div>
          </div>
          <Tasks wo={wo} me={me} manage={manage} locked={tasksLocked} />
          <Parts wo={wo} me={me} closed={closed} />
          <Attachments owner={{ workOrderId: wo.id }} />
          <History wo={wo} timeZone={timeZone} />
        </div>

        <aside className="grid gap-6">
          <Facts className="grid-cols-2 gap-x-4">
            <Fact label={tr("tasksDone")}>
              {tr("doneOf", { done, total: wo.tasks.length })}
            </Fact>
            <Fact label={tr("worked")}>
              <span className={estimated && wo.workedSeconds > estimated * 60 ? "text-signal" : undefined}>
                {formatDuration(wo.workedSeconds * 1000)}
              </span>
              {estimated > 0 && <span className="block text-xs text-muted-foreground">{tr("ofEstimated", { time: formatMinutes(estimated) })}</span>}
            </Fact>
            <Fact label={tr("promisedAt")}>
              <Promised item={wo} timeZone={timeZone} />
            </Fact>
            <Fact label={tr("openedAt")}>{formatDateTime(wo.openedAt, timeZone)}</Fact>
            <Fact label={tr("closedAt")}>{wo.closedAt ? formatDateTime(wo.closedAt, timeZone) : "—"}</Fact>
            <Fact label={wo.vehicleKind === "MACHINE" ? tr("hoursIn") : tr("odometerIn")}>{wo.odometerIn === null ? "—" : km.format(wo.odometerIn)}</Fact>
            <Fact label={tr("priority")}>
              <PriorityLabel priority={wo.priority} />
            </Fact>
          </Facts>
          <Signatures wo={wo} canSign={can(me, "workOrders.create")} timeZone={timeZone} />
          <Inspection wo={wo} me={me} />
          <Assignments wo={wo} manage={manage && !closed} />
          {can(me, "billing.view") && <Billing wo={wo} me={me} />}
        </aside>
      </div>
    </>
  );
}
