import { getTranslations } from "next-intl/server";
import { PageTitle } from "@/components/page-title";
import { TabNav } from "@/components/tab-nav";

/** Invoices header: Invoices | Uninvoiced jobs. */
export async function InvoicesHeader({ current }: { current: "invoices" | "uninvoiced" }) {
  const t = await getTranslations("invoices");
  return (
    <>
      <PageTitle>{t("title")}</PageTitle>
      <TabNav
        label={t("title")}
        tabs={[
          { href: "/facturas", label: t("title"), active: current === "invoices" },
          { href: "/facturas/sin-facturar", label: t("tabUninvoiced"), active: current === "uninvoiced" },
        ]}
      />
    </>
  );
}
