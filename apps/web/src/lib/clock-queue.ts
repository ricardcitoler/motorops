"use client";

import { useMemo, useSyncExternalStore } from "react";
import { LATE_CLOCK_MAX_MS, type ClockAction } from "@motorops/shared";
import { apiMessage, apiSend } from "@/lib/api.client";

/**
 * Clock-ins that could not be sent: they are stored on the device with the time the button was pressed and sent, in order, when
 * the network returns. Each person has their own (workshop and user), because several people use the same tablet.
 */
export interface PendingClock {
  key: string;
  action: ClockAction;
  /** The device's clock: only used to know how long ago it was. */
  at: number;
  confirm?: boolean;
  /** The API rejected it: it is not retried and is shown until the person reads it. */
  error?: string;
}

/** With a worse network than this it is stored and we move on; repeating it with the same key does not clock in twice. */
export const CLOCK_TIMEOUT_MS = 10_000;
const PREFIX = "clock-queue:";
const CHANGED = "clock-queue-changed";

const parse = (raw: string | null): PendingClock[] => {
  try {
    return raw ? (JSON.parse(raw) as PendingClock[]) : [];
  } catch {
    return [];
  }
};
const read = (owner: string) => parse(localStorage.getItem(PREFIX + owner));

function change(owner: string, next: (items: PendingClock[]) => PendingClock[]) {
  const items = next(read(owner));
  if (items.length) localStorage.setItem(PREFIX + owner, JSON.stringify(items));
  else localStorage.removeItem(PREFIX + owner);
  window.dispatchEvent(new Event(CHANGED));
}

export const saveClock = (owner: string, item: PendingClock) => change(owner, (items) => [...items, item]);
export const dismissClock = (owner: string, key: string) => change(owner, (items) => items.filter((i) => i.key !== key));
export const isWaiting = (item: PendingClock) => item.error === undefined;

let sending: Promise<number> | null = null;

/** Sends what is stored, oldest first, until the network fails again. Returns how many got in. */
export function sendClocks(owner: string): Promise<number> {
  return (sending ??= flush(owner).finally(() => (sending = null)));
}

async function flush(owner: string) {
  let sent = 0;
  for (;;) {
    const item = read(owner).find(isWaiting);
    if (!item) return sent;
    const reject = (error: string) => change(owner, (items) => items.map((i) => (i.key === item.key ? { ...i, error } : i)));
    const agoMs = Math.max(0, Date.now() - item.at);
    if (agoMs > LATE_CLOCK_MAX_MS) {
      reject("");
      continue;
    }
    const res = await apiSend<{ message?: string }>("POST", `/attendance/${item.action}`, { key: item.key, agoMs, confirm: item.confirm }, { timeoutMs: CLOCK_TIMEOUT_MS });
    // Without a network, without a session or with the server in trouble: it stays stored for the next attempt.
    if (!res.ok && (res.status >= 500 || res.status === 401 || res.status === 429)) return sent;
    if (res.ok) {
      dismissClock(owner, item.key);
      sent++;
    } else reject(apiMessage(res) ?? "");
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange); // another tab
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useClockQueue(owner: string): PendingClock[] {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(PREFIX + owner), () => null);
  return useMemo(() => parse(raw), [raw]);
}
