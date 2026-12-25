import Link from "next/link";
import { House } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BreakdownPage, GoBack } from "@/components/breakdown";
import { buttonVariants } from "@/components/ui/button";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("notFound");

/** Address that does not exist or deleted record. Inside the application it is used by `(app)/not-found.tsx`, which keeps the menu. */
export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <BreakdownPage kind="missing">
      <h1 className="text-3xl font-semibold text-balance">{t("missingTitle")}</h1>
      <p className="text-base text-muted-foreground">{t("missingText")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          <House aria-hidden /> {t("home")}
        </Link>
        <GoBack />
      </div>
    </BreakdownPage>
  );
}
