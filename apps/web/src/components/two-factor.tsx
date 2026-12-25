"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { RecoveryCodesDto, TwoFactorSetupDto } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";

/** Enabling the second factor: password, linking the app with a code and keeping the recovery codes, which are only seen here. */
export function EnableTwoFactor() {
  const t = useTranslations("twoFactor");
  const common = useTranslations("common");
  const { run, pending } = useApiAction();
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<TwoFactorSetupDto | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const step = codes ? "codes" : setup ? "scan" : "password";

  function close() {
    setOpen(false);
    setSetup(null);
    setCodes(null);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get(step === "scan" ? "code" : "password"));
    if (step === "scan") {
      const res = await run("POST", "/auth/two-factor/enable", { code: value }, { success: t("enabled") });
      if (res.ok) setCodes((res.data as unknown as RecoveryCodesDto).recoveryCodes);
    } else {
      const res = await run("POST", "/auth/two-factor/setup", { password: value }, { refresh: false });
      if (res.ok) setSetup(res.data as unknown as TwoFactorSetupDto);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("enable")}
      </Button>
      <SideModal open={open} title={t(`${step}Title`)} description={t(`${step}Hint`)} onClose={close}>
        {codes ? (
          <div className="grid gap-5">
            <ul aria-label={t("codesTitle")} className="grid gap-2 rounded-lg bg-muted p-4 font-mono text-sm sm:grid-cols-2">
              {codes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button onClick={close}>{t("codesSaved")}</Button>
              <Button
                variant="outline"
                onClick={() =>
                  navigator.clipboard.writeText(codes.join("\n")).then(
                    () => toast.success(t("copied")),
                    () => toast.error(t("copyFailed")),
                  )
                }
              >
                <Copy strokeWidth={1.5} aria-hidden />
                {t("copy")}
              </Button>
            </div>
          </div>
        ) : (
          // The key empties the field when going from the password to the code.
          <form key={step} onSubmit={submit} className="grid gap-5">
            {setup && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- it is a data URL */}
                <img src={setup.qr} alt={t("qr")} className="size-52 rounded-lg bg-white" />
                <div className="grid gap-1 text-sm">
                  <p className="text-muted-foreground">{t("manual")}</p>
                  <code className="font-mono break-all select-all">{setup.secret.match(/.{4}/g)!.join(" ")}</code>
                </div>
              </>
            )}
            {setup ? (
              <FormField name="code" label={t("code")} hint={t("codeHint")}>
                <Input name="code" required minLength={6} maxLength={12} inputMode="numeric" autoComplete="one-time-code" autoFocus />
              </FormField>
            ) : (
              <FormField name="password" label={t("password")}>
                <Input name="password" type="password" required maxLength={256} autoComplete="current-password" autoFocus />
              </FormField>
            )}
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {t(setup ? "confirm" : "next")}
              </Button>
              <Button type="button" variant="outline" onClick={close}>
                {common("cancel")}
              </Button>
            </div>
          </form>
        )}
      </SideModal>
    </>
  );
}
