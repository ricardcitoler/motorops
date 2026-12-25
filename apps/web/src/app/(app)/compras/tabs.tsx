import { PageTitle } from "@/components/page-title";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TabNav } from "@/components/tab-nav";
import { buttonVariants } from "@/components/ui/button";

/** Purchasing header: Orders | Delivery notes | Supplier invoices. */
export async function PurchasesHeader({ current }: { current: "orders" | "notes" | "invoices" }) {
  const t = await getTranslations("purchases");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>{t("title")}</PageTitle>
        <Link href="/proveedores" className={buttonVariants({ variant: "outline" })}>
          {t("suppliers")}
        </Link>
      </div>
      <TabNav
        label={t("title")}
        tabs={[
          { href: "/compras", label: t("tabOrders"), active: current === "orders" },
          { href: "/compras/albaranes", label: t("tabNotes"), active: current === "notes" },
          { href: "/compras/facturas", label: t("tabInvoices"), active: current === "invoices" },
        ]}
      />
    </>
  );
}
