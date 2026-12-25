"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Ask {
  text: string;
  confirmLabel: string;
  danger: boolean;
}

/** It closes when the reference is released: Next hides the previous page without unmounting it and a hidden modal would block the new one. */
function openModal(el: HTMLDialogElement) {
  if (!el.open) el.showModal();
  return () => el.close();
}

/**
 * Confirmation modal on a native `<dialog>` (trapped focus, Escape closes).
 * `ask()` returns a promise: true if confirmed.
 */
export function useConfirm() {
  const t = useTranslations("common");
  const resolver = useRef<(ok: boolean) => void>(null);
  const [ask, setAsk] = useState<Ask | null>(null);

  function confirm(text: string, { confirmLabel = t("confirm"), danger = false } = {}) {
    setAsk({ text, confirmLabel, danger });
    return new Promise<boolean>((resolve) => (resolver.current = resolve));
  }

  function close(ok: boolean) {
    setAsk(null);
    resolver.current?.(ok);
    resolver.current = null;
  }

  // In <body>: whoever asks may be in a row menu, which hides on choosing.
  const dialog = ask && createPortal(
    <dialog
      ref={openModal}
      aria-labelledby="confirm-text"
      onCancel={() => close(false)}
      onClick={(e) => e.target === e.currentTarget && close(false)}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl bg-popover p-0 text-popover-foreground shadow-xl ring-1 ring-border backdrop:bg-black/40"
    >
      <div className="grid gap-5 p-5">
        <div className="flex gap-3">
          {ask.danger && (
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive">
              <TriangleAlert className="size-4" strokeWidth={1.5} aria-hidden />
            </span>
          )}
          <p id="confirm-text" className="self-center text-sm whitespace-pre-line">
            {ask.text}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => close(false)}>
            {t("cancel")}
          </Button>
          <Button variant={ask.danger ? "danger" : "default"} autoFocus onClick={() => close(true)}>
            {ask.confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>,
    document.body,
  );

  return { confirm, dialog };
}
