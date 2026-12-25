import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, type QuoteDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { DocumentLines, QuoteStatusBadge } from "@/components/billing";
import { CopyButton } from "@/components/copy-text";
import { CreateForm } from "@/components/create-form";
import { DeliveryStatusBadge } from "@/components/deliveries";
import { Forbidden } from "@/components/list-page";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { formatDate, formatDateTime } from "@/lib/format";
import { Plate } from "@/components/plate";
import { SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("quote");

export default async function QuotePage({ params }: PageProps<"/presupuestos/[id]">) {
  const t = await getTranslations("quotes");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Quote params={params} />
      </Suspense>
    </section>
  );
}

async function Quote({ params }: Pick<PageProps<"/presupuestos/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("quotes");
  if (!can(me, "billing.view")) return <Forbidden what="quotes" />;
  let quote: QuoteDto;
  try {
    quote = await apiGet<QuoteDto>(`/quotes/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "quotes.manage");
  const enums = await getTranslations("enums");
  const { recipient } = quote;
  const [delivery] = quote.deliveries;
  const sending = !!delivery && ["PENDING", "SENDING"].includes(delivery.status);
  const to = recipient?.channel ? { channel: enums(`channel.${recipient.channel}`), to: recipient.to } : null;

  return (
    <>
      <BackLink href={`/ordenes/${quote.workOrderId}`}>{quote.workOrderCode}</BackLink>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{t("title", { version: quote.version })}</PageTitle>
          <QuoteStatusBadge status={quote.status} />
        </div>
        <p className="text-muted-foreground">
          {quote.customerName} · <Plate plate={quote.plate} serial={quote.serial} /> · {t("createdBy", { name: quote.createdByName, date: formatDateTime(quote.createdAt, timeZone) })}
          {quote.validUntil && ` · ${t("validUntil", { date: formatDate(quote.validUntil, timeZone) })}`}
        </p>
        {quote.sentAt && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {delivery
              ? t(delivery.to ? "deliveredTo" : "delivery", { to: delivery.to ?? "", channel: enums(`channel.${delivery.channel}`), date: formatDateTime(delivery.at, timeZone) })
              : t("sentByHand", { date: formatDateTime(quote.sentAt, timeZone) })}
            {delivery && <DeliveryStatusBadge d={delivery} />}
          </p>
        )}
        {sending && <AutoRefresh seconds={5} />}
      </div>

      {quote.decidedAt && (
        <div className="grid max-w-2xl gap-1 rounded-lg border p-4 text-sm">
          <p className="font-medium">
            {t(quote.status === "ACCEPTED" ? "acceptedBy" : "rejectedOn", { name: quote.acceptedByName ?? "", date: formatDateTime(quote.decidedAt, timeZone) })}
          </p>
          <p>{quote.decisionNote}</p>
          <p className="text-muted-foreground">{quote.decidedByName ? t("recordedBy", { name: quote.decidedByName }) : t("byCustomerLink")}</p>
        </div>
      )}

      {manage && (
        <div className="flex flex-wrap items-start gap-3">
          {quote.status === "DRAFT" && (
            <>
              {to && <ActionButton method="POST" path={`/quotes/${quote.id}/send`} label={t("send")} icon="send" variant="default" confirmText={t("sendConfirm", to)} successText={t("sendQueued")} />}
              <ActionButton method="POST" path={`/quotes/${quote.id}/mark-sent`} label={t("markSent")} confirmText={t("markSentConfirm")} />
            </>
          )}
          {quote.status === "SENT" && to && !sending && (
            <ActionButton
              method="POST"
              path={`/quotes/${quote.id}/send`}
              label={t(delivery ? "sendAgain" : "send")}
              icon="send"
              confirmText={t("sendAgainConfirm", to)}
              successText={t("sendQueued")}
            />
          )}
          {quote.status === "SENT" && (
            <CreateForm
              endpoint={`/quotes/${quote.id}/accept`} schema="acceptQuote"
              title={t("acceptance")}
              openLabel={t("recordAcceptance")}
              successText={t("acceptanceRecorded")}
              fields={[
                { name: "acceptedByName", label: t("acceptedByName"), required: true, hint: t("acceptedByNameHint") },
                { name: "note", label: t("acceptNote"), required: true, wide: true, hint: t("acceptNoteHint") },
              ]}
            />
          )}
          {(quote.status === "DRAFT" || quote.status === "SENT") && (
            <CreateForm
              endpoint={`/quotes/${quote.id}/reject`} schema="rejectQuote"
              title={t("rejection")}
              openLabel={t("recordRejection")}
              openVariant="outline"
              successText={t("rejectionRecorded")}
              fields={[{ name: "note", label: t("reason"), required: true, wide: true }]}
            />
          )}
        </div>
      )}
      {recipient?.blocked && (
        <p className="max-w-2xl rounded-lg bg-signal-soft p-4 text-sm text-signal">
          {t("cannotSend", { reason: enums(`skipReason.${recipient.blocked}`) })}{" "}
          {recipient.blocked === "RULE_DISABLED" ? (
            <Link href="/comunicaciones?pestana=avisos" className="underline underline-offset-4">
              {t("openNotices")}
            </Link>
          ) : (
            <Link href={`/clientes/${quote.customerId}`} className="underline underline-offset-4">
              {t("openCustomer")}
            </Link>
          )}
        </p>
      )}
      {quote.publicUrl && quote.status === "SENT" && (
        <div className="flex max-w-2xl flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
          <p className="min-w-0 flex-1 basis-64">{t("linkHint")}</p>
          <CopyButton text={quote.publicUrl} label={t("copyLink")} />
          <a href={quote.publicUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            {t("openLink")}
          </a>
        </div>
      )}
      {quote.missingParts.length > 0 && (
        <div className="grid max-w-2xl gap-1 rounded-lg bg-signal-soft p-4 text-sm text-signal">
          <p className="font-medium">{t("missingParts")}</p>
          <ul className="list-disc pl-5">
            {quote.missingParts.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p>{t("missingPartsHint")}</p>
        </div>
      )}
      {quote.status === "EXPIRED" && (
        <p className="text-sm text-muted-foreground">{t("expired")}</p>
      )}

      <div className="grid gap-3">
        <SectionTitle>{t("lines")}</SectionTitle>
        <DocumentLines lines={quote.lines} totals={quote} editPath={manage && quote.status === "DRAFT" ? `/quotes/${quote.id}` : undefined} />
      </div>
    </>
  );
}
