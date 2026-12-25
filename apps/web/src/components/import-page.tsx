import Link from "next/link";
import { Suspense } from "react";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { can, IMPORTS, type ImportKind } from "@motorops/shared";
import { BackLink } from "@/components/back-link";
import { CsvImport } from "@/components/csv-import";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { buttonVariants } from "@/components/ui/button";
import { getMe } from "@/lib/api.server";

/** "Import" button in a list's row: leads to its `importar` page. */
export function ImportLink({ href }: { href: string }) {
  const t = useTranslations("import");
  return (
    <Link href={href} className={buttonVariants({ variant: "outline" })}>
      <Upload strokeWidth={1.5} aria-hidden />
      {t("label")}
    </Link>
  );
}

/** Import page of a list; `children`, whatever goes between the title and the form. */
export async function ImportPage({ kind, listHref, children }: { kind: ImportKind; listHref: string; children?: React.ReactNode }) {
  const t = await getTranslations("import");
  return (
    <section className="grid gap-6">
      <BackLink href={listHref}>{t(`back.${kind}`)}</BackLink>
      <PageTitle>{t(`titles.${kind}`)}</PageTitle>
      {children}
      <Suspense>
        <Allowed kind={kind} listHref={listHref} />
      </Suspense>
    </section>
  );
}

async function Allowed({ kind, listHref }: { kind: ImportKind; listHref: string }) {
  if (!can(await getMe(), IMPORTS[kind].permission)) return <Forbidden what="imports" />;
  // With `key`, switching between vehicles and machines starts from scratch.
  return <CsvImport key={kind} kind={kind} listHref={listHref} />;
}
