"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CHANNELS, NOTIFICATION_CATEGORIES, whatsappParameter, type ConsentDto, type MessageTemplateDto, type TemplatePreviewDto } from "@motorops/shared";
import { EntityPicker } from "@/components/entity-picker";
import { CopyButton } from "@/components/copy-text";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { formatDateTime } from "@/lib/format";

/** Category × channel: each box stores the consent (PUT) and the API audits it. */
export function ConsentMatrix({ customerId, consents, canEdit, timeZone }: { customerId: string; consents: ConsentDto[]; canEdit: boolean; timeZone: string }) {
  const locale = useLocale();
  const t = useTranslations("notifications");
  const enums = useTranslations("enums");
  const { run, pending } = useApiAction();
  return (
    <table className="w-full max-w-3xl text-sm" aria-label={t("consents")}>
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-2 pr-4 font-normal">{t("category")}</th>
          {CHANNELS.map((c) => (
            <th key={c} className="px-3 py-2 font-normal">
              {enums(`channel.${c}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {NOTIFICATION_CATEGORIES.map((category) => (
          <tr key={category} className="border-t">
            <th scope="row" className="py-2 pr-4 text-left font-normal">
              {enums(`notificationCategory.${category}`)}
            </th>
            {CHANNELS.map((channel) => {
              const c = consents.find((x) => x.channel === channel && x.category === category)!;
              const labels = { category: enums(`notificationCategory.${category}`), channel: enums(`channel.${channel}`) };
              return (
                <td key={channel} className="px-3 py-2">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      key={String(c.allowed)}
                      defaultChecked={c.allowed}
                      disabled={!canEdit || pending}
                      aria-label={t("consentLabel", labels)}
                      onChange={(e) =>
                        run("PUT", `/customers/${customerId}/consents`, { channel, category, allowed: e.target.checked }, { success: t(e.target.checked ? "consentOn" : "consentOff", labels) })
                      }
                    />
                    <span className="text-xs text-muted-foreground">
                      {c.stored
                        ? t("consentRecorded", { source: enums(`consentSource.${c.source!}`), name: c.recordedByName ?? "—", date: formatDateTime(c.recordedAt!, timeZone, locale) })
                        : t("byDefault")}
                    </span>
                  </label>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Exception of a notification for a customer: follow the rule, or turn it on or off only for them. */
export function RuleOverrideSelect({
  customerId,
  ruleId,
  label,
  ruleEnabled,
  value,
  disabled,
}: {
  customerId: string;
  ruleId: string;
  label: string;
  ruleEnabled: boolean;
  value: boolean | null;
  disabled: boolean;
}) {
  const t = useTranslations("notifications");
  const { run, pending } = useApiAction();
  const current = value === null ? "rule" : value ? "on" : "off";
  return (
    <NativeSelect
      aria-label={label}
      defaultValue={current}
      key={current}
      disabled={disabled || pending}
      onChange={(e) =>
        run("PUT", `/customers/${customerId}/rule-overrides/${ruleId}`, { enabled: e.target.value === "rule" ? null : e.target.value === "on" }, { success: t("overrideSaved") })
      }
    >
      <NativeSelectOption value="rule">{t("followRule", { state: t(ruleEnabled ? "enabled" : "disabled") })}</NativeSelectOption>
      <NativeSelectOption value="on">{t("forceOn")}</NativeSelectOption>
      <NativeSelectOption value="off">{t("forceOff")}</NativeSelectOption>
    </NativeSelect>
  );
}

/**
 * Template editor: subject and text with variable chips (inserted at the cursor) and a preview
 * with a real customer's data, computed by the API. Saving creates a new version.
 */
export function TemplateEditor({
  template,
  variables,
  customer,
  canEdit,
  closeHref,
}: {
  template: MessageTemplateDto;
  variables: { name: string; label: string }[];
  /** Customer the preview opens with; without one, there is none to show. */
  customer?: { id: string; name: string };
  canEdit: boolean;
  closeHref: string;
}) {
  const t = useTranslations("notifications");
  const { run, pending } = useApiAction();
  const [name, setName] = useState(template.name);
  const [subject, setSubject] = useState(template.subject ?? "");
  const [body, setBody] = useState(template.body);
  const [waTemplateName, setWaTemplateName] = useState(template.waTemplateName ?? "");
  const [customerId, setCustomerId] = useState(customer?.id ?? "");
  const [preview, setPreview] = useState<TemplatePreviewDto | null>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<"subject" | "body">("body");
  const email = template.channel === "EMAIL";
  // In Meta, variables are lowercase with underscores: {{customer_name}}.
  const metaText = body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) => `{{${whatsappParameter(v)}}}`);

  async function refresh(values = { subject, body, customerId }) {
    if (!values.customerId) return;
    const res = await run("POST", "/message-templates/preview", { type: template.type, subject: email ? values.subject : null, body: values.body, customerId: values.customerId }, { refresh: false });
    if (res.ok) setPreview(res.data as unknown as TemplatePreviewDto);
  }
  // First preview on opening the template.
  // The preview comes from the API (asynchronous): it is not a synchronous setState in the effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => void refresh(), [template.id]);

  function insert(variable: string) {
    const token = `{{${variable}}}`;
    const field = lastField.current === "subject" && email ? subjectRef.current : bodyRef.current;
    const setter = field === subjectRef.current ? setSubject : setBody;
    if (!field) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    setter(field.value.slice(0, start) + token + field.value.slice(end));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="grid gap-6 rounded-xl bg-card p-5 ring-1 ring-border lg:grid-cols-2" aria-label={t("editTemplate", { name: template.name })} role="region">
      <form
        className="grid content-start gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await run("PATCH", `/message-templates/${template.id}`, { name, subject: email ? subject : undefined, body, waTemplateName: email ? undefined : waTemplateName }, { success: t("templateSaved", { version: template.version + 1 }) });
          if (res.ok) void refresh();
        }}
      >
        <h2 className="font-medium">{t("editTemplate", { name: template.name })}</h2>
        <FormField name="tpl-name" label={t("name")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} required maxLength={100} />
        </FormField>
        {email && (
          <FormField name="tpl-subject" label={t("subject")}>
            <Input ref={subjectRef} value={subject} onFocus={() => (lastField.current = "subject")} onChange={(e) => setSubject(e.target.value)} disabled={!canEdit} required maxLength={200} />
          </FormField>
        )}
        <FormField name="tpl-body" label={t("body")}>
          <Textarea ref={bodyRef} value={body} rows={10} onFocus={() => (lastField.current = "body")} onChange={(e) => setBody(e.target.value)} disabled={!canEdit} required maxLength={5000} className="font-mono text-[13px]" />
        </FormField>
        {!email && (
          <div className="grid gap-4 rounded-lg border p-4">
            <FormField name="tpl-meta" label={t("waTemplateName")} hint={t("waTemplateNameHint")}>
              <Input value={waTemplateName} onChange={(e) => setWaTemplateName(e.target.value)} disabled={!canEdit} pattern="[a-z0-9_]*" maxLength={512} className="font-mono text-[13px]" />
            </FormField>
            <div className="grid justify-items-start gap-2">
              <p className="text-sm">{t("metaText")}</p>
              <pre className="w-full rounded-md bg-background p-3 font-mono text-xs whitespace-pre-wrap ring-1 ring-border">{metaText}</pre>
              <CopyButton text={metaText} label={t("copyMetaText")} />
            </div>
          </div>
        )}
        {canEdit && (
          <div className="grid gap-2">
            <p className="text-sm">
              {t("variablesTitle")} <span className="text-muted-foreground">· {t("variablesHint")}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {variables.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  onClick={() => insert(v.name)}
                  aria-label={t("insertVariable", { label: v.label })}
                  title={`{{${v.name}}}`}
                  className="h-7 rounded-md bg-background px-2 text-xs ring-1 ring-border transition-colors hover:bg-muted"
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button type="submit" disabled={pending}>
              {t("saveVersion")}
            </Button>
          )}
          <Link href={closeHref} className="inline-flex h-9 items-center px-3 text-sm underline-offset-4 hover:underline">
            {t("close")}
          </Link>
        </div>
      </form>

      <div className="grid content-start gap-4">
        <h2 className="font-medium">{t("preview")}</h2>
        {!customer ? (
          <p className="text-sm text-muted-foreground">{t("noCustomers")}</p>
        ) : (
          <div className="grid justify-items-start gap-2 [&>:first-child]:w-full">
            <FormField name="tpl-customer" label={t("previewWith")}>
              <EntityPicker
                name="tpl-customer"
                picker="customer"
                required
                value={customerId}
                label={customer.name}
                onChange={(id) => {
                  setCustomerId(id);
                  void refresh({ subject, body, customerId: id });
                }}
              />
            </FormField>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void refresh()}>
              {t("refreshPreview")}
            </Button>
          </div>
        )}
        {preview && (
          <article className="grid gap-3 rounded-lg bg-background p-4 text-sm ring-1 ring-border" aria-live="polite" data-testid="template-preview">
            {preview.subject !== null && <p className="font-medium">{preview.subject}</p>}
            <p className="whitespace-pre-wrap">{preview.body}</p>
            {preview.sample && <p className="text-xs text-muted-foreground">{t("previewSample")}</p>}
          </article>
        )}
      </div>
    </div>
  );
}
