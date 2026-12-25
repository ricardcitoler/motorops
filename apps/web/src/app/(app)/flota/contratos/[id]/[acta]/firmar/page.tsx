import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { can, HANDOVER_TERMS, type ContractDto, type HandoverDto } from "@motorops/shared";
import { BackLink } from "@/components/back-link";
import { Forbidden } from "@/components/list-page";
import { SignatureCapture } from "@/components/signature-capture";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";

export const generateMetadata = pageTitle("handoverSign");

export default async function SignHandoverPage({ params }: PageProps<"/flota/contratos/[id]/[acta]/firmar">) {
  const t = await getTranslations("common");
  return (
    <section className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Sign params={params} />
      </Suspense>
    </section>
  );
}

async function Sign({ params }: Pick<PageProps<"/flota/contratos/[id]/[acta]/firmar">, "params">) {
  const { id, acta } = await params;
  const kind = acta === "entrega" ? "DELIVERY" : acta === "devolucion" ? "RETURN" : notFound();
  const [me, t, tf, te] = await Promise.all([getMe(), getTranslations("handover"), getTranslations("fleet"), getTranslations("enums")]);
  if (!can(me, "fleet.viewContracts") || !(can(me, "fleet.contracts") || can(me, "fleet.service"))) return <Forbidden what="signatures" />;
  let contract: ContractDto;
  let all: HandoverDto[];
  try {
    [contract, all] = await Promise.all([apiGet<ContractDto>(`/fleet/contracts/${encodeURIComponent(id)}`), apiGet<HandoverDto[]>(`/fleet/contracts/${encodeURIComponent(id)}/handovers`)]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const handover = all.find((h) => h.kind === kind);
  const damages = handover?.checks.filter((c) => c.result === "DAMAGED") ?? [];
  const back = `/flota/contratos/${contract.id}/${acta}`;
  return (
    <>
      <BackLink href={back}>{te(`handoverKind.${kind}`)}</BackLink>
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-medium">{te(`handoverKind.${kind}`)}</h1>
        <p>
          {contract.machineCode} · {contract.machineLabel}
          <span className="text-muted-foreground"> · {contract.customerName}</span>
        </p>
      </div>
      {!handover ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : handover.signature ? (
        <p className="text-muted-foreground">{t("signed")}</p>
      ) : (
        <>
          {/* What they are about to sign, in view: the hours, the damage and the remarks. */}
          <dl className="grid max-w-3xl gap-3">
            {[
              [t("hourMeter"), handover.hourMeter !== null && tf("hours", { n: handover.hourMeter })],
              [t("damages"), damages.map((c) => te(`handoverPoint.${c.point}`) + (c.note ? `: ${c.note}` : "")).join("\n") || t("noDamages")],
              [t("remarks"), handover.remarks],
            ]
              .filter(([, v]) => v)
              .map(([label, value]) => (
                <div key={String(label)}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-line">{value}</dd>
                </div>
              ))}
          </dl>
          <SignatureCapture endpoint={`/fleet/contracts/${contract.id}/handovers/${kind}/signature`} back={back} terms={HANDOVER_TERMS[kind]} defaults={{ signerName: "" }} />
        </>
      )}
    </>
  );
}
