"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { canWorkTask, dateInZone, formatDuration, type ClockAction, type WorkdayDto } from "@motorops/shared";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";
import { CLOCK_TIMEOUT_MS, dismissClock, isWaiting, saveClock, useClockQueue } from "@/lib/clock-queue";
import { INTL_LOCALE } from "@/i18n/config";
import { formatDay, formatTime } from "@/lib/format";
import { Plate } from "@/components/plate";
import { SectionTitle } from "@/components/section";
import { EmptyState } from "@/components/empty-state";
import { DotBadge } from "@/components/dot-badge";
import { StatusBadge } from "@/components/status-badge";

/** Clock synchronised with the server: the offset is measured with the time brought by /workday. */
function useServerNow(serverTime: string) {
  const [offset] = useState(() => Date.parse(serverTime) - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(timer);
  }, [offset]);
  return now;
}

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
};

/** `owner`: whose are the clock-ins stored on the device (`lib/clock-queue.ts`). */
export function Workday({ day, timeZone, owner }: { day: WorkdayDto; timeZone: string; owner: string }) {
  const locale = useLocale();
  const { confirm, dialog } = useConfirm();
  const now = useServerNow(day.serverTime);
  const { run, pending } = useApiAction();
  const tx = useTranslations("workday");
  const enums = useTranslations("enums");

  const queue = useClockQueue(owner);
  const waiting = queue.filter(isWaiting);

  const attendance = day.attendance?.clockOut ? null : day.attendance;
  // What the server says and, on top, what the person has clocked and could not be sent yet.
  let since = attendance?.clockIn ?? null;
  let onBreak = !!attendance?.breaks.some((b) => !b.endAt);
  let active = day.activeSession;
  for (const { action, at } of waiting) {
    if (action === "clock-in") since = new Date(at).toISOString();
    if (action === "clock-out") since = null;
    if (action !== "break-end" && action !== "clock-in") active = null;
    onBreak = action === "break-start";
  }

  /** If the API reports an active session (409 ACTIVE_SESSION), asks and repeats with confirm. */
  async function send(path: string, success: string, body: object = {}) {
    await run("POST", path, body, {
      success,
      onError: async (res) => {
        if (res.data?.code !== "ACTIVE_SESSION") return false;
        if (await confirm(String(res.data.message ?? ""), { confirmLabel: tx("closeAndContinue") })) await run("POST", path, { ...body, confirm: true }, { success });
        return true;
      },
    });
  }

  /** Clocks in or out; without a network, stores it on the device with this time and `Offline` sends it when it returns. */
  async function clockNow(action: ClockAction, success: string) {
    const item = { key: crypto.randomUUID(), action, at: Date.now() };
    const path = `/attendance/${action}`;
    async function save() {
      // Without the API its question about the job in progress does not arrive: it is asked here.
      const closes = active && (action === "clock-out" || action === "break-start");
      if (closes && !(await confirm(tx("activeWillClose", { code: active!.workOrderCode }), { confirmLabel: tx("closeAndContinue") }))) return;
      saveClock(owner, { ...item, confirm: closes ? true : undefined });
    }
    // With something stored, it queues up: order matters.
    if (waiting.length) return save();
    const attempt = (confirmed?: boolean) =>
      run("POST", path, { key: item.key, agoMs: Date.now() - item.at, confirm: confirmed }, {
        success,
        timeoutMs: CLOCK_TIMEOUT_MS,
        onError: async (res) => {
          if (res.status === 503) await (confirmed ? saveClock(owner, { ...item, confirm: true }) : save());
          else if (res.data?.code !== "ACTIVE_SESSION") return false;
          else if (await confirm(String(res.data.message ?? ""), { confirmLabel: tx("closeAndContinue") })) await attempt(true);
          return true;
        },
      });
    await attempt();
  }

  // Clock-in from another day still open: clocking out was forgotten.
  const clockedInOn = attendance && dateInZone(attendance.clockIn, timeZone);
  const forgotten = clockedInOn && clockedInOn !== dateInZone(day.serverTime, timeZone) ? clockedInOn : null;

  const blocked = !since ? tx("clockInFirst") : onBreak ? tx("onBreakNow") : waiting.length ? tx("offlineFirst") : null;
  const status = !since ? tx("notIn") : onBreak ? tx("onBreak") : tx("inSince", { time: formatTime(since, timeZone, locale) });

  return (
    <div className="grid gap-8">
      {dialog}
      <div className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-border">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="flex items-center gap-2.5 text-xl font-semibold">
            <span aria-hidden className={`size-3 rounded-full ${!since ? "bg-muted-foreground/50" : onBreak ? "bg-signal" : "bg-positive"}`} />
            {status}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {tx("serverTime")} {new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, timeStyle: "medium" }).format(now)}
          </p>
        </div>
        {queue.length > 0 && (
          <ul role="status" className="grid gap-2 rounded-lg bg-signal-soft px-4 py-3 text-sm ring-1 ring-signal/30">
            {queue.map((q) => {
              const what = tx(`offline.${q.action}`, { time: formatTime(new Date(q.at).toISOString(), timeZone, locale) });
              return isWaiting(q) ? (
                <li key={q.key}>{tx("offlineSaved", { what })}</li>
              ) : (
                <li key={q.key} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-destructive">{tx("offlineRejected", { what })}</span> {q.error} {tx("offlineAsk")}
                  </span>
                  <Button variant="outline" onClick={() => dismissClock(owner, q.key)}>
                    {tx("offlineDismiss")}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {forgotten && attendance && <p className="rounded-lg bg-signal-soft px-4 py-3 text-sm ring-1 ring-signal/30">{tx("forgotClockOut", { day: formatDay(forgotten, locale), time: formatTime(attendance.clockIn, timeZone, locale) })}</p>}
        <div className="flex flex-wrap gap-3">
          {!since && (
            <Button size="lg" disabled={pending} onClick={() => clockNow("clock-in", tx("clockedIn"))}>
              {tx("clockIn")}
            </Button>
          )}
          {since && !onBreak && (
            <Button size="lg" variant="outline" disabled={pending} onClick={() => clockNow("break-start", tx("breakStarted"))}>
              {tx("breakStart")}
            </Button>
          )}
          {onBreak && (
            <Button size="lg" disabled={pending} onClick={() => clockNow("break-end", tx("breakEnded"))}>
              {tx("breakEnd")}
            </Button>
          )}
          {since && (
            <Button size="lg" variant="outline" disabled={pending} onClick={() => clockNow("clock-out", tx("clockedOut"))}>
              {tx("clockOut")}
            </Button>
          )}
        </div>
        {blocked && day.workOrders.length > 0 && <p className="text-sm text-muted-foreground">{!since ? tx("clockInHint") : onBreak ? tx("onBreakHint") : tx("offlineHint")}</p>}
      </div>

      {active && (
        <div className="grid gap-3 rounded-xl border-2 border-primary bg-info-soft p-5" aria-live="polite">
          <p className="text-sm text-muted-foreground">{tx("workingNow")}</p>
          <p className="text-lg font-medium">
            <Link href={`/ordenes/${active.workOrderId}`} className="font-mono underline-offset-4 hover:underline">
              {active.workOrderCode}
            </Link>{" "}
            · <Plate plate={active.plate} serial={active.serial} /> · {active.taskDescription ?? tx("noSpecificTask")}
          </p>
          <p className="font-mono text-4xl font-semibold tabular-nums" aria-label={tx("sessionTime")}>
            {clock(now - Date.parse(active.startedAt))}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" variant="outline" disabled={pending} onClick={() => send(`/work-sessions/${active.id}/stop`, tx("paused"), { reason: "PAUSE" })}>
              {tx("pause")}
            </Button>
            {active.taskId && (
              <Button size="lg" disabled={pending} onClick={() => send(`/work-sessions/${active.id}/stop`, tx("taskDone"), { reason: "TASK_DONE" })}>
                {tx("finishTask")}
              </Button>
            )}
            <Link href={`/ordenes/${active.workOrderId}`} className="self-center text-sm underline-offset-4 hover:underline">
              {tx("holdFromWorkOrder")}
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-4">
        <SectionTitle>{tx("myJobs")}</SectionTitle>
        {day.workOrders.length === 0 && <EmptyState>{tx("noJobs")}</EmptyState>}
        {day.workOrders.map((w) => (
          <div key={w.id} className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Link href={`/ordenes/${w.id}`} className="font-mono font-medium text-link underline underline-offset-4">
                {w.code}
              </Link>
              <Plate plate={w.plate} serial={w.serial} />
              <span className="text-muted-foreground">{w.vehicleLabel}</span>
              <StatusBadge status={w.status} />
            </div>
            <p className="text-sm text-muted-foreground">{w.complaint}</p>
            <ul className="grid gap-2">
              {w.tasks.map((t) => {
                const workable = canWorkTask(w.status, t);
                const running = active?.taskId === t.id;
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2.5">
                    <span className="grid">
                      <span className="font-medium">{t.description}</span>
                      <span className="text-sm text-muted-foreground">
                        {enums(`taskStatus.${t.status}`)} · {tx("spent", { time: formatDuration(t.mySeconds * 1000 + (running && active ? now - Date.parse(day.serverTime) : 0)) })}
                        {t.billable && !t.approvedAt ? ` · ${tx("pendingApproval")}` : ""}
                      </span>
                    </span>
                    {running ? (
                      <DotBadge tone="busy">{tx("running")}</DotBadge>
                    ) : t.status === "DONE" ? (
                      <DotBadge tone="done">{enums("taskStatus.DONE")}</DotBadge>
                    ) : !workable ? (
                      <span className="text-sm text-muted-foreground">{tx("notWorkable")}</span>
                    ) : (
                      <Button
                        disabled={pending || !!blocked || !!active}
                        title={blocked ?? (active ? tx("pauseActiveFirst") : undefined)}
                        onClick={() => send("/work-sessions/start", tx("workingOn", { task: t.description }), { workOrderId: w.id, taskId: t.id })}
                      >
                        {tx("start")}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {day.todaySessions.length > 0 && (
        <div className="grid gap-3">
          <SectionTitle>{tx("today")}</SectionTitle>
          <ol className="grid gap-1 text-sm">
            {day.todaySessions.map((s) => (
              <li key={s.id} className="flex flex-wrap gap-x-3 tabular-nums">
                <span>
                  {formatTime(s.startedAt, timeZone, locale)}–{s.endedAt ? formatTime(s.endedAt, timeZone, locale) : tx("now")}
                </span>
                <span className="font-mono">{s.workOrderCode}</span>
                <span>{s.taskDescription ?? tx("noTask")}</span>
                <span className="text-muted-foreground">
                  {formatDuration((s.endedAt ? Date.parse(s.endedAt) : now) - Date.parse(s.startedAt))}
                  {s.closingReason ? ` · ${enums(`closingReason.${s.closingReason}`)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
