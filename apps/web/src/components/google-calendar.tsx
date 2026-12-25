"use client";

import { useTranslations } from "next-intl";
import type { GoogleCalendarDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { buttonVariants } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";

const TOGGLES = ["syncAppointments", "syncEvents", "syncMaintenance"] as const;

/** Linking the user's own Google Calendar and what gets copied to it. */
export function GoogleCalendarPanel({ google, lastSync, result, showMaintenance }: { google: GoogleCalendarDto; lastSync: string | null; result: "vinculado" | "cancelado" | "error" | null; showMaintenance: boolean }) {
  const t = useTranslations("agenda");
  const { run, pending } = useApiAction();
  const { link } = google;
  // A normal link and not <Link>: it leaves the application towards Google.
  const connect = (label: string) => (
    <a href="/api/v1/google-calendar/connect" className={buttonVariants({ variant: "outline" })}>
      {label}
    </a>
  );
  return (
    <section aria-labelledby="google-calendar" className="grid max-w-3xl gap-3 rounded-xl bg-card p-5 text-sm ring-1 ring-border">
      <h2 id="google-calendar" className="text-base font-medium">Google Calendar</h2>
      {result && (!link || result !== "vinculado") && <p role="status">{t(`googleResult.${result}`)}</p>}
      {!google.configured ? (
        <p className="text-muted-foreground">{t("googleNotConfigured")}</p>
      ) : !link ? (
        <>
          <p className="text-muted-foreground">{t("googleIntro")}</p>
          <div>{connect(t("googleConnect"))}</div>
        </>
      ) : (
        <>
          <p>
            {link.email ? t("googleLinked", { email: link.email }) : t("googleLinkedNoEmail")}{" "}
            <span className="text-muted-foreground">{lastSync ? t("googleLastSync", { at: lastSync }) : t("googleFirstSync")}</span>
          </p>
          {link.error && <p className="text-destructive">{t(`googleError.${link.error}`)}</p>}
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-muted-foreground">{t("googleWhat")}</legend>
            {TOGGLES.filter((k) => k !== "syncMaintenance" || showMaintenance).map((k) => (
              <label key={k} className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  key={String(link[k])}
                  defaultChecked={link[k]}
                  disabled={pending}
                  onChange={async (e) => {
                    const box = e.currentTarget;
                    if (!(await run("PATCH", "/google-calendar", { [k]: box.checked }, { success: t("googleSaved") })).ok) box.checked = link[k];
                  }}
                />
                {t(k)}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-3">
            {link.error === "REAUTH" && connect(t("googleReconnect"))}
            <ActionButton method="DELETE" path="/google-calendar" label={t("googleDisconnect")} danger confirmText={t("googleDisconnectConfirm")} successText={t("googleDisconnected")} />
          </div>
        </>
      )}
    </section>
  );
}
