import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, PAYMENT_METHODS, type InvoiceDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { DocumentLines, PaymentBadge } from "@/components/billing";
import { CreateForm } from "@/components/create-form";
import { Forbidden } from "@/components/list-page";
import { DotBadge } from "@/components/dot-badge";
import { DeliveryStatusBadge } from "@/components/deliveries";
import { buttonVariants } from "@/components/ui/button";
import { SectionTitle } from "@/components/section";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { eur, formatDate, formatDateTime, formatDay } from "@/lib/format";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("invoice");

export default async function InvoicePage({ params }: PageProps<"/facturas/[id]">) {
  const t = await getTranslations("invoices");
  return (
    <section className="grid gap-8">
      <BackLink href="/facturas">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Invoice params={params} />
      </Suspense>
    </section>
  );
}

async function Invoice({ params }: Pick<PageProps<"/facturas/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("invoices");
  if (!can(me, "billing.view")) return <Forbidden what="invoices" />;
  const enums = await getTranslations("enums");
  let inv: InvoiceDto;
  try {
    inv = await apiGet<InvoiceDto>(`/invoices/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "invoices.manage");
  const draft = inv.status === "DRAFT";
  // Without a work order, issuing the invoice is what moves the stock; with one, the order already did.
  const stock = inv.workOrderId ? undefined : inv.rectifiesId ? "return" : "sale";
  const moves = stock && inv.lines.some((l) => l.fromStock && (stock === "sale" || l.returnsToStock));
  const issueWarning = moves ? `${t(stock === "sale" ? "issueTakesStock" : "issueReturnsStock")} ${t("issueWarning")}` : t("issueWarning");

  return (
    <>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>
            {inv.rectifiesId ? t("correctiveCap") : t("invoiceCap")} <span className="font-mono">{inv.code}</span>
          </PageTitle>
          <PaymentBadge status={inv.paymentStatus} />
        </div>
        <p className="text-muted-foreground">
          {inv.customerName}
          {inv.workOrderId && (
            <>
              {" · "}
              <Link href={`/ordenes/${inv.workOrderId}`} className="font-mono underline-offset-4 hover:underline">
                {inv.workOrderCode}
              </Link>
            </>
          )}
          {inv.intervention && (
            <>
              {" · "}
              <Link href={`/flota/intervenciones/${inv.intervention.id}`} className="font-mono underline-offset-4 hover:underline">
                {inv.intervention.code}
              </Link>
            </>
          )}
          {inv.installment && (
            <>
              {" · "}
              <Link href={`/flota/contratos/${inv.installment.contractId}`} className="font-mono underline-offset-4 hover:underline">
                {inv.installment.contractCode}
              </Link>
              {` · ${t("installment", { start: formatDay(inv.installment.start), end: formatDay(inv.installment.end) })}`}
            </>
          )}
          {inv.issuedAt && ` · ${t("issuedOn", { date: formatDate(inv.issuedAt, timeZone) })}`}
          {inv.dueDate && ` · ${t("dueOn", { date: formatDate(inv.dueDate, timeZone) })}`}
        </p>
        {inv.rectifiesId && (
          <p className="text-sm">
            {t.rich("rectifies", {
              code: inv.rectifiesCode ?? "",
              reason: inv.rectificationReason ?? "",
              link: (chunks) => (
                <Link href={`/facturas/${inv.rectifiesId}`} className="font-mono underline-offset-4 hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
        {inv.rectifiedById && (
          <p className="text-sm">
            {t.rich("rectifiedBy", {
              link: (chunks) => (
                <Link href={`/facturas/${inv.rectifiedById}`} className="underline-offset-4 hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {!draft && (
          <a href={`/api/v1/invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            {t("viewPdf")}
          </a>
        )}
        {!draft && (
          <a href={`/api/v1/invoices/${inv.id}/facturae`} download className={buttonVariants({ variant: "outline" })}>
            {t("facturae")}
          </a>
        )}
        {manage && draft && (
          <>
            {inv.customerEmail && (
              <ActionButton
                method="POST"
                path={`/invoices/${inv.id}/issue`}
                body={{ sendEmail: true }}
                label={t("issueAndSend", { email: inv.customerEmail })}
                icon="send"
                variant="default"
                confirmText={issueWarning}
              />
            )}
            <ActionButton
              method="POST"
              path={`/invoices/${inv.id}/issue`}
              body={{ sendEmail: false }}
              label={inv.customerEmail ? t("issueOnly") : t("issueNoEmail")}
              variant={inv.customerEmail ? "outline" : "default"}
              confirmText={issueWarning}
            />
            <ActionButton
              method="DELETE"
              path={`/invoices/${inv.id}`}
              label={t("deleteDraft")}
              danger
              confirmText={t("deleteDraftConfirm")}
              redirectTo={inv.workOrderId ? `/ordenes/${inv.workOrderId}` : "/facturas"}
            />
          </>
        )}
        {manage && !draft && !inv.rectifiesId && !inv.rectifiedById && (
          <CreateForm
            endpoint={`/invoices/${inv.id}/rectify`} schema="rectifyInvoice"
            title={t("correctiveInvoice")}
            openLabel={t("rectify")}
            openVariant="outline"
            successText={t("correctiveCreated")}
            redirectTo="/facturas/{id}"
            fields={[
              { name: "reason", label: t("rectifyReason"), required: true, wide: true },
              ...(stock === "sale" && inv.lines.some((l) => l.fromStock)
                ? [
                    {
                      name: "returnsToStock",
                      label: t("returnsToStock"),
                      hint: t("returnsToStockHint"),
                      type: "select" as const,
                      options: [
                        { value: "false", label: t("returnsNo") },
                        { value: "true", label: t("returnsYes") },
                      ],
                    },
                  ]
                : []),
            ]}
          />
        )}
      </div>

      <div className="grid gap-3">
        <SectionTitle>{t("concepts")}</SectionTitle>
        <DocumentLines lines={inv.lines} totals={inv} editPath={manage && draft ? `/invoices/${inv.id}` : undefined} stock={stock} canPickParts={can(me, "inventory.view")} />
      </div>

      {!draft && (
        <div className="grid gap-3">
          <SectionTitle>{t("payments")}</SectionTitle>
          <p className="text-sm">
            {t.rich("paidOf", {
              paid: eur.format(Number(inv.paid)),
              total: eur.format(Number(inv.total)),
              balance: eur.format(Number(inv.balance)),
              strong: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>
          {inv.payments.length > 0 && (
            <ul className="grid gap-1 text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className="tabular-nums">
                  {formatDateTime(p.paidAt, timeZone)} · {eur.format(Number(p.amount))} · {enums(`paymentMethod.${p.method}`)}
                  <span className="text-muted-foreground">
                    {" "}
                    · {p.createdByName}
                    {p.note ? ` · ${p.note}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {can(me, "payments.manage") && Number(inv.balance) > 0 && (
            <CreateForm
              endpoint={`/invoices/${inv.id}/payments`} schema="createPayment"
              idempotent
              title={t("recordPayment")}
              openLabel={t("recordPayment")}
              successText={t("paymentRecorded")}
              fields={[
                { name: "amount", label: t("paymentAmount"), required: true, inputMode: "decimal", defaultValue: inv.balance },
                { name: "method", label: t("paymentMethod"), type: "select", options: PAYMENT_METHODS.map((m) => ({ value: m, label: enums(`paymentMethod.${m}`) })) },
                { name: "note", label: t("note"), wide: true },
              ]}
            />
          )}
        </div>
      )}

      {inv.verifactu && (
        <div className="grid gap-3">
          <SectionTitle>{t("verifactu")}</SectionTitle>
          <dl className="grid max-w-3xl gap-x-4 gap-y-1.5 sm:grid-cols-[10rem_minmax(0,1fr)] text-sm">
            <dt className="text-muted-foreground">{t("record")}</dt>
            <dd className="tabular-nums">
              {t("recordDetail", { sequence: inv.verifactu.sequence, type: inv.verifactu.invoiceType, at: inv.verifactu.generatedAt })}
            </dd>
            <dt className="text-muted-foreground">{t("hash")}</dt>
            <dd className="font-mono text-xs break-all">{inv.verifactu.hash}</dd>
            <dt className="text-muted-foreground">{t("previousHash")}</dt>
            <dd className={inv.verifactu.previousHash ? "font-mono text-xs break-all" : "text-muted-foreground"}>{inv.verifactu.previousHash ?? t("firstRecord")}</dd>
            <dt className="text-muted-foreground">{t("aeat")}</dt>
            <dd>
              <DotBadge tone="off">{inv.verifactu.submitted ? t("submitted") : t("notSubmitted")}</DotBadge>
            </dd>
          </dl>
          <p className="text-xs text-muted-foreground">
            {t("verifactuHint")}
          </p>
        </div>
      )}

      {inv.emails.length > 0 && (
        <div className="grid gap-3">
          <SectionTitle>{t("emails")}</SectionTitle>
          <ul className="grid gap-2 text-sm">
            {inv.emails.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3">
                <DeliveryStatusBadge d={e} />
                <span>
                  {e.to ?? "—"} · {e.sentAt ? t("sentOn", { date: formatDateTime(e.sentAt, timeZone) }) : t("attempts", { n: e.attempts })}
                  {e.lastError && <span className="text-destructive"> · {e.lastError}</span>}
                </span>
                {can(me, "notifications.retry") && (e.status === "FAILED" || e.status === "SKIPPED") && (
                  <ActionButton method="POST" path={`/message-deliveries/${e.id}/retry`} label={t("retry")} icon="retry" />
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t("mailpit")}</p>
        </div>
      )}
    </>
  );
}
