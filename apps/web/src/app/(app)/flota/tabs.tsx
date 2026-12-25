import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can } from "@motorops/shared";
import { getMe } from "@/lib/api.server";
import { TabNav } from "@/components/tab-nav";

type Props = { current: "machines" | "availability" | "contracts" };

/** Machines | Contracts: the fleet views each role sees (the mechanic, without contracts). */
export function FleetTabs(props: Props) {
  return (
    <Suspense>
      <Tabs {...props} />
    </Suspense>
  );
}

async function Tabs({ current }: Props) {
  const [me, t] = await Promise.all([getMe(), getTranslations("fleet")]);
  return (
    <TabNav
      label={t("title")}
      tabs={[
        { href: "/flota", label: t("machinesTab"), active: current === "machines" },
        { href: "/flota/disponibilidad", label: t("availabilityTab"), active: current === "availability" },
        ...(can(me, "fleet.viewContracts") ? [{ href: "/flota/contratos", label: t("contractsTab"), active: current === "contracts" }] : []),
      ]}
    />
  );
}
