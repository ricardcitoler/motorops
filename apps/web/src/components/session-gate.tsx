"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { LoginForm } from "@/app/login/login-form";
import { Button } from "@/components/ui/button";
import { onSessionExpired } from "@/lib/api.client";

/** It closes when the reference is released, as in `confirm-dialog.tsx`. */
function openModal(el: HTMLDialogElement) {
  if (!el.open) el.showModal();
  return () => el.close();
}

/**
 * When the API answers that the session has expired, it asks for the password on top of whatever is open and the submission repeats itself.
 * One can only return with the same account and to the same workshop: what was half done cannot end up elsewhere.
 */
export function SessionGate({ email, organizationId }: { email: string; organizationId: string }) {
  const t = useTranslations("sessionExpired");
  const resolver = useRef<(entered: boolean) => void>(null);
  const [open, setOpen] = useState(false);

  useEffect(
    () =>
      onSessionExpired(() => {
        setOpen(true);
        return new Promise<boolean>((resolve) => (resolver.current = resolve));
      }),
    [],
  );

  function close(entered: boolean) {
    setOpen(false);
    resolver.current?.(entered);
    resolver.current = null;
  }

  if (!open) return null;
  return createPortal(
    <dialog
      ref={openModal}
      aria-labelledby="session-expired-title"
      onCancel={(e) => {
        e.preventDefault();
        close(false);
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl bg-popover p-0 text-popover-foreground shadow-xl ring-1 ring-border backdrop:bg-black/40"
    >
      <div className="grid gap-4 p-5">
        <div className="grid gap-1">
          <h2 id="session-expired-title" className="text-xl leading-tight font-semibold">
            {t("title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("text")}</p>
        </div>
        <LoginForm account={{ email, organizationId }} onEntered={() => close(true)} />
        <Button type="button" variant="ghost" onClick={() => close(false)}>
          {t("later")}
        </Button>
      </div>
    </dialog>,
    document.body,
  );
}
