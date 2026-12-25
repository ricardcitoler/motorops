import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, type JobTemplateDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { BackLink } from "@/components/back-link";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { JobTemplateActions } from "@/components/entity-actions";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { RowMenu } from "@/components/row-menu";
import { Fact, Facts, SectionHead } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { ApiError, apiGet, getMe } from "@/lib/api.server";
import { jobTemplatePartFields, jobTemplateTaskFields } from "@/lib/entity-fields";
import { eur, formatMinutes, formatQty } from "@/lib/format";

export const generateMetadata = pageTitle("jobTemplate");

export default async function JobTemplatePage({ params }: PageProps<"/trabajos-predefinidos/[id]">) {
  const t = await getTranslations("jobTemplates");
  return (
    <section className="grid gap-8">
      <BackLink href="/trabajos-predefinidos">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <JobTemplate params={params} />
      </Suspense>
    </section>
  );
}

async function JobTemplate({ params }: Pick<PageProps<"/trabajos-predefinidos/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  if (!can(me, "quotes.manage")) return <Forbidden what="jobTemplates" />;
  const t = await getTranslations("jobTemplates");
  const manage = can(me, "workOrders.manage");
  let j: JobTemplateDto;
  try {
    j = await apiGet<JobTemplateDto>(`/job-templates/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const path = `/job-templates/${j.id}`;
  const money = (v: string) => eur.format(Number(v));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <PageTitle>{j.name}</PageTitle>
          {j.description && <p className="max-w-3xl whitespace-pre-line text-muted-foreground">{j.description}</p>}
        </div>
        {manage && (
          <div className="flex flex-wrap items-start gap-3">
            <JobTemplateActions item={j} detail />
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <Facts>
          <Fact label={t("time")}>{j.minutes > 0 ? formatMinutes(j.minutes) : null}</Fact>
          <Fact label={t("price")}>{money(j.price)}</Fact>
        </Facts>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("priceNote")}</p>
      </div>

      <div className="grid gap-3">
        <SectionHead title={t("tasks")} count={j.tasks.length}>
          {manage && <CreateForm endpoint={`${path}/tasks`} schema="jobTemplateTask" title={t("newTask")} openLabel={t("newTask")} openVariant="outline" successText={t("taskAdded")} fields={jobTemplateTaskFields(t)} />}
        </SectionHead>
        <DataTable
          label={t("tasks")}
          rows={j.tasks}
          rowKey={(x) => x.id}
          empty={t("noTasks")}
          columns={[
            { header: t("task"), className: "min-w-48 whitespace-normal", cell: (x) => x.description },
            { header: t("time"), kind: "number", cell: (x) => formatMinutes(x.estimatedMinutes) },
            { header: t("amount"), kind: "number", cell: (x) => money(x.net) },
            {
              header: "",
              kind: "actions",
              show: manage,
              cell: (x) => (
                <RowMenu label={x.description}>
                  <CreateForm method="PATCH" endpoint={`${path}/tasks/${x.id}`} schema="jobTemplateTask" title={t("editTask")} openLabel={t("editShort")} openVariant="outline" successText={t("saved")} fields={jobTemplateTaskFields(t, x)} />
                  <ActionButton method="DELETE" path={`${path}/tasks/${x.id}`} label={t("remove")} danger confirmText={t("removeConfirm", { name: x.description })} successText={t("removed")} />
                </RowMenu>
              ),
            },
          ]}
        />
      </div>

      <div className="grid gap-3">
        <SectionHead title={t("parts")} count={j.parts.length}>
          {manage && <CreateForm endpoint={`${path}/parts`} schema="jobTemplatePart" title={t("newPart")} openLabel={t("newPart")} openVariant="outline" successText={t("partAdded")} fields={jobTemplatePartFields(t)} />}
        </SectionHead>
        <DataTable
          label={t("parts")}
          rows={j.parts}
          rowKey={(x) => x.id}
          empty={t("noParts")}
          columns={[
            {
              header: t("part"),
              className: "min-w-48 whitespace-normal",
              cell: (x) => (
                <>
                  {can(me, "inventory.view") ? (
                    <Link href={`/inventario/${x.productId}`} className="font-mono underline-offset-4 hover:underline">
                      {x.sku}
                    </Link>
                  ) : (
                    <span className="font-mono">{x.sku}</span>
                  )}{" "}
                  {x.name}
                  {!x.active && (
                    <DotBadge tone="error" className="ml-2">
                      {t("retired")}
                    </DotBadge>
                  )}
                </>
              ),
            },
            { header: t("quantity"), kind: "number", cell: (x) => formatQty(x.quantity, x.unit) },
            { header: t("unitPrice"), kind: "number", cell: (x) => money(x.sellPrice) },
            { header: t("amount"), kind: "number", cell: (x) => money(x.net) },
            {
              header: "",
              kind: "actions",
              show: manage,
              cell: (x) => (
                <RowMenu label={x.sku}>
                  <CreateForm method="PATCH" endpoint={`${path}/parts/${x.id}`} schema="jobTemplatePart" title={t("editPart")} openLabel={t("editShort")} openVariant="outline" successText={t("saved")} fields={jobTemplatePartFields(t, x)} />
                  <ActionButton method="DELETE" path={`${path}/parts/${x.id}`} label={t("remove")} danger confirmText={t("removeConfirm", { name: x.name })} successText={t("removed")} />
                </RowMenu>
              ),
            },
          ]}
        />
      </div>
    </>
  );
}
