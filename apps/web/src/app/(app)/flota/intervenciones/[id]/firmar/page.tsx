import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { can, INTERVENTION_SIGNATURE_TERMS, type InterventionDto } from "@motorops/shared";
import { BackLink } from "@/components/back-link";
import { Forbidden } from "@/components/list-page";
import { SignatureCapture } from "@/components/signature-capture";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { formatMinutes } from "@/lib/format";

export const generateMetadata = pageTitle("interventionSign");

export default async function SignInterventionPage({ params }: PageProps<"/flota/intervenciones/[id]/firmar">) {
  const t = await getTranslations("common");
  return (
    <section className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Sign params={params} />
      </Suspense>
    </section>
  );
}

async function Sign({ params }: Pick<PageProps<"/flota/intervenciones/[id]/firmar">, "params">) {
  const { id } = await params;
  const [me, t] = await Promise.all([getMe(), getTranslations("interventions")]);
  if (!can(me, "fleet.service")) return <Forbidden what="signatures" />;
  let i: InterventionDto;
  try {
    i = await apiGet<InterventionDto>(`/fleet/interventions/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const parts = i.parts.map((p) => `${p.quantity} ${p.unit} · ${p.name}`);
  return (
    <>
      <BackLink href={`/flota/intervenciones/${i.id}`}>{i.code}</BackLink>
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-medium">{t("report")}</h1>
        <p>
          {i.machineCode} · {i.machineName}
          {i.customerName && <span className="text-muted-foreground"> · {i.customerName}</span>}
        </p>
      </div>
      {/* What they are about to sign, in view: the job, the time and the parts. */}
      <dl className="grid max-w-3xl gap-3">
        {[
          [t("fault"), i.fault],
          [t("work"), i.work],
          [t("labor"), i.minutes && formatMinutes(i.minutes)],
          [t("parts"), parts.join("\n")],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-line">{value}</dd>
            </div>
          ))}
      </dl>
      {i.signature ? (
        <p className="text-muted-foreground">{t("alreadySigned")}</p>
      ) : i.status !== "DONE" ? (
        <p className="text-muted-foreground">{t("signFirst")}</p>
      ) : (
        <SignatureCapture
          endpoint={`/fleet/interventions/${i.id}/signature`}
          back={`/flota/intervenciones/${i.id}`}
          // ponytail: the text the customer signs stays in Spanish: the API stores it and prints it like that in the PDF.
          terms={INTERVENTION_SIGNATURE_TERMS}
          defaults={{ signerName: "" }}
        />
      )}
    </>
  );
}
