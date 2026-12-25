import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FileText, PenLine } from "lucide-react";
import { can, dateInZone, type InterventionDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { Attachments } from "@/components/attachments";
import { BackLink } from "@/components/back-link";
import { CreateForm } from "@/components/create-form";
import { InterventionBadge, InterventionParts, InterventionTechnicians } from "@/components/interventions";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { Fact, Facts, SectionTitle } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { completeInterventionFields, interventionFields } from "@/lib/fleet-fields";
import { eur, formatDateTime, formatDay, formatMinutes } from "@/lib/format";

export const generateMetadata = pageTitle("intervention");

export default async function InterventionPage({ params }: PageProps<"/flota/intervenciones/[id]">) {
  const t = await getTranslations("interventions");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Intervention params={params} />
      </Suspense>
    </section>
  );
}

async function Intervention({ params }: Pick<PageProps<"/flota/intervenciones/[id]">, "params">) {
  const { id } = await params;
  const [me, t, tf, te] = await Promise.all([getMe(), getTranslations("interventions"), getTranslations("fleet"), getTranslations("enums")]);
  if (!can(me, "fleet.view")) return <Forbidden what="fleet" />;
  let i: InterventionDto;
  try {
    i = await apiGet<InterventionDto>(`/fleet/interventions/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const service = can(me, "fleet.service");
  const showCost = can(me, "fleet.viewCost");
  const open = i.status === "PLANNED" || i.status === "IN_PROGRESS";
  const done = i.status === "DONE";
  const timeZone = me.organization.timezone;
  const enums = { kind: (v: string) => te(`interventionKind.${v}` as never), place: (v: string) => te(`interventionPlace.${v}` as never) };
  const facts: [string, React.ReactNode][] = [
    [
      t("customer"),
      i.customerId &&
        (can(me, "customers.view") ? (
          <Link href={`/clientes/${i.customerId}`} className="underline underline-offset-4">
            {i.customerName}
          </Link>
        ) : (
          i.customerName
        )),
    ],
    [t("place"), [te(`interventionPlace.${i.place}`), i.placeDetail].filter(Boolean).join(" · ")],
    i.completedAt ? [t("completedAt"), formatDay(i.completedAt.slice(0, 10))] : [t("plannedFor"), i.plannedFor && formatDay(i.plannedFor)],
    [t("dueHours"), i.dueHours !== null && tf("hours", { n: i.dueHours })],
    [t("reportedBy"), i.reportedByName],
    [t("labor"), i.minutes && formatMinutes(i.minutes)],
    [t("hourMeter"), i.hourMeter !== null && tf("hours", { n: i.hourMeter })],
    [t("nextDueOn"), i.nextDueOn && formatDay(i.nextDueOn)],
    [t("totalCost"), i.totalCost && Number(i.totalCost) > 0 && eur.format(Number(i.totalCost))],
    [
      t("invoice"),
      i.invoice && (
        <Link href={`/facturas/${i.invoice.id}`} className="font-mono underline underline-offset-4">
          {i.invoice.code}
        </Link>
      ),
    ],
    [t("notes"), i.notes],
  ];

  return (
    <>
      <BackLink href={`/flota/${i.machineId}`}>
        {i.machineCode} · {i.machineName}
      </BackLink>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle>
          <span className="font-mono">{i.code}</span> · {te(`interventionKind.${i.kind}`)}
        </PageTitle>
        <InterventionBadge intervention={i} />
      </div>

      {(service || done) && (
        <div className="flex flex-wrap items-start gap-3">
          {service && open && (
            <>
              <CreateForm
                endpoint={`/fleet/interventions/${i.id}/complete`}
                schema="completeIntervention"
                title={t("completeTitle")}
                openLabel={t("complete")}
                successText={t("completed")}
                idempotent
                icon={false}
                fields={completeInterventionFields(t, i, dateInZone(new Date(), timeZone))}
              />
              {i.status === "PLANNED" && <ActionButton method="POST" path={`/fleet/interventions/${i.id}/start`} label={t("start")} variant="outline" successText={t("started")} />}
              <CreateForm
                method="PATCH"
                endpoint={`/fleet/interventions/${i.id}`}
                schema="updateIntervention"
                title={t("edit")}
                openLabel={t("editShort")}
                openVariant="outline"
                successText={t("updated")}
                fields={interventionFields(t, enums, { showCost, creating: false }, i)}
              />
              <ActionButton method="POST" path={`/fleet/interventions/${i.id}/cancel`} label={t("cancel")} danger confirmText={t("cancelConfirm", { code: i.code })} successText={t("cancelled")} />
            </>
          )}
          {service && done && !i.signature && (
            <Link href={`/flota/intervenciones/${i.id}/firmar`} className={buttonVariants()}>
              <PenLine strokeWidth={1.5} aria-hidden />
              {t("sign")}
            </Link>
          )}
          {done && (
            <a href={`/api/v1/fleet/interventions/${i.id}/report.pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <FileText strokeWidth={1.5} aria-hidden />
              {t("reportPdf")}
            </a>
          )}
          {done && !i.invoice && can(me, "invoices.manage") && (
            <CreateForm
              endpoint={`/fleet/interventions/${i.id}/invoice`}
              schema="billIntervention"
              title={t("billTitle")}
              openLabel={t("bill")}
              openVariant="outline"
              successText={t("billed")}
              redirectTo="/facturas/{id}"
              fields={[{ name: "customerId", label: t("customer"), type: "picker", picker: "customer", required: true, hint: t("billHint"), defaultValue: i.customerId ?? "", pickerLabel: i.customerName ?? undefined }]}
            />
          )}
        </div>
      )}
      {service && open && <p className="text-sm text-muted-foreground">{t("signFirst")}</p>}
      {done && (
        <p className={i.signature ? "text-sm" : "text-sm text-muted-foreground"}>
          {i.signature ? t("signedBy", { name: i.signature.signerName, date: formatDateTime(i.signature.signedAt, timeZone) }) : t("notSigned")}
          {i.signature?.remarks && <span className="block text-muted-foreground">{`${t("remarks")}: ${i.signature.remarks}`}</span>}
        </p>
      )}

      <div className="grid max-w-3xl gap-4">
        <div className="grid gap-1">
          <SectionTitle>{t("fault")}</SectionTitle>
          <p className="whitespace-pre-line">{i.fault}</p>
        </div>
        {i.work && (
          <div className="grid gap-1">
            <SectionTitle>{t("work")}</SectionTitle>
            <p className="whitespace-pre-line">{i.work}</p>
          </div>
        )}
      </div>
      <Facts>
        {facts
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
      </Facts>
      <div className="grid max-w-3xl gap-2">
        <SectionTitle>{t("technicians")}</SectionTitle>
        <InterventionTechnicians intervention={i} editable={service && open} />
      </div>
      <div className="grid max-w-3xl gap-2">
        <SectionTitle>{t("parts")}</SectionTitle>
        <InterventionParts intervention={i} editable={service && open} showCost={showCost} />
      </div>
      <Attachments owner={{ interventionId: i.id }} />
    </>
  );
}
