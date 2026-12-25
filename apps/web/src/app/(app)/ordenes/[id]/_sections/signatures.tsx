import { useTranslations } from "next-intl";
import Link from "next/link";
import { CLOSED_WORK_ORDER_STATUSES, SIGNATURE_KINDS, type WorkOrderDto } from "@motorops/shared";
import { buttonVariants } from "@/components/ui/button";
import { PenLine } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { SectionHead } from "@/components/section";

/** Receipt when leaving the car and certificate when collecting it, signed by the customer on the tablet. */
export function Signatures({ wo, canSign, timeZone }: { wo: WorkOrderDto; canSign: boolean; timeZone: string }) {
  const closed = CLOSED_WORK_ORDER_STATUSES.includes(wo.status);
  const open = { RECEPTION: !closed, DELIVERY: wo.status === "COMPLETED" || wo.status === "DELIVERED" };
  const tr = useTranslations("workOrder");
  const doc = useTranslations("enums.signatureDocument");
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("signatures")} />
      <ul className="grid gap-2 text-sm">
        {SIGNATURE_KINDS.map((kind) => {
          const s = wo.signatures.find((x) => x.kind === kind);
          return (
            <li key={kind} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border">
              <span className="grid">
                <span className="font-medium">{doc(kind)}</span>
                <span className="text-muted-foreground">
                  {s ? `${s.signerName} · ${formatDateTime(s.signedAt, timeZone)}` : open[kind] ? tr("pending") : tr("notYet")}
                </span>
              </span>
              {s ? (
                <a href={`/api/v1/work-orders/${wo.id}/signatures/${kind}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
                  {tr("viewPdf")}
                </a>
              ) : (
                canSign &&
                open[kind] && (
                  <Link href={`/ordenes/${wo.id}/firmar/${kind === "RECEPTION" ? "recepcion" : "entrega"}`} className={buttonVariants({ variant: "default" })}>
                    <PenLine strokeWidth={1.5} aria-hidden />
                    {tr("sign")}
                  </Link>
                )
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
