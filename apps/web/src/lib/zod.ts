import * as z from "zod";
import { ca, en, es } from "zod/locales";
import type { Locale } from "@/i18n/config";

type Translate = (key: string, values?: Record<string, number>) => string;
let t: Translate | undefined;
// One by one: `z.locales[language]` would put some fifty languages in the browser. For the same reason, `import * as z` and not `{ z }`.
const LOCALES: Record<Locale, () => Parameters<typeof z.config>[0]> = { es, ca, en };

/** Called by I18nClient when painting: validation messages in the interface's language. */
export function setValidationMessages(translate: Translate, locale: Locale) {
  if (translate === t) return;
  t = translate;
  z.config(LOCALES[locale]());
}

// Short messages, under each field. A schema's own message takes priority.
z.config({
  customError: (issue) => {
    if (!t) return undefined;
    const empty = issue.input === undefined || issue.input === null || issue.input === "";
    if (empty && (issue.code === "invalid_type" || issue.code === "too_small")) return t("required");
    if (issue.code === "too_small" && issue.origin === "string") return issue.minimum === 1 ? t("required") : t("minLength", { n: Number(issue.minimum) });
    if (issue.code === "too_big" && issue.origin === "string") return t("maxLength", { n: Number(issue.maximum) });
    if (issue.code === "too_small" && issue.origin === "number") return t(issue.inclusive ? "min" : "greaterThan", { n: Number(issue.minimum) });
    if (issue.code === "too_big" && issue.origin === "number") return t(issue.inclusive ? "max" : "lessThan", { n: Number(issue.maximum) });
    if (issue.code === "invalid_type" && issue.expected === "number") return t("number");
    if (issue.code === "invalid_type" && issue.expected === "int") return t("integer");
    if (issue.code === "invalid_format" && issue.format === "email") return t("email");
    if (issue.code === "invalid_format") return t("format");
    if (issue.code === "invalid_value") return t("option");
    return undefined;
  },
});
