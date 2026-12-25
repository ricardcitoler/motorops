import Link from "next/link";
import { useTranslations } from "next-intl";
import type { DeliveryStatus, MessageDeliveryDto, NotificationType } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { DataTable } from "@/components/data-table";
import { DotBadge, type Tone } from "@/components/dot-badge";
import { formatDateTime } from "@/lib/format";

/** Orange for what is waiting (scheduled, queued, failed and to be retried), green for what was sent, grey for what does not apply. */
export const DELIVERY_TONES: Record<DeliveryStatus, Tone> = {
  SCHEDULED: "wait",
  PENDING: "wait",
  SENDING: "busy",
  SENT: "done",
  DELIVERED: "done",
  READ: "done",
  FAILED: "error",
  CANCELLED: "off",
  SKIPPED: "off",
};

export function DeliveryStatusBadge({ d }: { d: Pick<MessageDeliveryDto, "status" | "skipReason"> }) {
  const t = useTranslations("enums");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <DotBadge tone={DELIVERY_TONES[d.status]}>{t(`deliveryStatus.${d.status}`)}</DotBadge>
      {d.skipReason && <span className="text-xs text-muted-foreground">{t(`skipReason.${d.skipReason}`)}</span>}
    </span>
  );
}

/** Notification history (the whole workshop's or a customer's), with a retry for the failed or unsent ones. */
export function DeliveriesTable({
  items,
  timeZone,
  canRetry,
  showCustomer = true,
  empty,
}: {
  items: MessageDeliveryDto[];
  timeZone: string;
  canRetry: boolean;
  showCustomer?: boolean;
  empty: string;
}) {
  const t = useTranslations("notifications");
  const enums = useTranslations("enums");
  return (
    <DataTable
      rows={items}
      rowKey={(d) => d.id}
      empty={empty}
      label={t("history")}
      columns={[
        {
          header: t("date"),
          className: "tabular-nums",
          cell: (d) => (
            <>
              {formatDateTime(d.sentAt ?? d.createdAt, timeZone)}
              {d.status === "SCHEDULED" && <p className="text-xs text-muted-foreground">{t("scheduledFor", { date: formatDateTime(d.scheduledFor, timeZone) })}</p>}
            </>
          ),
        },
        {
          header: t("type"),
          cell: (d) => (enums.has(`notificationType.${d.type}` as never) ? enums(`notificationType.${d.type as NotificationType}`) : d.type),
        },
        {
          header: t("customer"),
          show: showCustomer,
          cell: (d) =>
            d.customerId && (
              <Link href={`/clientes/${d.customerId}`} className="underline-offset-4 hover:underline">
                {d.customerName}
              </Link>
            ),
        },
        {
          header: t("status"),
          className: "whitespace-normal",
          cell: (d) => (
            <>
              <DeliveryStatusBadge d={d} />
              {d.lastError && <p className="text-xs text-destructive">{d.lastError}</p>}
              {d.attempts > 1 && <p className="text-xs text-muted-foreground">{t("attempts", { n: d.attempts })}</p>}
            </>
          ),
        },
        {
          header: t("channel"),
          cell: (d) => (
            <>
              {enums(`channel.${d.channel}`)}
              {d.fallbackFrom && (
                <p className="text-xs text-muted-foreground">
                  {t("viaFallback", { channel: enums(`channel.${d.fallbackFrom}`), reason: d.fallbackReason ? enums(`skipReason.${d.fallbackReason}`) : "" })}
                </p>
              )}
            </>
          ),
        },
        {
          header: t("to"),
          className: "max-w-sm whitespace-normal",
          cell: (d) =>
            (d.to || d.subject) && (
              <>
                {d.to}
                {d.subject && <p className="text-xs text-muted-foreground">{d.subject}</p>}
              </>
            ),
        },
        {
          header: "",
          kind: "actions",
          show: canRetry,
          cell: (d) =>
            (d.status === "FAILED" || d.status === "SKIPPED") && (
              <ActionButton method="POST" path={`/message-deliveries/${d.id}/retry`} label={t("retry")} icon="retry" successText={t("retried")} />
            ),
        },
      ]}
    />
  );
}
