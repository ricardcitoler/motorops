import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink } from "lucide-react";
import { can, dateInZone, type ContractDto, type HandoverDto } from "@motorops/shared";
import { ContractStatusBadge } from "@/components/fleet";
import { FleetContractsTable } from "@/components/fleet-contracts-table";
import { Handovers } from "@/components/handovers";
import { Installments } from "@/components/installments";
import { Forbidden } from "@/components/list-page";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";

export const generateMetadata = pageTitle("fleetContract");

export default async function FleetContractPage({ params }: PageProps<"/flota/contratos/[id]">) {
  const t = await getTranslations("fleetContracts");
  return (
    <section className="grid gap-6">
      <BackLink href="/flota/contratos">{t("back")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Contract params={params} />
      </Suspense>
    </section>
  );
}

async function Contract({ params }: Pick<PageProps<"/flota/contratos/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const [t, te] = await Promise.all([getTranslations("fleetContracts"), getTranslations("enums")]);
  if (!can(me, "fleet.viewContracts")) return <Forbidden what="fleet" />;
  const manage = can(me, "fleet.contracts");
  let contract: ContractDto;
  let handovers: HandoverDto[];
  try {
    [contract, handovers] = await Promise.all([
      apiGet<ContractDto>(`/fleet/contracts/${encodeURIComponent(id)}`),
      apiGet<HandoverDto[]>(`/fleet/contracts/${encodeURIComponent(id)}/handovers`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const pdf = `/api/v1/fleet/contracts/${contract.id}/pdf`;
  // Changes with each edit or status change: the viewer reloads the PDF after an action.
  const viewer = `${pdf}?v=${encodeURIComponent(contract.updatedAt)}`;

  return (
    <>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>
            <span className="font-mono">{contract.code}</span> · {te(`contractType.${contract.type}`)}
          </PageTitle>
          <ContractStatusBadge status={contract.status} />
        </div>
        <p className="text-muted-foreground">
          <Link href={`/flota/${contract.machineId}`} className="underline-offset-4 hover:underline">
            <span className="font-mono">{contract.machineCode}</span> {contract.machineLabel}
          </Link>
          {" · "}
          <Link href={`/clientes/${contract.customerId}`} className="underline-offset-4 hover:underline">
            {contract.customerName}
          </Link>
        </p>
      </div>

      <FleetContractsTable
        contracts={[contract]}
        manage={manage}
        today={dateInZone(new Date(), me.organization.timezone)}
        empty=""
        showMachine={false}
      />

      <Handovers contract={contract} handovers={handovers} />

      <Installments contract={contract} me={me} />

      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{t("pdfHint")}</p>
          <div className="flex gap-2">
            <a href={pdf} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <ExternalLink strokeWidth={1.5} aria-hidden />
              {t("openTab")}
            </a>
            <a href={`${pdf}?download=1`} className={buttonVariants({ variant: "outline" })}>
              <Download strokeWidth={1.5} aria-hidden />
              {t("download")}
            </a>
          </div>
        </div>
        <iframe key={viewer} src={viewer} title={t("pdfTitle", { code: contract.code })} className="h-[80vh] min-h-[600px] w-full rounded-lg bg-muted ring-1 ring-border" />
      </div>
    </>
  );
}
