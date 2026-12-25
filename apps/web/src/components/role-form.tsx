"use client";

import { useState } from "react";
import { Copy, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { PERMISSION_KEYS, PERMISSION_REQUIRES, withRequired, type Permission } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";

type Group = "customers" | "vehicles" | "appointments" | "workOrders" | "time" | "inventory" | "purchases" | "billing" | "notifications" | "courtesy" | "fleet" | "employees" | "admin";
/** Section for each family of permissions; those not listed (settings, audit…) go under "Administration". */
const GROUP: Record<string, Group> = {
  customers: "customers", vehicles: "vehicles", appointments: "appointments", workOrders: "workOrders", attachments: "workOrders", time: "time",
  shifts: "time", inventory: "inventory", purchases: "purchases", payables: "purchases", billing: "billing", quotes: "billing", invoices: "billing",
  payments: "billing", notifications: "notifications", courtesy: "courtesy", fleet: "fleet", employees: "employees", users: "employees",
};
const groupOf = (p: Permission): Group => GROUP[p.split(".")[0]] ?? "admin";
// In GROUP's order, with Administration at the end.
const GROUPS = [...new Set([...Object.values(GROUP), "admin" as const])].map((group) => [group, PERMISSION_KEYS.filter((p) => groupOf(p) === group)] as const);

/** Removing a permission also removes those that are useless without it. */
const without = (selected: Permission[], removed: Permission): Permission[] =>
  selected.filter((p) => p !== removed && !withRequired([p]).includes(removed));

/** Creating, copying or editing a custom role. `mine`: one can only grant the permissions one has. */
export function RoleForm({ mode, id, name = "", permissions = [], mine }: { mode: "new" | "copy" | "edit"; id?: string; name?: string; permissions?: Permission[]; mine: Permission[] }) {
  const t = useTranslations("roles");
  const label = useTranslations("permissions");
  const common = useTranslations("common");
  const { run, pending } = useApiAction();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Permission[]>([]);
  const Icon = { new: Plus, copy: Copy, edit: Pencil }[mode];

  function start() {
    setTitle(mode === "copy" ? t("copyName", { name }) : name);
    setSelected(mode === "copy" ? permissions.filter((p) => mine.includes(p)) : permissions);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await run(mode === "edit" ? "PATCH" : "POST", mode === "edit" ? `/roles/${id}` : "/roles", { name: title, permissions: selected }, { success: t("saved") });
    if (res.ok) setOpen(false);
  }

  return (
    <>
      <Button variant={mode === "new" ? "default" : "outline"} onClick={start}>
        <Icon strokeWidth={1.5} aria-hidden />
        {t(mode)}
      </Button>
      <SideModal open={open} title={mode === "edit" ? t("editTitle", { name }) : t("new")} description={t("formHint")} onClose={() => setOpen(false)}>
        <form onSubmit={save} className="grid gap-6">
          <FormField name="name" label={t("name")}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={60} placeholder={t("namePlaceholder")} />
          </FormField>
          {GROUPS.map(([group, items]) => (
            <fieldset key={group} className="grid gap-1">
              <legend className="mb-1 text-sm font-medium">{label(`groups.${group}`)}</legend>
              {items.map((p) => (
                <label key={p} className="flex items-start gap-2.5 rounded-md py-1 text-sm has-disabled:text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-foreground"
                    checked={selected.includes(p)}
                    disabled={!mine.includes(p) || PERMISSION_REQUIRES[p]?.some((r) => !mine.includes(r))}
                    onChange={(e) => setSelected(e.target.checked ? withRequired([...selected, p]) : without(selected, p))}
                  />
                  {label(`items.${p}`)}
                </label>
              ))}
            </fieldset>
          ))}
          <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-between gap-3 border-t bg-card px-5 py-4">
            <p className="text-sm text-muted-foreground tabular-nums">{t("count", { n: selected.length, total: PERMISSION_KEYS.length })}</p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                {common("cancel")}
              </Button>
              <Button type="submit" disabled={pending || !selected.length || !title.trim()}>
                {common("save")}
              </Button>
            </div>
          </div>
        </form>
      </SideModal>
    </>
  );
}
