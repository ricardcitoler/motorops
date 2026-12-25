"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { navItemOf } from "@/lib/nav";
import { cn } from "@/lib/utils";

/**
 * Page title with its area's icon and colour (the same as in the menu, see `lib/nav.ts`), to know where one is
 * at a glance. On each section's main screen it adds a line saying what it is for.
 */
export function PageTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations("pageHints");
  const found = navItemOf(pathname);
  const hint = found?.item.href === pathname ? found.item.hint : undefined;
  return (
    <div className={cn("flex min-w-0 items-center gap-3.5", found && `area-${found.area}`)}>
      {found && (
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-xl bg-(--area-soft) text-(--area)">
          <found.item.icon className="size-6" strokeWidth={1.75} />
        </span>
      )}
      <div className="grid min-w-0 gap-0.5">
        <h1 className={cn("text-[1.75rem] leading-tight font-semibold", className)}>{children}</h1>
        {hint && <p className="text-sm text-muted-foreground">{t(hint)}</p>}
      </div>
    </div>
  );
}
