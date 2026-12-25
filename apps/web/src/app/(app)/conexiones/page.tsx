import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, type AiSettingsDto, type WorkshopMcpKeyDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { AiProviders } from "@/components/ai-providers";
import { DataTable } from "@/components/data-table";
import { Forbidden } from "@/components/list-page";
import { NewMcpKey } from "@/components/mcp-keys";
import { SectionHead } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("aiConnections");

export default async function ConnectionsPage() {
  const t = await getTranslations("connections");
  return (
    <section className="grid gap-6">
      <div className="grid gap-1">
        <PageTitle>{t("title")}</PageTitle>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Connections />
      </Suspense>
    </section>
  );
}

async function Connections() {
  const me = await getMe();
  if (!can(me, "settings.manage")) return <Forbidden what="settings" />;
  const [settings, keys, t, tk] = await Promise.all([
    apiGet<AiSettingsDto>("/assistant/settings"),
    apiGet<WorkshopMcpKeyDto[]>("/assistant/settings/mcp-keys"),
    getTranslations("connections"),
    getTranslations("mcpKeys"),
  ]);
  const { timezone } = me.organization;
  const { mcpEnabled } = settings;
  return (
    <div className="grid max-w-4xl gap-10">
      <AiProviders settings={settings} />
      <div className="grid gap-3">
        <SectionHead title={t("mcp")}>
          <div className="flex flex-wrap justify-end gap-2">
            {mcpEnabled && can(me, "assistant.use") && <NewMcpKey />}
            <ActionButton
              key={String(mcpEnabled)}
              method="PUT"
              path="/assistant/settings/mcp"
              body={{ enabled: !mcpEnabled }}
              label={t(mcpEnabled ? "mcpDisable" : "mcpEnable")}
              variant={mcpEnabled ? "outline" : "default"}
              danger={mcpEnabled}
              confirmText={t(mcpEnabled ? "mcpDisableConfirm" : "mcpEnableConfirm")}
              successText={t(mcpEnabled ? "mcpDisabled" : "mcpEnabled")}
            />
          </div>
        </SectionHead>
        <p className="text-sm text-muted-foreground">{t(mcpEnabled ? "mcpOn" : "mcpOff")}</p>
        {(mcpEnabled || keys.length > 0) && (
          <DataTable
            rows={keys}
            rowKey={(k) => k.id}
            empty={t("noKeys")}
            columns={[
              { header: t("person"), cell: (k) => k.userName },
              { header: tk("name"), cell: (k) => k.name },
              { header: tk("lastUsed"), className: "tabular-nums", cell: (k) => (k.lastUsedAt ? formatDateTime(k.lastUsedAt, timezone) : tk("never")) },
              { header: tk("expires"), className: "tabular-nums", cell: (k) => formatDateTime(k.expiresAt, timezone) },
              {
                header: tk("actions"),
                kind: "actions",
                cell: (k) => <ActionButton method="DELETE" path={`/assistant/settings/mcp-keys/${k.id}`} label={tk("revoke")} danger confirmText={tk("revokeConfirm", { name: k.name })} successText={tk("revoked")} />,
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
