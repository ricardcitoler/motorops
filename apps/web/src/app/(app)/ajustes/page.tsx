import { FolderX } from "lucide-react";
import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { can, TIMEZONES, type BackupStatusDto, type BookingSettingsDto, type OrganizationDto } from "@motorops/shared";
import { CopyButton } from "@/components/copy-text";
import { CreateForm } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { Forbidden } from "@/components/list-page";
import { LogoSettings } from "@/components/logo-settings";
import { Fact, Facts, SectionHead } from "@/components/section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { apiGet, getMe } from "@/lib/api.server";
import { eur, formatDateTime } from "@/lib/format";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("settings");

export default async function SettingsPage() {
  const t = await getTranslations("settings");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Settings />
      </Suspense>
    </section>
  );
}

async function Settings() {
  const [me, t] = await Promise.all([getMe(), getTranslations("settings")]);
  if (!can(me, "settings.manage")) return <Forbidden what="settings" />;
  const [org, backups, booking] = await Promise.all([
    apiGet<OrganizationDto>("/organization"),
    apiGet<BackupStatusDto>("/organization/backups"),
    apiGet<BookingSettingsDto>("/booking-settings"),
  ]);
  const form = { method: "PATCH", endpoint: "/organization", schema: "updateOrganization", openLabel: t("edit"), openVariant: "outline", successText: t("saved") } as const;
  // The stored zone may not be among those offered.
  const zones = [...new Set([org.timezone, ...TIMEZONES])].map((z) => ({ value: z, label: z.replace("_", " ") }));

  return (
    <div className="grid max-w-3xl gap-8">
      <LogoSettings version={me.organization.logo} name={me.organization.name} />
      <div className="grid gap-3">
        <SectionHead title={t("fiscal")}>
          <CreateForm
            {...form}
            title={t("editFiscal")}
            fields={[
              { name: "name", label: t("name"), required: true, defaultValue: org.name },
              { name: "legalName", label: t("legalName"), hint: t("legalNameHint"), defaultValue: org.legalName ?? "" },
              { name: "taxId", label: t("taxId"), defaultValue: org.taxId ?? "" },
              { name: "address", label: t("address"), type: "textarea", defaultValue: org.address ?? "" },
              { name: "email", label: t("email"), type: "email", hint: t("emailHint"), defaultValue: org.email ?? "" },
              { name: "timezone", label: t("timezone"), type: "select", options: zones, defaultValue: org.timezone },
            ]}
          />
        </SectionHead>
        {!org.taxId && <p className="text-sm text-signal">{t("taxIdMissing")}</p>}
        <Facts>
          <Fact label={t("name")}>{org.name}</Fact>
          <Fact label={t("legalName")}>{org.legalName}</Fact>
          <Fact label={t("taxId")}>{org.taxId}</Fact>
          <Fact label={t("email")}>{org.email}</Fact>
          <Fact label={t("address")}>{org.address}</Fact>
          <Fact label={t("timezone")}>{org.timezone}</Fact>
        </Facts>
        <p className="text-sm text-muted-foreground">{t("fiscalHint")}</p>
      </div>
      <div className="grid gap-3">
        <SectionHead title={t("rates")}>
          <CreateForm
            {...form}
            title={t("editRates")}
            fields={[
              { name: "laborRate", label: t("laborRate"), required: true, inputMode: "decimal", hint: t("laborRateHint"), defaultValue: org.laborRate },
              { name: "defaultTaxRate", label: t("defaultTaxRate"), required: true, inputMode: "decimal", defaultValue: org.defaultTaxRate },
              { name: "paymentTermsDays", label: t("paymentTermsDays"), type: "number", required: true, inputMode: "numeric", defaultValue: String(org.paymentTermsDays) },
              { name: "quoteValidityDays", label: t("quoteValidityDays"), type: "number", required: true, inputMode: "numeric", defaultValue: String(org.quoteValidityDays) },
            ]}
          />
        </SectionHead>
        <Facts>
          <Fact label={t("laborRate")}>{eur.format(Number(org.laborRate))}</Fact>
          <Fact label={t("defaultTaxRate")}>{org.defaultTaxRate} %</Fact>
          <Fact label={t("paymentTermsDays")}>{t("days", { n: org.paymentTermsDays })}</Fact>
          <Fact label={t("quoteValidityDays")}>{t("days", { n: org.quoteValidityDays })}</Fact>
        </Facts>
        <p className="text-sm text-muted-foreground">{t("ratesHint")}</p>
      </div>
      <Booking settings={booking} />
      <Backups status={backups} timezone={org.timezone} />
    </div>
  );
}

async function Backups({ status, timezone }: { status: BackupStatusDto; timezone: string }) {
  const t = await getTranslations("backups");
  return (
    <div id="copias" className="grid scroll-mt-4 gap-3">
      <SectionHead title={t("title")} />
      {status.installed ? (
        <>
          {status.folder === null && <NoBackupFolder />}
          {(status.late || status.folder !== null) && (
            <div>
              <DotBadge tone={status.late ? "error" : "done"}>{t(status.late ? "late" : "ok")}</DotBadge>
            </div>
          )}
          <Facts>
            <Fact label={t("folder")}>{status.folder ?? t("noFolder")}</Fact>
            <Fact label={t("last")}>{status.lastOkAt && formatDateTime(status.lastOkAt, timezone)}</Fact>
            <Fact label={t("size")}>{status.lastSize !== null && t("megabytes", { n: status.lastSize / 1_000_000 })}</Fact>
            {status.lastErrorAt && <Fact label={t("lastError")}>{formatDateTime(status.lastErrorAt, timezone)}</Fact>}
          </Facts>
          {status.folder !== null && <p className="text-sm text-muted-foreground">{t("change")}</p>}
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </>
      ) : (
        <p className="text-sm text-signal">{t("none")}</p>
      )}
    </div>
  );
}

/** The browser cannot open the server's folders: it is chosen there, with the Windows dialog (infra/backup-folder.mjs). */
async function NoBackupFolder() {
  const t = await getTranslations("backups");
  return (
    <Alert variant="destructive">
      <FolderX aria-hidden />
      <AlertTitle>{t("noFolderTitle")}</AlertTitle>
      <AlertDescription>
        <p>{t("noFolderText")}</p>
        <ol className="mt-2 list-decimal pl-5">
          <li>{t("step1")}</li>
          <li>{t("step2")}</li>
          <li>{t("step3")}</li>
        </ol>
      </AlertDescription>
    </Alert>
  );
}

/** Online booking: the address the workshop gives its customers and the times it offers. */
async function Booking({ settings: s }: { settings: BookingSettingsDto }) {
  const t = await getTranslations("bookingSettings");
  const time = (name: "morningFrom" | "morningUntil" | "afternoonFrom" | "afternoonUntil") => ({ name, label: t(name), hint: t(name.startsWith("morning") ? "timeHint" : "afternoonHint"), required: name.startsWith("morning"), defaultValue: s[name] ?? "" });
  const number = (name: "slotMinutes" | "noticeHours" | "maxDays") => ({ name, label: t(name), type: "number" as const, inputMode: "numeric" as const, required: true, defaultValue: String(s[name]) });
  return (
    <div className="grid gap-3" id="citas">
      <SectionHead title={t("title")}>
        <CreateForm
          method="PATCH"
          endpoint="/booking-settings"
          schema="bookingSettings"
          title={t("edit")}
          openLabel={t("edit")}
          openVariant="outline"
          successText={t("saved")}
          fields={[
            { name: "enabled", label: t("enabled"), type: "select", defaultValue: String(s.enabled), options: [{ value: "false", label: t("off") }, { value: "true", label: t("on") }] },
            { name: "slug", label: t("slug"), required: true, hint: t("slugHint"), defaultValue: s.slug },
            { name: "weekDays", label: t("weekDays"), type: "select", defaultValue: String(s.weekDays), options: (["5", "6", "7"] as const).map((n) => ({ value: n, label: t(`days.${n}`) })) },
            time("morningFrom"),
            time("morningUntil"),
            time("afternoonFrom"),
            time("afternoonUntil"),
            number("slotMinutes"),
            number("noticeHours"),
            number("maxDays"),
          ]}
        />
      </SectionHead>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {s.enabled && !s.activeLifts && <p className="text-sm text-signal">{t("noLifts")}</p>}
      <Facts>
        <Fact label={t("enabled")}>
          <DotBadge tone={s.enabled ? "done" : "off"}>{t(s.enabled ? "on" : "off")}</DotBadge>
        </Fact>
        <Fact label={t("hours")}>
          {t(`days.${s.weekDays as 5 | 6 | 7}`)}, {s.morningFrom}–{s.morningUntil}
          {s.afternoonFrom && ` · ${s.afternoonFrom}–${s.afternoonUntil}`}
        </Fact>
        <Fact label={t("slotMinutes")}>{s.slotMinutes}</Fact>
        <Fact label={t("window")}>{t("windowValue", { notice: s.noticeHours, days: s.maxDays })}</Fact>
        {s.enabled && (
          <Fact label={t("url")} className="sm:col-span-2">
            <span className="flex flex-wrap items-center gap-3">
              <a href={s.url} target="_blank" rel="noreferrer" className="break-all text-link underline underline-offset-4">
                {s.url}
              </a>
              <CopyButton text={s.url} label={t("copy")} />
            </span>
          </Fact>
        )}
      </Facts>
    </div>
  );
}
