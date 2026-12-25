"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { apiMessage, apiSend, errorKey, type ApiResult } from "@/lib/api.client";

type Method = "POST" | "PUT" | "PATCH" | "DELETE";
type Body = { id?: string; message?: string | string[]; code?: string };

interface RunOptions {
  /** Success notice; without it, there is none (e.g. when the page itself already shows the change). */
  success?: string;
  /** After success, navigate here (`{id}` = returned id) instead of refreshing. */
  redirectTo?: string;
  refresh?: boolean;
  /** If the API does not answer in this time, it is taken as unavailable (503). Only for submissions that can be repeated. */
  timeoutMs?: number;
  /** Returns true if the caller takes care of the error (no notice). */
  onError?: (res: ApiResult<Body>) => boolean | Promise<boolean>;
}

/**
 * Sends to the API and gives notice with a toast: success with `success` and failure with the API's message
 * (conflicts, validation) or a generic one by status. If it goes well, refreshes the page or navigates.
 */
export function useApiAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const t = useTranslations("errors");

  /** Error notice that does not come from the API (e.g. the signature is missing). */
  const fail = (message: string) => toast.error(t("failed"), { description: message });

  async function run(method: Method, path: string, body?: unknown, options: RunOptions = {}): Promise<ApiResult<Body>> {
    setPending(true);
    const res = await apiSend<Body>(method, path, body, options);
    setPending(false);
    if (!res.ok) {
      if (!(await options.onError?.(res))) fail(apiMessage(res) ?? t(errorKey(res.status)));
      return res;
    }
    if (options.success) toast.success(options.success);
    if (options.redirectTo) router.push(options.redirectTo.replace("{id}", res.data?.id ?? ""));
    else if (options.refresh !== false) router.refresh();
    return res;
  }

  return { run, pending, fail };
}
