import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { useTranslations } from "next-intl";
import { Phone } from "lucide-react";
import { dateInZone, type TodayDto, type TodayOrder } from "@motorops/shared";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime, formatDay } from "@/lib/format";
import { DotBadge } from "@/components/dot-badge";
import { Panel } from "@/components/section";
import { Plate } from "@/components/plate";
import { ShowMore } from "@/components/show-more";
import { StatusBadge } from "@/components/status-badge";

/** What is due today, in four lists; each only if the role can see it (the API trims it). */
export async function Today() {
  const [me, today, t] = await Promise.all([getMe(), apiGet<TodayDto>("/reports/today"), getTranslations("today")]);
  const timeZone = me.organization.timezone;
  const hold = await getTranslations("enums.holdReason");
  const days = (since: string) => Math.max(0, Math.round((Date.parse(dateInZone(new Date(), timeZone)) - Date.parse(dateInZone(new Date(since), timeZone))) / 86_400_000));
  const { deliveries, calls, arrivals, stalled, machines, offers } = today;
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <div className="grid gap-3">
      <List title={t("deliveries")} empty={t("noDeliveries")} total={deliveries.total} shown={deliveries.items.length}>
        {deliveries.items.map((w) => (
          <Order key={w.id} w={w} aside={<StatusBadge status={w.status} />}>
            {w.promisedAt && w.status !== "COMPLETED" && (
              <span className={w.late ? "font-medium text-destructive" : undefined}>
                {t(w.late ? "lateSince" : "promised", { when: formatDateTime(w.promisedAt, timeZone) })}
              </span>
            )}
            {w.team.length > 0 && <span className="text-muted-foreground">{w.team.join(", ")}</span>}
          </Order>
        ))}
      </List>
      {today.olderFinished > 0 && (
        <p className="px-1 text-sm">
          <span className="text-signal">{t("olderFinished", { n: today.olderFinished })}</span>{" "}
          <Link href="/ordenes?estado=sin-entregar" className="underline underline-offset-4">{t("olderShow")}</Link>
        </p>
      )}
      {arrivals && (
        <List title={t("arrivals")} empty={t("noArrivals")} total={arrivals.total} shown={arrivals.items.length}>
          {arrivals.items.map((p) => (
            <li key={p.id} className="grid gap-1 py-3">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/compras/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                  {p.supplierName} <span className="font-mono text-sm font-normal text-muted-foreground">{p.code}</span>
                </Link>
                {p.late && <DotBadge tone="error">{t("lateArrival", { n: days(p.expectedAt) })}</DotBadge>}
              </span>
              <span className="text-muted-foreground">{p.products.join(", ")}</span>
              {p.workOrders.length > 0 && (
                <span className="flex flex-wrap items-center gap-2">
                  {t("waitingFor")}
                  {p.workOrders.map((w) => (
                    <Link key={w.id} href={`/ordenes/${w.id}`} aria-label={w.code}>
                      <Plate plate={w.plate} serial={w.serial} />
                    </Link>
                  ))}
                </span>
              )}
            </li>
          ))}
        </List>
      )}
      </div>
      <div className="grid gap-3">
      {calls && (
        <List title={t("calls")} empty={t("noCalls")} total={calls.total} shown={calls.items.length}>
          {calls.items.map((c) => (
            <li key={`${c.kind}-${c.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div className="grid min-w-0 gap-1">
                <span className="font-medium">{c.name}</span>
                <Link href={c.workOrderId ? `/ordenes/${c.workOrderId}` : "/agenda"} className="flex flex-wrap items-center gap-2 underline-offset-4 hover:underline">
                  <Plate plate={c.plate} serial={c.serial} />
                  <span>{t(`call.${c.kind}`)}</span>
                  <span className="text-muted-foreground">{t("ago", { n: days(c.since) })}</span>
                </Link>
              </div>
              <CallLink name={c.name} phone={c.phone} />
            </li>
          ))}
        </List>
      )}
      {offers && offers.total > 0 && (
        <List title={t("offers")} empty="" total={offers.total} shown={offers.items.length}>
          {offers.items.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <Link href={`/ofertas/${o.id}`} className="grid min-w-0 gap-1 underline-offset-4 hover:underline">
                <span className="font-medium">{o.customerName}</span>
                <span>
                  <span className="font-mono">{o.code}</span> {o.machines.join(", ")}
                </span>
                <span className="text-signal">{t("offerDue", { n: days(`${o.nextContactOn}T12:00:00Z`) })}</span>
              </Link>
              <CallLink name={o.customerName} phone={o.phone} />
            </li>
          ))}
        </List>
      )}
      <List title={t("stalled")} empty={t("noStalled")} total={stalled.total} shown={stalled.items.length}>
        {stalled.items.map((w) => (
          <Order key={w.id} w={w} aside={<span className="text-muted-foreground">{t("ago", { n: days(w.since) })}</span>}>
            <span className="text-signal">{w.holdReason ? hold(w.holdReason) : t("untouched")}</span>
            {w.note && <span className="text-muted-foreground">{w.note}</span>}
          </Order>
        ))}
      </List>
      {machines && machines.total > 0 && (
        <List title={t("machines")} empty="" total={machines.total} shown={machines.items.length}>
          {machines.items.map((m) => (
            <li key={`${m.kind}-${m.contract?.id ?? m.interventionId ?? m.vehicleId ?? m.machineId}`}>
              <Link href={m.contract ? `/flota/contratos/${m.contract.id}` : m.interventionId ? `/flota/intervenciones/${m.interventionId}` : m.vehicleId ? `/vehiculos/${m.vehicleId}` : `/flota/${m.machineId}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md py-3 transition-colors hover:bg-muted/60">
                <span>
                  <span className="font-mono">{m.code}</span> <span className="font-medium">{m.name}</span>
                </span>
                <span className={m.overdue ? "font-medium text-destructive" : "text-signal"}>
                  {m.contract
                    ? t("machineReturn", { customer: m.contract.customerName, date: formatDay(m.contract.endDate) })
                    : m.kind === "CHECK"
                      ? t("machineCheck", { date: formatDay(m.plannedFor!) })
                    : m.kind === "REVIEW"
                    ? t("machineReview")
                    : m.dueHours !== null && m.hourMeter !== null && (m.hourMeter >= m.dueHours || !m.plannedFor || !m.overdue)
                      ? t("machineHours", { due: m.dueHours, now: m.hourMeter })
                      : t("machineService", { date: formatDay(m.plannedFor!) })}
                </span>
              </Link>
            </li>
          ))}
        </List>
      )}
      </div>
    </div>
  );
}

function CallLink({ name, phone }: { name: string; phone: string | null }) {
  const t = useTranslations("today");
  if (!phone) return <span className="text-muted-foreground">{t("noPhone")}</span>;
  return (
    <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium text-info ring-1 ring-border hover:bg-info-soft" aria-label={t("callTo", { name, phone })}>
      <Phone className="size-4" aria-hidden />
      <span className="tabular-nums">{phone}</span>
    </a>
  );
}

function List({ title, empty, total, shown, children }: { title: string; empty: string; total: number; shown: number; children: React.ReactNode }) {
  const t = useTranslations("today");
  return (
    <Panel title={title} count={total}>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ShowMore total={shown}>
          <ul className="-my-3 divide-y text-sm">{children}</ul>
          {total > shown && <p className="text-xs text-muted-foreground">{t("limit", { shown, total })}</p>}
        </ShowMore>
      )}
    </Panel>
  );
}

function Order({ w, aside, children }: { w: TodayOrder; aside: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <Link href={`/ordenes/${w.id}`} className="grid gap-1 rounded-md py-3 transition-colors hover:bg-muted/60">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2">
            <Plate plate={w.plate} serial={w.serial} />
            <span className="font-medium">{w.vehicleLabel}</span>
          </span>
          {aside}
        </span>
        <span className="flex flex-wrap gap-x-3">
          <span>{w.customerName}</span>
          {children}
        </span>
      </Link>
    </li>
  );
}
