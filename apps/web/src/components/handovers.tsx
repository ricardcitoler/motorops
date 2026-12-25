import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { newDamages, type ContractDto, type HandoverDto, type HandoverKind } from "@motorops/shared";
import { DotBadge } from "@/components/dot-badge";
import { SectionTitle } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";

/** On the contract's page: how the machine went out and how it came back. */
export async function Handovers({ contract, handovers }: { contract: ContractDto; handovers: HandoverDto[] }) {
  const [t, te] = await Promise.all([getTranslations("handover"), getTranslations("enums")]);
  const kinds: HandoverKind[] = contract.type === "SALE" ? ["DELIVERY"] : ["DELIVERY", "RETURN"];
  const delivery = handovers.find((h) => h.kind === "DELIVERY");
  return (
    <div className="grid gap-3">
      <SectionTitle>{t("title")}</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        {kinds.map((kind) => {
          const h = handovers.find((x) => x.kind === kind);
          const damages = h?.checks.filter((c) => c.result === "DAMAGED").length ?? 0;
          const fresh = kind === "RETURN" && h && delivery ? newDamages(delivery.checks, h.checks).length : 0;
          const possible = contract.status === "ACTIVE" || contract.status === (kind === "DELIVERY" ? "DRAFT" : "CLOSED");
          return (
            <div key={kind} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-5 py-4 ring-1 ring-border">
              <div className="grid gap-2">
                <p className="font-medium">{te(`handoverKind.${kind}`)}</p>
                <div className="flex flex-wrap gap-2">
                  <DotBadge tone={!h ? "idle" : h.signature ? "done" : "wait"}>{!h ? t("notDone") : h.signature ? t("signed") : t("unsigned")}</DotBadge>
                  {fresh > 0 ? <DotBadge tone="error">{t("newDamages", { n: fresh })}</DotBadge> : damages > 0 && <DotBadge tone="wait">{t("damageCount", { n: damages })}</DotBadge>}
                </div>
              </div>
              {(h || possible) && (
                <Link href={`/flota/contratos/${contract.id}/${kind === "DELIVERY" ? "entrega" : "devolucion"}`} className={buttonVariants({ variant: "outline" })}>
                  {h ? t("open") : t("start")}
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
