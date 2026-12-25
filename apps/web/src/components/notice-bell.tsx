"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarCheck, CalendarOff, CalendarPlus, CalendarX, Check, CircleCheckBig, CircleX, ClockAlert, Hourglass, PackageCheck, SearchCheck, UserPlus, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import type { StaffNoticeDto, StaffNoticeKind, StaffNoticesDto } from "@motorops/shared";
import { Button } from "@/components/ui/button";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { apiGet, apiSend } from "@/lib/api.client";
import { cn } from "@/lib/utils";

const ICON: Record<StaffNoticeKind, LucideIcon> = {
  QUOTE_ACCEPTED: CircleCheckBig,
  QUOTE_REJECTED: CircleX,
  BOOKING_REQUESTED: CalendarPlus,
  ASSIGNED: UserPlus,
  WORK_APPROVED: CircleCheckBig,
  PARTS_ARRIVED: PackageCheck,
  ON_HOLD: Hourglass,
  QUALITY_CHECK: SearchCheck,
  COMPLETED: Check,
  ABSENCE_REQUESTED: CalendarOff,
  ABSENCE_APPROVED: CalendarCheck,
  ABSENCE_REJECTED: CalendarX,
  CLOCK_OUT_MISSING: ClockAlert,
  CLOCK_OUT_MISSING_TEAM: ClockAlert,
};
const HREF: Partial<Record<StaffNoticeKind, string>> = { BOOKING_REQUESTED: "/agenda", ABSENCE_REQUESTED: "/ausencias", CLOCK_OUT_MISSING_TEAM: "/tiempos" };
const hrefOf = (n: StaffNoticeDto) => (n.workOrderId ? `/ordenes/${n.workOrderId}` : (HREF[n.kind] ?? "/mi-jornada"));

const WAITING: StaffNoticeKind[] = ["QUOTE_REJECTED", "ON_HOLD", "ABSENCE_REJECTED", "CLOCK_OUT_MISSING", "CLOCK_OUT_MISSING_TEAM"];

/** Bell with what has happened in the workshop and concerns the viewer. It asks every minute while the tab is in view. */
export function NoticeBell({ timeZone }: { timeZone: string }) {
  const t = useTranslations("notices");
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const [data, setData] = useState<StaffNoticesDto>();
  const panel = useRef<HTMLDivElement>(null);
  // The ones already known: only what arrives later also comes out as a notice in the corner.
  const known = useRef<Set<string>>(undefined);
  const text = useCallback((n: StaffNoticeDto) => t(`kinds.${n.kind}`, { tag: n.tag, who: n.who ?? "" }), [t]);

  const load = useCallback(async () => {
    const next = await apiGet<StaffNoticesDto>("/staff-notices", { background: true });
    if (!next) return; // offline or without a session: the latest stays
    if (known.current) for (const n of next.items) if (!n.read && !known.current.has(n.id)) toast(text(n));
    known.current = new Set(next.items.map((n) => n.id));
    setData(next);
  }, [text]);

  useEffect(() => {
    const visible = () => document.visibilityState === "visible" && void load();
    visible();
    const id = setInterval(visible, 60_000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);
  useEffect(() => panel.current?.hidePopover(), [pathname]);

  async function read(ids?: string[]) {
    setData((d) => d && { unread: ids ? Math.max(0, d.unread - ids.length) : 0, items: d.items.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)) });
    await apiSend("POST", "/staff-notices/read", { ids });
  }

  const unread = data?.unread ?? 0;
  const when = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  return (
    <>
      <Button variant="ghost" className="relative size-10" popoverTarget="notices" aria-label={t("open", { n: unread })} title={t("title")}>
        <Bell strokeWidth={1.75} className="size-5" aria-hidden />
        {unread > 0 && (
          <span aria-hidden className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-xs leading-none font-semibold text-white tabular-nums dark:text-background">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Button>
      <div
        ref={panel}
        id="notices"
        popover="auto"
        role="dialog"
        aria-label={t("title")}
        className="fixed inset-auto top-16 right-4 m-0 max-h-[min(36rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-xl bg-popover text-sm text-popover-foreground shadow-xl ring-1 ring-border md:top-4 md:right-auto md:left-[15.5rem]"
      >
        <div className="sticky top-0 flex min-h-14 items-center justify-between gap-3 border-b bg-popover px-4 py-2">
          <h2 className="text-base font-semibold">{t("title")}</h2>
          {unread > 0 && (
            <Button variant="ghost" onClick={() => void read()}>
              {t("readAll")}
            </Button>
          )}
        </div>
        {data?.items.length ? (
          <ul className="divide-y">
            {data.items.map((n) => {
              const Icon = ICON[n.kind];
              return (
                <li key={n.id}>
                  <Link href={hrefOf(n)} onClick={() => { panel.current?.hidePopover(); if (!n.read) void read([n.id]); }} className={cn("flex gap-3 px-4 py-3 transition-colors hover:bg-muted", !n.read && "bg-info-soft")}>
                    <Icon className={cn("mt-0.5 size-5 shrink-0", WAITING.includes(n.kind) ? "text-signal" : "text-info")} strokeWidth={1.75} aria-hidden />
                    <span className="grid gap-0.5">
                      <span className={n.read ? undefined : "font-medium"}>
                        {text(n)}
                        {!n.read && <span className="sr-only"> · {t("unread")}</span>}
                      </span>
                      <time dateTime={n.createdAt} className="text-xs text-muted-foreground">{when.format(new Date(n.createdAt))}</time>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-muted-foreground">{t("empty")}</p>
        )}
      </div>
    </>
  );
}
