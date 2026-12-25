"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Side panel on a native `<dialog>` (trapped focus, Escape closes, a click outside closes): it slides in from the right and
 * moves nothing on the screen. It is mounted in <body> on opening, so it also works from a row menu (`RowMenu`), which
 * hides on choosing. New records and edits go here, instead of opening the form inside the page.
 */
export function SideModal({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Its own: the code reader opens on top of another panel.
  const titleId = useId();
  const t = useTranslations("common");

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // When changing page, Next hides it without unmounting it: a hidden modal would leave the next one blocked.
    return () => dialog.close();
  }, [open]);

  // On the server there is no <body> to mount it in: a panel open from the start appears on hydration.
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // That of a panel open on top, or of cancelling the choice of a file, also gets here.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="my-0 mr-0 ml-auto h-dvh max-h-none w-[min(34rem,100vw)] max-w-none bg-card p-0 text-card-foreground shadow-xl ring-1 ring-border backdrop:bg-black/40 open:animate-in open:slide-in-from-right open:duration-200"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div className="grid gap-1">
            <h2 id={titleId} className="text-xl leading-tight font-semibold">
              {title}
            </h2>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          <Button variant="ghost" aria-label={t("close")} onClick={onClose} className="-mt-1 -mr-2 shrink-0">
            <X strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </dialog>,
    document.body,
  );
}
