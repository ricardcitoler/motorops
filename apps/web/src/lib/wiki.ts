import { readFile } from "node:fs/promises";
import path from "node:path";
import "server-only";
import type { Locale } from "@/i18n/config";

export async function readWikiPage(file: string, locale: Locale): Promise<string> {
  return readFile(path.join(process.cwd(), "content/wiki", locale === "en" ? "en" : "", file), "utf8");
}
