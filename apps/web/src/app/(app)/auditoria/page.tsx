import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, type AuditEventDto, type Page } from "@motorops/shared";
import { Forbidden, Pagination } from "@/components/list-page";
import { loadParams, serialize } from "@/lib/search-params";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("audit");

const LINKS: Record<string, string> = { WorkOrder: "/ordenes/", Quote: "/presupuestos/", Invoice: "/facturas/", Product: "/inventario/", SupplierInvoice: "/compras/facturas/", MachineOffer: "/ofertas/" };

export default async function AuditPage({ searchParams }: PageProps<"/auditoria">) {
  const t = await getTranslations("audit");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Audit searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const describe = (value: unknown) =>
  value && typeof value === "object"
    ? Object.entries(value)
        .map(([k, v]) => `${k}: ${v ?? "—"}`)
        .join(" · ")
    : "";

async function Audit({ searchParams }: Pick<PageProps<"/auditoria">, "searchParams">) {
  const { page } = await loadParams.list(searchParams);
  const me = await getMe();
  const [t, tq] = await Promise.all([getTranslations("audit"), getTranslations("quotes")]);
  if (!can(me, "audit.view")) return <Forbidden what="audit" />;
  const data = await apiGet<Page<AuditEventDto>>(`/audit-events?page=${page}&pageSize=50`);
  const timeZone = me.organization.timezone;

  return (
    <>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <DataTable
        rows={data.items}
        rowKey={(e) => e.id}
        empty={t("empty")}
        columns={[
          { header: t("date"), className: "tabular-nums", cell: (e) => formatDateTime(e.at, timeZone) },
          { header: t("who"), cell: (e) => e.actorName ?? tq("byCustomerLink") },
          {
            header: t("operation"),
            cell: (e) => {
              const link = LINKS[e.resourceType];
              const resource = t.has(`resources.${e.resourceType}` as never) ? t(`resources.${e.resourceType}` as never) : e.resourceType;
              return (
                <>
                  {t.has(`actions.${e.action}` as never) ? t(`actions.${e.action}` as never) : e.action}
                  <span className="text-muted-foreground">
                    {" · "}
                    {link ? (
                      <a href={`${link}${e.resourceId}`} className="underline-offset-4 hover:underline">
                        {resource}
                      </a>
                    ) : (
                      resource
                    )}
                  </span>
                </>
              );
            },
          },
          {
            header: t("detail"),
            className: "max-w-md whitespace-normal text-sm",
            cell: (e) => (
              <>
                {e.reason && <p>{t("reason", { reason: e.reason })}</p>}
                {e.before != null && <p className="text-muted-foreground">{t("before", { value: describe(e.before) })}</p>}
                {e.after != null && (
                  <p className="text-muted-foreground">
                    {t(e.before != null ? "after" : "data", { value: describe(e.after) })}
                  </p>
                )}
              </>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.list("/auditoria", { page: p })} />
    </>
  );
}
