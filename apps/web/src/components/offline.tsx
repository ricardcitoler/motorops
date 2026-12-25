"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { isWaiting, sendClocks, useClockQueue } from "@/lib/clock-queue";

const RETRY_MS = 10_000;

/**
 * For bad connections, on every page: registers the service worker, which shows its own screen without a network
 * (`public/sw.js`), and sends the clock-ins that were stored. It paints nothing.
 */
export function Offline({ owner }: { owner: string }) {
  const t = useTranslations("workday");
  const router = useRouter();
  const waiting = useClockQueue(owner).some(isWaiting);

  useEffect(() => {
    // It only exists over https or on localhost, and in development it would get in the way.
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  useEffect(() => {
    if (!waiting) return;
    async function send() {
      const n = await sendClocks(owner);
      if (!n) return;
      toast.success(t("offlineSent", { n }));
      router.refresh();
    }
    void send();
    const timer = setInterval(send, RETRY_MS);
    window.addEventListener("online", send);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", send);
    };
  }, [waiting, owner, router, t]);

  return null;
}
