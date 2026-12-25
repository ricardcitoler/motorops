"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Requests the page again every `seconds` while the tab is in view (what is happening now). With a panel open it
 * waits: if the session has expired, the refresh leads to the sign-in page and what was typed would be lost.
 */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && !document.querySelector("dialog[open]") && router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
