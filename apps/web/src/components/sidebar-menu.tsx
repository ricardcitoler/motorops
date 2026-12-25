"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Sidebar: fixed from `md`; on a phone only the header stays and the rest opens with the menu button. */
export function SidebarMenu({ brand, notices, children }: { brand: React.ReactNode; notices?: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  // The page it was opened on is stored: on navigating, the menu is closed without needing an effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  return (
    <aside
      className="flex flex-col gap-4 border-b bg-sidebar px-4 py-3 md:sticky md:top-0 md:h-dvh md:w-64 md:shrink-0 md:border-r md:border-b-0 md:py-4"
      onKeyDown={(e) => e.key === "Escape" && setOpenAt(null)}
      // Pressing the link of the page one is already on also closes it.
      onClick={(e) => (e.target as HTMLElement).closest("a") && setOpenAt(null)}
    >
      <div className="flex items-center gap-1">
        {brand}
        <span className="ml-auto" />
        {notices}
        <Button variant="ghost" className="size-10 md:hidden" aria-expanded={open} aria-controls="sidebar-content" aria-label={t(open ? "closeMenu" : "openMenu")} onClick={() => setOpenAt(open ? null : pathname)}>
          {open ? <X strokeWidth={1.5} aria-hidden /> : <Menu strokeWidth={1.5} aria-hidden />}
        </Button>
      </div>
      <div id="sidebar-content" className={cn("min-h-0 flex-1 flex-col gap-4 pb-2 md:flex md:pb-0", open ? "flex" : "hidden")}>
        {children}
      </div>
    </aside>
  );
}
