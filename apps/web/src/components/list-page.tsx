import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Messages } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** Previous and next; `href` gives each page's link (with `serialize` from `lib/search-params.ts`). */
export function Pagination({ page, total, pageSize, href }: { page: number; total: number; pageSize: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const t = useTranslations("common");
  if (pages === 1) return null;
  return (
    <nav aria-label={t("pagination")} className="flex items-center gap-4 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className={buttonVariants({ variant: "outline" })}>
          {t("previous")}
        </Link>
      )}
      <span className="text-muted-foreground tabular-nums">
        {t("pageOf", { page, pages })}
      </span>
      {page < pages && (
        <Link href={href(page + 1)} className={buttonVariants({ variant: "outline" })}>
          {t("next")}
        </Link>
      )}
    </nav>
  );
}

export function Forbidden({ what }: { what: keyof Messages["forbidden"] }) {
  const t = useTranslations("forbidden");
  return (
    <Alert>
      <AlertDescription>{t(what)}</AlertDescription>
    </Alert>
  );
}
