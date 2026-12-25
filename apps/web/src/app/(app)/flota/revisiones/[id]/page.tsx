import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FileText } from "lucide-react";
import { can, dateInZone, REVIEW_VERDICTS, REVIEW_ZONES, type ReviewDto, type ReviewPoint, type ReviewZone } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { BackLink } from "@/components/back-link";
import { CheckSheet } from "@/components/check-sheet";
import { CreateForm } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { Forbidden } from "@/components/list-page";
import { ReviewBadge } from "@/components/machine-reviews";
import { PageTitle } from "@/components/page-title";
import { Fact, Facts } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { formatDay } from "@/lib/format";

export const generateMetadata = pageTitle("machineReview");

export default async function ReviewPage({ params }: PageProps<"/flota/revisiones/[id]">) {
  const t = await getTranslations("common");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Review params={params} />
      </Suspense>
    </section>
  );
}

async function Review({ params }: Pick<PageProps<"/flota/revisiones/[id]">, "params">) {
  const { id } = await params;
  const [me, t, th, tf, te, ti] = await Promise.all([getMe(), getTranslations("reviews"), getTranslations("handover"), getTranslations("fleet"), getTranslations("enums"), getTranslations("interventions")]);
  if (!can(me, "fleet.view")) return <Forbidden what="fleet" />;
  let r: ReviewDto;
  try {
    r = await apiGet<ReviewDto>(`/fleet/reviews/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const service = can(me, "fleet.service");
  const back = r.machineId ? `/flota/${r.machineId}` : `/vehiculos/${r.vehicleId}`;
  const label = (p: ReviewPoint) => te(`reviewPoint.${p}`);
  const zones = (Object.keys(REVIEW_ZONES) as ReviewZone[]).map((z) => ({ label: te(`reviewZone.${z}`), points: (Object.keys(REVIEW_ZONES[z].points) as ReviewPoint[]).map((key) => ({ key, label: label(key) })) }));
  const defects = r.checks.filter((c) => c.result === "DEFECT");
  // A year, to begin with: each workshop sets what the manufacturer or its plan says.
  const today = dateInZone(new Date(), me.organization.timezone);
  const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4).replace("02-29", "02-28")}`;

  return (
    <>
      <BackLink href={back}>{r.tag}</BackLink>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{t("title", { code: r.code })}</PageTitle>
          <ReviewBadge review={r} />
        </div>
        <p className="text-muted-foreground">{[r.tag, r.name, r.customerName].filter(Boolean).join(" · ")}</p>
      </div>
      {r.verdict ? (
        <>
          <div className="flex flex-wrap items-start gap-3">
            <a href={`/api/v1/fleet/reviews/${r.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <FileText strokeWidth={1.5} aria-hidden />
              {th("pdf")}
            </a>
            {service && r.machineId && defects.length > 0 && (
              <CreateForm
                endpoint="/fleet/interventions"
                schema="createIntervention"
                title={t("repair")}
                openLabel={t("repair")}
                successText={ti("created")}
                redirectTo="/flota/intervenciones/{id}"
                extra={{ machineId: r.machineId, kind: "REPAIR" }}
                fields={[{ name: "fault", label: ti("fault"), type: "textarea", required: true, defaultValue: `${r.code}: ${defects.map((d) => label(d.point) + (d.note ? ` (${d.note})` : "")).join("; ")}` }]}
              />
            )}
          </div>
          <Facts>
            <Fact label={t("date")}>{formatDay(r.reviewedOn!)}</Fact>
            <Fact label={t("by")}>{r.byName}</Fact>
            {r.hourMeter !== null && <Fact label={th("hourMeter")}>{tf("hours", { n: r.hourMeter })}</Fact>}
            {r.nextDueOn && <Fact label={t("next")}>{formatDay(r.nextDueOn)}</Fact>}
            {r.remarks && <Fact label={th("remarks")}>{r.remarks}</Fact>}
          </Facts>
          <ul className="max-w-3xl divide-y rounded-xl bg-card ring-1 ring-border">
            {[...r.checks]
              .sort((a, b) => Number(a.result === "OK") - Number(b.result === "OK"))
              .map((c) => (
                <li key={c.point} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
                  <span>
                    {label(c.point)}
                    {c.note && <span className="block text-sm text-muted-foreground">{c.note}</span>}
                  </span>
                  <DotBadge tone={c.result === "OK" ? "done" : "error"}>{t(c.result === "OK" ? "ok" : "defect")}</DotBadge>
                </li>
              ))}
          </ul>
        </>
      ) : service ? (
        <CheckSheet
          path={`/fleet/reviews/${r.id}`}
          zones={zones}
          bad="DEFECT"
          okLabel={t("ok")}
          badLabel={t("defect")}
          hourMeter={r.hourMeter}
          saved={r.checks.length ? r : undefined}
          next={
            <CreateForm
              endpoint={`/fleet/reviews/${r.id}/close`}
              schema="closeReview"
              title={t("close")}
              openLabel={t("close")}
              successText={t("closed")}
              icon={false}
              fields={[
                { name: "verdict", label: t("verdict"), type: "select", required: true, defaultValue: defects.length ? "UNFIT" : "FIT", options: REVIEW_VERDICTS.map((v) => ({ value: v, label: te(`reviewVerdict.${v}`) })), hint: t("closeHint") },
                { name: "nextDueOn", label: t("next"), type: "date", defaultValue: nextYear, hint: t("nextHint") },
              ]}
            />
          }
        />
      ) : (
        <p className="text-muted-foreground">{t("notDone")}</p>
      )}
      {service && !r.verdict && <ActionButton method="DELETE" path={`/fleet/reviews/${r.id}`} label={t("discard")} danger confirmText={t("discardConfirm")} successText={t("discarded")} redirectTo={back} />}
      <p className="max-w-3xl text-sm text-muted-foreground">{t("notice")}</p>
    </>
  );
}
