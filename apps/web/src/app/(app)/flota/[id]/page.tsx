import { BackLink } from "@/components/back-link";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { MachineReviews } from "@/components/machine-reviews";
import { MachineActions } from "@/components/entity-actions";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, dateInZone, type ContractDto, type InterventionDto, type MachineDto, type Page } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { MachineStatusBadge } from "@/components/fleet";
import { FleetContractsTable } from "@/components/fleet-contracts-table";
import { InterventionBadge, NextService } from "@/components/interventions";
import { Forbidden } from "@/components/list-page";
import { ListToolbar, SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { fleetEnums, interventionFields, machineFields, newContractFields } from "@/lib/fleet-fields";
import { eur, formatDay } from "@/lib/format";

export const generateMetadata = pageTitle("machine");

export default async function MachinePage({ params }: PageProps<"/flota/[id]">) {
  const t = await getTranslations("fleet");
  return (
    <section className="grid gap-8">
      <BackLink href="/flota">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Machine params={params} />
      </Suspense>
    </section>
  );
}

async function Machine({ params }: Pick<PageProps<"/flota/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const [t, tc, tf, te, ti, e] = await Promise.all([
    getTranslations("fleet"),
    getTranslations("fleetContracts"),
    getTranslations("fleetFields"),
    getTranslations("enums"),
    getTranslations("interventions"),
    fleetEnums(),
  ]);
  if (!can(me, "fleet.view")) return <Forbidden what="fleet" />;
  const manage = can(me, "fleet.manage");
  const contractsRole = can(me, "fleet.contracts");
  const service = can(me, "fleet.service");
  const showCost = can(me, "fleet.viewCost");
  const interventionEnums = { kind: (v: string) => te(`interventionKind.${v}` as never), place: (v: string) => te(`interventionPlace.${v}` as never) };
  let machine: MachineDto;
  let contracts: Page<ContractDto> | null;
  let interventions: Page<InterventionDto>;
  try {
    [machine, contracts, interventions] = await Promise.all([
      apiGet<MachineDto>(`/fleet/machines/${encodeURIComponent(id)}`),
      // Not everyone who sees the machine sees what was agreed: the mechanic does not.
      can(me, "fleet.viewContracts") ? apiGet<Page<ContractDto>>(`/fleet/contracts?${new URLSearchParams({ machineId: id, pageSize: "50" })}`) : null,
      apiGet<Page<InterventionDto>>(`/fleet/interventions?${new URLSearchParams({ machineId: id, pageSize: "100" })}`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const today = dateInZone(new Date(), me.organization.timezone);
  const facts: [string, string | null][] = [
    [t("category"), te(`machineCategory.${machine.category}`)],
    [t("serialNumber"), machine.serialNumber],
    [t("year"), machine.year?.toString() ?? null],
    [t("powerSource"), machine.powerSource && te(`powerSource.${machine.powerSource}`)],
    [t("capacityKg"), machine.capacityKg !== null ? t("capacity", { n: machine.capacityKg }) : null],
    [t("hourMeter"), machine.hourMeter !== null ? t("hours", { n: machine.hourMeter }) : null],
    [t("acquired"), machine.acquisitionDate && formatDay(machine.acquisitionDate)],
    [t("acquisitionCost"), machine.acquisitionCost && eur.format(Number(machine.acquisitionCost))],
    [
      t("rates"),
      [machine.dailyRate && t("perDay", { amount: eur.format(Number(machine.dailyRate)) }), machine.monthlyRate && t("perMonth", { amount: eur.format(Number(machine.monthlyRate)) })]
        .filter(Boolean)
        .join(" · ") || null,
    ],
  ];

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>
            <span className="font-mono">{machine.code}</span> · {machine.make} {machine.model}
          </PageTitle>
          <MachineStatusBadge status={machine.status} />
        </div>
        {machine.currentContract ? (
          <p>
            {t("currentContract")}:{" "}
            <Link href={`/flota/contratos/${machine.currentContract.id}`} className="font-mono underline-offset-4 hover:underline">
              {machine.currentContract.code}
            </Link> · {te(`contractType.${machine.currentContract.type}`)} ·{" "}
            <Link href={`/clientes/${machine.currentContract.customerId}`} className="underline-offset-4 hover:underline">
              {machine.currentContract.customerName}
            </Link>
            <span className="text-muted-foreground"> · {machine.currentContract.endDate ? t("until", { date: formatDay(machine.currentContract.endDate) }) : t("openEnded")}</span>
          </p>
        ) : (
          <p className="text-muted-foreground">{t("noCurrent")}</p>
        )}
        <p className="text-sm">
          <span className="text-muted-foreground">{ti("where")}: </span>
          {whereabouts(machine, ti)}
          {machine.nextService && (
            <>
              {" · "}
              <NextService machine={machine} />
            </>
          )}
        </p>
      </div>

      {(manage || service) && (
        <div className="flex flex-wrap items-start gap-3">
          {service && machine.status !== "SOLD" && machine.status !== "RETIRED" && (
            <CreateForm endpoint={`/fleet/machines/${machine.id}/hours`} schema="hourReading" title={t("readHours")} openLabel={t("readHours")} openVariant="outline" icon={false} successText={t("hoursRead")} fields={[{ name: "hourMeter", label: t("hourMeter"), required: true, inputMode: "numeric", hint: machine.hourMeter !== null ? t("lastHours", { n: machine.hourMeter }) : undefined }]} />
          )}
          {manage && <MachineActions item={machine} fields={machineFields(tf, e, { showCost }, machine)} detail />}
        </div>
      )}

      <div className="grid gap-3">
        <SectionTitle>{t("details")}</SectionTitle>
        <dl className="grid max-w-3xl gap-x-8 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
          {facts
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="tabular-nums">{v}</dd>
              </div>
            ))}
        </dl>
        {machine.notes && <p className="max-w-2xl whitespace-pre-line">{machine.notes}</p>}
      </div>

      {contracts && (
      <div className="grid gap-3">
        <ListToolbar>
          <SectionTitle>{t("contracts")}</SectionTitle>
          {contractsRole && machine.status !== "SOLD" && machine.status !== "RETIRED" && (
            <CreateForm
                endpoint="/fleet/contracts"
                schema="createContract"
                title={t("newContract")}
                openLabel={t("newContract")}
                successText={t("contractCreated")}
                extra={{ machineId: machine.id }}
              fields={newContractFields(tf, e, machine, today)}
            />
          )}
        </ListToolbar>
        <FleetContractsTable contracts={contracts.items} manage={contractsRole} today={today} empty={t("noContracts")} showMachine={false} />
      </div>
      )}
      <MachineReviews target={{ machineId: machine.id }} service={service && machine.status !== "SOLD" && machine.status !== "RETIRED"} />
      <div className="grid gap-3">
        <ListToolbar>
          <SectionTitle>{ti("section")}</SectionTitle>
          {service && (
            <CreateForm
              endpoint="/fleet/interventions"
              schema="createIntervention"
              title={ti("new")}
              openLabel={ti("new")}
              successText={ti("created")}
              redirectTo="/flota/intervenciones/{id}"
              extra={{ machineId: machine.id }}
              fields={interventionFields(ti, interventionEnums, { showCost, creating: true })}
            />
          )}
        </ListToolbar>
        {interventions.items.length ? (
          <ul className="grid gap-3">
            {interventions.items.map((i) => (
              <li key={i.id} className="grid gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/flota/intervenciones/${i.id}`} className="font-mono text-sm underline underline-offset-4">
                    {i.code}
                  </Link>
                  <span className="text-sm">{te(`interventionKind.${i.kind}`)}</span>
                  <InterventionBadge intervention={i} />
                  <span className="text-sm text-muted-foreground">
                    {te(`interventionPlace.${i.place}`)}
                    {i.placeDetail ? ` · ${i.placeDetail}` : ""}
                  </span>
                  <span className="ml-auto text-sm text-muted-foreground tabular-nums">
                    {i.completedAt ? formatDay(i.completedAt.slice(0, 10)) : i.plannedFor ? ti("plannedFor") + ": " + formatDay(i.plannedFor) : ""}
                  </span>
                </div>
                <p className="whitespace-pre-line">{i.fault}</p>
                {i.work && <p className="whitespace-pre-line text-sm text-muted-foreground">{i.work}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{ti("empty")}</p>
        )}
      </div>
      <p className="sr-only">{tc("title")}</p>
    </>
  );
}

/** Where the machine is, in one sentence. */
function whereabouts(machine: MachineDto, ti: Awaited<ReturnType<typeof getTranslations<"interventions">>>) {
  const w = machine.whereabouts;
  switch (w.kind) {
    case "CUSTOMER":
      return (
        <Link href={`/clientes/${w.customerId}`} className="underline-offset-4 hover:underline">
          {ti("whereCustomer", { customer: w.customerName, code: w.contractCode })}
        </Link>
      );
    case "WORKSHOP":
      return ti("whereWorkshop");
    case "FIELD":
      return ti("whereField", { detail: w.detail ?? "" });
    case "SOLD":
      return ti("whereSold");
    case "RETIRED":
      return ti("whereRetired");
    default:
      return ti("whereWarehouse");
  }
}
