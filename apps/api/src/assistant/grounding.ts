/** A written number can be read two ways: "1.200" is 1200 in Spanish and 1.2 in the data. */
function readings(token: string): number[] {
  const t = token.replace(/[.,]+$/, '');
  return [...new Set([Number(t), Number(t.replaceAll('.', '').replace(',', '.')), Number(t.replaceAll(',', ''))])].filter(Number.isFinite);
}
const tokens = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];
const decimals = (n: number) => (String(n).split('.')[1] ?? '').length;

type Known = { values: Set<number>; exact: Set<number> };
/** The numbers in the data. Those in a date and how many items a list has ("there are three options") count as they are, without unit changes: a "1" does not validate "1,000 kg". */
function numbersIn(source: unknown, known: Known): Known {
  if (typeof source === 'number') known.values.add(source);
  else if (typeof source === 'string') {
    const text = source
      // An id is not a figure: its loose digits would validate almost any number.
      .replace(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi, ' ')
      .replace(/\d{4}-\d{2}-\d{2}/g, (date) => (date.split('-').forEach((n) => known.exact.add(Number(n))), ' '))
      // "Del 7 al 13 de diciembre de 2026" is also a date, and its 13 does not validate "€13,000".
      .replace(/(?:\b\d{1,2} al )?\b\d{1,2} de [a-z]+(?: de \d{4})?/gi, (date) => (tokens(date).forEach((n) => known.exact.add(Number(n))), ' '));
    for (const t of tokens(text)) for (const n of readings(t)) known.values.add(n);
  } else if (Array.isArray(source)) {
    known.exact.add(source.length);
    source.forEach((s) => numbersIn(s, known));
  } else if (source && typeof source === 'object') Object.values(source).forEach((s) => numbersIn(s, known));
  return known;
}

/** In an answer, three digits after the separator are thousands: "1,000 kg" is not 1. */
const written = (token: string) => {
  if (/^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(token)) return [Number(token.replace(/[.,]/g, ''))];
  // With thousands and decimals there is only one reading: "13.000,00" is not 13.
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(token)) return [Number(token.replaceAll('.', '').replace(',', '.'))];
  if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(token)) return [Number(token.replaceAll(',', ''))];
  return readings(token);
};

/**
 * The figures in an answer that are not in what the tools returned nor in what the person wrote. It allows for the
 * rounding and unit changes the model makes (mm to m, minutes to hours). A calculation made by the model is also caught: a small
 * model gets them wrong and there is no way to know where it comes from.
 */
export function ungrounded(answer: string, sources: unknown[]): string[] {
  const { values, exact } = sources.reduce<Known>((all, s) => numbersIn(s, all), { values: new Set(), exact: new Set() });
  const all = new Set([...exact, ...[...values].flatMap((n) => [n, n / 1000, n * 1000, n / 60])]);
  const matches = (n: number) => all.has(n) || [...all].some((k) => Math.abs(k - n) <= 0.5000001 * 10 ** -decimals(n) && (decimals(n) > 0 || Math.abs(k) >= 10));
  const text = answer
    .replace(/\]\([^)]*\)/g, ']') // the target of the links
    .replace(/^\s*(?:[-*]\s+)?(?:\*\*)?\d+[.)]\s/gm, ''); // the numbering of a list
  return [...new Set(tokens(text).filter((t) => !written(t).some(matches)))];
}

/** Links to a record no tool returned. Those to a screen (/ordenes) mislead nobody. */
export function madeUpLinks(answer: string, sources: unknown[]): string[] {
  const given = JSON.stringify(sources);
  return [...answer.matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => m[1]).filter((path) => /[\da-f]{8}-/i.test(path) && !given.includes(path));
}

const plainText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/**
 * Names in the question that the answer takes for granted although no tool returned them: with "how much has Talleres Inventados
 * invoiced us?" the model queried everyone's total and said it was theirs. Sentences that deny it ("does not appear…") do not count.
 */
// ponytail: only names of two or more words; a single one ("Marcos") cannot be told apart from any other word.
export function unknownNames(answer: string, said: string[], results: unknown[]): string[] {
  const [question, given] = [plainText(said.join('\n')), plainText(JSON.stringify(results))];
  const found = answer
    .replace(/\]\([^)]*\)/g, ']')
    .split(/\n+|(?<=[a-záéíóú)][.!?])\s+/)
    .filter((phrase) => !/\b(no|ning[uú]n\p{L}*|sin|cap|sense|not|none|nothing|without|cannot|\p{L}+n['’]t)(?!\p{L})/iu.test(phrase))
    .flatMap((phrase) => phrase.match(/(?<![\p{L}\d])\p{Lu}[\p{L}]+(?:\s+(?:(?:de|del|la|las|los|y|i)\s+)*\p{Lu}[\p{L}.]*)+/gu) ?? []);
  return [...new Set(found)].filter((name) => question.includes(plainText(name)) && plainText(name).split(/\s+/).some((word) => word.length > 3 && !given.includes(word)));
}

/** How to phrase each condition the local model adds on its own. A type or a power source that was not named is not filtered. */
const WORDS: Record<string, Record<string, RegExp>> = {
  power: { ELECTRIC: /el[eéè]ctri|bater[ií]|litio|batter[iy]|lithium/i, DIESEL: /di[eéè]sel|gas[oó]il/i, LPG: /\bgas\b|\b(glp|lpg)\b|butan|propan/i, MANUAL: /manual|\ba mano\b|\bhand\b/i },
  environment: { INDOOR: /nave|almac[eé]n|interior|dentro|pasillo|estanter|magatzem|passad|cubierto|indoor|inside|warehouse|aisle|shel(f|ves)|racking/i, OUTDOOR: /calle|patio|exterior|fuera|obra|barro|campo|cami[oó]n|carrer|fora|fang|outdoor|outside|street|yard|building site|\bmud|\bfield|\blorr/i },
  type: {
    MANUAL_PALLET_TRUCK: /transpalet|traspalet|pallet (truck|jack)/i,
    ELECTRIC_PALLET_TRUCK: /transpalet|traspalet|pallet (truck|jack)/i,
    STACKER: /apilador|stacker/i,
    COUNTERBALANCE_3W: /(3|tres) (ruedas|rodes)|(3|three)[- ]wheel/i,
    COUNTERBALANCE_4W: /(4|cuatro|quatre) (ruedas|rodes)|(4|four)[- ]wheel/i,
    REACH_TRUCK: /retr[aàá]ctil|reach truck/i,
    ORDER_PICKER: /recogepedidos|preparar pedidos|picking|recollidor|order picker/i,
  },
};

/** "Two tonnes", "a thousand kilos": with numbers in words it cannot be checked. */
const SPELLED = /\b(una? tonelada|un metro|dos|tres|cuatro|quatre|cinco|cinc|seis|sis|siete|set|ocho|vuit|nueve|nou|diez|deu|doce|quince|veinte|cien|mil|quinient[oa]s|medi[oa]|mitja|a ton(ne)?|one met(re|er)|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|hundred|thousand|half)\b/i;
/** Each measurement written, with its unit if it has one: "6 metres" is not 6,000 kg. */
const measures = (text: string) =>
  [...text.matchAll(/(\d+(?:[.,]\d+)*)\s*(?:(kg|kilos?|quilos?|kilogramos?|t|tn|toneladas?|tones|kilograms?|tonnes?|tons?)|(mm|cm|m|metros?|metres?|meters?|cent[ií]met(?:ros?|res?|ers?)|mil[ií]met(?:ros?|res?|ers?)|millimet(?:res?|ers?)))?(?![\p{L}])/giu)].map(([, figure, weight, length]) => ({ figure, unit: weight ? 'weight' : length ? 'length' : null }));
/** Whether the person wrote that measurement, in metres, centimetres, millimetres, tonnes or kilos. */
const measured = (key: string, value: number, asked: string) =>
  SPELLED.test(asked) || measures(asked).some(({ figure, unit }) => (unit === null || (unit === 'weight') === (key === 'loadKg')) && readings(figure).some((n) => [1, 10, 1000].some((k) => Math.abs(n * k - value) < 0.01)));
/** "At 6 metres": the height at which the lifting capacity is being asked. */
const heightIn = (text: string) => /\b(?:a|to|at) (\d+(?:[.,]\d+)?) ?(?:m|metros|metres|meters)\b/i.exec(text)?.[1];

/** The power source and type named in the question, in case the model leaves them out: "the diesel one that carries the most" is not the one that carries the most of all. */
function named(question: string) {
  if (/\b(no|sin|sense|ni|not|without|\w+n['’]t)\b/i.test(question.replace(/sin asfaltar|sense asfaltar/gi, ''))) return {}; // "if they don't want diesel"
  const only = (key: string) => {
    const found = Object.entries(WORDS[key]).filter(([, words]) => words.test(question));
    return found.length === 1 ? { [key]: found[0][0] } : {};
  };
  return { ...only('power'), ...only('type'), ...(/barro|fango|fang\b|sin asfaltar|sense asfaltar|\bmud|unpaved|rough terrain/i.test(question) && { type: 'ROUGH_TERRAIN' }) };
}

/** A period in the question. */
const PERIOD = /\b(hoy|avui|ayer|ahir|semanas?|setman(a|es)|mes(es|os)?|trimestres?|años?|anys?|días?|dies|desde|des de|entre|quincenas?|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|gener|febrer|març|maig|juny|juliol|agost|setembre|novembre|desembre|today|yesterday|weeks?|months?|quarters?|years?|days?|fortnights?|since|between|january|february|march|april|(in|of|\d) may|june|july|august|september|october|november|december)(?!\p{L})|\b20\d\d\b/iu;
/** Before any workshop's first invoice. */
export const ALWAYS = '2000-01-01';
/** "By week" says how to split, not when. */
const SPLIT = /\b(por|cada|per) (semanas?|setman(a|es)|mes(es|os)?|días?|dies)(?!\p{L})|\b(semanal|mensual|setmanal)\p{L}*|\b(by|per|each|every) (weeks?|months?|days?)(?!\p{L})|\b(week|month)ly\b/giu;
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
/** No dates in the question: the last eight weeks or six months, from a Monday or the 1st. The model used to pick a single week. */
function recent(bucket: unknown, today: string) {
  if (bucket === 'week') return addDays(today, -((new Date(today).getUTCDay() + 6) % 7) - 49);
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 10);
}

/** What is decided by looking at the question and not by the model: which dates the data covers if it does not say, and whether, about debts, it asks how many invoices or how much money. */
function asAsked(tool: string, args: Record<string, unknown>, said: string[], today?: string) {
  const last = said.at(-1) ?? '';
  // "And how much do they add up to?" still refers to the previous question's period.
  const asked = /^\W*(y|i|and)\b|\bsum(an|en)\b|\badds? up\b/iu.test(last) ? said.slice(-2).join('\n') : last;
  const dated = PERIOD.test(asked.replace(SPLIT, ' '));
  // A debt can be from any time: with "this month", in January it left out December's invoices.
  if (tool === 'list_records' && args.type === 'invoice' && args.open && !dated) return { ...args, from: undefined, to: undefined };
  if (tool !== 'query_data') return args;
  const out = { ...args };
  const owed = args.dataset === 'invoices' && ['pending', 'unpaid'].includes(String(args.measure));
  if (owed) {
    const [many, much] = [/\b(cu[aá]ntas|quantes|how many)\b/i.test(last), /\b(cu[aá]nto|quant|importe|import|dinero|diners|euros|how much|amount|money)\b/i.test(last)];
    if (many !== much) out.measure = many ? 'unpaid' : 'pending';
  }
  // "By week" is one bar per week, not per weekday.
  const split = [...last.matchAll(SPLIT)].map(([words]) => (/se(m|t)|week/i.test(words) ? 'week' : /m[eè]s|mens|month/i.test(words) ? 'month' : 'day'));
  if (split.length === 1 && split[0] !== 'day' && (args.groupBy === 'weekday' || args.groupBy === 'time')) Object.assign(out, { groupBy: 'time', bucket: split[0] });
  if (dated) return out;
  if (out.groupBy === 'time') return today ? { ...out, from: recent(out.bucket, today), to: today } : out;
  return owed ? { ...out, from: ALWAYS } : out;
}

/** The catalogue query without the conditions the person did not write. If the last question says how much the load weighs, it is another case: what came before ("diesel" for another customer) does not apply. */
export function onlyAsked(tool: string, input: string, said: string[], today?: string): string {
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(input) as Record<string, unknown>;
  } catch {
    return input; // malformed: the tool rejects it and the model fixes it
  }
  if (tool !== 'find_catalog_machines') return JSON.stringify(asAsked(tool, args, said, today));
  const last = said.at(-1) ?? '';
  // "The one with the most" only if asked: otherwise the largest would come up instead of the suitable ones.
  if (!/\b(m[aá]s|menos|mayor|menor|m[aá]xim[ao]|m[ií]nim[ao]|m[eé]s|menys|major|most|least|(high|low|larg|bigg|small|heavi|light|narrow|wid|tall|short)est)\b/i.test(last)) delete args.rank;
  if (args.model === undefined) Object.assign(args, { ...named(last), ...args });
  // "The biggest" without saying in what is the one that carries the most weight, not the widest: always the same criterion.
  if (/^(NARROW|WID)EST$/.test(String(args.rank)) && !/anch|estrech|ampl|estret|narrow|wid/i.test(last)) args.rank = args.rank === 'WIDEST' ? 'MOST_LOAD' : 'LEAST_LOAD';
  // "The one that lifts the most" is the one that can handle the most weight; "the one that reaches highest" is something else.
  if (args.rank === 'HIGHEST_LIFT' && /levant|carg|peso|aixec|càrreg|carreg|lift|carr(y|ies)|load|weight|heav/i.test(last) && !/alto|alt[ao]?\b|altura|lleg|elev|arrib|high|height|reach|tall/i.test(last)) args.rank = 'MOST_LOAD';
  const height = heightIn(last);
  // "And at 5 metres?" after asking about 6: the model queried the 6 again.
  if (height && (String(args.rank).endsWith('_LOAD') || args.liftMm !== undefined || args.model !== undefined)) args.liftMm = Math.round(Number(height.replace(',', '.')) * 1000);
  // For "the one in the catalogue that carries the most" only this question counts, unless it points to what came before ("of those", "for that customer").
  const alone = args.rank !== undefined && !/\b(es[aeo]s?|est[aeo]s?|ell[ao]s|anterior(es)?|aquest[ae]?s?|those|these|them|previous)\b/i.test(last);
  const asked = alone || /\d\s*(kg|kilos|quilos|t|tn|toneladas|tones|kilograms?|tonnes?|tons?)\b/i.test(last) ? last : said.join('\n');
  return JSON.stringify(Object.fromEntries(Object.entries(args).filter(([key, value]) => (typeof value === 'number' ? measured(key, value, alone ? last : said.join('\n')) : (WORDS[key]?.[String(value)]?.test(asked) ?? true)))));
}
