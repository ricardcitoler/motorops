import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { RowMenu } from "@/components/row-menu";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import {
  can,
  CHANNELS,
  DELIVERY_STATUSES,
  NOTIFICATION_LOCALES,
  NOTIFICATION_TRIGGERS,
  NOTIFICATION_TYPES,
  OFFSET_UNITS,
  STAFF_NOTICE_KINDS,
  variablesOf,
  type BroadcastDto,
  type CustomerDto,
  type MessageDeliveryDto,
  type MessageTemplateDto,
  type NotificationChannelsDto,
  type NotificationRuleDto,
  type OffsetUnit,
  type Page,
  type StaffNoticeSettingsDto,
} from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { BroadcastForm } from "@/components/broadcasts";
import { CreateForm, type Field } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DeliveriesTable } from "@/components/deliveries";
import { DotBadge } from "@/components/dot-badge";
import { Forbidden, Pagination } from "@/components/list-page";
import { TemplateEditor } from "@/components/notifications";
import { Segmented } from "@/components/segmented";
import { TabNav } from "@/components/tab-nav";
import { QuerySelect } from "@/components/url-filters";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";
import { loadParams, serialize } from "@/lib/search-params";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("communications");

const PATH = "/comunicaciones";

export default async function CommunicationsPage({ searchParams }: PageProps<"/comunicaciones">) {
  const t = await getTranslations("notifications");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("historyTitle")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Communications searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Communications({ searchParams }: Pick<PageProps<"/comunicaciones">, "searchParams">) {
  const params = await loadParams.messages(searchParams);
  const me = await getMe();
  const t = await getTranslations("notifications");
  if (!can(me, "notifications.view")) return <Forbidden what="communications" />;
  const canManage = can(me, "notifications.manage");
  const tab = params.pestana;

  return (
    <>
      <div className="flex">
        <Segmented
          label={t("audience")}
          options={[
            { href: serialize.messages(PATH, { pestana: "historial" }), label: t("toCustomers"), active: tab !== "equipo" },
            { href: serialize.messages(PATH, { pestana: "equipo" }), label: t("toTeam"), active: tab === "equipo" },
          ]}
        />
      </div>
      {tab === "equipo" ? <TeamNotices canManage={canManage} /> : (
      <TabNav
        label={t("tabs")}
        tabs={[
          { href: serialize.messages(PATH, { pestana: "historial" }), label: t("tabHistory"), active: tab === "historial" },
          { href: serialize.messages(PATH, { pestana: "avisos" }), label: t("tabRules"), active: tab === "avisos" },
          { href: serialize.messages(PATH, { pestana: "plantillas" }), label: t("tabTemplates"), active: tab === "plantillas" },
          { href: serialize.messages(PATH, { pestana: "comunicados" }), label: t("tabBroadcasts"), active: tab === "comunicados" },
        ]}
      />
      )}
      {tab === "historial" ? <History params={params} timeZone={me.organization.timezone} canRetry={can(me, "notifications.retry")} /> : null}
      {tab === "avisos" ? <RulesTab editing={params.aviso} canManage={canManage} /> : null}
      {tab === "comunicados" ? <Broadcasts timeZone={me.organization.timezone} canManage={canManage} canPickCustomers={can(me, "customers.view")} /> : null}
      {tab === "plantillas" ? <TemplatesTab editing={params.plantilla} canManage={canManage} canPreview={can(me, "customers.view")} /> : null}
    </>
  );
}

/** Bell notices: turned on and off for the whole workshop. They do not leave the application or reach customers. */
async function TeamNotices({ canManage }: { canManage: boolean }) {
  const [{ muted }, t] = await Promise.all([apiGet<StaffNoticeSettingsDto>("/staff-notices/settings"), getTranslations("notices")]);
  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{t("settingsHint")}</p>
      <DataTable
        rows={STAFF_NOTICE_KINDS.map((kind) => ({ kind, on: !muted.includes(kind) }))}
        rowKey={(r) => r.kind}
        label={t("settingsTitle")}
        columns={[
          { header: t("notice"), className: "whitespace-normal font-medium", cell: (r) => t(`names.${r.kind}`) },
          { header: t("recipients"), className: "whitespace-normal", cell: (r) => t(`to.${r.kind}`) },
          { header: t("status"), cell: (r) => <DotBadge tone={r.on ? "done" : "off"}>{t(r.on ? "on" : "off")}</DotBadge> },
          {
            header: "",
            kind: "actions",
            show: canManage,
            cell: (r) => (
              <ActionButton method="PUT" path="/staff-notices/settings" body={{ kind: r.kind, enabled: !r.on }} label={t(r.on ? "turnOff" : "turnOn")} successText={t(r.on ? "turnedOff" : "turnedOn", { name: t(`names.${r.kind}`) })} />
            ),
          },
        ]}
      />
    </div>
  );
}

type Params = Awaited<ReturnType<typeof loadParams.messages>>;

async function RulesTab({ editing, canManage }: { editing: string | null; canManage: boolean }) {
  const [rules, templates, { whatsapp }] = await Promise.all([apiGet<NotificationRuleDto[]>("/notification-rules"), apiGet<MessageTemplateDto[]>("/message-templates"), apiGet<NotificationChannelsDto>("/notification-channels")]);
  return <Rules whatsapp={whatsapp} rules={rules} templates={templates} editing={editing} canManage={canManage} />;
}

async function TemplatesTab({ editing, canManage, canPreview }: { editing: string | null; canManage: boolean; canPreview: boolean }) {
  const [templates, { whatsapp }] = await Promise.all([apiGet<MessageTemplateDto[]>("/message-templates"), apiGet<NotificationChannelsDto>("/notification-channels")]);
  return <Templates whatsapp={whatsapp} templates={templates} editing={editing} canManage={canManage} canPreview={canPreview} />;
}

async function History({ params, timeZone, canRetry }: { params: Params; timeZone: string; canRetry: boolean }) {
  const { page, estado, tipo, canal, comunicado } = params;
  const t = await getTranslations("notifications");
  const enums = await getTranslations("enums");
  const query = new URLSearchParams({ page: String(page), pageSize: "50", ...(estado && { status: estado }), ...(tipo && { type: tipo }), ...(canal && { channel: canal }), ...(comunicado && { broadcastId: comunicado }) });
  const data = await apiGet<Page<MessageDeliveryDto>>(`/message-deliveries?${query}`);
  const filtered = !!(estado || tipo || canal || comunicado);

  return (
    <>
      <p className="text-sm text-muted-foreground">{t("historyHint")}</p>
      {comunicado && (
        <p className="text-sm">
          {t("broadcastFilter")}{" "}
          <Link href={serialize.messages(PATH, { ...params, comunicado: null, page: 1 })} className="underline underline-offset-4">
            {t("broadcastFilterClear")}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <QuerySelect
          param="estado"
          label={t("filterStatus")}
          defaultValue=""
          options={[{ value: "", label: t("allStatuses") }, ...DELIVERY_STATUSES.map((s) => ({ value: s, label: enums(`deliveryStatus.${s}`) }))]}
        />
        <QuerySelect
          param="tipo"
          label={t("filterType")}
          defaultValue=""
          options={[{ value: "", label: t("allTypes") }, ...NOTIFICATION_TYPES.map((s) => ({ value: s, label: enums(`notificationType.${s}`) }))]}
        />
        <QuerySelect
          param="canal"
          label={t("filterChannel")}
          defaultValue=""
          options={[{ value: "", label: t("allChannels") }, ...CHANNELS.map((s) => ({ value: s, label: enums(`channel.${s}`) }))]}
        />
      </div>
      <DeliveriesTable items={data.items} timeZone={timeZone} canRetry={canRetry} empty={filtered ? t("noMatch") : t("empty")} />
      <Pagination page={page} total={data.total} pageSize={data.pageSize} href={(p) => serialize.messages(PATH, { ...params, page: p })} />
    </>
  );
}

type Whatsapp = NotificationChannelsDto["whatsapp"];

/** The largest unit in which the stored time is a whole number. */
const unitOf = (minutes: number): OffsetUnit => (minutes % OFFSET_UNITS.DAYS === 0 ? "DAYS" : minutes % OFFSET_UNITS.HOURS === 0 ? "HOURS" : "MINUTES");

async function Rules({ whatsapp, rules, templates, editing, canManage }: { whatsapp: Whatsapp; rules: NotificationRuleDto[]; templates: MessageTemplateDto[]; editing: string | null; canManage: boolean }) {
  const t = await getTranslations("notifications");
  const enums = await getTranslations("enums");
  const rule = rules.find((r) => r.id === editing);
  const templateOptions = templates.map((tpl) => ({ value: tpl.id, label: `${tpl.name} · ${enums(`channel.${tpl.channel}`)} · ${enums(`notificationLocale.${tpl.locale}`)}` }));
  const channelLabel = (c: (typeof CHANNELS)[number]) => (c === "EMAIL" || whatsapp.connected ? enums(`channel.${c}`) : t("channelPending", { channel: enums(`channel.${c}`) }));
  const channelOptions = CHANNELS.map((c) => ({ value: c, label: channelLabel(c) }));
  const fields = (r?: NotificationRuleDto): Field[] => [
    { name: "name", label: t("name"), required: true, wide: true, defaultValue: r?.name ?? "" },
    ...(r ? [] : [{ name: "type", label: t("type"), type: "select" as const, required: true, options: NOTIFICATION_TYPES.map((x) => ({ value: x, label: enums(`notificationType.${x}`) })) }]),
    { name: "trigger", label: t("trigger"), type: "select", required: true, defaultValue: r?.trigger ?? "EVENT", options: NOTIFICATION_TRIGGERS.map((x) => ({ value: x, label: enums(`trigger.${x}`) })) },
    { name: "offsetMinutes", label: t("offsetMinutes"), type: "number", inputMode: "numeric", hint: t("offsetHint"), defaultValue: r?.offsetMinutes == null ? "" : String(r.offsetMinutes / OFFSET_UNITS[unitOf(r.offsetMinutes)]) },
    { name: "offsetUnit", label: t("offsetUnit"), type: "select", defaultValue: r?.offsetMinutes == null ? "DAYS" : unitOf(r.offsetMinutes), options: (["DAYS", "HOURS", "MINUTES"] as const).map((u) => ({ value: u, label: t(`offsetUnits.${u}`) })) },
    { name: "primaryChannel", label: t("primaryChannel"), type: "select", required: true, defaultValue: r?.primaryChannel ?? "EMAIL", options: channelOptions },
    { name: "primaryTemplateId", label: t("primaryTemplate"), type: "select", required: true, defaultValue: r?.primaryTemplateId ?? "", options: [{ value: "", label: "—" }, ...templateOptions] },
    { name: "fallbackChannel", label: t("fallbackChannel"), type: "select", defaultValue: r?.fallbackChannel ?? "", options: [{ value: "", label: t("none") }, ...channelOptions] },
    { name: "fallbackTemplateId", label: t("fallbackTemplate"), type: "select", defaultValue: r?.fallbackTemplateId ?? "", options: [{ value: "", label: t("none") }, ...templateOptions] },
    { name: "sendFrom", label: t("sendFrom"), hint: t("timeHint"), defaultValue: r?.sendFrom ?? "" },
    { name: "sendUntil", label: t("sendUntil"), hint: t("timeHint"), defaultValue: r?.sendUntil ?? "" },
    {
      name: "skipWeekends",
      label: t("weekends"),
      type: "select",
      defaultValue: String(r?.skipWeekends ?? false),
      options: [
        { value: "false", label: t("weekendsSend") },
        { value: "true", label: t("weekendsSkip") },
      ],
    },
  ];

  const WHEN = { OFFSET: "after", BEFORE: "before", AFTER: "overdue" } as const;
  const span = (minutes: number) => (minutes % 1440 === 0 ? t("spanDays", { n: minutes / 1440 }) : minutes % 60 === 0 ? t("spanHours", { n: minutes / 60 }) : t("spanMinutes", { n: minutes }));
  const when = (r: NotificationRuleDto) =>
    r.trigger === "EVENT" || r.trigger === "MANUAL" ? enums(`trigger.${r.trigger}`) : t(WHEN[r.trigger], { span: span(r.offsetMinutes ?? 0) });
  const window = (r: NotificationRuleDto) => {
    const range = r.sendFrom || r.sendUntil ? `${r.sendFrom ?? "00:00"}–${r.sendUntil ?? "24:00"}` : t("anyTime");
    return r.skipWeekends ? t("weekdays", { window: range }) : range;
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t("rulesHint")}</p>
        {canManage && <CreateForm endpoint="/notification-rules" schema="createRule" title={t("newRule")} openLabel={t("addRule")} successText={t("ruleCreated")} fields={fields()} className="basis-auto" />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card p-5 ring-1 ring-border">
        <div className="grid max-w-2xl gap-1.5 text-sm">
          <p className="flex items-center gap-2 font-medium">
            WhatsApp <DotBadge tone={whatsapp.connected ? "done" : "off"}>{t(whatsapp.connected ? "whatsappOn" : "whatsappOff")}</DotBadge>
          </p>
          <p className="text-muted-foreground">{t(whatsapp.connected ? "whatsappOnHint" : "whatsappHint")}</p>
          {!whatsapp.configured && <p className="text-muted-foreground">{t("whatsappNotConfigured")}</p>}
        </div>
        {canManage && (
          <CreateForm
            method="PATCH"
            endpoint="/notification-channels/whatsapp"
            schema="whatsappSettings"
            title={t("whatsappConnect")}
            openLabel={t(whatsapp.phoneNumberId ? "whatsappChange" : "whatsappConnect")}
            openVariant="outline"
            icon={false}
            successText={t("whatsappSaved")}
            fields={[{ name: "phoneNumberId", label: t("phoneNumberId"), inputMode: "numeric", hint: t("phoneNumberIdHint"), defaultValue: whatsapp.phoneNumberId ?? "" }]}
          />
        )}
      </div>
      {rule && canManage && (
        <CreateForm
          key={rule.id}
          method="PATCH"
          endpoint={`/notification-rules/${rule.id}`}
          schema="updateRule"
          title={t("editRule", { name: rule.name })}
          openLabel={t("editRule", { name: rule.name })}
          successText={t("ruleUpdated")}
          redirectTo={PATH}
          defaultOpen
          fields={fields(rule)}
        />
      )}
      <DataTable
        rows={rules}
        rowKey={(r) => r.id}
        label={t("tabRules")}
        columns={[
          { header: t("name"), cell: (r) => <span className="font-medium">{r.name}</span> },
          { header: t("type"), cell: (r) => enums(`notificationType.${r.type}`) },
          { header: t("trigger"), cell: when },
          {
            header: t("channel"),
            className: "whitespace-normal",
            cell: (r) => (
              <>
                {enums(`channel.${r.primaryChannel}`)} · {r.primaryTemplateName}
                {r.fallbackChannel && (
                  <p className="text-xs text-muted-foreground">
                    {t("fallbackChannel")}: {enums(`channel.${r.fallbackChannel}`)} · {r.fallbackTemplateName}
                  </p>
                )}
              </>
            ),
          },
          { header: t("window"), cell: window },
          { header: t("status"), cell: (r) => <DotBadge tone={r.enabled ? "done" : "off"}>{t(r.enabled ? "enabled" : "disabled")}</DotBadge> },
          {
            header: "",
            kind: "actions",
            show: canManage,
            cell: (r) => (
              <RowMenu label={r.name}>
                <Link href={serialize.messages(PATH, { pestana: "avisos", aviso: r.id })}>
                  {t("edit")}
                </Link>
                <ActionButton method="PATCH" path={`/notification-rules/${r.id}`} body={{ enabled: !r.enabled }} label={t(r.enabled ? "disable" : "enable")} icon={r.enabled ? "ban" : "restore"} successText={t("ruleUpdated")} />
                <ActionButton method="DELETE" path={`/notification-rules/${r.id}`} label={t("deleteRule")} danger confirmText={t("deleteRuleConfirm", { name: r.name })} successText={t("ruleDeleted")} />
              </RowMenu>
            ),
          },
        ]}
      />
    </div>
  );
}

async function Templates({ whatsapp, templates, editing, canManage, canPreview }: { whatsapp: Whatsapp; templates: MessageTemplateDto[]; editing: string | null; canManage: boolean; canPreview: boolean }) {
  const t = await getTranslations("notifications");
  const enums = await getTranslations("enums");
  const template = templates.find((x) => x.id === editing);
  const customer = template && canPreview ? (await apiGet<Page<CustomerDto>>("/customers?pageSize=1")).items[0] : undefined;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t("templatesHint")}</p>
        {canManage && (
          <CreateForm
            endpoint="/message-templates"
            schema="createTemplate"
            title={t("newTemplate")}
            openLabel={t("addTemplate")}
            successText={t("templateCreated")}
            redirectTo={`${PATH}?pestana=plantillas&plantilla={id}`}
            fields={[
              { name: "name", label: t("name"), required: true, wide: true },
              { name: "type", label: t("type"), type: "select", required: true, options: NOTIFICATION_TYPES.map((x) => ({ value: x, label: enums(`notificationType.${x}`) })) },
              { name: "channel", label: t("channel"), type: "select", required: true, defaultValue: "EMAIL", options: CHANNELS.map((c) => ({ value: c, label: c === "EMAIL" || whatsapp.connected ? enums(`channel.${c}`) : t("channelPending", { channel: enums(`channel.${c}`) }) })) },
              { name: "locale", label: t("locale"), type: "select", required: true, defaultValue: "es", options: NOTIFICATION_LOCALES.map((l) => ({ value: l, label: enums(`notificationLocale.${l}`) })) },
              { name: "subject", label: t("subject"), wide: true },
              { name: "body", label: t("body"), type: "textarea", required: true, wide: true },
            ]}
          />
        )}
      </div>
      {template && (
        <TemplateEditor
          key={template.id + template.version}
          template={template}
          variables={variablesOf(template.type).map((name) => ({ name, label: t(`vars.${name}` as never) }))}
          customer={customer && { id: customer.id, name: customer.name }}
          canEdit={canManage}
          closeHref={serialize.messages(PATH, { pestana: "plantillas" })}
        />
      )}
      <DataTable
        rows={templates}
        rowKey={(x) => x.id}
        label={t("tabTemplates")}
        columns={[
          {
            header: t("name"),
            cell: (x) => (
              <Link href={serialize.messages(PATH, { pestana: "plantillas", plantilla: x.id })} className="font-medium underline-offset-4 hover:underline">
                {x.name}
              </Link>
            ),
          },
          { header: t("type"), cell: (x) => enums(`notificationType.${x.type}`) },
          { header: t("channel"), cell: (x) => (x.channel === "EMAIL" || (whatsapp.connected && x.waTemplateName) ? enums(`channel.${x.channel}`) : t(whatsapp.connected ? "templateNotInMeta" : "channelPending", { channel: enums(`channel.${x.channel}`) })) },
          { header: t("locale"), cell: (x) => enums(`notificationLocale.${x.locale}`) },
          { header: "", cell: (x) => <span className="text-muted-foreground tabular-nums">{t("version", { version: x.version })}</span> },
          { header: "", cell: (x) => x.isDefault && <DotBadge tone="idle">{t("default")}</DotBadge> },
          {
            header: "",
            kind: "actions",
            show: canManage,
            cell: (x) => (
              <RowMenu label={x.name}>
                <Link href={serialize.messages(PATH, { pestana: "plantillas", plantilla: x.id })}>
                  {t("edit")}
                </Link>
                {!x.isDefault && (
                  <ActionButton method="DELETE" path={`/message-templates/${x.id}`} label={t("deleteTemplate")} danger confirmText={t("deleteTemplateConfirm", { name: x.name })} successText={t("templateDeleted")} />
                )}
              </RowMenu>
            ),
          },
        ]}
      />
    </div>
  );
}

/** Broadcasts: one-off messages to a segment (closures, general notices, promotions). */
async function Broadcasts({ timeZone, canManage, canPickCustomers }: { timeZone: string; canManage: boolean; canPickCustomers: boolean }) {
  const t = await getTranslations("broadcasts");
  const enums = await getTranslations("enums");
  const items = await apiGet<BroadcastDto[]>("/broadcasts");
  const status = (b: BroadcastDto) => (b.cancelledAt ? "cancelled" : b.counts.pending ? "scheduled" : "sent");
  const tone = { cancelled: "off", scheduled: "wait", sent: "done" } as const;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t("hint")}</p>
        {canManage && <BroadcastForm canPickCustomers={canPickCustomers} timeZone={timeZone} />}
      </div>
      <DataTable
        rows={items}
        rowKey={(b) => b.id}
        label={t("title")}
        empty={t("empty")}
        columns={[
          {
            header: t("scheduledFor"),
            className: "tabular-nums",
            cell: (b) => (
              <>
                {formatDateTime(b.scheduledFor, timeZone)}
                {b.createdByName && <p className="text-xs text-muted-foreground">{b.createdByName}</p>}
              </>
            ),
          },
          {
            header: t("message"),
            className: "max-w-md whitespace-normal",
            cell: (b) => (
              <>
                <span className="font-medium">{b.subject ?? b.body.slice(0, 80)}</span>
                <p className="text-xs text-muted-foreground">
                  {t(`categories.${b.category}`)} · {t(`segments.${b.segment}`, { months: b.recentMonths ?? 0 })}
                </p>
              </>
            ),
          },
          {
            header: t("channel"),
            cell: (b) => (
              <>
                {enums(`channel.${b.channel}`)}
                {b.fallbackChannel && <p className="text-xs text-muted-foreground">{t("fallbackShort", { channel: enums(`channel.${b.fallbackChannel}`) })}</p>}
              </>
            ),
          },
          {
            header: t("recipients"),
            className: "whitespace-normal",
            cell: (b) => (
              <>
                <span className="tabular-nums">{t("recipientsCount", { n: b.counts.total - b.counts.noConsent - b.counts.noDestination - b.counts.otherSkipped })}</span>
                {(b.counts.noConsent > 0 || b.counts.noDestination > 0) && (
                  <p className="text-xs text-muted-foreground">{t("leftOut", { consent: b.counts.noConsent, destination: b.counts.noDestination })}</p>
                )}
              </>
            ),
          },
          {
            header: t("state"),
            className: "whitespace-normal",
            cell: (b) => (
              <>
                <DotBadge tone={tone[status(b)]}>{t(`status.${status(b)}`)}</DotBadge>
                <p className="text-xs text-muted-foreground tabular-nums">{t("progress", { sent: b.counts.sent, pending: b.counts.pending, failed: b.counts.failed })}</p>
              </>
            ),
          },
          {
            header: "",
            kind: "actions",
            cell: (b) => (
              <RowMenu label={b.subject ?? b.body.slice(0, 40)}>
                <Link href={serialize.messages(PATH, { pestana: "historial", comunicado: b.id })}>
                  {t("deliveries")}
                </Link>
                {canManage && status(b) === "scheduled" && (
                  <ActionButton method="POST" path={`/broadcasts/${b.id}/cancel`} label={t("cancel")} danger confirmText={t("cancelConfirm")} successText={t("cancelled")} />
                )}
              </RowMenu>
            ),
          },
        ]}
      />
    </div>
  );
}
