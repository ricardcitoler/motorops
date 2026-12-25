/** Languages of the interface. To add one: its code here, its name and `messages/<code>.json`. */
export const LOCALES = ["es", "ca", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";
export const LOCALE_NAMES: Record<Locale, string> = { es: "Castellano", ca: "Català", en: "English" };
/** BCP 47 tag for Intl (dates, numbers, amounts). */
export const INTL_LOCALE: Record<Locale, string> = { es: "es-ES", ca: "ca-ES", en: "en-GB" };
export const LOCALE_COOKIE = "locale";

export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
