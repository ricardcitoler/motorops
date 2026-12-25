import { getTranslations } from "next-intl/server";
import { PERMISSION_KEYS, rolePermissions, ROLES, type CustomRoleDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { RoleForm } from "@/components/role-form";
import { RowMenu } from "@/components/row-menu";
import { apiGet, getMe } from "@/lib/api.server";

/** Built-in roles (fixed) and the workshop's custom ones, with what each can do. */
export async function Roles() {
  const [{ permissions: mine }, own, t, role] = await Promise.all([getMe(), apiGet<CustomRoleDto[]>("/roles"), getTranslations("roles"), getTranslations("enums.role")]);
  const rows = [
    ...own.map((r) => ({ ...r, own: true })),
    ...ROLES.map((r) => ({ id: r, name: role(r), permissions: rolePermissions(r), members: null, own: false })),
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-prose text-sm text-muted-foreground">{t("intro")}</p>
        <RoleForm mode="new" mine={mine} />
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        empty={null}
        columns={[
          { header: t("name"), className: "font-medium", cell: (r) => r.name },
          { header: t("type"), cell: (r) => <DotBadge tone={r.own ? "done" : "idle"}>{t(r.own ? "own" : "builtIn")}</DotBadge> },
          { header: t("permissions"), kind: "number", cell: (r) => t("count", { n: r.permissions.length, total: PERMISSION_KEYS.length }) },
          { header: t("members"), kind: "number", cell: (r) => r.members },
          {
            header: t("actions"),
            kind: "actions",
            cell: (r) => (
              <RowMenu label={r.name}>
                {r.own && r.permissions.every((p) => mine.includes(p)) && <RoleForm mode="edit" id={r.id} name={r.name} permissions={r.permissions} mine={mine} />}
                <RoleForm mode="copy" name={r.name} permissions={r.permissions} mine={mine} />
                {r.own && !r.members && (
                  <ActionButton method="DELETE" path={`/roles/${r.id}`} label={t("delete")} danger confirmText={t("deleteConfirm", { name: r.name })} successText={t("deleted")} />
                )}
              </RowMenu>
            ),
          },
        ]}
      />
    </>
  );
}
