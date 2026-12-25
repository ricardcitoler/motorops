"use client";

import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { ActionButton } from "@/components/actions";
import { toJpeg } from "@/components/attachment-actions";
import { SectionHead } from "@/components/section";
import { Button } from "@/components/ui/button";
import { WorkshopLogo } from "@/components/workshop-logo";
import { useApiAction } from "@/hooks/use-api-action";

export function LogoSettings({ version, name }: { version: string | null; name: string }) {
  const t = useTranslations("settings");
  const input = useRef<HTMLInputElement>(null);
  const { run, pending, fail } = useApiAction();

  async function upload(original: File) {
    const file = await toJpeg(original, 600).catch(() => null);
    if (!file) return fail(t("logoUnreadable"));
    const body = new FormData();
    body.append("file", file);
    await run("PUT", "/organization/logo", body, { success: t("logoSaved") });
  }

  return (
    <div className="grid gap-3">
      <SectionHead title={t("logo")}>
        <div className="flex flex-wrap justify-end gap-2">
        <input
          ref={input}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp"
          aria-label={t("logoAdd")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        {version && <ActionButton method="DELETE" path="/organization/logo" label={t("logoRemove")} danger confirmText={t("logoRemoveConfirm")} successText={t("logoRemoved")} />}
        <Button variant="outline" disabled={pending} onClick={() => input.current?.click()}>
          <ImagePlus strokeWidth={1.5} aria-hidden />
          {t(version ? "logoChange" : "logoAdd")}
        </Button>
        </div>
      </SectionHead>
      {version ? (
        <div className="flex h-20">
          <WorkshopLogo src={`/api/v1/organization/logo?v=${version}`} name={name} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("logoNone")}</p>
      )}
      <p className="text-sm text-muted-foreground">{t("logoHint")}</p>
    </div>
  );
}
