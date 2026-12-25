// Each language must have exactly the keys of es.json (the reference language).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
const read = (f) => keys(JSON.parse(readFileSync(new URL(`../messages/${f}`, import.meta.url), "utf8")));
const ref = new Set(read("es.json"));
let ok = true;
for (const f of readdirSync(new URL("../messages/", import.meta.url)).filter((f) => f !== "es.json")) {
  const own = new Set(read(f));
  const missing = [...ref].filter((k) => !own.has(k));
  const extra = [...own].filter((k) => !ref.has(k));
  if (missing.length || extra.length) {
    ok = false;
    console.error(`${f}: missing ${missing.join(", ") || "—"}; not needed ${extra.join(", ") || "—"}`);
  }
}
// The names of the data catalogue are requested by key (lib/metric-labels.ts): TypeScript does not see if one is missing.
const { METRICS, PRESET_WIDGETS } = await import("@motorops/shared");
const catalog = [
  ...Object.entries(METRICS).flatMap(([k, d]) => [`datasets.${k}.name`, ...Object.keys(d.measures).map((m) => `datasets.${k}.measures.${m}`), ...Object.keys(d.dimensions).map((x) => `dimensions.${x}`)]),
  ...PRESET_WIDGETS.map((p) => `presets.${p}`),
];
const unnamed = [...new Set(catalog)].filter((k) => !ref.has(`metrics.${k}`));
if (unnamed.length) {
  ok = false;
  console.error(`es.json: names missing in metrics: ${unnamed.join(", ")}`);
}

// Only the texts the browser uses are sent to it (src/i18n/client-messages.ts): imports are followed from each page and, from the
// first "use client" file on, the namespaces it requests are recorded. If the list does not match, the key would show instead of the text.
const src = fileURLToPath(new URL("../src/", import.meta.url));
const spaces = Object.keys(JSON.parse(readFileSync(new URL("../messages/es.json", import.meta.url), "utf8")));
const file = (path) => ["", ".tsx", ".ts", "/index.ts", "/index.tsx"].map((x) => path + x).find((f) => /\.tsx?$/.test(f) && existsSync(f));
function clientSpaces(entries) {
  const found = new Set();
  const seen = new Set();
  const visit = (path, client) => {
    if (!path || seen.has(`${client}${path}`)) return;
    seen.add(`${client}${path}`);
    const code = readFileSync(path, "utf8");
    client ||= /^\s*["']use client["']/.test(code);
    if (client) {
      for (const [, space] of code.matchAll(/useTranslations\(\s*["'`]([\w]+)/g)) found.add(space);
      // Without a namespace, the key carries it in front: t("common.done").
      if (/useTranslations\(\)/.test(code)) for (const [, space] of code.matchAll(/["'`](\w+)\.\w/g)) if (spaces.includes(space)) found.add(space);
    }
    for (const [, , from] of code.matchAll(/(?:^|\n)\s*(import|export)\s(?!type\b)(?:[^;"']*?\sfrom\s)?["']([^"']+)["']/g)) {
      if (from.startsWith("@/")) visit(file(resolve(src, from.slice(2))), client);
      else if (from.startsWith(".")) visit(file(resolve(path, "..", from)), client);
    }
    for (const [, from] of code.matchAll(/import\(["']@\/([^"']+)["']\)/g)) visit(file(resolve(src, from)), client);
  };
  for (const e of entries) visit(e, false);
  return [...found].sort();
}
const entries = readdirSync(`${src}app`, { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => /(^|\/)(page|layout|error|not-found|loading)\.tsx$/.test(f));
const paths = (inApp) => entries.filter((f) => f.startsWith("(app)/") === inApp).map((f) => resolve(src, "app", f));
const { PUBLIC_MESSAGES, APP_MESSAGES } = await import("../src/i18n/client-messages.ts");
const base = clientSpaces(paths(false));
for (const [name, list, needed] of [
  ["PUBLIC_MESSAGES", PUBLIC_MESSAGES, base],
  ["APP_MESSAGES", [...PUBLIC_MESSAGES, ...APP_MESSAGES], [...new Set([...base, ...clientSpaces(paths(true))])]],
]) {
  const missing = needed.filter((s) => !list.includes(s));
  const extra = list.filter((s) => !needed.includes(s));
  if (missing.length || extra.length) {
    ok = false;
    console.error(`src/i18n/client-messages.ts, ${name}: missing ${missing.join(", ") || "—"}; not needed ${extra.join(", ") || "—"}`);
  }
}

// The operations the API records in the audit log are also named by key: without its text, "signature.delivery" would show.
const api = fileURLToPath(new URL("../../api/src/", import.meta.url));
const actions = new Set(["signature.reception", "signature.delivery", "signature.fleetDelivery", "signature.fleetReturn"]); // the ones built with a variable
for (const f of readdirSync(api, { recursive: true }).filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"))) {
  for (const [, action] of readFileSync(resolve(api, f), "utf8").matchAll(/(?:audit\w*\([^)\n]*?|action: )'([a-z]\w*\.\w+)'/gi)) actions.add(action);
}
const unnamedActions = [...actions].filter((a) => !ref.has(`audit.actions.${a}`));
if (unnamedActions.length) {
  ok = false;
  console.error(`es.json: operations missing in audit.actions: ${unnamedActions.join(", ")}`);
}

// Each screen has its help, and the wiki section it leads to exists (src/lib/help.ts).
const { helpOf } = await import("../src/lib/help.ts");
const { wikiPage } = await import("@motorops/shared");
for (const page of entries.filter((f) => f.startsWith("(app)/") && f.endsWith("page.tsx"))) {
  const route = `/${page.slice("(app)/".length, -"page.tsx".length)}`.replace(/(.)\/$/, "$1");
  if (/^\/wiki|\/firmar(\/|$)/.test(route)) continue;
  for (const locale of ["es", "en"]) {
    const help = helpOf(route, locale);
    const wiki = help && wikiPage(help.slug);
    const article = wiki && readFileSync(new URL(`../content/wiki/${locale === "en" ? "en/" : ""}${wiki.file}`, import.meta.url), "utf8");
    if (!article || (help.heading && !article.split(/\r?\n/).some((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, "") === help.heading))) {
      ok = false;
      console.error(`src/lib/help.ts: ${route} does not lead to an existing wiki section${help?.heading ? ` ("${help.heading}")` : ""} in ${locale}`);
    }
  }
}

// With `import { z }`, the browser downloads Zod's messages in some fifty languages (docs/adr/0074).
for (const dir of ["../src/", "../../../packages/shared/src/"]) {
  const root = fileURLToPath(new URL(dir, import.meta.url));
  for (const f of readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
    if (/import (z|\{ z \}) from ["']zod["']/.test(readFileSync(resolve(root, f), "utf8"))) {
      ok = false;
      console.error(`${f}: use import * as z from "zod"`);
    }
  }
}
if (!ok) process.exit(1);
