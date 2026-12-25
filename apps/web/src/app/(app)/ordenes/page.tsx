import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { workOrderFields } from "@/lib/entity-fields";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { can, WORK_ORDER_STATUSES, type EmployeeDto, type Page, type WorkOrderStatus, type WorkOrderSummaryDto } from "@motorops/shared";
import { Forbidden, Pagination } from "@/components/list-page";
import { DateRangeFilter, QuerySelect, SearchBox } from "@/components/url-filters";
import { loadParams, serialize } from "@/lib/search-params";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { WorkOrdersTable } from "@/components/work-orders";
import { EmptyState } from "@/components/empty-state";
import { CreateForm } from "@/components/create-form";
import { ReceptionForm } from "@/components/reception-form";
import { ListToolbar } from "@/components/section";
import { Segmented } from "@/components/segmented";
import { Board } from "./_board";
import { apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("workOrders");

export default async function WorkOrdersPage({ searchParams }: PageProps<"/ordenes">) {
  const t = await getTranslations("workOrders");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <WorkOrders searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function WorkOrders({ searchParams }: Pick<PageProps<"/ordenes">, "searchParams">) {
  const params = await loadParams.workOrders(searchParams);
  const { page, estado, vista, mecanico } = params;
  const board = vista === "tablero";
  const me = await getMe();
  const t = await getTranslations("workOrders");
  const status_ = await getTranslations("enums.workOrderStatus");
  const priority = await getTranslations("enums.priority");
  if (!can(me, "workOrders.view")) return <Forbidden what="workOrders" />;

  // "abiertas" (open, the default), "todas" (all) or a specific status.
  const status = WORK_ORDER_STATUSES.includes(estado as WorkOrderStatus) ? estado : undefined;
  const byState: Record<string, string> = status ? { status } : estado === "todas" ? {} : estado === "retrasadas" ? { late: "true" } : estado === "sin-entregar" ? { finished: "older" } : { open: "true" };
  const who: Record<string, string> = mecanico ? { employeeId: mecanico } : {};
  const timeZone = me.organization.timezone;
  // What was completed more than a week ago does not pile up among the open ones: it is counted separately. When searching, everything comes up.
  const recent: Record<string, string> = (board || estado === "abiertas") && !params.q ? { finished: "recent" } : {};
  // The board always shows the open ones, from the nearest promised date to the furthest.
  const query = listQuery(board ? { ...params, page: 1, orden: "promised", dir: "asc", desde: null, hasta: null } : params, timeZone, board ? { open: "true", pageSize: "100", ...recent, ...who } : { ...byState, ...recent, ...who });
  const filterTeam = can(me, "workOrders.viewAll") && can(me, "appointments.view");
  const create = can(me, "workOrders.create");
  const [data, employees, older] = await Promise.all([
    apiGet<Page<WorkOrderSummaryDto>>(`/work-orders?${query}`),
    filterTeam ? apiGet<Page<Pick<EmployeeDto, "id" | "name">>>("/agenda-employees?pageSize=100") : null,
    // How many are left out, with the same mechanic filter.
    recent.finished ? apiGet<Page<WorkOrderSummaryDto>>(`/work-orders?${new URLSearchParams({ finished: "older", pageSize: "1", ...who })}`).then((p) => p.total) : 0,
  ]);

  return (
    <>
      {!can(me, "workOrders.viewAll") && <p className="text-sm text-muted-foreground">{t("mechanicHint")}</p>}
      <ListToolbar exportHref={exportHref("workOrders", query)}>
        <div className="flex flex-wrap items-end gap-2">
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} className="w-full max-w-sm" />
        {!board && <QuerySelect
          param="estado"
          label={t("status")}
          defaultValue="abiertas"
          options={[{ value: "abiertas", label: t("open") }, { value: "retrasadas", label: t("late") }, { value: "sin-entregar", label: t("older") }, { value: "todas", label: t("all") }, ...WORK_ORDER_STATUSES.map((s) => ({ value: s, label: status_(s) }))]}
        />}
        {employees && (
          <QuerySelect
            param="mecanico"
            label={t("mechanic")}
            defaultValue=""
            options={[{ value: "", label: t("everyMechanic") }, { value: "none", label: t("unassigned") }, ...employees.items.map((e) => ({ value: e.id, label: e.name }))]}
          />
        )}
        {!board && <DateRangeFilter />}
        </div>
        <div className="flex flex-wrap gap-2">
        {create && can(me, "vehicles.manage") && <ReceptionForm newCustomers={can(me, "customers.manage")} timeZone={timeZone} />}
        {create && (
          <CreateForm
            endpoint="/work-orders" schema="createWorkOrder"
            title={t("new")}
            openLabel={t("new")}
            openVariant={can(me, "vehicles.manage") ? "outline" : undefined}
            successText={t("created")}
            redirectTo="/ordenes/{id}"
            timeZone={timeZone}
            fields={workOrderFields(t, priority as (v: string) => string, timeZone)}
          />
        )}
        </div>
      </ListToolbar>
      <div className="flex">
        <Segmented
          label={t("view")}
          options={(["lista", "tablero"] as const).map((v) => ({ href: serialize.workOrders("/ordenes", { ...params, vista: v, page: 1 }), label: t(v === "lista" ? "list" : "board"), active: v === vista }))}
        />
      </div>
      {older > 0 && (
        <p className="text-sm">
          <span className="text-signal">{t("olderFinished", { n: older })}</span>{" "}
          <Link href={serialize.workOrders("/ordenes", { estado: "sin-entregar", mecanico })} className="underline underline-offset-4">
            {t("olderShow")}
          </Link>
        </p>
      )}
      {data.items.length === 0 ? (
        <EmptyState>{t("noMatch")}</EmptyState>
      ) : board ? (
        <Board data={data} timeZone={timeZone} />
      ) : (
        <WorkOrdersTable items={data.items} timeZone={me.organization.timezone} sortable manage={can(me, "workOrders.manage")} />
      )}
      {!board && <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.workOrders("/ordenes", { ...params, page: p })} />}
    </>
  );
}
