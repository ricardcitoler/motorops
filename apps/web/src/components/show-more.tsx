"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shows the first 5 rows of the table or list it wraps and a button to unfold the rest. */
export function ShowMore({ total, children }: { total: number; children: ReactNode }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className={cn("grid grid-cols-1 gap-2", !open && "[&_tbody>tr:nth-child(n+6)]:hidden [&_ul>li:nth-child(n+6)]:hidden")}>
      {children}
      {total > 5 && (
        <Button
          variant="ghost"
          aria-expanded={open}
          className="justify-self-center text-muted-foreground"
          onClick={() => {
            // When folding from the end, it goes back to the start of the table instead of leaving the page somewhere else.
            if (open && box.current!.getBoundingClientRect().top < 0) box.current!.scrollIntoView();
            setOpen(!open);
          }}
        >
          {open ? t("showLess") : t("showMore")}
          <ChevronDown className={cn("size-4", open && "rotate-180")} strokeWidth={1.5} aria-hidden />
        </Button>
      )}
    </div>
  );
}
