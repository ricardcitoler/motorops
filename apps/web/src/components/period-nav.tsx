"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, formatLongDate, mondayOf, shiftMonth } from "@/lib/format";
import { cn } from "@/lib/utils";

const step = "grid size-10 shrink-0 place-items-center rounded-lg bg-card ring-1 ring-border transition-colors hover:bg-muted";

/**
 * Previous · period · next. The period opens a calendar (of days or months) to jump to any date,
 * with the link to the current one inside: that way the bar always measures the same and nothing shifts on changing.
 */
export function PeriodNav({
  label,
  value,
  prev,
  next,
  prevLabel,
  nextLabel,
  current,
  week = false,
}: {
  label: string;
  /** Period on screen: "YYYY-MM" picks months and "YYYY-MM-DD", days. */
  value: string;
  /** Links with the period in `mes` or `fecha`; the calendar's come from `prev` with that parameter changed. */
  prev: string;
  next: string;
  prevLabel: string;
  nextLabel: string;
  current: { value: string; href: string; label: string };
  /** Marks the whole week of the chosen day. */
  week?: boolean;
}) {
  const t = useTranslations("common");
  const locale = useLocale();
  const id = useId();
  const byMonth = value.length === 7;
  const [view, setView] = useState(value.slice(0, 7));
  const panel = () => document.getElementById(id)!;
  const hrefOf = (v: string) => prev.replace(/\b(fecha|mes)=[^&]*/, `$1=${v}`);

  const year = view.slice(0, 4);
  const first = mondayOf(`${view}-01`);
  const cells = byMonth
    ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`)
    : Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const isSelected = (v: string) => (week ? mondayOf(v) === mondayOf(value) : v === value);
  const move = (dir: 1 | -1) => setView(shiftMonth(view, byMonth ? 12 * dir : dir));

  return (
    <nav aria-label={t("period")} className={cn("flex w-full items-center gap-2", byMonth ? "max-w-76" : "max-w-108")}>
      <Link href={prev} aria-label={prevLabel} className={step}>
        <ChevronLeft className="size-4" strokeWidth={1.5} />
      </Link>
      <h2 className="min-w-0 flex-1">
        <button
          type="button"
          title={t("pickDate")}
          popoverTarget={id}
          onClick={(e) => {
            const at = e.currentTarget.getBoundingClientRect();
            const { style } = panel();
            style.top = `${at.bottom + 4}px`;
            // 288 px wide (w-72): so that it does not overflow on the right on a phone.
            style.left = `${Math.max(8, Math.min(at.left, document.documentElement.clientWidth - 296))}px`;
            setView(value.slice(0, 7));
          }}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-card px-3 text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted sm:text-base"
        >
          <CalendarDays className="hidden size-4 shrink-0 text-muted-foreground sm:block" strokeWidth={1.5} aria-hidden />
          <span className="truncate first-letter:uppercase">{label}</span>
        </button>
      </h2>
      <Link href={next} aria-label={nextLabel} className={step}>
        <ChevronRight className="size-4" strokeWidth={1.5} />
      </Link>

      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={t("pickDate")}
        onToggle={(e) => {
          const el = e.currentTarget;
          // The position is fixed: scrolling the page closes it, instead of separating it from its button.
          if (e.newState === "open") window.addEventListener("scroll", () => el.hidePopover(), { capture: true, once: true });
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) panel().hidePopover();
        }}
        className="fixed inset-auto m-0 w-72 rounded-xl bg-popover p-3 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
      >
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label={t(byMonth ? "prevYear" : "prevMonth")} onClick={() => move(-1)} className="grid size-8 place-items-center rounded-lg hover:bg-muted">
            <ChevronLeft className="size-4" strokeWidth={1.5} />
          </button>
          <p aria-live="polite" className="font-medium first-letter:uppercase">
            {byMonth ? year : formatLongDate(`${view}-01`, locale, { month: "long", year: "numeric" })}
          </p>
          <button type="button" aria-label={t(byMonth ? "nextYear" : "nextMonth")} onClick={() => move(1)} className="grid size-8 place-items-center rounded-lg hover:bg-muted">
            <ChevronRight className="size-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className={cn("grid text-center tabular-nums", byMonth ? "grid-cols-3 gap-1" : "grid-cols-7 gap-y-0.5")}>
          {!byMonth &&
            cells.slice(0, 7).map((d) => (
              <span key={d} aria-hidden className="py-1 text-xs text-muted-foreground">
                {formatLongDate(d, locale, { weekday: "narrow" })}
              </span>
            ))}
          {cells.map((v, i) => (
            <Link
              key={v}
              href={hrefOf(v)}
              prefetch={false}
              aria-label={byMonth ? formatLongDate(`${v}-01`, locale, { month: "long", year: "numeric" }) : formatLongDate(v, locale)}
              aria-current={isSelected(v) ? "date" : undefined}
              className={cn(
                "grid h-9 place-items-center rounded-lg first-letter:uppercase",
                isSelected(v) ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                // The chosen week looks like a single strip.
                week && isSelected(v) && (i % 7 === 0 ? "rounded-r-none" : i % 7 === 6 ? "rounded-l-none" : "rounded-none"),
                !isSelected(v) && !byMonth && !v.startsWith(view) && "text-muted-foreground",
                !isSelected(v) && v === current.value && "font-medium text-primary ring-1 ring-border ring-inset",
              )}
            >
              {byMonth ? formatLongDate(`${v}-01`, locale, { month: "short" }) : Number(v.slice(8))}
            </Link>
          ))}
        </div>
        <Link href={current.href} className="mt-2 grid h-9 place-items-center rounded-lg font-medium ring-1 ring-border ring-inset hover:bg-muted">
          {current.label}
        </Link>
      </div>
    </nav>
  );
}
