import { appendFileSync } from 'node:fs';
import { ReadableStream as NodeStream } from 'node:stream/web';
import { wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from 'ai';
import { catalogNotice, datesNotice, unprovenLoads, type CatalogFacts } from './catalog-notice.js';
import { madeUpLinks, onlyAsked, ungrounded, unknownNames } from './grounding.js';

type Model = Exclude<LanguageModel, string>;
type WrapStream = NonNullable<LanguageModelMiddleware['wrapStream']>;
type Params = Parameters<WrapStream>[0]['params'];
type Stream = Awaited<ReturnType<WrapStream>>['stream'];
type Chunk = Stream extends ReadableStream<infer C> ? C : never;

/**
 * A small model answers from memory unless reminded right next to the question, more so when there are previous answers:
 * the history goes without the queries each one made.
 */
const REMINDER = '\n\n(Antes de contestar, llama ahora a las herramientas: los datos y cifras salen de ellas, aunque la pregunta se parezca a otra anterior, y cómo se usa el programa sale de read_wiki. Si pide crear o cambiar algo, llama a propose_change otra vez, aunque ya hayas propuesto otro cambio, y pon solo los datos que ha dicho; si falta el nombre u otro obligatorio, pregúntaselo en vez de inventarlo.)';
/** With "the highest invoice", the local model adds them all up with query_data and says it cannot know. */
const EXTREMES = '\n\n(El más alto, el más caro, el más barato o el más antiguo de unos registros: list_records con `sortBy`; por ejemplo, la factura más alta, type invoice y sortBy total; el recambio más caro, type product y sortBy price. Quién ha vendido, facturado o trabajado más: query_data con `groupBy`. El recambio que más se gasta, se usa o se vende no es el más caro: query_data con dataset partsUsed, measure quantity y groupBy product. La máquina del catálogo que más o menos algo: find_catalog_machines con `rank`.)';
export const fresh = <T extends { content: string }>(messages: T[]) =>
  messages.map((m, i) => (i === messages.length - 1 ? { ...m, content: m.content + REMINDER + (/\b(m[aá]s|menos|mayor|menor|m[eé]s|menys|most|least|(high|low|larg|bigg|small|cheap|old|new|heavi|narrow|wid)est)\b/i.test(m.content) ? EXTREMES : '') } : m));

const RETRIES = 2;
const correction = (figures: string[], links: string[], loads: string[], names: string[]) =>
  [
    'Tu respuesta no se ha enseñado: tiene datos que no han devuelto las herramientas en esta respuesta ni ha escrito la persona.',
    figures.length > 0 && `Cifras sin origen: ${figures.join(', ')}. No las pongas ni hagas cuentas por tu lado.`,
    loads.length > 0 && `Su ficha no dice cuánto levantan a esa altura, así que no lo afirmes: ${loads.map((l) => `«${l.trim()}»`).join(' ')} Di que hay que pedir el diagrama de cargas.`,
    names.length > 0 && `Ninguna herramienta ha devuelto nada de ${names.map((n) => `«${n}»`).join(', ')}: los datos que has dado no son suyos. Búscalo con search_records; si no sale, di que no aparece y no des ninguna cifra. Si sale, repite la consulta con su \`id\` en \`filters\`.`,
    links.length > 0 && `Enlaces inventados: ${links.join(', ')}. Usa solo el \`path\` de las herramientas.`,
    'Consulta con una herramienta lo que te falte y contesta otra vez a la pregunta. Si un dato no está, dilo. No menciones esta corrección.',
  ].filter(Boolean).join(' ');
const giveUp = (what: string[], english: boolean) =>
  english
    ? `I could not answer with checked data: what I came up with had something that is not in your data (${what.join(', ')}). Try asking me another way, or look it up on its screen.`
    : `No he podido contestar con datos comprobados: en lo que me salía había algo que no está en tus datos (${what.join(', ')}). Prueba a preguntármelo de otra forma o míralo en su pantalla.`;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** What the tools returned in this answer and what the person wrote. Previous answers do not count: that way a mistake does not pass from one to the next. */
function sourcesOf({ prompt }: Params, english: boolean) {
  const said = prompt.flatMap((m) => (m.role === 'user' ? m.content.flatMap((p) => (p.type === 'text' ? [p.text.split(REMINDER)[0]] : [])) : [])); // without our reminder, which they did not write
  const results = prompt.flatMap((m) => (m.role === 'tool' ? m.content.flatMap((p) => (p.type === 'tool-result' && 'value' in p.output ? [p.output.value as unknown] : [])) : []));
  // The notice comes from here, so it does not matter how each provider wraps the result.
  const facts = results.flatMap((r) => {
    const found = (typeof r === 'string' ? parsed(r) : r) as { facts?: CatalogFacts } | null;
    return found?.facts ? [found.facts] : [];
  });
  const days = results.flatMap((r) => {
    const found = (typeof r === 'string' ? parsed(r) : r) as { chart?: unknown; days?: string; daysEn?: string } | null;
    return found?.chart && found.days ? [(english && found.daysEn) || found.days] : [];
  });
  const guide = prompt.some((m) => m.role === 'tool' && m.content.some((p) => p.type === 'tool-result' && p.toolName === 'read_wiki'));
  return { said, results, facts, days, guide };
}

/** The local model does not know how a chart is shown: it writes an image that does not exist and says to press it. The card already has its button. */
export function tidy(text: string, drawn: boolean, english = false) {
  const clean = text
    .replace(/!\[[^\]\n]*(?:\]\([^)\n]*\)?|$)/g, '') // also half written: the local model stops when it starts an embedded one (ai-providers.ts)
    .split(/(?<=[.!?:])(?=\s)|(?=\n)/)
    .filter((phrase) => !drawn || !/\b(imagen|imatge|image|picture|clic|click|descarg\p{L}*|descàrreg\p{L}*|download\p{L}*)(?!\p{L})/iu.test(phrase))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean || (drawn ? (english ? 'Here is the chart.' : 'Aquí tienes el gráfico.') : text);
}

/**
 * Between the model and the screen: it holds back each answer, checks that its figures and links come from the data and, if not, makes the
 * model repeat it. If there is no way, it says it does not know instead of showing it. It also removes from queries the conditions nobody asked for.
 * `english`: the language of what the program itself adds; the model answers in the question's.
 */
export function guarded(model: Model, known: string[], english = false): Model {
  const wrapStream: WrapStream = async ({ doStream, params, model: inner }) => {
    const { said, results, facts, days, guide } = sourcesOf(params, english);
    const today = /\d{4}-\d\d-\d\d/.exec(known.join(' '))?.[0];
    const sources = [...known, ...said, ...results];
    const first = await doStream();
    const check = async function* (): AsyncGenerator<Chunk> {
      let stream = first.stream;
      for (let retry = 0; ; retry++) {
        const chunks: Chunk[] = [];
        for await (const c of stream) chunks.push(c);
        const raw = chunks.map((c) => (c.type === 'text-delta' ? c.delta : '')).join('');
        const calls = chunks.some((c) => c.type === 'tool-call');
        const text = calls || !raw.trim() ? raw : tidy(raw, days.length > 0 && !guide, english);
        const figures = calls ? [] : ungrounded(text, sources);
        const links = calls ? [] : madeUpLinks(text, sources);
        const loads = calls ? [] : unprovenLoads(text, facts);
        const names = calls ? [] : unknownNames(text, said, [...known, ...results]);
        const bad = figures.length > 0 || links.length > 0 || names.length > 0;
        // If it insists on what a machine lifts, that sentence is removed: the rest has been checked.
        const last = retry === RETRIES;
        // To measure (eval-assistant) whether it rejects good answers. Off: it would be workshop data in a file.
        if ((bad || loads.length) && process.env.AI_GUARD_LOG) appendFileSync(process.env.AI_GUARD_LOG, `${JSON.stringify({ question: said.at(-1), retry, figures, links, loads, names, text })}\n`);
        if (!bad && (!loads.length || last)) {
          const shown = loads.reduce((all, phrase) => all.replace(phrase, ''), text);
          const start = chunks.find((c) => c.type === 'text-delta');
          for (const c of chunks) {
            // What it writes before querying is unchecked, and unnecessary.
            if (calls && c.type.startsWith('text-')) continue;
            if (c.type === 'tool-call') yield { ...c, input: onlyAsked(c.toolName, c.input, said, today) };
            else if (c.type !== 'text-delta') yield c;
            // It is already held back whole, so it goes out in one go.
            else if (c === start) yield { ...c, delta: shown + datesNotice(days, english) + catalogNotice(shown, facts, english) };
          }
          return;
        }
        if (last) {
          let told = false;
          for (const c of chunks) {
            if (c.type === 'text-delta') {
              if (!told) yield { ...c, delta: giveUp([...figures, ...links, ...names], english) };
              told = true;
            } else yield c;
          }
          return;
        }
        const prompt: Params['prompt'] = [...params.prompt, { role: 'assistant', content: [{ type: 'text', text }] }, { role: 'user', content: [{ type: 'text', text: correction(figures, links, loads, names) }] }];
        stream = (await inner.doStream({ ...params, prompt })).stream;
      }
    };
    return { ...first, stream: NodeStream.from(check()) as unknown as Stream };
  };
  return wrapLanguageModel({ model: model as never, middleware: { specificationVersion: 'v4', wrapStream } });
}
