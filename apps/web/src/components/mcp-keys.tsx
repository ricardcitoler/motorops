"use client";

import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MCP_KEY_DAYS, type CreatedMcpKeyDto } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useApiAction } from "@/hooks/use-api-action";

/** New MCP key. The key is shown once, on creation, with what has to be copied into the AI application. */
export function NewMcpKey() {
  const t = useTranslations("mcpKeys");
  const common = useTranslations("common");
  const { run, pending } = useApiAction();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setCreated(null);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus strokeWidth={1.5} aria-hidden />
        {t("new")}
      </Button>
      <SideModal open={open} title={t(created ? "created" : "new")} description={t(created ? "createdHint" : "newHint")} onClose={close}>
        {created ? (
          <div className="grid gap-5">
            <Copyable label={t("key")} value={created} />
            <Copyable label={t("address")} value={`${window.location.origin}/api/v1/mcp`} />
            <Guide address={`${window.location.origin}/api/v1/mcp`} credential={created} />
            <Button className="justify-self-start" onClick={close}>
              {t("copied")}
            </Button>
          </div>
        ) : (
          <form
            className="grid gap-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const res = await run("POST", "/assistant/mcp-keys", { name: data.get("name"), days: data.get("days") }, { success: t("done") });
              if (res.ok) setCreated((res.data as unknown as CreatedMcpKeyDto).key);
            }}
          >
            <FormField name="name" label={t("name")} hint={t("nameHint")}>
              <Input name="name" required maxLength={60} />
            </FormField>
            <FormField name="days" label={t("days")}>
              <NativeSelect name="days" defaultValue="90" className="w-full">
                {MCP_KEY_DAYS.map((d) => (
                  <NativeSelectOption key={d} value={d}>
                    {t("nDays", { n: d })}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {t("create")}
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

/** What has to be pasted into each application, with the key already filled in. */
const APPS = {
  claudeCode: (url: string, key: string) => `claude mcp add --transport http motorops ${url} --header "Authorization: Bearer ${key}"`,
  vscode: (url: string, key: string) => JSON.stringify({ servers: { motorops: { type: "http", url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
  cursor: (url: string, key: string) => JSON.stringify({ mcpServers: { motorops: { url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
  other: (_: string, key: string) => `Authorization: Bearer ${key}`,
};
type App = keyof typeof APPS;

function Guide({ address, credential }: { address: string; credential: string }) {
  const t = useTranslations("mcpKeys");
  const [app, setApp] = useState<App>("claudeCode");
  return (
    <div className="grid gap-3">
      <FormField name="app" label={t("app")}>
        <NativeSelect className="w-full" value={app} onChange={(e) => setApp(e.target.value as App)}>
          {(Object.keys(APPS) as App[]).map((a) => (
            <NativeSelectOption key={a} value={a}>
              {t(`apps.${a}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
      <p className="text-sm text-muted-foreground">{t(`steps.${app}`)}</p>
      <Copyable label={t(app === "other" ? "header" : "paste")} value={APPS[app](address, credential)} />
    </div>
  );
}

function Copyable({ label, value }: { label: string; value: string }) {
  const t = useTranslations("mcpKeys");
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <Button
          variant="ghost"
          aria-label={t("copy", { what: label })}
          onClick={() =>
            navigator.clipboard.writeText(value).then(
              () => toast.success(t("copyDone")),
              () => toast.error(t("copyFailed")),
            )
          }
        >
          <Copy strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
      <code className="block rounded-lg bg-muted p-3 font-mono text-xs break-all whitespace-pre-wrap select-all">{value}</code>
    </div>
  );
}
