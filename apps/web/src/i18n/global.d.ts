import type messages from "../../messages/es.json";
import type { Locale } from "./config";

// Keys are checked against es.json when compiling; the other languages must have the same ones (scripts/check-messages.mjs).
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
