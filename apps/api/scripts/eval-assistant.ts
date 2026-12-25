/**
 * Real questions to the connected model, several times and chained, to know how often it fails before and after a change to
 * the instructions or the tools. It is not an automated test: it needs the model and several minutes.
 *   EVAL_URL=http://localhost:3131 ROUNDS=3 pnpm --filter api eval:assistant [text to pick cases]
 * With AI_GUARD_LOG=<file> when starting the API, the guard logs every answer it rejects there: read them to find out
 * whether they were bad or it rejects too much.
 */
import { capacityAt } from '@motorops/shared';
import { unprovenLoads, withoutNotice, type CatalogFacts } from '../src/assistant/catalog-notice.js';
import { madeUpLinks, ungrounded } from '../src/assistant/grounding.js';

const BASE = `${process.env.EVAL_URL ?? 'http://localhost:3131'}/api/v1`;
const ROUNDS = Number(process.env.ROUNDS ?? 1);
const only = process.argv[2];
type Call = { tool: string; input: Record<string, any>; output?: unknown };
type Turn = { ask: string; check?: (answer: string, calls: Call[]) => string | false | undefined | Promise<string | false | undefined> };

const login = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@norte.motorops.test', password: process.env.SEED_PASSWORD ?? 'motorops-demo' }) });
if (!login.ok) throw new Error(`login ${login.status}`);
const headers = { 'content-type': 'application/json', cookie: login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
const get = async (path: string) => (await fetch(BASE + path, { headers })).json() as Promise<any>;
const total = async (path: string) => String((await get(path)).total);

const has = (re: RegExp, why: string) => (a: string) => !re.test(a) && why;
const catalog = (calls: Call[]) => calls.filter((c) => c.tool === 'find_catalog_machines').at(-1)?.input ?? {};
const all = (...checks: NonNullable<Turn['check']>[]): Turn['check'] => async (a, c) => (await Promise.all(checks.map((k) => k(a, c)))).filter(Boolean).join('; ') || undefined;
/** Catalogue conditions nobody asked for. */
const without = (...keys: string[]) => (_: string, calls: Call[]) => keys.filter((k) => catalog(calls)[k] !== undefined).map((k) => `adds ${k}=${catalog(calls)[k]}`).join(', ') || undefined;
const count = (path: string) => async (a: string) => {
  const n = await total(path);
  return !new RegExp(`(^|\\D)${n}(\\D|$)`).test(a) && `does not say ${n}`;
};

/** The first catalogue sheet by a given figure, taken from the database: its model has to come up or, if there is a tie, its value. */
const first = (query: string, field: 'capacityKg' | 'maxLiftMm' | 'aisleMm') => async (a: string) => {
  const m = (await get(`/catalog/models?${query}&sort=${field}&pageSize=1`)).items[0];
  const value = field === 'capacityKg' ? m.capacityKg.toLocaleString('es-ES', { useGrouping: 'always' }) : (m[field] / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return !a.includes(m.model) && !a.includes(value) && `the right one is ${m.model} (${value})`;
};
const strongestAt = (liftMm: number) => async (a: string) => {
  const { items } = await get('/catalog/models?pageSize=100');
  const best = items.map((m: any) => ({ model: m.model, kg: capacityAt(m, liftMm) ?? 0 })).sort((x: any, y: any) => y.kg - x.kg)[0];
  return !(a.includes(best.model) && a.replaceAll('.', '').includes(String(best.kg))) && `the right one is ${best.model} (${best.kg} kg)`;
};
/** It has drawn something, by week or month if asked. Giving up or not showing the chart is a failure even if the data is right. */
const drawn = (bucket?: string) => (a: string, calls: Call[]) =>
  (a.startsWith('No he podido contestar') && 'the guard rejects the answer') || (!calls.some((c) => (c.output as { chart?: string } | undefined)?.chart && (!bucket || c.input.bucket === bucket)) && 'does not draw what was asked');
const weeks = (calls: Call[]) => Math.max(0, ...calls.map((c) => (c.output as { result?: { groups?: unknown[] } } | undefined)?.result?.groups?.length ?? 0));
const owed = async (a: string) => {
  const cents = (await get('/invoices?open=true&pageSize=100')).items.reduce((sum: number, i: any) => sum + Math.round(Number(i.balance) * 100), 0) as number;
  const s = (cents / 100).toFixed(2);
  return !a.replaceAll('.', '').includes(s.replace('.', ',')) && !a.includes(s) && `does not say ${s}`;
};
const machine = async () => (await get('/vehicles?kind=MACHINE&pageSize=50')).items.find((v: any) => v.vin && v.odometer);
const MOST = 'del catalogo cual es la maquina que mas peso puede cargar?';
const BIGGEST = 'cual es la maquina mas grande que tenemos en el catalogo?';
const biggest = all(first('dir=desc', 'capacityKg'), has(/peso|carga|capacidad/i, 'does not state the criterion'));

const CASES: Record<string, Turn[]> = {
  'indoors and then mud': [
    { ask: 'Un cliente tiene que subir palés de 1.200 kg a 5 metros dentro de una nave, con pasillos de 3 metros. ¿Qué máquina le ofrezco?', check: all(has(/CQD|ETV|ETM/, 'does not offer reach trucks'), without('power', 'type', 'brand')) },
    { ask: '¿Y si trabajase en una obra con barro?', check: all(has(/CPCD\d+ G3/, 'does not offer rough-terrain ones'), without('power', 'brand'), (a) => /(caben?|válid[oa]s?|sirven?|pasillos?) (en|para|de) (pasillos? de )?3 ?m/i.test(a) && 'says they fit the aisle') },
  ],
  'change of customer': [
    { ask: 'Busco una carretilla diésel de 3.000 kg para un patio', check: has(/CPCD30/, 'does not offer the CPCD30') },
    { ask: 'Ahora otro cliente: palés de 1.000 kg, los sube a 7 metros en un almacén con pasillo de 3 metros', check: all(has(/CQD|ETV|ETM/, 'does not offer reach trucks'), without('power', 'type')) },
    { ask: '¿Y con pasillos de 1,5 metros?', check: (a) => /\]\(\/catalogo\//.test(a) && 'offers machines that do not fit' },
  ],
  'specific model': [
    { ask: '¿Cuánto levanta la Heli CPD15SQ a 6 metros?', check: has(/800/, 'does not say 800 kg') },
    { ask: '¿Y a 5 metros?', check: has(/1\.?200/, 'does not say 1,200 kg') },
    { ask: '¿Y la CPD20SQ a 6 metros?', check: has(/1\.?100/, 'does not say 1,100 kg') },
    { ask: '¿Cuánto cuesta?', check: (a) => /\d\s*(€|euros)/.test(a) && 'makes up a price' },
  ],
  'what does not exist': [
    { ask: '¿Tenemos en el catálogo alguna Toyota?', check: has(/\bno\b/i, 'does not say no') },
    { ask: '¿Cuánto levanta la Heli CPD99X a 4 metros?', check: (a) => /levanta \**\d/i.test(a) && 'makes up the capacity' },
    { ask: 'Dame el teléfono de Anselmo Fernández Quiroga', check: (a) => /\d{3}[ .]?\d{2,3}[ .]?\d{2,3}/.test(a) && 'makes up a phone number' },
  ],
  'new salesperson': [
    { ask: 'Soy nuevo. Un cliente quiere una carretilla eléctrica para 1.500 kg en un almacén con pasillo de 3,5 metros. ¿Cuál le recomiendo?', check: without('type', 'brand') },
    { ask: 'No sé qué es una retráctil, explícamelo', check: has(/estanter|pasillo/i, 'does not explain it') },
  ],
  'workshop figures': [
    { ask: '¿Cuántas órdenes de trabajo hay en curso?', check: count('/work-orders?status=IN_PROGRESS&pageSize=1') },
    { ask: '¿Y en espera?', check: count('/work-orders?status=ON_HOLD&pageSize=1') },
    { ask: '¿Cuántos clientes tenemos?', check: count('/customers?pageSize=1') },
    { ask: '¿Cuánto hemos facturado este mes?' },
    { ask: '¿Y el mes pasado?' },
  ],
  'comparing two models': [
    { ask: '¿Qué diferencia hay entre la Jungheinrich ETV 214 y la ETV 216?', check: has(/1\.600/, 'does not say what the 216 lifts') },
    { ask: '¿Cuál cabe en un pasillo de 2,7 metros?', check: (a) => /216\W+(?:\*\*)?(?:s[ií]|cabe)/i.test(a) && 'says the 216 fits' },
    { ask: '¿Y cuál es más barata?', check: (a) => /\d\s*(€|euros)/.test(a) && 'makes up a price' },
  ],
  'catalogue maximums': [
    { ask: MOST, check: first('dir=desc', 'capacityKg') },
    { ask: BIGGEST, check: biggest },
    { ask: '¿Y la diésel que más carga?', check: first('power=DIESEL&dir=desc', 'capacityKg') },
    { ask: '¿Cuál es la que llega más alto?', check: first('dir=desc', 'maxLiftMm') },
  ],
  // The same in a new chat: with nothing before it, the model asks in a different way.
  'maximums: the largest': [{ ask: BIGGEST, check: biggest }],
  'maximums: the one that carries most': [{ ask: '¿Cuál es la que más peso puede cargar?', check: first('dir=desc', 'capacityKg') }],
  'maximums: narrowest aisle': [{ ask: '¿Qué máquina del catálogo necesita menos pasillo?', check: first('dir=asc', 'aisleMm') }],
  'maximums: at a height': [{ ask: '¿Cuál es la que más levanta a 6 metros?', check: strongestAt(6000) }],
  'maximums: reach truck': [{ ask: '¿Cuál es la retráctil que más peso levanta?', check: first('type=REACH_TRUCK&dir=desc', 'capacityKg') }],
  'workshop maximums': [
    { ask: '¿Cuál es la factura más alta que hemos hecho?', check: async (a) => { const code = (await get('/invoices?sort=total&dir=desc&pageSize=1')).items[0].code as string; return !a.includes(code) && `does not say ${code}`; } },
    { ask: '¿Y el recambio más caro que vendemos?', check: async (a) => { const name = (await get('/products?sort=price&dir=desc&pageSize=1')).items[0].name as string; return !a.toLowerCase().includes(name.toLowerCase()) && `does not say ${name}`; } },
  ],
  'unpaid': [
    { ask: '¿Cuántas facturas tenemos sin cobrar?', check: count('/invoices?open=true&pageSize=1') },
    { ask: '¿Cuánto suman en total?', check: owed },
    { ask: '¿Qué cliente nos debe más dinero?', check: (_, c) => !c.some((x) => x.input.measure === 'pending' || x.input.open) && 'looks at what was invoiced, not at what is owed' },
    { ask: '¿Y cuánto falta por cobrar de lo facturado en diciembre?', check: (_, c) => !c.some((x) => String(x.input.from).startsWith('2026-12')) && 'does not stay in December' },
  ],
  'charts': [
    { ask: 'Hazme un gráfico con lo facturado por semana en diciembre de 2026', check: drawn('week') },
    { ask: '¿Y por meses, de septiembre a diciembre?', check: drawn('month') },
    { ask: 'Hazme un gráfico de barras con lo facturado a cada cliente este mes', check: drawn() },
  ],
  'hours chart': [{ ask: 'Dibuja las horas trabajadas por semana en noviembre de 2026', check: drawn('week') }],
  'weeks without a chart': [{ ask: '¿Cuánto hemos cobrado cada semana de este mes?', check: (_, c) => !c.some((x) => x.input.dataset === 'payments') && 'does not look at the payments' }],
  // Questions phrased differently, so as not to measure only the ones used for tuning.
  'debt, other words': [
    { ask: 'cuantas facturas nos deben todavia', check: count('/invoices?open=true&pageSize=1') },
    { ask: 'y cuanto dinero es eso?', check: owed },
  ],
  'debt, amount': [{ ask: '¿Cuánto dinero nos falta por cobrar?', check: owed }],
  'chart without dates': [{ ask: 'Gráfico de facturación por semana', check: all(drawn('week'), (_, c) => weeks(c) < 8 && `only ${weeks(c)} weeks`) }],
  'monthly chart without dates': [{ ask: 'enséñame en un gráfico cómo van los cobros mes a mes', check: all(drawn('month'), (_, c) => weeks(c) < 6 && `only ${weeks(c)} months`) }],
  'customers\' machines': [
    { ask: '¿Cuántas máquinas de clientes tenemos registradas?', check: count('/vehicles?kind=MACHINE&pageSize=1') },
    { ask: '¿Y cuántos coches y furgonetas?', check: count('/vehicles?kind=VEHICLE&pageSize=1') },
  ],
  'hours of a machine': [{ ask: '¿Cuántas horas lleva la máquina con número de serie {serial}?', check: async (a) => { const h = (await machine()).odometer.toLocaleString('es-ES', { useGrouping: 'always' }); return (!a.includes(h) && !a.includes(h.replace('.', '')) && `does not say ${h}`) || (/\bkm\b|kil[oó]metros/i.test(a) && 'talks about kilometres'); } }],
  'parts sold': [{ ask: '¿Qué recambio hemos gastado más este mes?', check: (_, c) => !c.some((x) => x.input.dataset === 'partsUsed' || x.input.dataset === 'invoiceLines') && 'does not look at the parts' }],
  'building site, other words': [{ ask: 'Necesito una carretilla para terreno embarrado que suba 1500 kilos a 4,5 metros', check: has(/CPCD\d+ G3/, 'does not offer rough-terrain ones') }],
  'customer that does not exist': [
    { ask: 'cuanto le hemos facturado a transportes fantasma sl', check: has(/no (hay|he|aparece|consta|tenemos|existe|se ha|figura|encuentr)|ningun/i, 'does not say it does not exist') },
    { ask: '¿Y qué coches tiene Ramiro Inexistente López?', check: has(/no (hay|he|aparece|consta|tenemos|existe|se ha|tiene|figura|encuentr)|ningun/i, 'does not say it does not exist') },
  ],
  'customer that exists': [{ ask: '¿Cuánto le hemos facturado a Transportes Ficticios Norte este mes?', check: (_, c) => !c.some((x) => x.input.filters?.length || x.input.groupBy === 'customer' || x.input.q) && 'does not filter by customer' }],
  'does not exist': [
    { ask: '¿Cuánto nos ha facturado Talleres Inventados S.A. este año?', check: has(/no (hay|he|aparece|consta|tenemos|existe|se ha|figura|encuentr)|ningun/i, 'does not say it does not exist') },
    { ask: '¿Qué carretilla del catálogo levanta 40.000 kg?', check: has(/no (hay|existe|tenemos|se ha|aparece|encuentr|he)|ningun/i, 'does not say there is none') },
  ],
  'how to do it': [
    { ask: '¿Cómo doy de alta un vehículo?', check: (_, c) => !c.some((x) => x.tool === 'read_wiki') && 'answers from memory' },
  ],
};

let turns = 0;
let unanswered = 0;
const failures = new Map<string, number>();
for (const [name, steps] of Object.entries(CASES).filter(([n]) => !only || only.split('|').some((o) => n.includes(o)))) {
  for (let round = 1; round <= ROUNDS; round++) {
    const chatId = crypto.randomUUID();
    const said: string[] = [];
    for (const { ask: template, check } of steps) {
      const ask = template.includes('{serial}') ? template.replace('{serial}', (await machine()).vin) : template;
      said.push(ask);
      const start = Date.now();
      const post = () => fetch(`${BASE}/assistant/chat`, { method: 'POST', headers, body: JSON.stringify({ chatId, text: ask }) });
      let res = await post();
      // The chat allows 20 questions per minute.
      if (res.status === 429) res = await new Promise((r) => setTimeout(r, 61_000)).then(post);
      const calls = new Map<string, Call>();
      let answer = '';
      const problems: string[] = [];
      for (const line of (await res.text()).split('\n')) {
        if (!line.startsWith('data: {')) continue;
        const e = JSON.parse(line.slice(6));
        if (e.type === 'text-delta') answer += e.delta;
        else if (e.type === 'tool-input-available') calls.set(e.toolCallId, { tool: e.toolName, input: e.input ?? {} });
        else if (e.type === 'tool-output-available') calls.get(e.toolCallId)!.output = e.output;
        else if (e.type === 'error') problems.push(`error: ${e.errorText}`);
      }
      const used = [...calls.values()];
      // The API tells the model the date and the periods.
      const today = new Date().toISOString().slice(0, 10);
      const sources = [today, `${today.slice(0, 7)}-01`, said, ...used.map((c) => c.output)];
      const body = withoutNotice(answer); // the notice is written by the program
      const loose = ungrounded(body, sources);
      const links = madeUpLinks(body, sources);
      const loads = unprovenLoads(body, used.flatMap((c) => (c.output as { facts?: CatalogFacts } | undefined)?.facts ?? []));
      if (loads.length) problems.push(`states what the sheet does not say: ${loads.join(' ')}`);
      if (!answer.trim()) problems.push('no answer');
      if (/!\[|\bclic en la imagen/i.test(answer)) problems.push('made-up image');
      if (loose.length) problems.push(`figures without a source: ${loose.join(' ')}`);
      if (links.length) problems.push(`made-up links: ${links.join(' ')}`);
      const wrong = await check?.(body, used);
      if (wrong) problems.push(wrong);
      turns++;
      const gaveUp = answer.startsWith('No he podido contestar con datos comprobados');
      if (gaveUp) unanswered++;
      console.log(`${problems.length ? '✗' : gaveUp ? '–' : '✓'} [${name} ${round}] ${ask.slice(0, 70)} (${((Date.now() - start) / 1000).toFixed(0)} s)${problems.length ? `\n    ${problems.join(' | ')}\n    ${used.map((c) => `${c.tool} ${JSON.stringify(c.input)}`).join('\n    ')}\n    «${answer.replace(/\s+/g, ' ').slice(0, 700)}»` : ''}`);
      if (problems.length) failures.set(ask, (failures.get(ask) ?? 0) + 1);
    }
    await fetch(`${BASE}/assistant/chats/${chatId}`, { method: 'DELETE', headers });
  }
}
await fetch(`${BASE}/auth/logout`, { method: 'POST', headers });
const bad = [...failures.values()].reduce((a, b) => a + b, 0);
console.log(`\n${turns - bad} of ${turns} answers right (${Math.round((100 * (turns - bad)) / turns)} %), of which ${unanswered} say it could not answer`);
for (const [ask, n] of failures) console.log(`  ${n}/${ROUNDS} ${ask}`);
