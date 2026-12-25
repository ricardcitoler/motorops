import { BackLink } from "@/components/back-link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { can, SIGNATURE_TERMS, type SignatureKind, type WorkOrderDto } from "@motorops/shared";
import { Forbidden } from "@/components/list-page";
import { Plate } from "@/components/plate";
import { SignatureCapture } from "@/components/signature-capture";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("signature");

const KINDS: Record<string, SignatureKind> = { recepcion: "RECEPTION", entrega: "DELIVERY" };

export default async function SignPage({ params }: PageProps<"/ordenes/[id]/firmar/[tipo]">) {
  const t = await getTranslations("common");
  return (
    <section className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Sign params={params} />
      </Suspense>
    </section>
  );
}

async function Sign({ params }: Pick<PageProps<"/ordenes/[id]/firmar/[tipo]">, "params">) {
  const { id, tipo } = await params;
  const kind = KINDS[tipo];
  if (!kind) notFound();
  const [me, t] = await Promise.all([getMe(), getTranslations()]);
  if (!can(me, "workOrders.create")) return <Forbidden what="signatures" />;
  let wo: WorkOrderDto;
  try {
    wo = await apiGet<WorkOrderDto>(`/work-orders/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const done = wo.signatures.some((s) => s.kind === kind);

  return (
    <>
      <BackLink href={`/ordenes/${wo.id}`}>{wo.code}</BackLink>
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-medium">{t(`enums.signatureDocument.${kind}`)}</h1>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Plate plate={wo.plate} serial={wo.serial} />
          <span>{wo.vehicleLabel}</span>
          <span className="text-muted-foreground">· {wo.customerName}</span>
        </p>
        <p className="text-muted-foreground">{wo.complaint}</p>
      </div>
      {done ? (
        <p className="text-muted-foreground">{t("signature.alreadySigned")}</p>
      ) : (
        <SignatureCapture
          endpoint={`/work-orders/${wo.id}/signatures`}
          back={`/ordenes/${wo.id}`}
          kind={kind}
          // ponytail: the text the customer signs stays in Spanish: the API stores it and prints it like that in the PDF.
          terms={SIGNATURE_TERMS[kind]}
          defaults={{ signerName: wo.customerName, odometer: wo.odometerIn }}
          hours={wo.vehicleKind === "MACHINE"}
        />
      )}
    </>
  );
}
