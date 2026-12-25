import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, dateInZone, type MachineOfferDto, type MachineOfferLineDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackLink } from "@/components/back-link";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DeliveryStatusBadge } from "@/components/deliveries";
import { Forbidden } from "@/components/list-page";
import { OfferActions, OfferContactForm, OfferStatusBadge } from "@/components/machine-offers";
import { PageTitle } from "@/components/page-title";
import { Fact, Facts, SectionHead } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { fleetEnums, newContractFields } from "@/lib/fleet-fields";
import { addDays, eur, formatDate, formatDateTime, formatDay } from "@/lib/format";
import { offerFields, offerLineFields } from "@/lib/offer-fields";

export const generateMetadata = pageTitle("offer");

export default async function OfferPage({ params }: PageProps<"/ofertas/[id]">) {
  const t = await getTranslations("offers");
  return (
    <section className="grid gap-8">
      <BackLink href="/ofertas">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Offer params={params} />
      </Suspense>
    </section>
  );
}

/** Last day of an N-month contract starting today. */
const endAfter = (start: string, months: number) => {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return addDays(date.toISOString().slice(0, 10), -1);
};

async function Offer({ params }: Pick<PageProps<"/ofertas/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  if (!can(me, "offers.view")) return <Forbidden what="offers" />;
  const [t, te, tf, fe] = await Promise.all([getTranslations("offers"), getTranslations("enums"), getTranslations("fleetFields"), fleetEnums()]);
  const e = te as unknown as (key: string) => string;
  let o: MachineOfferDto;
  try {
    o = await apiGet<MachineOfferDto>(`/machine-offers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const today = dateInZone(new Date(), timeZone);
  const manage = can(me, "offers.manage");
  const draft = manage && o.status === "DRAFT";
  const waiting = manage && (o.status === "SENT" || o.status === "EXPIRED");
  const base = `/machine-offers/${o.id}`;
  const [lastEmail] = o.emails;
  const contract = o.status === "ACCEPTED" && can(me, "fleet.contracts");
  const nextContact = { name: "nextContactOn", label: t("nextContact"), hint: t("nextContactHint"), type: "date" as const, defaultValue: o.nextContactOn && o.nextContactOn > today ? o.nextContactOn : addDays(today, 7) };

  /** The usual contract, with what was agreed already filled in; what is left is choosing which fleet machine goes. */
  const contractFields = (l: MachineOfferLineDto) => {
    const known: Record<string, { defaultValue: string; pickerLabel?: string }> = {
      customerId: { defaultValue: o.customerId, pickerLabel: o.customerName },
      type: { defaultValue: l.type },
      amount: { defaultValue: l.amount },
      includesMaintenance: { defaultValue: String(l.includesMaintenance) },
      notes: { defaultValue: t("contractNotes", { code: o.code, model: l.model }) },
      ...(l.billingPeriod !== "ONE_OFF" && { billingPeriod: { defaultValue: l.billingPeriod } }),
      ...(l.months && { endDate: { defaultValue: endAfter(today, l.months) } }),
    };
    return newContractFields(tf, fe, null, today).map((f) => ({ ...f, ...known[f.name] }));
  };

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle className="font-mono">{o.code}</PageTitle>
          <OfferStatusBadge status={o.status} />
        </div>
        <p className="text-muted-foreground">
          <Link href={`/clientes/${o.customerId}`} className="underline-offset-4 hover:underline">
            {o.customerName}
          </Link>
          {" · "}
          {t("createdBy", { name: o.createdByName, date: formatDate(o.createdAt, timeZone) })}
          {o.sentAt && ` · ${t("sentOn", { date: formatDate(o.sentAt, timeZone) })}`}
        </p>
        {lastEmail && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {t("emailedTo", { to: lastEmail.to ?? "", date: formatDateTime(lastEmail.at, timeZone) })}
            <DeliveryStatusBadge d={lastEmail} />
            {["PENDING", "SENDING"].includes(lastEmail.status) && <AutoRefresh seconds={5} />}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {o.lines.length > 0 && (draft || (manage && o.status === "SENT")) && (
          <CreateForm
            endpoint={`${base}/email`}
            schema="emailMachineOffer"
            title={t("emailTitle", { code: o.code })}
            openLabel={draft ? t("email") : t("emailAgain")}
            openVariant={draft ? "default" : "outline"}
            submitLabel={t("emailSubmit")}
            icon={false}
            idempotent
            successText={t("emailQueued")}
            fields={[
              { name: "to", label: t("emailTo"), type: "email", required: true, wide: true, defaultValue: lastEmail?.to ?? o.customerEmail ?? "", hint: draft ? t("emailToHint") : undefined },
              { name: "message", label: t("emailMessage"), type: "textarea", required: true, wide: true, hint: t("emailMessageHint"), defaultValue: t("emailBody", { code: o.code, date: formatDay(o.validUntil), user: me.user.name, workshop: me.organization.name }) },
              nextContact,
            ]}
          />
        )}
        {draft && o.lines.length > 0 && (
          <CreateForm endpoint={`${base}/mark-sent`} schema="markMachineOfferSent" title={t("markSentTitle", { code: o.code })} openLabel={t("markSent")} openVariant="outline" submitLabel={t("markSentSubmit")} icon={false} successText={t("markedSent")} fields={[nextContact]} />
        )}
        {waiting && (
          <>
            <CreateForm endpoint={`${base}/accept`} schema="acceptMachineOffer" title={t("acceptTitle", { code: o.code })} openLabel={t("accept")} submitLabel={t("accept")} icon={false} successText={t("accepted")} fields={[{ name: "note", label: t("acceptNote"), type: "textarea", wide: true }]} />
            <CreateForm endpoint={`${base}/reject`} schema="rejectMachineOffer" title={t("rejectTitle", { code: o.code })} openLabel={t("reject")} openVariant="outline" submitLabel={t("reject")} icon={false} successText={t("rejected")} fields={[{ name: "note", label: t("rejectNote"), hint: t("rejectNoteHint"), type: "textarea", required: true, wide: true }]} />
          </>
        )}
        <a href={`/api/v1${base}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
          {t("viewPdf")}
        </a>
        {draft && <CreateForm method="PATCH" endpoint={base} schema="updateMachineOffer" title={t("editTitle", { code: o.code })} openLabel={t("edit")} openVariant="outline" successText={t("updated")} fields={offerFields(t, today, o)} />}
        {manage && <OfferActions offer={o} detail />}
      </div>

      <Facts>
        <Fact label={t("validUntil")}>
          <span className={o.status === "EXPIRED" ? "text-destructive" : undefined}>{formatDay(o.validUntil)}</span>
        </Fact>
        <Fact label={t("nextContact")}>{o.nextContactOn && <span className={o.nextContactOn <= today ? "font-medium text-signal" : undefined}>{formatDay(o.nextContactOn)}</span>}</Fact>
        <Fact label={t("phone")}>
          {o.customerPhone && (
            <a href={`tel:${o.customerPhone.replace(/[^+\d]/g, "")}`} className="underline-offset-4 hover:underline">
              {o.customerPhone}
            </a>
          )}
        </Fact>
        <Fact label={t("emailLabel")}>{o.customerEmail}</Fact>
        {o.notes && (
          <Fact label={t("notes")} className="col-span-full">
            <span className="whitespace-pre-line">{o.notes}</span>
          </Fact>
        )}
        {o.decidedAt && (
          <Fact label={t(o.status === "ACCEPTED" ? "acceptedOn" : "rejectedOn", { date: formatDate(o.decidedAt, timeZone) })} className="col-span-full">
            <span className="whitespace-pre-line">{o.decisionNote ?? "—"}</span>
          </Fact>
        )}
      </Facts>

      <div className="grid gap-3">
        <SectionHead title={t("machines")}>
          {draft && <CreateForm endpoint={`${base}/lines`} schema="machineOfferLine" title={t("addLine")} openLabel={t("addLine")} openVariant="outline" successText={t("lineAdded")} fields={offerLineFields(t, e)} />}
        </SectionHead>
        {contract && <p className="max-w-3xl text-sm text-muted-foreground">{t("contractHint")}</p>}
        <DataTable
          rows={o.lines}
          rowKey={(l) => l.id}
          empty={t("noLines")}
          columns={[
            {
              header: t("model"),
              className: "whitespace-normal",
              cell: (l) => (
                <>
                  <Link href={`/catalogo/${l.modelId}`} className="font-medium underline-offset-4 hover:underline">
                    {l.model}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{te(`catalogType.${l.catalogType}`)}</span>
                  {l.details && <span className="block max-w-md text-xs whitespace-pre-line text-muted-foreground">{l.details}</span>}
                </>
              ),
            },
            {
              header: t("type"),
              cell: (l) => (
                <>
                  {te(`contractType.${l.type}`)}
                  {(l.months || l.includesMaintenance) && (
                    <span className="block text-xs text-muted-foreground">{[l.months && t("monthsShort", { n: l.months }), l.includesMaintenance && t("maintenanceShort")].filter(Boolean).join(" · ")}</span>
                  )}
                </>
              ),
            },
            { header: t("quantity"), kind: "number", cell: (l) => l.quantity },
            {
              header: t("amount"),
              kind: "number",
              cell: (l) => (
                <>
                  {eur.format(Number(l.amount))} <span className="text-muted-foreground">{te(`billingPeriod.${l.billingPeriod}`)}</span>
                </>
              ),
            },
            {
              header: "",
              kind: "actions",
              show: draft || contract,
              cell: (l) =>
                draft ? (
                  <div className="flex justify-end gap-2">
                    <CreateForm method="PATCH" endpoint={`${base}/lines/${l.id}`} schema="machineOfferLine" title={t("editLine")} openLabel={t("edit")} openVariant="outline" successText={t("lineUpdated")} fields={offerLineFields(t, e, l)} />
                    <ActionButton method="DELETE" path={`${base}/lines/${l.id}`} label={t("removeLine")} danger confirmText={t("removeLineConfirm", { model: l.model })} successText={t("lineRemoved")} />
                  </div>
                ) : (
                  <CreateForm endpoint="/fleet/contracts" schema="createContract" title={t("contractTitle", { model: l.model })} openLabel={t("contractNew")} openVariant="outline" successText={t("contractCreated")} redirectTo="/flota/contratos/{id}" fields={contractFields(l)} />
                ),
            },
          ]}
        />
      </div>

      <div className="grid gap-3">
        <SectionHead title={t("followUp")}>{(draft || waiting) && <OfferContactForm offer={o} today={today} />}</SectionHead>
        {o.contacts.length ? (
          <ul className="grid gap-3">
            {o.contacts.map((c) => (
              <li key={c.id} className="grid gap-1 rounded-lg border p-4">
                <p className="whitespace-pre-line">{c.text}</p>
                <p className="text-xs text-muted-foreground">
                  {c.authorName} · {formatDateTime(c.at, timeZone)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("noContacts")}</p>
        )}
      </div>
    </>
  );
}
