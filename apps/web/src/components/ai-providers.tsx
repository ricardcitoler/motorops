"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AI_PROVIDERS, type AiProvider, type AiSettingsDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { DotBadge } from "@/components/dot-badge";
import { FormField } from "@/components/form-field";
import { SectionHead } from "@/components/section";
import { SideModal } from "@/components/side-modal";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useApiAction } from "@/hooks/use-api-action";

/** Where each provider's key is created. */
const KEY_PAGE: Record<Exclude<AiProvider, "local">, string> = {
  anthropic: "https://platform.claude.com/settings/keys",
  openai: "https://platform.openai.com/api-keys",
  google: "https://aistudio.google.com/apikey",
  mistral: "https://console.mistral.ai/api-keys",
};

/** Which AI the assistant answers with: one connected at a time, and the others ready to switch to. */
export function AiProviders({ settings }: { settings: AiSettingsDto }) {
  const t = useTranslations("connections");
  const { run, pending } = useApiAction();
  const [editing, setEditing] = useState<AiProvider | null>(null);
  const { provider: active, model, available } = settings;

  async function test() {
    const res = await run("POST", "/assistant/settings/test", undefined, { refresh: false });
    if (res.ok) toast.success(t("testOk", { seconds: ((res.data as { ms?: number }).ms ?? 0) / 1000 }));
  }

  return (
    <div className="grid gap-3">
      <SectionHead title={t("assistant")}>
        {active && <ActionButton method="DELETE" path="/assistant/settings" label={t("disconnect")} danger icon="ban" confirmText={t("disconnectConfirm")} successText={t("disconnected")} />}
      </SectionHead>
      <p className="text-sm text-muted-foreground">{t(active ? "assistantOn" : "assistantOff")}</p>
      <ul className="divide-y rounded-xl bg-card ring-1 ring-border">
        {AI_PROVIDERS.map((p) => {
          const connected = p === active;
          const ready = available.includes(p);
          return (
            <li key={p} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
              <div className="grid min-w-0 flex-1 basis-64 gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-medium">{t(`providers.${p}`)}</h3>
                  {connected && <DotBadge tone="done">{t("connected")}</DotBadge>}
                  {!ready && <DotBadge tone="off">{t("notReady")}</DotBadge>}
                </div>
                <p className="text-sm break-words text-muted-foreground">{connected ? t("usingModel", { model: model ?? "" }) : t(ready ? `about.${p}` : p === "local" ? "localMissing" : "secretMissing")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {connected && ready && (
                  <Button variant="outline" disabled={pending} onClick={test}>
                    {t(pending ? "testing" : "test")}
                  </Button>
                )}
                {!connected && ready && p !== "local" && (
                  <a href={KEY_PAGE[p]} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost" })}>
                    {t("getKey")}
                    <ExternalLink strokeWidth={1.5} aria-hidden />
                  </a>
                )}
                {ready && (
                  <Button variant="outline" onClick={() => setEditing(p)} aria-label={`${t(connected ? "change" : "connect")}: ${t(`providers.${p}`)}`}>
                    {t(connected ? "change" : "connect")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {editing && <ConnectForm provider={editing} settings={settings} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ConnectForm({ provider, settings, onClose }: { provider: AiProvider; settings: AiSettingsDto; onClose: () => void }) {
  const t = useTranslations("connections");
  const common = useTranslations("common");
  const { run, pending } = useApiAction();
  const local = provider === "local";
  const current = provider === settings.provider;
  const stored = settings.hasKey && current;
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState((current && settings.model) || "");
  const [models, setModels] = useState<string[] | null>(null);
  const ready = local || stored || apiKey.trim() !== "";
  const access = { provider, ...(!local && apiKey.trim() ? { apiKey: apiKey.trim() } : {}) };
  const options = models ?? (model ? [model] : []);
  const name = t(`providers.${provider}`);

  async function loadModels() {
    const res = await run("POST", "/assistant/settings/models", access, { refresh: false });
    if (!res.ok) return;
    const found = res.data as unknown as string[];
    setModels(found);
    if (!found.includes(model)) setModel(found.length === 1 ? found[0] : "");
  }

  return (
    <SideModal open title={t("connectTo", { name })} description={local ? undefined : t("formHint")} onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          // Without a chosen model, the button (or Enter in the key) checks the key and fetches the list.
          if (!model) return loadModels();
          const res = await run("PUT", "/assistant/settings", { ...access, model }, { success: t("saved") });
          if (res.ok) onClose();
        }}
      >
        {!local && (
          <div className="grid gap-2">
            <FormField name="apiKey" label={t("apiKey")} hint={t(stored ? "apiKeyStored" : "apiKeyHint")}>
              <Input
                type="password"
                autoComplete="off"
                required={!stored}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setModels(null);
                  setModel("");
                }}
              />
            </FormField>
            <a href={KEY_PAGE[provider]} target="_blank" rel="noreferrer" className="justify-self-start text-sm underline underline-offset-4">
              {t("getKeyAt", { name })}
            </a>
          </div>
        )}
        <Button type="button" variant="outline" className="justify-self-start" disabled={!ready || pending} onClick={loadModels}>
          {t("loadModels")}
        </Button>
        {models && (
          <p role="status" className="-mt-3 text-xs text-muted-foreground">
            {t("modelsFound", { n: models.length })}
          </p>
        )}
        {options.length > 0 && (
          <FormField name="model" label={t("model")} hint={t("modelHint")}>
            <NativeSelect required className="w-full" value={model} onChange={(e) => setModel(e.target.value)}>
              <NativeSelectOption value="">{t("chooseModel")}</NativeSelectOption>
              {options.map((m) => (
                <NativeSelectOption key={m} value={m}>
                  {m}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
        )}
        <p className="text-sm text-muted-foreground">{t(local ? "privacyLocal" : "privacy")}</p>
        <div className="flex gap-2">
          <Button type="submit" disabled={!ready || !model || pending}>
            {common("save")}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
        </div>
      </form>
    </SideModal>
  );
}
