import { Suspense } from "react";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import type { PublicQuoteDto } from "@motorops/shared";
import { InspectionReport } from "@/components/inspection";
import { Plate } from "@/components/plate";
import { WorkshopHeader } from "@/components/workshop-header";
import { ApiError, apiGet } from "@/lib/api.server";
import { eur, formatDate, formatDateTime, formatQty } from "@/lib/format";
import { QuoteDecision } from "./quote-decision";

/** Customer's page: without a session, only with the link they receive. Out of search engines. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("titles"))("quote"), robots: { index: false, follow: false } };
}

export default function PublicQuotePage({ params }: PageProps<"/presupuesto/[token]">) {
  return (
    <main className="mx-auto grid w-full max-w-2xl content-start gap-6 px-4 py-8 sm:py-14">
      <Suspense fallback={<div aria-busy className="h-40 rounded-xl bg-card ring-1 ring-border" />}>
        <PublicQuote params={params} />
      </Suspense>
    </main>
  );
}

async function PublicQuote({ params }: Pick<PageProps<"/presupuesto/[token]">, "params">) {
  const { token } = await params;
  let quote: PublicQuoteDto;
  try {
    quote = await apiGet<PublicQuoteDto>(`/public/quotes/${encodeURIComponent(token)}`);
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 429].includes(error.status)) throw error;
    const t = await getTranslations("publicQuote");
    return (
      <div className="grid gap-2">
        <h1 className="text-2xl font-medium">{t(error.status === 404 ? "invalidTitle" : "busyTitle")}</h1>
        <p className="text-muted-foreground">{t(error.status === 404 ? "invalidText" : "busyText")}</p>
      </div>
    );
  }
  // The language is the customer's, not the one in the cookie of whoever opens the link.
  const { locale } = quote;
  const [t, messages] = await Promise.all([getTranslations({ locale, namespace: "publicQuote" }), getMessages({ locale })]);
  const { workshop } = quote;
  const timeZone = workshop.timezone;
  const money = (v: string) => eur.format(Number(v));

  return (
    <div lang={locale} className="grid gap-6">
      <WorkshopHeader workshop={workshop} logoSrc={workshop.logo && `/api/v1/public/quotes/${encodeURIComponent(token)}/logo?v=${workshop.logo}`} />

      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-medium">{t("title")}</h1>
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <Plate plate={quote.plate} serial={quote.serial} /> {quote.vehicle}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("for", { name: quote.customerName, code: quote.workOrderCode, version: quote.version })}
          {quote.validUntil && ` · ${t("validUntil", { date: formatDate(quote.validUntil, timeZone) })}`}
        </p>
      </div>

      {quote.inspection && (
        <section className="grid gap-3" aria-labelledby="inspection">
          <div>
            <h2 id="inspection" className="text-lg font-semibold">
              {t("inspection")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("inspectionDate", { date: formatDate(quote.inspection.finishedAt, timeZone) })}</p>
          </div>
          <InspectionReport items={quote.inspection.items} photoPath={`/api/v1/public/quotes/${encodeURIComponent(token)}/photos`} locale={locale} />
        </section>
      )}

      <section className="rounded-xl bg-card ring-1 ring-border" aria-label={t("lines")}>
        <ul className="divide-y px-5">
          {quote.lines.map((l, i) => (
            <li key={i} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="break-words">{l.description}</p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {formatQty(l.quantity)} × {money(l.unitPrice)}
                  {Number(l.discountPct) > 0 && ` · ${t("discount", { pct: formatQty(l.discountPct) })}`}
                </p>
              </div>
              <p className="shrink-0 tabular-nums">{money(l.net)}</p>
            </li>
          ))}
        </ul>
        <dl className="grid gap-1.5 border-t px-5 py-4 text-sm">
          <Total label={t("subtotal")} value={money(quote.subtotal)} />
          {quote.taxes.map((x) => (
            <Total key={x.rate} label={t("tax", { rate: formatQty(x.rate) })} value={money(x.tax)} />
          ))}
          <Total label={t("total")} value={money(quote.total)} strong />
        </dl>
      </section>

      {quote.canDecide ? (
        <NextIntlClientProvider locale={locale} messages={{ publicQuote: messages.publicQuote, errors: messages.errors, common: messages.common }}>
          <QuoteDecision token={token} total={money(quote.total)} customerName={quote.customerName} />
        </NextIntlClientProvider>
      ) : (
        <p role="status" className="rounded-xl bg-card p-5 ring-1 ring-border">
          {quote.status === "ACCEPTED"
            ? t("accepted", { name: quote.acceptedByName ?? "", date: quote.decidedAt ? formatDateTime(quote.decidedAt, timeZone) : "" })
            : quote.status === "REJECTED"
              ? t("rejected", { date: quote.decidedAt ? formatDateTime(quote.decidedAt, timeZone) : "" })
              : quote.superseded
                ? t("superseded")
                : quote.status === "EXPIRED"
                  ? t("expired")
                  : t("closed")}
        </p>
      )}
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 tabular-nums ${strong ? "pt-1 text-lg font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
