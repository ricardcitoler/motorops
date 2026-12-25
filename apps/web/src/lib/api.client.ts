/** Writes from the browser, through the same-origin /api/v1 rewrite. */
export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | undefined;
}

let askToSignIn: (() => Promise<boolean>) | null = null;
let asking: Promise<boolean> | null = null;

/** Who asks for the password when the session has expired (`components/session-gate.tsx`): true if the person has signed in again. */
export function onSessionExpired(handler: () => Promise<boolean>) {
  askToSignIn = handler;
  return () => {
    if (askToSignIn === handler) askToSignIn = null;
  };
}

/** Sends and, if the session has expired, asks to sign in again and repeats it: a 401 has done nothing on the server. */
async function request(path: string, init: RequestInit, background = false): Promise<Response | null> {
  const send = () => fetch(`/api/v1${path}`, init).catch(() => null);
  const res = await send();
  // On /auth/login a 401 is the password, and on signing out there is nothing to repeat.
  if (res?.status !== 401 || background || !askToSignIn || path.startsWith("/auth/log")) return res;
  asking ??= askToSignIn().finally(() => (asking = null));
  return (await asking) ? send() : res;
}

export async function apiSend<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, { timeoutMs }: { timeoutMs?: number } = {}): Promise<ApiResult<T>> {
  const res = await request(path, {
    method,
    ...(timeoutMs && { signal: AbortSignal.timeout(timeoutMs) }),
    // With FormData (files), the browser sets the type and the boundary.
    ...(body instanceof FormData ? { body } : { headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }),
  });
  if (!res) return UNAVAILABLE;
  const data = res.status === 204 ? undefined : ((await res.json().catch(() => undefined)) as T);
  // A 5xx without JSON is not from the API: it is the web server saying it could not talk to it.
  if (res.status >= 500 && data === undefined) return UNAVAILABLE;
  return { ok: res.ok, status: res.status, data };
}

const UNAVAILABLE = { ok: false, status: 503, data: undefined };

const STATUS_ERRORS = { 400: "invalid", 401: "expired", 403: "forbidden", 404: "notFound", 429: "tooMany", 503: "unavailable" } as const;

/** Key in `errors` (messages/*.json) for an HTTP status without its own message. */
export const errorKey = (status: number) => STATUS_ERRORS[status as keyof typeof STATUS_ERRORS] ?? "unknown";

/** The API's own message when it brings one (conflicts, validation and failing external services); otherwise null, and the generic one by status is used. */
export function apiMessage(res: ApiResult<{ message?: string | string[] }>) {
  const message = res.data?.message;
  return [400, 409, 422, 502].includes(res.status) && typeof message === "string" ? message : null;
}

/**
 * Read from the browser (the search pickers): same /api/v1 rewrite. With `background`, for one nobody asked for
 * (polling every minute), an expired session does not open the sign-in window.
 */
export async function apiGet<T>(path: string, { background = false } = {}): Promise<T | undefined> {
  const res = await request(path, { headers: { accept: "application/json" } }, background);
  return res?.ok ? ((await res.json()) as T) : undefined;
}
