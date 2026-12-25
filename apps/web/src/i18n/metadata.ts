import { getTranslations } from "next-intl/server";
import type { Messages } from "next-intl";

/** `export const generateMetadata = pageTitle("customers")`: tab title in the user's language. */
export const pageTitle = (key: keyof Messages["titles"]) => async () => ({ title: `${(await getTranslations("titles"))(key)} · MotorOps` });
