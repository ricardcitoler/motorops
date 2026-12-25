import { getLocale, getTranslations } from "next-intl/server";
import { CalendarOff } from "lucide-react";
import { ABSENCE_KINDS, type AbsenceDto, type AbsenceStatus, type TimeOffDto } from "@motorops/shared";
import type { Field } from "@/components/create-form";
import type { Tone } from "@/components/dot-badge";
import { apiGet } from "@/lib/api.server";
import { formatDay, formatLongDate } from "@/lib/format";

export const ABSENCE_TONE: Record<AbsenceStatus, Tone> = { REQUESTED: "wait", APPROVED: "done", REJECTED: "off" };

export const getTimeOff = (from: string, to: string) => apiGet<TimeOffDto>(`/time-off?${new URLSearchParams({ from, to })}`);

export const formatDays = (a: Pick<AbsenceDto, "startDate" | "endDate">) => (a.startDate === a.endDate ? formatDay(a.startDate) : `${formatDay(a.startDate)} – ${formatDay(a.endDate)}`);

/** Who is away on a day, and why if the viewer may know. */
export const absentOn = (timeOff: TimeOffDto, employeeId: string, day: string) =>
  timeOff.absences.find((a) => a.status === "APPROVED" && a.employeeId === employeeId && a.startDate <= day && a.endDate >= day);

type T = (key: "kind" | "firstDay" | "lastDay" | "note" | "noteHint" | "employee") => string;
export const absenceFields = (t: T, kind: (value: (typeof ABSENCE_KINDS)[number]) => string, employee: boolean): Field[] => [
  ...(employee ? [{ name: "employeeId", label: t("employee"), type: "picker", picker: "employee", required: true, wide: true } as const] : []),
  { name: "kind", label: t("kind"), type: "select", defaultValue: "VACATION", options: ABSENCE_KINDS.map((k) => ({ value: k, label: kind(k) })) },
  { name: "startDate", label: t("firstDay"), type: "date", required: true },
  { name: "endDate", label: t("lastDay"), type: "date", required: true },
  { name: "note", label: t("note"), hint: t("noteHint"), wide: true },
];

/** Closures and absences for the days on screen, above the calendar or the planning. With nothing to say, it takes no space. */
export async function TimeOffNotice({ timeOff, single }: { timeOff: TimeOffDto; single: boolean }) {
  const away = timeOff.absences.filter((a) => a.status === "APPROVED");
  if (!timeOff.holidays.length && !away.length) return null;
  const [t, locale] = await Promise.all([getTranslations("timeOff"), getLocale()]);
  return (
    <div className="flex gap-3 rounded-xl bg-signal-soft px-4 py-3 text-sm ring-1 ring-signal/30">
      <CalendarOff aria-hidden strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-signal" />
      <div className="grid gap-1">
        {timeOff.holidays.map((h) => (
          <p key={h.id}>
            <strong className="font-semibold">{single ? t("closed") : t("closedOn", { day: formatLongDate(h.date, locale, { weekday: "long", day: "numeric" }) })}</strong>: {h.name}
          </p>
        ))}
        {away.length > 0 && <p>{t("away", { names: away.map((a) => (single ? a.employeeName : `${a.employeeName} (${formatDays(a)})`)).join(", ") })}</p>}
      </div>
    </div>
  );
}
