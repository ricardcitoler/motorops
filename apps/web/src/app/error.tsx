"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { HealthResponse } from "@motorops/shared";
import { BreakdownPage } from "@/components/breakdown";
import { Button } from "@/components/ui/button";

const POLL_MS = 3000;

/**
 * Instead of Next's error: if the API does not respond, it says so and comes back on its own when it answers; if it does respond, it is a fault of
 * the page and can be retried. The inner screens use it too (`(app)/error.tsx`), keeping the menu.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  const [state, setState] = useState<"checking" | "down" | "failed">("checking");
  const code = error instanceof Error && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    let stopped = false;
    let wasDown = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      // With the database down, the API answers but with `degraded`.
      const up = await fetch("/api/v1/health", { cache: "no-store" })
        .then(async (r) => r.ok && ((await r.json()) as HealthResponse).status === "ok")
        .catch(() => false);
      if (stopped) return;
      if (up && wasDown) return window.location.reload();
      if (up) return setState("failed");
      wasDown = true;
      setState("down");
      timer = setTimeout(check, POLL_MS);
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [error]);

  if (state === "checking") return <div aria-busy className="min-h-40" />;
  const down = state === "down";
  return (
    <BreakdownPage kind={down ? "unplugged" : "jammed"} role="alert">
      <h1 className="text-3xl font-semibold text-balance">{t(down ? "downTitle" : "pageTitle")}</h1>
      <p className="text-base text-muted-foreground">{t(down ? "downText" : "pageText")}</p>
      {down && <p className="text-sm text-muted-foreground">{t("downHint")}</p>}
      {!down && code && <p className="font-mono text-xs text-muted-foreground">{t("code", { code })}</p>}
      <Button size="lg" className="mt-2" onClick={() => (down ? window.location.reload() : retry())}>
        {t("retry")}
      </Button>
    </BreakdownPage>
  );
}
