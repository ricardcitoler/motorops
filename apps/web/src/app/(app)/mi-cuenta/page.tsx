import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, CHANGE_DAYS, type AssistantStatusDto, type ChangeDto, type McpKeyDto, type TwoFactorStatusDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { ChangeCard } from "@/components/assistant-change";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { NewMcpKey } from "@/components/mcp-keys";
import { Fact, Facts, SectionHead } from "@/components/section";
import { DotBadge } from "@/components/dot-badge";
import { EnableTwoFactor } from "@/components/two-factor";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("account");

export default async function AccountPage() {
  const t = await getTranslations("password");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("account")}</PageTitle>
      <Suspense>
        <Account />
      </Suspense>
      <Suspense>
        <TwoFactor />
      </Suspense>
      <Suspense>
        <Changes />
      </Suspense>
      <Suspense>
        <McpKeys />
      </Suspense>
    </section>
  );
}

async function Account() {
  const [me, t, role] = await Promise.all([getMe(), getTranslations("password"), getTranslations("enums.role")]);
  return (
    <div className="grid max-w-3xl gap-3">
      <SectionHead title={t("yourData")}>
        <CreateForm
          endpoint="/auth/password"
          schema="changePassword"
          title={t("change")}
          openLabel={t("change")}
          openVariant="outline"
          icon={false}
          successText={t("changedHere")}
          fields={[
            { name: "currentPassword", label: t("currentPassword"), type: "password", required: true, autoComplete: "current-password" },
            { name: "newPassword", label: t("newPassword"), type: "password", required: true, autoComplete: "new-password", hint: t("rule") },
          ]}
        />
      </SectionHead>
      <Facts>
        <Fact label={t("name")}>{me.user.name}</Fact>
        <Fact label={t("email")}>{me.user.email}</Fact>
        <Fact label={t("role")}>{me.role ? role(me.role) : me.roleName}</Fact>
        <Fact label={t("workshop")}>{me.organization.name}</Fact>
      </Facts>
      <p className="text-sm text-muted-foreground">{t("accountHint")}</p>
    </div>
  );
}

/** Second factor, optional. If the server does not offer it and it is not enabled, it is not shown. */
async function TwoFactor() {
  const [status, t] = await Promise.all([apiGet<TwoFactorStatusDto>("/auth/two-factor"), getTranslations("twoFactor")]);
  if (!status.available && !status.enabled) return null;
  return (
    <div id="segundo-factor" className="grid max-w-3xl scroll-mt-4 gap-3">
      <SectionHead title={t("title")}>
        {status.enabled ? (
          <CreateForm
            endpoint="/auth/two-factor/disable"
            schema="twoFactorProof"
            title={t("disable")}
            openLabel={t("disable")}
            openVariant="outline"
            icon={false}
            successText={t("disabled")}
            fields={[
              { name: "password", label: t("password"), type: "password", required: true, autoComplete: "current-password" },
              { name: "code", label: t("code"), required: true, autoComplete: "one-time-code", hint: t("anyCodeHint") },
            ]}
          />
        ) : null}
        {/* It stays mounted once enabled: it still has to show the recovery codes. */}
        <span className={status.enabled ? "hidden" : undefined}>
          <EnableTwoFactor />
        </span>
      </SectionHead>
      <div>
        <DotBadge tone={status.enabled ? "done" : "off"}>{t(status.enabled ? "on" : "off")}</DotBadge>
      </div>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {status.enabled && <p className={status.recoveryCodesLeft < 3 ? "text-sm text-signal" : "text-sm text-muted-foreground"}>{t("codesLeft", { n: status.recoveryCodesLeft })}</p>}
    </div>
  );
}

/** What connected applications (and the assistant) have proposed and awaits an answer. */
async function Changes() {
  const me = await getMe();
  if (!can(me, "assistant.use")) return null;
  const [status, changes, t] = await Promise.all([apiGet<AssistantStatusDto>("/assistant/status"), apiGet<ChangeDto[]>("/assistant/changes"), getTranslations("assistantChanges")]);
  if (!changes.length && !status.mcp) return null;
  return (
    <div id="cambios" className="grid max-w-3xl scroll-mt-4 gap-3">
      <SectionHead title={t("title")} />
      <p className="text-sm text-muted-foreground">{changes.length ? t("hint", { days: CHANGE_DAYS }) : t("none")}</p>
      {changes.map((c) => (
        <ChangeCard key={c.id} id={c.id} initial={c} />
      ))}
    </div>
  );
}

/** Keys to connect one's own AI application, if the workshop allows it. */
async function McpKeys() {
  const me = await getMe();
  if (!can(me, "assistant.use") || !(await apiGet<AssistantStatusDto>("/assistant/status")).mcp) return null;
  const [keys, t] = await Promise.all([apiGet<McpKeyDto[]>("/assistant/mcp-keys"), getTranslations("mcpKeys")]);
  const { timezone } = me.organization;
  return (
    <div className="grid max-w-3xl gap-3">
      <SectionHead title={t("title")}>
        <NewMcpKey />
      </SectionHead>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <DataTable
        rows={keys}
        rowKey={(k) => k.id}
        empty={t("empty")}
        columns={[
          { header: t("name"), cell: (k) => k.name },
          { header: t("expires"), className: "tabular-nums", cell: (k) => formatDateTime(k.expiresAt, timezone) },
          { header: t("lastUsed"), className: "tabular-nums", cell: (k) => (k.lastUsedAt ? formatDateTime(k.lastUsedAt, timezone) : t("never")) },
          {
            header: t("actions"),
            kind: "actions",
            cell: (k) => <ActionButton method="DELETE" path={`/assistant/mcp-keys/${k.id}`} label={t("revoke")} danger confirmText={t("revokeConfirm", { name: k.name })} successText={t("revoked")} />,
          },
        ]}
      />
    </div>
  );
}
