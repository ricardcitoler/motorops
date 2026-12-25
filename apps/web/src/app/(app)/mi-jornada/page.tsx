import { PageTitle } from "@/components/page-title";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { dateInZone, type WorkdayDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { SectionHead } from "@/components/section";
import { ABSENCE_TONE, absenceFields, formatDays, getTimeOff } from "@/components/time-off";
import { addDays, formatDay } from "@/lib/format";
import { Workday } from "@/components/workday";
import { apiGet, getMe } from "@/lib/api.server";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("myDay");

export default async function MyDayPage() {
  const t = await getTranslations("myDay");
  return (
    <section className="grid max-w-3xl gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <MyDay />
      </Suspense>
    </section>
  );
}

async function MyDay() {
  const [me, day, t] = await Promise.all([getMe(), apiGet<WorkdayDto>("/workday"), getTranslations("myDay")]);
  if (!day.employee) {
    return <p className="text-muted-foreground">{t("noEmployee")}</p>;
  }
  return (
    <>
      <Workday day={day} timeZone={me.organization.timezone} owner={`${me.organization.id}:${me.user.id}`} />
      <MyTimeOff today={dateInZone(day.serverTime, me.organization.timezone)} />
    </>
  );
}

/** The viewer's days off, from a month ago onwards, and the workshop's next closures. */
async function MyTimeOff({ today }: { today: string }) {
  const [timeOff, t, kind, status] = await Promise.all([getTimeOff(addDays(today, -30), addDays(today, 365)), getTranslations("timeOff"), getTranslations("enums.absenceKind"), getTranslations("enums.absenceStatus")]);
  const mine = timeOff.absences.filter((a) => a.mine);
  const next = timeOff.holidays.filter((h) => h.date >= today).slice(0, 3);
  return (
    <div className="grid gap-3">
      <SectionHead title={t("mine")}>
        <CreateForm endpoint="/time-off/absences" schema="createAbsence" title={t("ask")} openLabel={t("ask")} openVariant="outline" submitLabel={t("askSubmit")} successText={t("asked")} fields={absenceFields(t, kind, false)} />
      </SectionHead>
      {mine.length === 0 ? (
        <p className="text-muted-foreground">{t("noneMine")}</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {mine.map((a) => (
            <li key={a.id} className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-4 py-2 ring-1 ring-border">
              <span className="grid gap-0.5">
                <span>
                  <span className="tabular-nums">{formatDays(a)}</span> · {a.kind && kind(a.kind)}
                </span>
                {(a.decisionNote ?? a.note) && <span className="text-muted-foreground">{a.decisionNote ?? a.note}</span>}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <DotBadge tone={ABSENCE_TONE[a.status]}>{status(a.status)}</DotBadge>
                {a.status === "REQUESTED" && <ActionButton method="DELETE" path={`/time-off/absences/${a.id}`} label={t("withdraw")} danger confirmText={t("withdrawConfirm")} successText={t("withdrawn")} />}
              </span>
            </li>
          ))}
        </ul>
      )}
      {next.length > 0 && <p className="text-sm text-muted-foreground">{t("nextHolidays", { days: next.map((h) => `${formatDay(h.date)} (${h.name})`).join(", ") })}</p>}
    </div>
  );
}
