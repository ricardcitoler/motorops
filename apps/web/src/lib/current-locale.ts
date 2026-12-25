import { cache } from "react";
import { DEFAULT_LOCALE, INTL_LOCALE, isLocale, type Locale } from "@/i18n/config";

/** One per request in Server Components; `i18n/request.ts` fills it in when it reads the cookie. */
export const requestLocale = cache(() => ({ locale: DEFAULT_LOCALE as Locale }));

/**
 * Language for figures and dates without passing it to every call. In a client component painted on the server there is no
 * request to look at: there, pass `useLocale()`.
 */
export function currentLocale(): Locale {
  if (typeof document === "undefined") return requestLocale().locale;
  const value = /(?:^|; )locale=(\w+)/.exec(document.cookie)?.[1];
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** A number format that writes in the interface's language, or in the one given. */
export function numberFormat(options?: Intl.NumberFormatOptions) {
  const made: Partial<Record<Locale, Intl.NumberFormat>> = {};
  return { format: (n: number, locale: Locale = currentLocale()) => (made[locale] ??= new Intl.NumberFormat(INTL_LOCALE[locale], options)).format(n) };
}
