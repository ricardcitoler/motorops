import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";

/** Downloads a list as CSV for Excel (`exportHref` in lib/exports). */
export function ExportLink({ href, label }: { href: string; label?: string }) {
  const t = useTranslations("export");
  return (
    <a href={href} download title={t("hint")} className={buttonVariants({ variant: "outline" })}>
      <Download strokeWidth={1.5} aria-hidden />
      {label ?? t("label")}
    </a>
  );
}
