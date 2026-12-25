import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FileText, PenLine } from "lucide-react";
import { can, HANDOVER_POINTS, newDamages, type ContractDto, type HandoverDto } from "@motorops/shared";
import { Attachments } from "@/components/attachments";
import { BackLink } from "@/components/back-link";
import { CheckSheet } from "@/components/check-sheet";
import { DotBadge } from "@/components/dot-badge";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { Fact, Facts } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("handover");

const KIND = { entrega: "DELIVERY", devolucion: "RETURN" } as const;

export default async function HandoverPage({ params }: PageProps<"/flota/contratos/[id]/[acta]">) {
  const t = await getTranslations("common");
  return (
    <section className="grid gap-8">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Handover params={params} />
      </Suspense>
    </section>
  );
}

async function Handover({ params }: Pick<PageProps<"/flota/contratos/[id]/[acta]">, "params">) {
  const { id, acta } = await params;
  const kind = KIND[acta as keyof typeof KIND];
  if (!kind) notFound();
  const [me, t, tf, te] = await Promise.all([getMe(), getTranslations("handover"), getTranslations("fleet"), getTranslations("enums")]);
  if (!can(me, "fleet.viewContracts")) return <Forbidden what="fleet" />;
  let contract: ContractDto;
  let all: HandoverDto[];
  try {
    [contract, all] = await Promise.all([apiGet<ContractDto>(`/fleet/contracts/${encodeURIComponent(id)}`), apiGet<HandoverDto[]>(`/fleet/contracts/${encodeURIComponent(id)}/handovers`)]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const handover = all.find((h) => h.kind === kind);
  const delivery = kind === "RETURN" ? all.find((h) => h.kind === "DELIVERY") : undefined;
  const fresh = handover && delivery ? newDamages(delivery.checks, handover.checks) : [];
  const open = kind === "DELIVERY" ? contract.status === "DRAFT" || contract.status === "ACTIVE" : contract.type !== "SALE" && (contract.status === "ACTIVE" || contract.status === "CLOSED");
  const editable = open && !handover?.signature && (can(me, "fleet.contracts") || can(me, "fleet.service"));
  const base = `/flota/contratos/${contract.id}`;
  /** On the return, how the point was on delivery. */
  const before = (point: string) => {
    const c = delivery?.checks.find((x) => x.point === point);
    return c && `${t("atDelivery")}: ${te(`handoverResult.${c.result}`)}${c.note ? ` · ${c.note}` : ""}`;
  };

  return (
    <>
      <BackLink href={base}>{contract.code}</BackLink>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{te(`handoverKind.${kind}`)}</PageTitle>
          {handover && <DotBadge tone={handover.signature ? "done" : "wait"}>{handover.signature ? t("signed") : t("unsigned")}</DotBadge>}
          {fresh.length > 0 && <DotBadge tone="error">{t("newDamages", { n: fresh.length })}</DotBadge>}
        </div>
        <p className="text-muted-foreground">
          {contract.machineCode} · {contract.machineLabel} · {contract.customerName}
        </p>
      </div>

      {handover && (
        <a href={`/api/v1/fleet/contracts/${contract.id}/handovers/${kind}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: "w-fit" })}>
          <FileText strokeWidth={1.5} aria-hidden />
          {t("pdf")}
        </a>
      )}

      {editable ? (
        <CheckSheet
          key={kind}
          path={`/fleet/contracts/${contract.id}/handovers/${kind}`}
          zones={[{ points: HANDOVER_POINTS.map((key) => ({ key, label: te(`handoverPoint.${key}`), before: before(key) })) }]}
          bad="DAMAGED"
          okLabel={te("handoverResult.OK")}
          badLabel={te("handoverResult.DAMAGED")}
          hourMeter={handover ? handover.hourMeter : kind === "DELIVERY" ? contract.hourMeterStart : contract.hourMeterEnd}
          saved={handover}
          next={
            <Link href={`${base}/${acta}/firmar`} className={buttonVariants({ size: "lg", variant: "outline", className: "w-fit" })}>
              <PenLine strokeWidth={1.5} aria-hidden />
              {t("sign")}
            </Link>
          }
        />
      ) : handover ? (
        <>
          {handover.signature && <p className="text-sm">{t("signedBy", { name: handover.signature.signerName, date: formatDateTime(handover.signature.signedAt, me.organization.timezone) })}</p>}
          <Facts>
            {handover.hourMeter !== null && <Fact label={t("hourMeter")}>{tf("hours", { n: handover.hourMeter })}</Fact>}
            {handover.remarks && <Fact label={t("remarks")}>{handover.remarks}</Fact>}
            {handover.signature?.remarks && <Fact label={t("customerRemarks")}>{handover.signature.remarks}</Fact>}
          </Facts>
          <ul className="max-w-3xl divide-y rounded-xl bg-card ring-1 ring-border">
            {handover.checks.map((c) => (
              <li key={c.point} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
                <span>
                  {te(`handoverPoint.${c.point}`)}
                  {c.note && <span className="block text-sm text-muted-foreground">{c.note}</span>}
                </span>
                <span className="flex flex-wrap gap-2">
                  {fresh.some((f) => f.point === c.point) && <DotBadge tone="wait">{t("isNew")}</DotBadge>}
                  <DotBadge tone={c.result === "OK" ? "done" : "error"}>{te(`handoverResult.${c.result}`)}</DotBadge>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">{t(kind === "RETURN" && contract.status === "DRAFT" ? "returnLater" : "none")}</p>
      )}

      {handover ? <Attachments owner={{ handoverId: handover.id }} readOnly={!!handover.signature} /> : editable && <p className="text-sm text-muted-foreground">{t("photosLater")}</p>}
    </>
  );
}
