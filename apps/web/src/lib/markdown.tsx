import type { ReactNode } from "react";
import { headingId } from "@/lib/help";
import { cn } from "@/lib/utils";

/**
 * A small Markdown to JSX renderer, without external dependencies: it covers what the pages in
 * `content/wiki` use (headings, lists, tables, quotes, code blocks, images, links and emphasis).
 * It does not aim to cover the whole Markdown standard, only what we write by hand in that folder.
 */

const IMAGE_SIZES: Record<string, { width: number; height: number }> = {
  "dashboard.png": { width: 2880, height: 5152 },
  "orden-de-trabajo.png": { width: 2880, height: 3404 },
  "mi-jornada-tablet.png": { width: 1640, height: 2360 },
  "inventario.png": { width: 2880, height: 4154 },
  "presupuesto.png": { width: 2880, height: 1800 },
  "factura.png": { width: 2880, height: 2106 },
  "factura-pdf.png": { width: 1440, height: 2037 },
  "auditoria.png": { width: 2880, height: 6204 },
  "backup-sin-carpeta-ajustes.png": { width: 1392, height: 1200 },
  "avisos-reglas.png": { width: 2880, height: 2324 },
  "avisos-plantilla.png": { width: 2880, height: 4588 },
  "cliente-comunicaciones.png": { width: 2880, height: 5732 },
  "comunicaciones-historial.png": { width: 2880, height: 9720 },
  "comunicados.png": { width: 2880, height: 2400 },
  "analitica.png": { width: 2880, height: 6588 },
  "sustitucion.png": { width: 2880, height: 1800 },
  "flota.png": { width: 2880, height: 2130 },
  "flota-contrato.png": { width: 2880, height: 1374 },
  "agenda.png": { width: 2880, height: 3098 },
  "ajustes.png": { width: 2880, height: 3264 },
  "asistente.png": { width: 2880, height: 1800 },
  "catalogo.png": { width: 2880, height: 4526 },
};

type InlinePattern = { name: "image" | "link" | "bold" | "code" | "italic"; re: RegExp };

const INLINE_PATTERNS: InlinePattern[] = [
  { name: "image", re: /!\[([^\]]*)\]\(([^)\s]+)\)/ },
  { name: "link", re: /\[([^\]]+)\]\(([^)\s]+)\)/ },
  { name: "bold", re: /\*\*([^*]+)\*\*/ },
  { name: "code", re: /`([^`]+)`/ },
  { name: "italic", re: /(?<!\*)\*([^*]+)\*(?!\*)/ },
];

/** Paths of the application itself: `/ordenes/…`, never `//other.site` nor `/\\other.site`. */
const APP_PATH = /^\/[a-z]/i;

/** `untrusted`: text we did not write (the assistant). No images and no outward links: they could take data out in their address. */
function parseInline(text: string, key: string, untrusted = false): ReactNode[] {
  if (!text) return [];
  let best: { pattern: InlinePattern; match: RegExpExecArray } | null = null;
  for (const pattern of INLINE_PATTERNS) {
    const match = pattern.re.exec(text);
    if (match && (!best || match.index < best.match.index)) best = { pattern, match };
  }
  if (!best) return [text];
  const { pattern, match } = best;
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + match[0].length);
  const nodes: ReactNode[] = [];
  if (before) nodes.push(before);
  switch (pattern.name) {
    case "image": {
      const [, alt, src] = match;
      if (untrusted) {
        nodes.push(alt);
        break;
      }
      const file = src.split("/").pop() ?? "";
      const size = IMAGE_SIZES[file];
      // eslint-disable-next-line @next/next/no-img-element -- screenshots served as they are from /public/wiki
      nodes.push(<img key={key} src={src} alt={alt} width={size?.width} height={size?.height} className="w-full max-w-2xl rounded-lg ring-1 ring-foreground/10" loading="lazy" />);
      break;
    }
    case "link": {
      const [, label, href] = match;
      if (untrusted && !APP_PATH.test(href)) {
        nodes.push(label);
        break;
      }
      const internal = href.startsWith("./") || APP_PATH.test(href);
      nodes.push(
        internal ? (
          <a key={key} href={href.startsWith("./") ? `/wiki/${href.slice(2)}` : href} className="underline underline-offset-4 hover:text-foreground">
            {label}
          </a>
        ) : (
          <a key={key} href={href} className="underline underline-offset-4 hover:text-foreground" target="_blank" rel="noreferrer">
            {label}
          </a>
        ),
      );
      break;
    }
    case "bold":
      nodes.push(<strong key={key}>{parseInline(match[1], `${key}-b`, untrusted)}</strong>);
      break;
    case "code":
      nodes.push(
        <code key={key} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
          {match[1]}
        </code>,
      );
      break;
    case "italic":
      nodes.push(<em key={key}>{match[1]}</em>);
      break;
  }
  nodes.push(...parseInline(after, `${key}-r`, untrusted));
  return nodes;
}

type Inline = (text: string, key: string) => ReactNode[];

function parseTable(lines: string[], inline: Inline): ReactNode {
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
  const header = cells(lines[0]);
  const rows = lines.slice(2).map(cells);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b">
            {header.map((h, i) => (
              <th key={i} className="px-3 py-2 text-left font-medium text-muted-foreground">
                {inline(h, `th-${i}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-foreground/5">
              {row.map((cell, c) => (
                <td key={c} className="px-3 py-2 align-top">
                  {inline(cell, `td-${r}-${c}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function renderMarkdown(markdown: string, { untrusted = false } = {}): ReactNode[] {
  const inline: Inline = (text, key) => parseInline(text, key, untrusted);
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.startsWith("```")) {
      const content: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        content.push(lines[i]);
        i++;
      }
      i++; // closing
      blocks.push(
        <pre key={key++} className="overflow-x-auto rounded-lg bg-muted p-4 text-sm">
          <code>{content.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = untrusted ? 3 : heading[1].length;
      const text = inline(heading[2], `h-${key}`);
      const className =
        level === 1
          ? "text-[28px] leading-tight font-medium"
          : level === 2
            ? "mt-2 text-xl font-medium"
            : "text-base font-medium";
      blocks.push(
        level === 1 ? (
          <h1 key={key++} className={className}>
            {text}
          </h1>
        ) : level === 2 ? (
          <h2 key={key++} id={headingId(heading[2])} className={cn(className, "scroll-mt-6")}>
            {text}
          </h2>
        ) : (
          <h3 key={key++} id={untrusted ? undefined : headingId(heading[2])} className={cn(className, "scroll-mt-6")}>
            {text}
          </h3>
        ),
      );
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push(<hr key={key++} className="border-foreground/10" />);
      i++;
      continue;
    }

    if (line.trim().startsWith(">")) {
      const content: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        content.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={key++} className="border-l-2 border-signal/60 pl-4 text-muted-foreground italic">
          {inline(content.join(" "), `bq-${key}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^\|.*\|$/.test(line.trim()) && lines[i + 1] && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(lines[i + 1].trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i]);
        i++;
      }
      blocks.push(<div key={key++}>{parseTable(tableLines, inline)}</div>);
      continue;
    }

    const orderedItem = /^\d+\.\s+(.*)$/;
    const unorderedItem = /^[-*]\s+(.*)$/;
    if (orderedItem.test(line) || unorderedItem.test(line)) {
      const ordered = orderedItem.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? orderedItem : unorderedItem).test(lines[i])) {
        const m = (ordered ? orderedItem : unorderedItem).exec(lines[i])!;
        items.push(m[1]);
        i++;
      }
      const children = items.map((item, idx) => <li key={idx}>{inline(item, `li-${key}-${idx}`)}</li>);
      blocks.push(
        ordered ? (
          <ol key={key++} className="list-decimal space-y-1 pl-5">
            {children}
          </ol>
        ) : (
          <ul key={key++} className="list-disc space-y-1 pl-5">
            {children}
          </ul>
        ),
      );
      continue;
    }

    // Paragraph: joins consecutive lines up to the next blank one.
    // The first is always taken: it may start like another block without being one (a half-written table) and we have to move on.
    const paragraph: string[] = [lines[i++]];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|\||[-*]\s|\d+\.\s)/.test(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} className="leading-relaxed text-foreground/90">
        {inline(paragraph.join(" "), `p-${key}`)}
      </p>,
    );
  }

  return blocks;
}
