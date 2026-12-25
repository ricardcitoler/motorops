import { messageTranslator } from '@motorops/shared';

/** What find_catalog_machines returns for the notice; `machines` are the ones the model received, with what their sheet lacks. */
export type CatalogFacts = { kind: 'search' | 'rank' | 'model'; total: number; conditions: string[]; dropped: string[]; link: string; machines: { model: string; missing: string[] }[] };

const TITLE = '**Comprobado en el catálogo:** ';
const DATES = '**Fechas del gráfico:** ';
const TITLE_EN = '**Checked in the catalogue:** ';
const DATES_EN = '**Dates of the chart:** ';
/** Which days each chart covers: the card does not say so and the model keeps quiet about it, especially if the program set the dates. */
export const datesNotice = (days: string[], english = false) => (days.length ? `\n\n${english ? DATES_EN : DATES}${[...new Set(days)].join('; ')}.` : '');
const list = (items: string[]) => items.join(', ');

/** The catalogue's conditions and missing data arrive in Spanish, the model's language; here, for whoever reads them in English. */
const LABELS_EN = messageTranslator({
  '{}, porque en obra o campo no se busca por pasillo': '{}, because on a building site or in the field the aisle is not used to search',
  'modelo {}': 'model {}',
  'carga de {}': 'load of {}',
  'altura de {}': 'height of {}',
  'pasillo de {}': 'aisle of {}',
  'marca {}': 'brand {}',
  'para interior': 'for indoors',
  'para exterior': 'for outdoors',
  'transpaleta manual': 'hand pallet truck',
  'transpaleta eléctrica': 'electric pallet truck',
  apilador: 'stacker',
  'carretilla contrapesada de 3 ruedas': '3-wheel counterbalance truck',
  'carretilla contrapesada de 4 ruedas': '4-wheel counterbalance truck',
  'carretilla retráctil': 'reach truck',
  recogepedidos: 'order picker',
  'carretilla todoterreno': 'rough terrain truck',
  'otra máquina': 'other machine',
  eléctrica: 'electric',
  diésel: 'diesel',
  'gas (GLP)': 'gas (LPG)',
  manual: 'manual',
  'lo que levanta a {}': 'what it lifts at {}',
  'el pasillo que necesita': 'the aisle it needs',
});
const inEnglish = (label: string): string => {
  const [, start, reason] = /^(.*)(, porque en obra .*)$/.exec(label) ?? [];
  // "1.200 kg" and "4,5 m" are 1,200 kg and 4.5 m.
  return reason ? inEnglish(start) + LABELS_EN(`{}${reason}`).slice(2) : LABELS_EN(label).replace(/\d+(?:[.,]\d+)+(?= k?[gm]\b)/g, (n) => n.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')));
};

/** The whole name: "CPD15" is not "CPD15SQ". */
const names = (text: string, model: string) => new RegExp(`(?<![\\w-])${model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(text);

/** "They can lift 1,200 kg to 5 metres": it asserts a weight at a height. "It is not published" or "to lift 1,200 kg" do not assert it. */
const CLAIM = /\b(pueden?|podr[ií]an?|podrán?|cumplen?|cumplir\p{L}*|sirven?|adecuad[ao]s?|apt[ao]s?|capa(z|ces)|levantan?|suben?|elevan?|soportan?|cargan?|admiten?|aguantan?|capacidad|poden|aixe(ca|quen)|can|could|lifts?|lifting|handles?|carr(y|ies)|raises?|suitable|suits?|copes?|meets?|capable|capacity|able|rated)(?!\p{L})/iu;
const NOT_CLAIM = /\b(no|sin|sense|ni|si|cliente|client|not|cannot|without|whether|if|customer|\p{L}+n['’]t)(?!\p{L})/iu;
/** "Confirm that it can handle 1,200 kg" does not assert it; "it can handle 1,200 kg, but confirm it" does. */
const CHECK_FIRST = /\b(conf[ií]rm|compr[uo]e?b|cons[uú]lt|verif|p[ei]d|check|ask|make sure)\p{L}*.*?\b(que|si|that|if|whether|it)\b/iu;
const claims = (phrase: string) => {
  const before = phrase.slice(0, CLAIM.exec(phrase)?.index ?? 0);
  return CLAIM.test(phrase) && !NOT_CLAIM.test(phrase) && !CHECK_FIRST.test(before);
};
/** Sentences that take for granted what a machine lifts at a height its sheet does not give: the figures are the question's, so the figure check does not notice. */
export function unprovenLoads(answer: string, facts: CatalogFacts[]): string[] {
  const machines = facts.flatMap((f) => f.machines);
  const heights = new Set(machines.flatMap((m) => m.missing.flatMap((what) => /^lo que levanta a ([\d,]+) m$/.exec(what)?.[1] ?? [])));
  let current: string[] = []; // in a list, the data goes below the name
  return answer.split(/\n+|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚ¿¡*])/).filter((phrase) => {
    const named = machines.filter((m) => names(phrase, m.model)).map((m) => m.model);
    if (named.length) current = named;
    const about = named.length ? named : /^\s+[-*]/.test(phrase) ? current : machines.filter((m) => names(answer, m.model)).map((m) => m.model);
    return [...heights].some(
      (h) =>
        new RegExp(`\\b(?:a|to|at|up to) (?:una altura de |a height of )?(?:los )?${h.replace(',', '[.,]')}(?:[.,]0+)? ?m(?:etros|etres|eters?)?\\b`, 'i').test(phrase) &&
        /\d\s*(kg|kilos|quilos|t|toneladas?|tones|kilograms?|tonnes?|tons?)\b/i.test(phrase) &&
        claims(phrase) &&
        machines.some((m) => about.includes(m.model) && m.missing.includes(`lo que levanta a ${h} m`)),
    );
  });
}

/** What a small model keeps quiet about: how many it shows out of the total, which condition was not used and which figure is missing. The program writes it, not the model. */
export function catalogNotice(answer: string, facts: CatalogFacts[], english = false): string {
  const say = (labels: string[]) => list(english ? labels.map(inEnglish) : labels);
  const lines = facts.flatMap((f) => {
    const shown = f.machines.filter((m) => names(answer, m.model));
    const asked = f.conditions.length ? ` (${say(f.conditions)})` : '';
    const missing = [...new Set(shown.flatMap((m) => m.missing))].map((what) => `${say([what])} (${list(shown.filter((m) => m.missing.includes(what)).map((m) => m.model))})`);
    if (english)
      return [
        f.kind === 'search' && f.total > 0 && `There ${f.total === 1 ? 'is 1 sheet' : `are ${f.total} sheets`}${asked}${shown.length < f.total ? ` and ${shown.length} ${shown.length === 1 ? 'is' : 'are'} shown here` : ''}. [View all](${f.link}).`,
        f.kind === 'rank' && f.total > 0 && `All ${f.total} sheets${asked} have been compared. [View them in order](${f.link}).`,
        f.dropped.length > 0 && `Not taken into account: ${say(f.dropped)}.`,
        missing.length > 0 && `Not stated on the sheet: ${missing.join('; ')}.`,
      ].filter((l) => l !== false);
    return [
      f.kind === 'search' && f.total > 0 && `Hay ${f.total} ${f.total === 1 ? 'ficha' : 'fichas'}${asked}${shown.length < f.total ? ` y aquí ${shown.length === 1 ? 'sale 1' : `salen ${shown.length}`}` : ''}. [Ver todas](${f.link}).`,
      f.kind === 'rank' && f.total > 0 && `Se han comparado las ${f.total} fichas${asked}. [Verlas en orden](${f.link}).`,
      f.dropped.length > 0 && `No se ha tenido en cuenta: ${list(f.dropped)}.`,
      missing.length > 0 && `No consta en la ficha: ${missing.join('; ')}.`,
    ].filter((l) => l !== false);
  });
  return lines.length ? `\n\n${english ? TITLE_EN : TITLE}${[...new Set(lines)].join(' ')}` : '';
}

/** Without the notice: in the history, the model would imitate it and carry its conditions along. */
export const withoutNotice = (text: string) => [TITLE, DATES, TITLE_EN, DATES_EN].reduce((rest, title) => rest.split(`\n\n${title}`)[0], text);
