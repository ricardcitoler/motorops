import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { renderMarkdown } from "@/lib/markdown";
import { wikiPage, wikiPages } from "@motorops/shared";
import { readWikiPage } from "@/lib/wiki";
import { ScrollToHash } from "@/components/scroll-to-hash";
import { Forbidden } from "@/components/list-page";
import { getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("wiki");

export default async function WikiSlugPage({ params }: PageProps<"/wiki/[slug]">) {
  const t = await getTranslations("wiki");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <WikiContent params={params} />
      </Suspense>
    </section>
  );
}

async function WikiContent({ params }: Pick<PageProps<"/wiki/[slug]">, "params">) {
  const { slug } = await params;
  const page = wikiPage(slug);
  if (!page) notFound();
  const me = await getMe();
  const pages = wikiPages(me.role);
  // Entering by URL a page the role does not see: normal menu and a notice in the article's place.
  const allowed = pages.some((p) => p.slug === slug);
  const [t, locale] = await Promise.all([getTranslations("wiki"), getLocale()]);
  const markdown = allowed ? await readWikiPage(page.file, locale) : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      {/* self-start: otherwise the grid stretches the nav to the article's height and each link takes up a huge block. */}
      <nav aria-label={t("pages")} className="grid gap-0.5 self-start text-sm lg:sticky lg:top-6">
        {pages.map((p) => (
          <Link
            key={p.slug}
            href={`/wiki/${p.slug}`}
            aria-current={p.slug === slug ? "page" : undefined}
            className="rounded-md px-2 py-1.5 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
          >
            {locale === "en" ? p.titleEn : p.title}
          </Link>
        ))}
      </nav>
      <div className="grid max-w-2xl gap-4">{markdown === null ? <Forbidden what="wiki" /> : renderMarkdown(markdown)}</div>
      <ScrollToHash />
    </div>
  );
}
