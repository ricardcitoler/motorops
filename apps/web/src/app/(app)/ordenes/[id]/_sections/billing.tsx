import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type MeResponse, type WorkOrderBillingDto, type WorkOrderDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { NoChargeForm } from "@/components/no-charge-form";
import { PaymentBadge, QuoteStatusBadge } from "@/components/billing";
import { apiGet } from "@/lib/api.server";
import { eur, formatDate } from "@/lib/format";
import { SectionHead } from "@/components/section";

export async function Billing({ wo, me }: { wo: WorkOrderDto; me: MeResponse }) {
  const [{ quotes, invoices, noChargeReason }, tr] = await Promise.all([apiGet<WorkOrderBillingDto>(`/work-orders/${wo.id}/billing`), getTranslations("workOrder")]);
  const tu = await getTranslations("uninvoiced");
  const timeZone = me.organization.timezone;
  const canQuote = can(me, "quotes.manage") && wo.status !== "CANCELLED" && wo.status !== "DELIVERED";
  const canInvoice =
    can(me, "invoices.manage") && (wo.status === "COMPLETED" || wo.status === "DELIVERED") && !invoices.some((i) => !i.rectifiesId);
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("quotesAndInvoices")} />
      {quotes.length === 0 && invoices.length === 0 && <p className="text-muted-foreground">{tr("noQuotesOrInvoices")}</p>}
      {quotes.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border">
              <Link href={`/presupuestos/${q.id}`} className="font-medium underline-offset-4 hover:underline">
                {tr("quote", { version: q.version })}
              </Link>
              <span className="flex items-center gap-3">
                <span className="tabular-nums">{eur.format(Number(q.total))}</span>
                <QuoteStatusBadge status={q.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {invoices.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {invoices.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border">
              <Link href={`/facturas/${i.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                {i.rectifiesId ? tr("corrective") : tr("invoice")}{" "}
                {i.code}
              </Link>
              <span className="flex items-center gap-3">
                <span className="tabular-nums">{eur.format(Number(i.total))}</span>
                {i.issuedAt && <span className="text-muted-foreground">{formatDate(i.issuedAt, timeZone)}</span>}
                <PaymentBadge status={i.paymentStatus} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {noChargeReason && <p>{tu("noChargeBecause", { reason: noChargeReason })}</p>}
      <div className="flex flex-wrap gap-3">
        {canQuote && (
          <ActionButton
            method="POST"
            path={`/work-orders/${wo.id}/quotes`}
            label={quotes.length ? tr("newQuoteVersion") : tr("prepareQuote")}
            icon="file"
            variant="default"
            redirectTo="/presupuestos/{id}"
          />
        )}
        {canQuote && wo.status !== "QUALITY_CHECK" && wo.status !== "COMPLETED" && (
          <CreateForm
            endpoint={`/work-orders/${wo.id}/job-templates`}
            schema="applyJobTemplate"
            title={tr("addJob")}
            openLabel={tr("addJob")}
            openVariant="outline"
            successText={tr("jobAdded")}
            redirectTo="/presupuestos/{id}"
            fields={[{ name: "jobTemplateId", label: tr("job"), type: "picker", picker: "jobTemplate", required: true, hint: tr("jobHint") }]}
          />
        )}
        {canInvoice && (
          <ActionButton method="POST" path={`/work-orders/${wo.id}/invoices`} label={tr("prepareInvoice")} icon="file" variant={noChargeReason ? "outline" : "default"} redirectTo="/facturas/{id}" />
        )}
        {canInvoice && !noChargeReason && <NoChargeForm id={wo.id} />}
        {canInvoice && noChargeReason && <ActionButton method="DELETE" path={`/work-orders/${wo.id}/no-charge`} label={tu("charge")} icon="restore" />}
      </div>
    </div>
  );
}
