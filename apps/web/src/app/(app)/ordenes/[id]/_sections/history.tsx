import { useTranslations } from "next-intl";
import { type WorkOrderDto } from "@motorops/shared";
import { formatDateTime } from "@/lib/format";
import { SectionHead } from "@/components/section";

export function History({ wo, timeZone }: { wo: WorkOrderDto; timeZone: string }) {
  const tr = useTranslations("workOrder");
  const enums = useTranslations("enums");
  const tq = useTranslations("quotes");
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("history")} />
      <ol className="grid gap-2 text-sm">
        {[...wo.transitions].reverse().map((t) => (
          <li key={t.id} className="grid gap-0.5 border-l-2 pl-3">
            <span>
              {t.fromStatus ? `${enums(`workOrderStatus.${t.fromStatus}`)} → ` : `${tr("createdIn")} `}
              <span className="font-medium">{enums(`workOrderStatus.${t.toStatus}`)}</span>
            </span>
            <span className="text-muted-foreground">
              {formatDateTime(t.at, timeZone)} · {t.actorName ?? tq("byCustomerLink")}
              {t.holdReason ? ` · ${enums(`holdReason.${t.holdReason}`)}` : ""}
              {t.reason ? ` · ${t.reason}` : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
