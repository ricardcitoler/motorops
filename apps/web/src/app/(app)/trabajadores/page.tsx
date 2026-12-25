import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { EmployeeActions } from "@/components/entity-actions";
import { Roles } from "@/components/roles";
import { RowMenu } from "@/components/row-menu";
import { employeeFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import { can, permissionsOf, ROLES, type CustomRoleDto, type EmployeeDto, type MembershipDto, type Page, type Permission } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { Forbidden, Pagination } from "@/components/list-page";
import { SearchBox } from "@/components/url-filters";
import { loadParams, serialize } from "@/lib/search-params";
import { listQuery } from "@/lib/list-query";
import { exportHref } from "@/lib/exports";
import { DotBadge } from "@/components/dot-badge";
import { apiGet, getMe } from "@/lib/api.server";
import { eur } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { TabNav } from "@/components/tab-nav";
import { ListToolbar } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("employees");

export default async function EmployeesPage({ searchParams }: PageProps<"/trabajadores">) {
  const t = await getTranslations("employees");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Employees searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const PATH = "/trabajadores";

async function Employees({ searchParams }: Pick<PageProps<"/trabajadores">, "searchParams">) {
  const params = await loadParams.employees(searchParams);
  const { pestana } = params;
  const me = await getMe();
  const t = await getTranslations("employees");
  if (!can(me, "employees.view")) return <Forbidden what="employees" />;
  const canUsers = can(me, "users.manage");

  return (
    <>
      {canUsers && (
        <TabNav
          label={t("tabs")}
          tabs={[
            { href: serialize.employees(PATH, { pestana: "trabajadores" }), label: t("tabEmployees"), active: pestana === "trabajadores" },
            { href: serialize.employees(PATH, { pestana: "accesos" }), label: t("tabAccess"), active: pestana === "accesos" },
            { href: serialize.employees(PATH, { pestana: "roles" }), label: t("tabRoles"), active: pestana === "roles" },
          ]}
        />
      )}
      {canUsers && pestana === "accesos" ? <Access params={params} /> : canUsers && pestana === "roles" ? <Roles /> : <Roster params={params} />}
    </>
  );
}

async function Roster({ params }: { params: Awaited<ReturnType<typeof loadParams.employees>> }) {
  const { q, page } = params;
  const me = await getMe();
  const t = await getTranslations("employees");
  const query = listQuery(params, me.organization.timezone);
  const data = await apiGet<Page<EmployeeDto>>(`/employees?${query}`);
  const showCost = can(me, "employees.viewCost");
  const canManage = can(me, "employees.manage");

  return (
    <>
      <ListToolbar exportHref={exportHref("employees", query)}>
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        {can(me, "employees.manage") && (
          <CreateForm
          endpoint="/employees" schema="createEmployee"
          title={t("new")}
          openLabel={t("new")}
          successText={t("created")}
          fields={employeeFields(t)}
          />
        )}
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(e) => e.id}
        empty={q ? t("noMatch") : t("empty")}
        columns={[
          { header: t("code"), sort: "code", className: "font-mono", cell: (e) => e.code },
          { header: t("name"), sort: "name", className: "font-medium", cell: (e) => e.name },
          { header: t("status"), cell: (e) => <DotBadge tone={e.active ? "done" : "off"}>{e.active ? t("active") : t("inactive")}</DotBadge> },
          { header: t("appAccess"), cell: (e) => (e.membershipId ? t("yes") : t("no")) },
          { header: t("costPerHour"), kind: "number", show: showCost, cell: (e) => e.hourlyCost && eur.format(Number(e.hourlyCost)) },
          {
            header: t("actions"),
            kind: "actions",
            show: canManage,
            cell: (e) => (
              <RowMenu label={e.name}>
                <EmployeeActions item={e} />
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.employees(PATH, { ...params, page: p })} />
    </>
  );
}

/** Access to the application: who signs in, with which role and which employee they are. */
async function Access({ params }: { params: Awaited<ReturnType<typeof loadParams.employees>> }) {
  const { q, page } = params;
  const me = await getMe();
  const t = await getTranslations("access");
  const role = await getTranslations("enums.role");
  const [data, own] = await Promise.all([apiGet<Page<MembershipDto>>(`/memberships?${listQuery(params, me.organization.timezone)}`), apiGet<CustomRoleDto[]>("/roles")]);
  // Only the roles one can grant are offered: those with no more permissions than one's own (the API decides).
  const within = (permissions: Permission[]) => permissions.every((p) => can(me, p));
  const roleOptions = [
    ...ROLES.filter((r) => (r === "ADMIN" ? me.role === "ADMIN" : within(permissionsOf({ role: r })))).map((r) => ({ value: r as string, label: role(r) })),
    ...own.filter((r) => within(r.permissions)).map((r) => ({ value: r.id, label: r.name })),
  ];

  return (
    <>
      <ListToolbar>
        <SearchBox label={t("search")} placeholder={t("searchPlaceholder")} />
        <CreateForm
          endpoint="/memberships"
          schema="createMembership"
          title={t("new")}
          openLabel={t("new")}
          successText={t("created")}
          fields={[
            { name: "email", label: t("email"), required: true, hint: t("emailHint") },
            { name: "name", label: t("name"), required: true },
            { name: "role", label: t("role"), type: "select", required: true, defaultValue: roleOptions.some((r) => r.value === "RECEPTION") ? "RECEPTION" : roleOptions[0]?.value, options: roleOptions },
            { name: "password", label: t("password"), hint: t("passwordHint") },
            { name: "employeeId", label: t("employee"), type: "picker", picker: "employee", hint: t("employeeHint") },
          ]}
        />
      </ListToolbar>
      <DataTable
        rows={data.items}
        rowKey={(m) => m.id}
        empty={q ? t("noMatch") : t("empty")}
        columns={[
          {
            header: t("name"),
            className: "font-medium",
            cell: (m) => (
              <>
                {m.name}
                {m.self && <span className="text-muted-foreground"> · {t("you")}</span>}
              </>
            ),
          },
          { header: t("email"), className: "font-mono text-xs", cell: (m) => m.email },
          { header: t("role"), cell: (m) => (m.role ? role(m.role) : m.customRole?.name) },
          { header: t("employee"), cell: (m) => m.employeeName },
          { header: t("status"), cell: (m) => <DotBadge tone={m.pending ? "wait" : m.active ? "done" : "off"}>{m.pending ? t("pending") : m.active ? t("active") : t("inactive")}</DotBadge> },
          {
            header: t("actions"),
            kind: "actions",
            cell: (m) => (
              <RowMenu label={m.name}>
                <CreateForm
                  method="PATCH"
                  endpoint={`/memberships/${m.id}`}
                  schema="updateMembership"
                  title={t("edit", { name: m.name })}
                  openLabel={t("editShort")}
                  openVariant="outline"
                  successText={t("saved")}
                  fields={[
                    ...(m.pending ? [] : [{ name: "name", label: t("name"), required: true, defaultValue: m.name }]),
                    ...(m.self ? [] : [{ name: "role", label: t("role"), type: "select" as const, required: true, defaultValue: m.role ?? m.customRole?.id, options: roleOptions }]),
                    { name: "employeeId", label: t("employee"), type: "picker", picker: "employee", defaultValue: m.employeeId ?? "", pickerLabel: m.employeeName ?? undefined, hint: t("employeeHint") },
                    ...(m.self || m.pending ? [] : [{ name: "password", label: t("newPassword"), hint: t("newPasswordHint") }]),
                  ]}
                />
                {m.pending && <ActionButton method="POST" path={`/memberships/${m.id}/invitation`} label={t("resend")} icon="send" variant="ghost" successText={t("resent")} />}
                {m.twoFactor && !m.self && (
                  <ActionButton
                    method="DELETE"
                    path={`/memberships/${m.id}/two-factor`}
                    label={t("removeTwoFactor")}
                    icon="lock"
                    variant="ghost"
                    confirmText={t("removeTwoFactorConfirm", { name: m.name })}
                    successText={t("twoFactorRemoved")}
                  />
                )}
                {!m.self &&
                  (m.active || m.pending ? (
                    <ActionButton
                      method="PATCH"
                      path={`/memberships/${m.id}`}
                      body={{ active: false }}
                      label={t("revoke")}
                      danger
                      confirmText={t("revokeConfirm", { name: m.name })}
                      successText={t("revoked")}
                    />
                  ) : (
                    <ActionButton
                      method="PATCH"
                      path={`/memberships/${m.id}`}
                      body={{ active: true }}
                      label={t("restore")}
                      icon="restore"
                      variant="ghost"
                      successText={t("restored")}
                    />
                  ))}
              </RowMenu>
            ),
          },
        ]}
      />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.employees(PATH, { ...params, page: p })} />
    </>
  );
}
