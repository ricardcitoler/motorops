import type { MetricQuery, MetricResultDto } from '@motorops/shared';
import { fittingChart } from './assistant.tools.js';
import { ungrounded } from './grounding.js';
import { summarize as inWords } from './summary.js';

const query = (q: Partial<MetricQuery>): MetricQuery => ({ dataset: 'payments', measure: 'amount', groupBy: null, splitBy: null, filters: [], limit: 10, ...q });
const result = (r: Partial<MetricResultDto>): MetricResultDto => ({ unit: 'eur', bucket: null, groups: [], series: [], total: '0', previous: null, truncated: false, filterLabels: [], ...r });
const december = { from: '2026-11-30T23:00:00Z', to: '2026-12-25T23:00:00Z', bucket: 'week' as const };
const summarize = (q: MetricQuery, r: MetricResultDto, period: Parameters<typeof inWords>[2] = december) => inWords(q, r, period, 'Europe/Madrid');
const plain = (lines: string[]) => lines.map((l) => l.replace(/\u00a0/g, ' '));

it('gives the total and the previous period, and tells zero from no data', () => {
  expect(plain(summarize(query({}), result({ total: '1234.5', previous: '0' })))).toEqual(['Total del periodo: 1.234,50 €', 'Periodo anterior de la misma duración: 0,00 €']);
  expect(summarize(query({}), result({ total: null }))).toEqual(['Total del periodo: sin datos']);
});

it('gives codes a name and turns minutes into hours', () => {
  const groups = [{ key: 'CARD', label: null }, { key: '__other', label: null }, { key: '', label: null }];
  expect(plain(summarize(query({ groupBy: 'method' }), result({ groups, series: [{ key: '', label: null, values: ['1', '2', null] }], total: '3', truncated: true })))).toEqual([
    'Tarjeta: 1,00 €',
    'Otros: 2,00 €',
    'Sin dato: sin datos',
    'Total del periodo: 3,00 €',
    'Hay más grupos: solo salen los mayores.',
  ]);
  const series = [{ key: '1', label: null, values: ['90'] }, { key: '2', label: null, values: ['30'] }];
  expect(summarize(query({ dataset: 'workSessions', measure: 'minutes', groupBy: 'employee', splitBy: 'weekday' }), result({ unit: 'minutes', groups: [{ key: 'x', label: 'Mario' }], series, total: '120' }))[0]).toBe('Mario: lunes 1,5 h; martes 0,5 h');
});

it('says which days each week covers, within the period, and the check does not take those days for amounts', () => {
  const groups = ['2026-11-30', '2026-12-07', '2026-12-21'].map((key) => ({ key, label: null }));
  const lines = summarize(query({ groupBy: 'time' }), result({ groups, series: [{ key: '', label: null, values: ['1', '2', '3'] }], total: null }));
  expect(plain(lines)).toEqual(['Del 1 al 6 de diciembre de 2026: 1,00 €', 'Del 7 al 13 de diciembre de 2026: 2,00 €', 'Del 21 al 25 de diciembre de 2026: 3,00 €']);
  expect(ungrounded('Semana del 7 al 13 de diciembre: 2,00 €', [lines])).toEqual([]);
  expect(ungrounded('Semana del 7 al 13 de diciembre: 13.000,00 €', [lines])).toEqual(['13.000,00']);
  const months = { from: '2026-10-31T23:00:00Z', to: '2026-12-25T23:00:00Z', bucket: 'month' as const };
  const byMonth = result({ groups: [{ key: '2026-11-01', label: null }, { key: '2026-12-01', label: null }], series: [{ key: '', label: null, values: ['1', '2'] }], total: null });
  expect(plain(summarize(query({ groupBy: 'time' }), byMonth, months))).toEqual(['noviembre de 2026: 1,00 €', 'Del 1 al 25 de diciembre de 2026: 2,00 €']);
});

it('draws the closest thing to what was asked that the query allows', () => {
  expect(fittingChart('bars', { groupBy: 'time', splitBy: null })).toBe('columns');
  expect(fittingChart('line', { groupBy: 'customer', splitBy: null })).toBe('bars');
  expect(fittingChart('columns', { groupBy: null, splitBy: null })).toBe('stat');
});
