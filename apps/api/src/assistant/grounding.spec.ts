import { describe, expect, it } from 'vitest';
import { catalogNotice, datesNotice, unprovenLoads, withoutNotice } from './catalog-notice.js';
import { tidy } from './guard.js';
import { madeUpLinks, onlyAsked, ungrounded, unknownNames } from './grounding.js';

describe('figures in an answer that do not come from the data', () => {
  const sources = [{ summary: 'Heli CPD15SQ: capacidad nominal 1.500 kg; a 6 m levanta 800 kg; pasillo 3,39 m', path: '/catalogo/9f1c2d3e-0000-4000-8000-000000004321' }, { minutes: 450, total: '1234.56', from: '2026-12-01', items: [{}, {}, {}] }];
  it.each([
    'Levanta 800 kg a 6 metros y necesita 3,4 m de pasillo.',
    '1. **CPD15SQ**: 1.500 kg\n2. Otra: 800 kg',
    'Son 7,5 horas y 1.234,56 €, desde el 1 de diciembre de 2026. Hay 3 opciones.',
  ])('accepts %s', (text) => expect(ungrounded(text, sources)).toEqual([]));
  it('flags what is made up, even if it looks similar or is inside an id', () => {
    expect(ungrounded('Levanta 900 kg a 7 metros y cuesta 4.321 €', sources)).toEqual(['900', '7', '4.321']);
    expect(ungrounded('Levanta 1,000 kg a 5 metros', ['2026-12-01', '¿Y a 5 metros?', [{}]])).toEqual(['1,000']);
    expect(ungrounded('Un 12 % más', [{ a: '100', b: '110' }])).toEqual(['12']);
  });
  it('flags links no tool has given', () => {
    expect(madeUpLinks('[a](/catalogo/9f1c2d3e-0000-4000-8000-000000004321) [b](/catalogo/9f1c2d3e-0000-4000-8000-000000009999) [c](/ordenes)', sources)).toEqual(['/catalogo/9f1c2d3e-0000-4000-8000-000000009999']);
  });
});

it('removes from the catalogue query the power source and type nobody asked for', () => {
  const input = JSON.stringify({ loadKg: 1200, power: 'ELECTRIC', type: 'ROUGH_TERRAIN' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', input, ['Palés de 1.200 kg', 'Trabaja en una obra con barro']))).toEqual({ loadKg: 1200, type: 'ROUGH_TERRAIN' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', input, ['La quiere eléctrica']))).toMatchObject({ power: 'ELECTRIC' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify({ type: 'ELECTRIC_PALLET_TRUCK' }), ['Una carretilla eléctrica']))).toEqual({ power: 'ELECTRIC' });
  const diesel = JSON.stringify({ power: 'DIESEL' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', diesel, ['Una diésel de 3.000 kg', 'Otro cliente: palés de 1.000 kg a 7 metros']))).toEqual({});
  expect(JSON.parse(onlyAsked('find_catalog_machines', diesel, ['Una diésel de 3.000 kg', '¿Y si sube a 5 metros?']))).toEqual({ power: 'DIESEL' });
  const sized = JSON.stringify({ loadKg: 1200, liftMm: 4500, aisleMm: 2700 });
  expect(JSON.parse(onlyAsked('find_catalog_machines', sized, ['¿Cuál es la que más peso carga?']))).toEqual({});
  expect(JSON.parse(onlyAsked('find_catalog_machines', sized, ['1,2 t a 450 cm', '¿Y con 2,7 m de pasillo?']))).toEqual(JSON.parse(sized));
  expect(JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify({ loadKg: 2000 }), ['Dos toneladas']))).toEqual({ loadKg: 2000 });
  expect(onlyAsked('query_data', input, [])).toBe(input);
});

it("for the largest in the catalogue, the previous question's conditions do not apply", () => {
  const input = JSON.stringify({ rank: 'HIGHEST_LIFT', power: 'DIESEL' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', input, ['¿Y la diésel que más carga?', '¿Cuál llega más alto?']))).toEqual({ rank: 'HIGHEST_LIFT' });
  expect(JSON.parse(onlyAsked('find_catalog_machines', input, ['Enséñame las diésel', '¿Cuál de esas llega más alto?']))).toMatchObject({ power: 'DIESEL' });
});

it('the largest is always the one that carries the most weight', () => {
  const rank = (value: string, question: string) => (JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify({ rank: value }), [question])) as { rank: string }).rank;
  expect(rank('WIDEST', '¿Cuál es la más grande?')).toBe('MOST_LOAD');
  expect(rank('NARROWEST', '¿Y la más pequeña?')).toBe('LEAST_LOAD');
  expect(rank('WIDEST', '¿Cuál es la más ancha?')).toBe('WIDEST');
});

it('does not confuse metres with kilos, nor the one that lifts most with the one that reaches highest', () => {
  const run = (input: object, question: string) => JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify(input), [question])) as object;
  expect(run({ rank: 'HIGHEST_LIFT', loadKg: 6000 }, '¿Cuál es la que más levanta a 6 metros?')).toEqual({ rank: 'MOST_LOAD', liftMm: 6000 });
  expect(run({ rank: 'HIGHEST_LIFT' }, '¿Cuál llega más alto?')).toEqual({ rank: 'HIGHEST_LIFT' });
  expect(run({ loadKg: 3000, aisleMm: 3000 }, 'Palés de 3.000 kg')).toEqual({ loadKg: 3000 });
  expect(run({ loadKg: 1200, liftMm: 5000 }, '1200 kilos a 5m')).toEqual({ loadKg: 1200, liftMm: 5000 });
});

it('completes what the question says and the model leaves out', () => {
  const run = (input: object, ...said: string[]) => JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify(input), said)) as object;
  expect(run({ rank: 'MOST_LOAD' }, '¿Y la diésel que más carga?')).toEqual({ rank: 'MOST_LOAD', power: 'DIESEL' });
  expect(run({ rank: 'MOST_LOAD', environment: 'OUTDOOR' }, 'Palés de 1.200 kg', '¿Y si trabajase en una obra con barro?')).toEqual({ type: 'ROUGH_TERRAIN', environment: 'OUTDOOR' });
  expect(run({}, '¿Y si no quiere diésel?')).toEqual({});
  expect(run({}, '¿Eléctrica o diésel?')).toEqual({});
});

it('the catalogue notice says how many come up, what was not used and what is not stated, and does not reach the history', () => {
  const machines = [{ model: 'CPCD25 G3', missing: ['el pasillo que necesita'] }, { model: 'CPCD35 G3', missing: ['el pasillo que necesita'] }];
  const notice = catalogNotice('Te sirve la Heli CPCD25 G3.', [{ kind: 'search', total: 5, conditions: ['carga de 1.200 kg'], dropped: ['pasillo de 3 m'], link: '/catalogo?carga=1200', machines }]);
  expect(notice).toContain('Hay 5 fichas (carga de 1.200 kg) y aquí sale 1. [Ver todas](/catalogo?carga=1200). No se ha tenido en cuenta: pasillo de 3 m. No consta en la ficha: el pasillo que necesita (CPCD25 G3).');
  expect(withoutNotice(`Respuesta.${notice}`)).toBe('Respuesta.');
  expect(catalogNotice('Hola', [])).toBe('');
});

it('does not let it state what is lifted at a height if the sheet does not say so', () => {
  const machines = [{ model: 'CPCD20 G3', missing: ['lo que levanta a 5 m'] }, { model: 'CQD16', missing: [] }];
  const facts = [{ kind: 'search' as const, total: 2, conditions: [], dropped: [], link: '/catalogo', machines }];
  const bad = (text: string) => unprovenLoads(text, facts).length;
  expect(bad('La CPCD20 G3 sirve. Estas máquinas pueden levantar 1.200 kg a 5 metros.')).toBe(1);
  expect(bad('1. **Heli CPCD20 G3**\n   - Levanta 1.200 kg a 5 m')).toBe(1);
  expect(bad('La CQD16 levanta 1.450 kg a 5 m. De la CPCD20 G3 hay que pedir el diagrama.')).toBe(0);
  expect(bad('Las CPCD20 G3 pueden cumplir con 1.200 kg a 5 metros, aunque conviene confirmarlo.')).toBe(1);
  expect(bad('Confirma con el proveedor que la CPCD20 G3 puede levantar 1.200 kg a 5 metros.')).toBe(0);
  expect(bad('Para subir 1.200 kg a 5 metros te propongo la CPCD20 G3.')).toBe(0);
  expect(bad('La CPCD20 G3 no publica si puede con 1.200 kg a 5 m.')).toBe(0);
});

it('what is owed does not depend on the period unless the person asks for it', () => {
  const run = (tool: string, input: object, ...said: string[]) => JSON.parse(onlyAsked(tool, JSON.stringify(input), said)) as Record<string, unknown>;
  const list = { type: 'invoice', open: true, from: '2026-12-01' };
  expect(run('list_records', list, 'Lo facturado este mes', '¿Cuántas facturas hay sin cobrar?')).toEqual({ type: 'invoice', open: true });
  expect(run('list_records', list, '¿Cuántas facturas de este mes hay sin cobrar?')).toEqual(list);
  expect(run('list_records', list, 'Facturas de diciembre sin cobrar', '¿Y cuánto suman?')).toEqual(list);
  expect(run('query_data', { dataset: 'invoices', measure: 'pending', from: '2026-12-01', to: '2026-12-25' }, '¿Quién nos debe más?')).toMatchObject({ from: '2000-01-01', to: '2026-12-25' });
  expect(run('query_data', { dataset: 'invoices', measure: 'total', from: '2026-12-01' }, '¿Quién compra más?')).toMatchObject({ from: '2026-12-01' });
});

it('a chart without dates covers the last eight weeks or the last six months, whole', () => {
  const run = (bucket: string, ...said: string[]) => JSON.parse(onlyAsked('query_data', JSON.stringify({ dataset: 'invoices', measure: 'total', groupBy: 'time', bucket, from: '2026-12-18', to: '2026-12-25' }), said, '2026-12-25')) as object;
  expect(run('week', 'Hazme un gráfico de facturación por semana')).toMatchObject({ from: '2026-11-02', to: '2026-12-25' });
  expect(run('month', 'Facturación mensual')).toMatchObject({ from: '2026-07-01', to: '2026-12-25' });
  expect(run('week', 'Facturación por semana de este mes')).toMatchObject({ from: '2026-12-18' });
});

it('how many invoices and how much money are not confused', () => {
  const run = (measure: string, question: string) => (JSON.parse(onlyAsked('query_data', JSON.stringify({ dataset: 'invoices', measure }), [question])) as { measure: string }).measure;
  expect(run('pending', '¿Cuántas facturas hay sin cobrar?')).toBe('unpaid');
  expect(run('unpaid', '¿Cuánto nos deben?')).toBe('pending');
  expect(run('pending', '¿Cuántas facturas nos deben y cuánto suman?')).toBe('pending');
  expect(run('total', '¿Cuántas facturas hay?')).toBe('total');
});

it('removes the image and the button it makes up next to a chart', () => {
  const text = 'Aquí tienes el gráfico:\n\n![Facturación](chart.png)\n\nEl total es 10 €. Haz clic en la imagen para guardar el gráfico.';
  expect(tidy(text, true)).toBe('Aquí tienes el gráfico:\n\nEl total es 10 €.');
  expect(tidy('Haz clic en Clientes.', false)).toBe('Haz clic en Clientes.');
  expect(tidy('![x](y.png)', true)).toBe('Aquí tienes el gráfico.');
  expect(tidy('Van subiendo.\n\n![Cobros', true)).toBe('Van subiendo.');
  expect(withoutNotice(`Total: 10 €.${datesNotice(['del 1 al 2 de mayo de 2026'])}`)).toBe('Total: 10 €.');
});

it('does not accept a name from the question that no tool has returned', () => {
  const said = ['¿Cuánto nos ha facturado talleres inventados S.A. este año?'];
  expect(unknownNames('El total de Talleres Inventados S.A. es de 10 €.', said, [{ total: 10 }])).toHaveLength(1);
  expect(unknownNames('No aparece ningún Talleres Inventados S.A.', said, [[]])).toEqual([]);
  expect(unknownNames('El total de Talleres Inventados S.A. es de 10 €.', said, [{ name: 'TALLERES INVENTADOS, S.A.' }])).toEqual([]);
  expect(unknownNames('La Heli CPD25 y la Mora EP160RA.', ['¿Heli o Mora?'], [])).toEqual([]);
});

it('the height and the breakdown are those of the last question', () => {
  const height = (model: object, ...said: string[]) => JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify(model), said)) as object;
  expect(height({ model: 'CPD15SQ', liftMm: 6000 }, '¿Cuánto levanta la CPD15SQ a 6 metros?', '¿Y a 5 metros?')).toEqual({ model: 'CPD15SQ', liftMm: 5000 });
  const split = (question: string) => JSON.parse(onlyAsked('query_data', JSON.stringify({ dataset: 'workSessions', groupBy: 'weekday', bucket: 'month' }), [question])) as object;
  expect(split('Horas por semana en noviembre')).toMatchObject({ groupBy: 'time', bucket: 'week' });
  expect(split('Horas por día de la semana en noviembre')).toMatchObject({ groupBy: 'weekday' });
});

describe('the same in English', () => {
  const catalog = (input: object, ...said: string[]) => JSON.parse(onlyAsked('find_catalog_machines', JSON.stringify(input), said)) as object;
  const data = (input: object, question: string) => JSON.parse(onlyAsked('query_data', JSON.stringify({ dataset: 'invoices', measure: 'total', ...input }), [question], '2026-12-25')) as object;
  it('figures with a comma for the thousands', () => {
    expect(ungrounded('It is €1,234.56 and 1,500 kg', [{ total: '1234.56', kg: 1500 }])).toEqual([]);
    expect(ungrounded('It is €1,235.90', [{ total: '900' }])).toEqual(['1,235.90']);
  });
  it('keeps the conditions the person wrote and drops the rest', () => {
    expect(catalog({ loadKg: 1200, liftMm: 5000, aisleMm: 3000, power: 'DIESEL' }, 'Lift 1,200 kg to 5 metres in a 3 metre aisle')).toEqual({ loadKg: 1200, liftMm: 5000, aisleMm: 3000 });
    expect(catalog({ rank: 'MOST_LOAD' }, 'Which diesel one carries the most?')).toEqual({ rank: 'MOST_LOAD', power: 'DIESEL' });
    expect(catalog({ rank: 'WIDEST' }, 'Which is the biggest?')).toEqual({ rank: 'MOST_LOAD' });
    expect(catalog({ rank: 'HIGHEST_LIFT' }, 'Which one reaches the highest?')).toEqual({ rank: 'HIGHEST_LIFT' });
    expect(catalog({}, 'Which hand pallet truck do we have?')).toEqual({ power: 'MANUAL' });
    expect(catalog({}, 'And if they don’t want diesel?')).toEqual({});
  });
  it('periods, splits and how many against how much', () => {
    expect(data({ groupBy: 'time', bucket: 'month', from: '2026-12-01' }, 'Revenue by week')).toMatchObject({ bucket: 'week', from: '2026-11-02', to: '2026-12-25' });
    expect(data({ groupBy: 'time', bucket: 'week', from: '2026-12-01' }, 'Weekly revenue this month')).toMatchObject({ from: '2026-12-01' });
    expect(data({ measure: 'pending', from: '2026-12-01' }, 'How many invoices are unpaid?')).toMatchObject({ measure: 'unpaid', from: '2000-01-01' });
    expect(data({ measure: 'unpaid' }, 'How much are we owed?')).toMatchObject({ measure: 'pending' });
  });
  it('does not let it state what a sheet does not say', () => {
    const facts = [{ kind: 'search' as const, total: 5, conditions: ['carga de 1.200 kg', 'altura de 4,5 m'], dropped: ['pasillo de 3 m, porque en obra o campo no se busca por pasillo'], link: '/catalogo', machines: [{ model: 'CPCD20 G3', missing: ['lo que levanta a 4,5 m'] }] }];
    const bad = (text: string) => unprovenLoads(text, facts).length;
    expect(bad('The CPCD20 G3 can lift 1,200 kg to 4.5 metres.')).toBe(1);
    expect(bad('Check with the supplier that the CPCD20 G3 can lift 1,200 kg to 4.5 metres.')).toBe(0);
    expect(bad('The CPCD20 G3 sheet does not say whether it lifts 1,200 kg to 4.5 m.')).toBe(0);
    const notice = catalogNotice('The CPCD20 G3.', facts, true);
    expect(notice).toBe('\n\n**Checked in the catalogue:** There are 5 sheets (load of 1,200 kg, height of 4.5 m) and 1 is shown here. [View all](/catalogo). Not taken into account: aisle of 3 m, because on a building site or in the field the aisle is not used to search. Not stated on the sheet: what it lifts at 4.5 m (CPCD20 G3).');
    expect(withoutNotice(`Answer.${notice}`)).toBe('Answer.');
  });
});
