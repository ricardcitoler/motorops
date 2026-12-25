"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setValidationMessages } from "@/lib/zod";
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES, type Locale } from "./config";

/** Language of the document and of Zod's validation messages. */
export function I18nClient() {
  const locale = useLocale();
  const t = useTranslations("validation");
  setValidationMessages((key, values) => t(key as never, values as never), locale);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}

/** Changes the language: stores it in a cookie and paints the page again. */
export function LocaleSelect({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  function change(value: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <NativeSelect aria-label={t("language")} className={className} value={locale} onChange={(e) => change(e.target.value as Locale)}>
      {LOCALES.map((l) => (
        <NativeSelectOption key={l} value={l} lang={l}>
          {LOCALE_NAMES[l]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
