"use client";

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Actions menu at the end of a row: it holds the same `CreateForm`, `ActionButton` or links as a record page.
 * Native popover (Escape and a click outside close it, and the table does not clip it); the panels it opens live in <body>.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const t = useTranslations("common");
  const panel = () => document.getElementById(id)!;

  function place(trigger: HTMLElement) {
    const at = trigger.getBoundingClientRect();
    const { style } = panel();
    style.top = `${at.bottom + 4}px`;
    style.right = `${document.documentElement.clientWidth - at.right}px`;
    style.setProperty("--trigger-top", `${at.top}px`);
  }

  return (
    <>
      <Button variant="outline" aria-label={t("rowActions", { name: label })} popoverTarget={id} onClick={(e) => place(e.currentTarget)}>
        {t("actions")}
        <ChevronDown strokeWidth={1.75} aria-hidden />
      </Button>
      <div
        id={id}
        popover="auto"
        onToggle={(e) => {
          const el = e.currentTarget;
          if (e.newState !== "open") return;
          // If it does not fit below the row, above.
          if (el.getBoundingClientRect().bottom > window.innerHeight) el.style.top = `calc(var(--trigger-top) - ${el.offsetHeight + 4}px)`;
          // The position is fixed: scrolling the page closes it, instead of separating it from its row.
          // Only if what scrolls contains the row: a chat scrolling by itself alongside does not close anything.
          const close = (scroll: Event) => {
            if (!(scroll.target as Node).contains(el)) return;
            window.removeEventListener("scroll", close, true);
            el.hidePopover();
          };
          window.addEventListener("scroll", close, true);
        }}
        onClick={() => panel().hidePopover()}
        className="fixed inset-auto m-0 min-w-52 rounded-lg bg-popover p-1 text-left text-popover-foreground shadow-lg ring-1 ring-border"
      >
        <div className="grid text-sm [&>*]:w-full [&_[data-slot=button]]:h-10 [&_[data-slot=button]]:w-full [&_[data-slot=button]]:justify-start [&_[data-slot=button]]:border-0 [&_[data-slot=button]]:bg-transparent [&_[data-slot=button]]:text-sm [&_[data-slot=button]]:font-normal [&_[data-slot=button]]:shadow-none [&_[data-slot=button]:hover]:bg-muted [&_a]:flex [&_a]:h-10 [&_a]:items-center [&_a]:rounded-lg [&_a]:px-2.5 [&_a:hover]:bg-muted">
          {children}
        </div>
      </div>
    </>
  );
}
