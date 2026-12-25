import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { dateInZone, type AgendaEmployeeDto, type AppointmentDto, type LiftDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm, type Field } from "@/components/create-form";
import { Plate } from "@/components/plate";
import { RowMenu } from "@/components/row-menu";
import { addDays, formatLongDate, formatTime } from "@/lib/format";

export type Grouping = "elevador" | "mecanico";

/** Week of appointments: one row per lift or per mechanic and one column per day. */
export function WeekAgenda({
  monday,
  today,
  by,
  appointments,
  lifts,
  employees,
  timeZone,
  canManage,
  dayHref,
}: {
  monday: string;
  today: string;
  by: Grouping;
  appointments: AppointmentDto[];
  lifts: LiftDto[];
  employees: AgendaEmployeeDto[];
  timeZone: string;
  canManage: boolean;
  dayHref: (date: string) => string;
}) {
  const t = useTranslations("agenda");
  const locale = useLocale();
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // A cancelled appointment no longer takes up space.
  const live = appointments.filter((a) => a.status !== "CANCELLED");
  const resourceOf = (a: AppointmentDto) => (by === "elevador" ? a.liftId : a.employeeId);

  const rows: { id: string | null; name: string; lift?: LiftDto }[] =
    by === "elevador" ? [...lifts].sort((a, b) => Number(b.active) - Number(a.active)).map((l) => ({ id: l.id, name: l.name, lift: l })) : employees.map((e) => ({ id: e.id, name: e.name }));
  // Whoever is no longer on the list (e.g. an employee who left) keeps their appointments for the week.
  for (const a of live) {
    const id = resourceOf(a);
    if (id && !rows.some((r) => r.id === id)) rows.push({ id, name: (by === "elevador" ? a.liftName : a.employeeName) ?? "" });
  }
  rows.push({ id: null, name: t("unassigned") });

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
      <table className="w-full min-w-[64rem] table-fixed text-sm">
        <thead>
          <tr className="border-b">
            <th className="w-44 px-4 py-3 text-left font-normal text-muted-foreground">{t(by === "elevador" ? "lift" : "mechanic")}</th>
            {days.map((d) => (
              <th key={d} className="px-2 py-3 text-left font-normal">
                <Link href={dayHref(d)} className={`capitalize underline-offset-4 hover:underline ${d === today ? "font-semibold text-link" : "text-muted-foreground"}`}>
                  {formatLongDate(d, locale, { weekday: "short", day: "numeric" })}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id ?? "none"} className="border-b last:border-0">
              <th scope="row" className="px-4 py-2 text-left align-top font-medium">
                <span className="grid justify-items-start gap-1.5">
                  <span className={r.id && r.lift?.active !== false ? "" : "font-normal text-muted-foreground"}>
                    {r.name}
                    {r.lift?.active === false && <span className="block text-xs">{t("liftInactive")}</span>}
                  </span>
                  {r.lift && canManage && <LiftMenu lift={r.lift} />}
                </span>
              </th>
              {days.map((d) => (
                <td key={d} className="px-1.5 py-2 align-top">
                  <ul className="grid gap-1.5">
                    {live
                      .filter((a) => resourceOf(a) === r.id && dateInZone(new Date(a.startAt), timeZone) === d)
                      .map((a) => (
                        <li key={a.id}>
                          <Link
                            href={dayHref(d)}
                            title={`${formatTime(a.startAt, timeZone)}–${formatTime(a.endAt, timeZone)} · ${a.customerName} · ${a.reason}`}
                            className={`grid gap-1 rounded-md p-1.5 text-xs ring-1 transition-colors ${a.status === "SCHEDULED" ? "bg-info-soft ring-info/40 hover:bg-info-soft/70" : "bg-muted ring-border hover:bg-muted/60"}`}
                          >
                            <span className="tabular-nums">
                              {formatTime(a.startAt, timeZone)}–{formatTime(a.endAt, timeZone)}
                            </span>
                            <Plate plate={a.plate} serial={a.serial} className="h-5 w-fit text-[11px]" />
                            <span className="truncate text-muted-foreground">{a.reason}</span>
                            {/* The other split: on which lift or with whom. */}
                            {(by === "elevador" ? a.employeeName : a.liftName) && <span className="truncate">{by === "elevador" ? a.employeeName : a.liftName}</span>}
                          </Link>
                        </li>
                      ))}
                  </ul>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AddLift() {
  const t = useTranslations("agenda");
  return <CreateForm endpoint="/lifts" schema="createLift" title={t("newLift")} openLabel={t("newLift")} openVariant="outline" successText={t("liftCreated")} fields={liftFields(t("liftName"))} />;
}

const liftFields = (label: string, lift?: LiftDto): Field[] => [{ name: "name", label, required: true, defaultValue: lift?.name }];

function LiftMenu({ lift }: { lift: LiftDto }) {
  const t = useTranslations("agenda");
  return (
    <RowMenu label={lift.name}>
      <CreateForm method="PATCH" endpoint={`/lifts/${lift.id}`} schema="updateLift" title={t("editLift")} openLabel={t("changeShort")} openVariant="outline" successText={t("liftUpdated")} fields={liftFields(t("liftName"), lift)} />
      <ActionButton method="PATCH" path={`/lifts/${lift.id}`} body={{ active: !lift.active }} label={t(lift.active ? "liftDisable" : "liftEnable")} icon={lift.active ? "ban" : "restore"} successText={t("liftUpdated")} />
      <ActionButton method="DELETE" path={`/lifts/${lift.id}`} label={t("deleteLift")} danger confirmText={t("deleteLiftConfirm", { name: lift.name })} successText={t("liftDeleted")} />
    </RowMenu>
  );
}
