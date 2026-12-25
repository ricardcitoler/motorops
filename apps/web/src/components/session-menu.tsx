"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MeResponse } from "@motorops/shared";
import { DisplayMenu } from "@/components/display-menu";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { apiSend } from "@/lib/api.client";

/** Active workshop, switching workshop and signing out. */
export function SessionMenu({ me }: { me: MeResponse }) {
  const router = useRouter();
  const t = useTranslations();

  async function switchTo(organizationId: string) {
    const res = await apiSend("POST", "/auth/organization", { organizationId });
    if (res.ok) router.refresh();
  }

  async function logout() {
    await apiSend("POST", "/auth/logout");
    router.replace("/login");
  }

  const initials = me.user.name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] shrink-0 gap-3 border-t pt-3 text-sm">
      {me.memberships.length > 1 && (
          <NativeSelect aria-label={t("session.workshop")} className="w-full" value={me.organization.id} onChange={(e) => switchTo(e.target.value)}>
            {me.memberships.map((m) => (
              <NativeSelectOption key={m.organizationId} value={m.organizationId}>
                {m.organizationName}
              </NativeSelectOption>
            ))}
          </NativeSelect>
      )}
      <div className="flex items-center gap-2.5 px-2">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-background text-xs font-medium ring-1 ring-border">
          {initials}
        </span>
        <Link href="/mi-cuenta" title={t("password.account")} className="min-w-0 flex-1 underline-offset-4 hover:underline">
          <p className="truncate font-medium">{me.user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{me.role ? t(`enums.role.${me.role}`) : me.roleName}</p>
        </Link>
      </div>
      <div className="flex gap-2">
        <DisplayMenu />
        <Button variant="outline" className="flex-1" onClick={logout}>
          <LogOut strokeWidth={1.75} aria-hidden />
          {t("session.logout")}
        </Button>
      </div>
    </div>
  );
}
