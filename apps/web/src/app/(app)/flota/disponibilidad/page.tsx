import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { can, dateInZone, isBooked, MACHINE_CATEGORIES, type MachineAvailabilityDto } from "@motorops/shared";
import { apiGet, getMe } from "@/lib/api.server";
import { addDays, formatDay, mondayOf } from "@/lib/format";
import { loadParams } from "@/lib/search-params";
import { pageTitle } from "@/i18n/metadata";
import { cn } from "@/lib/utils";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { MachineStatusBadge } from "@/components/fleet";
import { Forbidden } from "@/components/list-page";
import { PageTitle } from "@/components/page-title";
import { ListToolbar } from "@/components/section";
import { DateRangeFilter, QuerySelect } from "@/components/url-filters";
import { FleetTabs } from "../tabs";

export const generateMetadata = pageTitle("fleetAvailability");

const WEEKS = 6;

export default async function AvailabilityPage({ searchParams }: PageProps<"/flota/disponibilidad">) {
  const t = await getTranslations("fleet");
  return (
    <section className="grid gap-6">
      <PageTitle>{t("title")}</PageTitle>
      <FleetTabs current="availability" />
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <Availability searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/** When each machine becomes free: today, from which day and what the coming weeks look like. */
async function Availability({ searchParams }: Pick<PageProps<"/flota/disponibilidad">, "searchParams">) {
  const { categoria, desde, hasta } = await loadParams.fleet(searchParams);
  const me = await getMe();
  const [t, tf, te] = await Promise.all([getTranslations("availability"), getTranslations("fleet"), getTranslations("enums")]);
  if (!can(me, "fleet.view")) return <Forbidden what="fleet" />;
  const today = dateInZone(new Date(), me.organization.timezone);
  const from = desde && desde > today ? desde : today;
  const query = new URLSearchParams({ ...(categoria && { category: categoria }), ...(desde && { from: desde }), ...(hasta && { to: hasta }) });
  const machines = await apiGet<MachineAvailabilityDto[]>(`/fleet/availability?${query}`);
  const monday = mondayOf(from);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ start: i === 0 ? from : addDays(monday, i * 7), end: addDays(monday, i * 7 + 6) }));

  return (
    <>
      <ListToolbar>
        <div className="flex flex-wrap items-end gap-3">
          <DateRangeFilter />
          <QuerySelect
            param="categoria"
            label={tf("category")}
            defaultValue=""
            options={[{ value: "", label: tf("allCategories") }, ...MACHINE_CATEGORIES.map((c) => ({ value: c, label: te(`machineCategory.${c}`) }))]}
          />
        </div>
      </ListToolbar>
      <p className="text-sm text-muted-foreground">{desde || hasta ? t("onlyFree", { n: machines.length }) : t("hint")}</p>
      <DataTable
        rows={machines}
        rowKey={(m) => m.machineId}
        empty={desde || hasta ? t("noneFree") : tf("empty")}
        columns={[
          {
            header: tf("machine"),
            cell: (m) => (
              <Link href={`/flota/${m.machineId}`} className="underline-offset-4 hover:underline">
                <span className="font-mono font-medium">{m.code}</span>
                <span className="block text-xs text-muted-foreground">{m.name}</span>
              </Link>
            ),
          },
          {
            header: t("free"),
            cell: (m) => (
              <span className="grid justify-items-start gap-1">
                {(m.status === "REVIEW" || m.status === "MAINTENANCE") && <MachineStatusBadge status={m.status} />}
                {m.freeFrom === null ? (
                  <DotBadge tone={m.bookings.some((b) => b.late) ? "error" : "off"}>{m.bookings.some((b) => b.late) ? t("late") : t("unknown")}</DotBadge>
                ) : m.freeFrom <= from && (m.status === "REVIEW" || m.status === "MAINTENANCE") ? (
                  // It is not booked, but it cannot be handed over yet either.
                  <span className="text-xs text-muted-foreground">{t("notBooked")}</span>
                ) : m.freeFrom <= from ? (
                  <DotBadge tone="done">{desde && desde > today ? t("free") : t("now")}</DotBadge>
                ) : (
                  <DotBadge tone="wait">{t("from", { date: formatDay(m.freeFrom) })}</DotBadge>
                )}
                {m.freeUntil && <span className="text-xs text-muted-foreground">{t("until", { date: formatDay(m.freeUntil) })}</span>}
              </span>
            ),
          },
          ...weeks.map((w) => ({
            header: t("week", { date: formatDay(w.start).replace(/\/\d+$/, "") }),
            cell: (m: MachineAvailabilityDto) => {
              const days = Array.from({ length: 7 }, (_, d) => addDays(w.start, d)).filter((d) => d <= w.end);
              const busy = days.filter((d) => isBooked(m.bookings, d, d)).length;
              const state = busy === 0 ? "weekFree" : busy === days.length ? "weekBusy" : "weekPart";
              return (
                <span className={cn("block rounded-md px-2 py-1.5 text-center text-xs", state === "weekFree" ? "bg-positive-soft text-positive" : state === "weekBusy" ? "bg-muted text-muted-foreground" : "bg-signal-soft text-signal")}>{t(state)}</span>
              );
            },
          })),
          {
            header: tf("contracts"),
            show: can(me, "fleet.viewContracts"),
            cell: (m) =>
              m.bookings.length > 0 && (
                <span className="grid gap-1">
                  {m.bookings.map((b) => (
                    <Link key={b.contract!.id} href={`/flota/contratos/${b.contract!.id}`} className={cn("underline-offset-4 hover:underline", b.late && "text-destructive")}>
                      {b.contract!.customerName}
                      <span className="block text-xs">{b.contract!.endDate ? `${formatDay(b.startDate)} – ${formatDay(b.contract!.endDate)}` : tf("openEnded")}</span>
                    </Link>
                  ))}
                </span>
              ),
          },
        ]}
      />
    </>
  );
}
