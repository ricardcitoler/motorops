import { BackLink } from "@/components/back-link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, dateInZone, residualLoads, type CatalogModelDetailDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { CatalogModelActions } from "@/components/entity-actions";
import { MachineStatusBadge } from "@/components/fleet";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { Fact, Facts, SectionHead, SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { catalogFields, catalogNoteFields, kilos, metres } from "@/lib/catalog-fields";
import { formatDate, formatDay } from "@/lib/format";
import { newOfferFields } from "@/lib/offer-fields";

export const generateMetadata = pageTitle("catalogModel");

export default async function CatalogModelPage({ params }: PageProps<"/catalogo/[id]">) {
  const t = await getTranslations("catalog");
  return (
    <section className="grid gap-8">
      <BackLink href="/catalogo">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Model params={params} />
      </Suspense>
    </section>
  );
}

async function Model({ params }: Pick<PageProps<"/catalogo/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  if (!can(me, "catalog.view")) return <Forbidden what="catalog" />;
  const [t, te, to] = await Promise.all([getTranslations("catalog"), getTranslations("enums"), getTranslations("offers")]);
  const e = te as unknown as (key: string) => string;
  const manage = can(me, "catalog.manage");
  const offer = can(me, "offers.manage");
  let m: CatalogModelDetailDto;
  try {
    m = await apiGet<CatalogModelDetailDto>(`/catalog/models/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const { timezone } = me.organization;
  const length = (mm: number | null) => mm && t("m", { n: metres(mm) });
  const weight = (kg: number | null) => kg && t("kg", { n: kilos(kg) });
  const steps = residualLoads(m.residualLoads);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <PageTitle>
            {m.brand} {m.model}
          </PageTitle>
          <p className="text-muted-foreground">
            {[te(`catalogType.${m.type}`), m.power && te(`powerSource.${m.power}`), m.environment && te(`catalogEnvironment.${m.environment}`), m.series && `${t("series")} ${m.series}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {(manage || offer) && (
          <div className="flex flex-wrap items-start gap-3">
            {offer && (
              <CreateForm
                endpoint="/machine-offers"
                schema="createMachineOffer"
                extra={{ modelId: m.id }}
                title={to("newFor", { model: `${m.brand} ${m.model}` })}
                openLabel={to("prepare")}
                successText={to("created")}
                redirectTo="/ofertas/{id}"
                fields={newOfferFields(to, e, dateInZone(new Date(), timezone), { model: true })}
              />
            )}
            {manage && <CatalogModelActions item={m} fields={catalogFields(t, e, dateInZone(new Date(), timezone), m)} detail />}
          </div>
        )}
      </div>

      <div className="grid gap-3">
        <SectionHead title={t("notes")}>
          {manage && (
            <CreateForm endpoint={`/catalog/models/${m.id}/notes`} schema="catalogNote" title={t("noteNew")} openLabel={t("noteNew")} successText={t("noteCreated")} fields={catalogNoteFields(t, e, m.series)} />
          )}
        </SectionHead>
        <p className="text-sm text-muted-foreground">{t("noteIntro")}</p>
        {m.notes.length ? (
          <ul className="grid gap-3">
            {m.notes.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4">
                <div className="grid min-w-0 flex-1 basis-72 gap-2">
                  <DotBadge tone={n.kind === "AVOID" ? "error" : "done"} className="justify-self-start">
                    {te(`catalogNoteKind.${n.kind}`)}
                  </DotBadge>
                  <p className="whitespace-pre-line">{n.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {[n.wholeSeries && t("wholeSeries"), n.authorName, formatDate(n.updatedAt, timezone)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {manage && (
                  <div className="flex flex-wrap gap-2">
                    <CreateForm method="PATCH" endpoint={`/catalog/notes/${n.id}`} schema="catalogNote" title={t("noteEdit")} openLabel={t("editShort")} openVariant="outline" successText={t("noteUpdated")} fields={catalogNoteFields(t, e, m.series, n)} />
                    <ActionButton method="DELETE" path={`/catalog/notes/${n.id}`} label={t("noteDelete")} danger confirmText={t("noteDeleteConfirm")} successText={t("noteDeleted")} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("noNotes")}</p>
        )}
      </div>

      <div className="grid gap-3">
        <SectionTitle>{t("facts")}</SectionTitle>
        <Facts>
          <Fact label={t("capacity")}>{weight(m.capacityKg)}</Fact>
          <Fact label={t("maxLift")}>{length(m.maxLiftMm)}</Fact>
          <Fact label={t("aisle")}>{length(m.aisleMm)}</Fact>
          <Fact label={t("width")}>{length(m.widthMm)}</Fact>
          <Fact label={t("loweredMast")}>{length(m.loweredMastMm)}</Fact>
          <Fact label={t("turningRadius")}>{length(m.turningRadiusMm)}</Fact>
          <Fact label={t("loadCenter")}>{length(m.loadCenterMm)}</Fact>
          <Fact label={t("weight")}>{weight(m.weightKg)}</Fact>
        </Facts>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("nominalNote")}</p>
      </div>

      <div className="grid gap-3">
        <SectionTitle>{t("residualLoads")}</SectionTitle>
        {steps.length ? (
          <table className="w-fit text-sm tabular-nums">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 pr-10 font-normal">{t("height")}</th>
                <th className="py-1 text-right font-normal">{t("lifts")}</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((s) => (
                <tr key={s.liftMm} className="border-t">
                  <td className="py-1 pr-10">{length(s.liftMm)}</td>
                  <td className="py-1 text-right">{weight(s.kg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-muted-foreground">{t("noResidual")}</p>
        )}
      </div>

      {m.specs && (
        <div className="grid gap-3">
          <SectionTitle>{t("specs")}</SectionTitle>
          <ul className="grid max-w-3xl gap-1 text-sm">
            {m.specs.split("\n").map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {m.machines.length > 0 && (
        <div className="grid gap-3">
          <SectionTitle>{t("inFleet")}</SectionTitle>
          <ul className="flex flex-wrap gap-4">
            {m.machines.map((u) => (
              <li key={u.id} className="flex items-center gap-2">
                <Link href={`/flota/${u.id}`} className="font-mono underline-offset-4 hover:underline">
                  {u.code}
                </Link>
                <MachineStatusBadge status={u.status} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        {t("source")}:{" "}
        {m.sourceUrl ? (
          <a href={m.sourceUrl} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-4">
            {m.sourceName}
          </a>
        ) : (
          m.sourceName
        )}
        , {t("checked", { date: formatDay(m.checkedOn) })}
      </p>
    </>
  );
}
