import Link from "next/link";
import { useTranslations } from "next-intl";
import { Timer } from "lucide-react";
import {
  CLOSED_WORK_ORDER_STATUSES,
  type Priority,
  type WorkOrderSummaryDto,
} from "@motorops/shared";
import { formatDate, formatDateTime } from "@/lib/format";
import { Plate } from "@/components/plate";
import { WorkOrderEdit } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";

export function PriorityLabel({ priority }: { priority: Priority }) {
  const t = useTranslations("enums.priority");
  return <span className={priority === "LOW" || priority === "NORMAL" ? "text-muted-foreground" : "font-medium"}>{t(priority)}</span>;
}

/** Promised date; in red and with the word if it has passed without being ready. */
export function Promised({ item: w, timeZone }: { item: WorkOrderSummaryDto; timeZone: string }) {
  const t = useTranslations("workOrdersTable");
  if (!w.promisedAt) return "—";
  return (
    <span className={w.late ? "font-medium text-destructive" : undefined}>
      {formatDateTime(w.promisedAt, timeZone)}
      {w.late && <span className="block text-xs">{t("late")}</span>}
    </span>
  );
}

/** Who is in charge and, with the clock running, who is on it now. */
export function Team({ item: w }: { item: WorkOrderSummaryDto }) {
  const t = useTranslations("workOrdersTable");
  // Someone can log time without being assigned.
  const names = [...new Set([...w.team, ...w.workingNow])];
  return names.map((name) => (
    <span key={name} className="block">
      {name}
      {w.workingNow.includes(name) && (
        <span className="ml-1.5 inline-flex items-center gap-1 text-xs font-medium text-info">
          <Timer className="size-3.5" aria-hidden />
          {t("workingNow")}
        </span>
      )}
    </span>
  ));
}

/** `sortable` only in the work order list: inside a record page there are no sorting parameters in the URL. */
export function WorkOrdersTable({
  items,
  timeZone,
  showVehicle = true,
  showCustomer = true,
  sortable = false,
  manage = false,
}: {
  items: WorkOrderSummaryDto[];
  timeZone: string;
  showVehicle?: boolean;
  showCustomer?: boolean;
  sortable?: boolean;
  /** Menu with Edit on each open work order. */
  manage?: boolean;
}) {
  const sort = (field: string) => (sortable ? field : undefined);
  const t = useTranslations("workOrdersTable");
  const hold = useTranslations("enums.holdReason");
  return (
    <DataTable
      rows={items}
      rowKey={(w) => w.id}
      columns={[
        {
          header: t("code"),
          sort: sort("code"),
          cell: (w) => (
            <span className="grid justify-items-start gap-0.5">
              <Link href={`/ordenes/${w.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                {w.code}
              </Link>
              {/* Numbers follow the opening order: sorting by work order is sorting by this date. */}
              <time dateTime={w.openedAt} title={`${t("openedAt")}: ${formatDateTime(w.openedAt, timeZone)}`} className="text-xs text-muted-foreground tabular-nums">
                {formatDate(w.openedAt, timeZone)}
              </time>
            </span>
          ),
        },
        { header: t("status"), sort: sort("status"), cell: (w) => (
            <>
              <StatusBadge status={w.status} />
              {w.holdReason && <span className="mt-1 block text-xs text-signal">{hold(w.holdReason)}</span>}
            </>
          ),
        },
        { header: t("promisedAt"), sort: sort("promised"), className: "min-w-24 whitespace-normal tabular-nums", cell: (w) => <Promised item={w} timeZone={timeZone} /> },
        { header: t("team"), className: "min-w-28 whitespace-normal", cell: (w) => (w.team.length || w.workingNow.length ? <Team item={w} /> : null) },
        {
          header: t("vehicle"),
          sort: sort("plate"),
          show: showVehicle,
          cell: (w) => (
            <span className="grid justify-items-start gap-1">
              <Plate plate={w.plate} serial={w.serial} />
              <span className="text-muted-foreground">{w.vehicleLabel}</span>
            </span>
          ),
        },
        { header: t("customer"), show: showCustomer, sort: sort("customer"), className: "min-w-32 whitespace-normal", cell: (w) => w.customerName },
        { header: t("complaint"), className: "max-w-64 min-w-28 whitespace-normal", cell: (w) => (
            <>
              {w.complaint}
              {(w.priority === "HIGH" || w.priority === "URGENT") && <span className="block text-xs">{t("priority")}: <PriorityLabel priority={w.priority} /></span>}
            </>
          ) },
        {
          header: "",
          kind: "actions",
          show: manage,
          cell: (w) =>
            CLOSED_WORK_ORDER_STATUSES.includes(w.status) ? (
              " "
            ) : (
              <RowMenu label={w.code}>
                <WorkOrderEdit item={w} timeZone={timeZone} />
              </RowMenu>
            ),
        },
      ]}
    />
  );
}
