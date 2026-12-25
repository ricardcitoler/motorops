import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { can, type JobTemplateSummaryDto, type Page } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { JobTemplateActions } from "@/components/entity-actions";
import { Forbidden, Pagination } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { RowMenu } from "@/components/row-menu";
import { ListToolbar } from "@/components/section";
import { SearchBox } from "@/components/url-filters";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { jobTemplateFields } from "@/lib/entity-fields";
import { exportHref } from "@/lib/exports";
import { eur, formatMinutes } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { loadParams, serialize } from "@/lib/search-params";

export const generateMetadata = pageTitle("jobTemplates");

export default async function JobTemplatesPage({ searchParams }: PageProps<"/trabajos-predefinidos">) {
  const t = await getTranslations("jobTemplates");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <JobTemplates searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function JobTemplates({ searchParams }: Pick<PageProps<"/trabajos-predefinidos">, "searchParams">) {
  const params = await loadParams.list(searchParams);
  const { q, page } = params;
  const me = await getMe();
  const t = await getTranslations("jobTemplates");
  if (!can(me, "quotes.manage")) return <Forbidden what="jobTemplates" />;
  const manage = can(me, "workOrders.manage");
  const query = listQuery(params, me.organization.timezone);
  const data = await apiGet<Page<JobTemplateSummaryDto>>(`/job-templates?${query}`);

  return (
    <>
      <ListToolbar exportHref={exportHref("jobTemplates", query)}>
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        {manage && <CreateForm endpoint="/job-templates" schema="createJobTemplate" title={t("new")} openLabel={t("new")} successText={t("created")} redirectTo="/trabajos-predefinidos/{id}" fields={jobTemplateFields(t)} />}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(j) => j.id}
        empty={
          q ? (
            t("noMatch")
          ) : (
            <div className="grid justify-items-center gap-4">
              <div className="w-full">
                <EmptyState>{t("empty")}</EmptyState>
              </div>
              {manage && <ActionButton method="POST" path="/job-templates/base" label={t("loadBase")} icon="plus" variant="default" successText={t("baseLoaded")} />}
            </div>
          )
        }
        columns={[
          {
            header: t("name"),
            sort: "name",
            className: "min-w-48 whitespace-normal",
            cell: (j) => (
              <>
                <Link href={`/trabajos-predefinidos/${j.id}`} className="font-medium underline-offset-4 hover:underline">
                  {j.name}
                </Link>
                {j.description && <span className="block text-xs text-muted-foreground">{j.description}</span>}
              </>
            ),
          },
          { header: t("tasks"), kind: "number", cell: (j) => j.taskCount },
          { header: t("parts"), kind: "number", cell: (j) => j.partCount },
          { header: t("time"), kind: "number", cell: (j) => j.minutes > 0 && formatMinutes(j.minutes) },
          { header: t("price"), kind: "number", cell: (j) => eur.format(Number(j.price)) },
          {
            header: "",
            kind: "actions",
            show: manage,
            cell: (j) => (
              <RowMenu label={j.name}>
                <JobTemplateActions item={j} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.list("/trabajos-predefinidos", { ...params, page: p })} />
    </>
  );
}
