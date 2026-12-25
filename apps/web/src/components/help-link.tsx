"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { helpOf } from "@/lib/help";
import { cn } from "@/lib/utils";

const never = () => () => {};

/** Opens what the wiki says about the screen being viewed, in another tab so as not to lose anything half done. It is removed in "Pantalla" (Display). */
export function HelpLink() {
  const t = useTranslations("nav");
  const help = helpOf(usePathname(), useLocale());
  // Only in the browser: the page's frame may arrive prepared for another route, and the link would then be that one's.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  if (!help || !inBrowser) return null;
  return (
    <Link href={help.href} target="_blank" prefetch={false} aria-label={t("pageHelp")} title={t("pageHelp")} className={cn(buttonVariants({ variant: "ghost" }), "help-link size-10")}>
      <CircleHelp strokeWidth={1.75} className="size-5" aria-hidden />
    </Link>
  );
}
