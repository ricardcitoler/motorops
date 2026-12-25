import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { requestLocale } from "@/lib/current-locale";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "./config";

// The language goes in a cookie (not in the URL): it is a work app, it is not indexed.
// A language requested by hand (`getTranslations({ locale })`) rules: the quote page uses the customer's.
export default getRequestConfig(async ({ locale: asked }) => {
  const value = asked ?? (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(value) ? value : DEFAULT_LOCALE;
  if (!asked) requestLocale().locale = locale;
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default };
});
