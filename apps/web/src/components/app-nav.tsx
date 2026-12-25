"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { isCurrent, NAV } from "@/lib/nav";

/** Side navigation: each area with its colour; the current page is filled with it. `hrefs`: the entries the user can see. */
export function AppNav({ hrefs }: { hrefs: string[] }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const nav = useRef<HTMLElement>(null);
  // The menu can be taller than the screen: the current entry is kept in view, unless someone is already scrolling it.
  useEffect(() => {
    if (nav.current?.parentElement?.scrollTop === 0) void nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  const sections = NAV.map((s) => ({ ...s, items: s.items.filter((i) => hrefs.includes(i.href)) })).filter((s) => s.items.length > 0);
  return (
    <nav ref={nav} aria-label={t("main")} className="grid gap-3 text-sm">
      {sections.map((section, i) => (
        <div key={section.label ?? i} className={`area-${section.area} grid gap-0.5`}>
          {section.label && <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t(section.label)}</p>}
          {section.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent(pathname, item) ? "page" : undefined}
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-2 py-1 text-foreground transition-colors hover:bg-muted aria-[current=page]:bg-(--area-soft) aria-[current=page]:font-semibold aria-[current=page]:shadow-[inset_4px_0_0_var(--area)] aria-[current=page]:pl-3"
            >
              <item.icon className="size-5 shrink-0 text-(--area)" strokeWidth={1.75} aria-hidden />
              {t(item.label)}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
