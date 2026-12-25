import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { MeResponse } from "@motorops/shared";

const API_URL = process.env.API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API respondió ${status}`);
  }
}

/** Read from Server Components: forwards the session cookie to the API. Without a session, to the sign-in page. */
export async function apiGet<T>(path: string): Promise<T> {
  const cookie = (await cookies())
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  // The user's IP (set by server.mjs), so that the API does not count everyone as the web server.
  const forwardedFor = (await headers()).get("x-forwarded-for") ?? "";
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    headers: { cookie, "x-forwarded-for": forwardedFor },
    cache: "no-store",
  });
  if (res.status === 401) redirect("/login");
  if (!res.ok) throw new ApiError(res.status);
  return res.json() as Promise<T>;
}

export const getMe = cache(() => apiGet<MeResponse>("/me"));
