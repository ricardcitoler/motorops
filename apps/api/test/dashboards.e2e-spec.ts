import { randomUUID } from 'node:crypto';
import { DATASET_KEYS, datasetDef, GENERAL_WIDGETS } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

describe('Custom dashboards and charts (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const as = (name: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (url: string, body?: object) => {
      const r = f.http()[method](`/api/v1${url}`).set('Cookie', cookies[name]);
      return body ? r.send(body) : r;
    };
    return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') };
  };
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const period = { from: day(-27), to: day(1), bucket: 'week' };
  const params = `?from=${period.from}&to=${period.to}&bucket=week`;
  const query = (dataset: string, measure: string, rest: object = {}) => ({ period, query: { dataset, measure, ...rest } });
  const run = async (who: string, dataset: string, measure: string, rest: object = {}) => (await as(who).post('/analytics/query', query(dataset, measure, rest)).expect(200)).body;
  const chart = (rest: object = {}) => ({ chart: 'bars', query: { dataset: 'workOrders', measure: 'count', groupBy: 'make' }, ...rest });

  beforeAll(async () => {
    f = await createTenantFixture({
      recepA: [['A', 'RECEPTION']],
      jefeA: [['A', 'WORKSHOP_MANAGER']],
      contaA: [['A', 'ACCOUNTING']],
      adminA: [['A', 'ADMIN']],
      mecA: [['A', 'MECHANIC']],
      adminB: [['B', 'ADMIN']],
    });
    await Promise.all(Object.keys(f.memberships).map(async (name) => (cookies[name] = await f.login(name))));
    const make = async (name: string, plate: string, brand: string) => {
      const customerId = (await as('recepA').post('/customers', { name }).expect(201)).body.id;
      const vehicleId = (await as('recepA').post('/vehicles', { customerId, plate, make: brand, model: 'X' }).expect(201)).body.id;
      return (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Ruido' }).expect(201)).body.id;
    };
    const first = await make('Cliente uno', '1111PAN', 'Seat');
    await make('Cliente dos', '2222PAN', 'seat ');
    await make('Cliente tres', '3333PAN', 'Volvo');
    // A €200 invoice (150 labour and 50 other), half paid by card.
    await f.prisma.workOrder.update({ where: { id: first }, data: { status: 'COMPLETED' } });
    const invoice = (await as('contaA').post(`/work-orders/${first}/invoices`, {}).expect(201)).body.id;
    await f.prisma.documentLine.deleteMany({ where: { invoiceId: invoice } });
    for (const [kind, unitPrice] of [['LABOR', '150'], ['OTHER', '50']]) {
      await as('contaA').post(`/invoices/${invoice}/lines`, { kind, description: kind, quantity: '1', unitPrice }).expect(201);
    }
    await as('contaA').post(`/invoices/${invoice}/issue`, {}).expect(201);
    await as('contaA').post(`/invoices/${invoice}/payments`, { amount: '100', method: 'CARD', idempotencyKey: randomUUID() }).expect(201);
  });

  afterAll(() => f.cleanup());

  it('every measure and grouping in the catalogue translates into a valid query', async () => {
    const combos = DATASET_KEYS.flatMap((dataset) => {
      const { measures, dimensions, snapshot } = datasetDef(dataset);
      const dims = Object.keys(dimensions);
      const [first] = Object.keys(measures);
      return [
        ...Object.keys(measures).map((m) => query(dataset, m)),
        ...dims.map((d) => query(dataset, first, { groupBy: d, filters: [{ dimension: d, value: dimensions[d].values?.[0] ?? 'x' }] })),
        ...(snapshot ? [] : dims.map((d) => query(dataset, first, { groupBy: 'time', splitBy: d }))),
      ];
    });
    for (let i = 0; i < combos.length; i += 8) {
      const responses = await Promise.all(combos.slice(i, i + 8).map((c) => as('adminA').post('/analytics/query', c)));
      responses.forEach((r, k) => expect(r.status, JSON.stringify([combos[i + k].query, r.body])).toBe(200));
    }
  });

  it('figures: total with the previous period, split by bucket, by value and filtered', async () => {
    expect(await run('adminA', 'invoices', 'net')).toMatchObject({ unit: 'eur', total: '200.00', previous: '0' });
    const byKind = await run('adminA', 'invoiceLines', 'net', { groupBy: 'time', splitBy: 'kind' });
    expect(byKind.groups.length).toBeGreaterThanOrEqual(4);
    expect(byKind.series.map((s: { key: string; values: string[] }) => [s.key, s.values.at(-1), s.values[0]])).toEqual([
      ['LABOR', '150.00', '0'],
      ['OTHER', '50.00', '0'],
    ]);
    // The make ignores capitals and spaces.
    const makes = await run('adminA', 'workOrders', 'count', { groupBy: 'make' });
    expect(makes.groups.map((g: { key: string }) => g.key)).toEqual(['SEAT', 'VOLVO']);
    expect(makes.series[0].values).toEqual(['2', '1']);
    expect((await run('adminA', 'workOrders', 'count', { filters: [{ dimension: 'make', value: 'VOLVO' }] })).total).toBe('1');
    // €242 with VAT, 100 collected.
    expect((await run('adminA', 'invoices', 'pending', { groupBy: 'customer' })).series[0].values).toEqual(['142.00']);
    expect((await run('adminA', 'invoices', 'unpaid')).total).toBe('1');
    const customers = await run('adminA', 'invoices', 'net', { groupBy: 'customer' });
    expect(customers.groups[0].label).toBe('Cliente uno');
    const one = await run('adminA', 'invoices', 'net', { filters: [{ dimension: 'customer', value: customers.groups[0].key }] });
    expect(one).toMatchObject({ total: '200.00', filterLabels: ['Cliente uno'] });
    // An average without data is not zero.
    expect((await run('adminB', 'invoices', 'average')).total).toBeNull();
  });

  it('more values than fit: the largest ones and the rest together', async () => {
    for (const brand of ['Audi', 'BMW', 'Fiat', 'Kia']) await f.prisma.vehicle.create({ data: { organizationId: f.orgs.B, plate: `${brand}B`, make: brand, model: 'X' } });
    await f.prisma.vehicle.create({ data: { organizationId: f.orgs.B, plate: 'TOYOTAB', make: 'Toyota', model: 'X' } });
    const r = await run('adminB', 'vehicles', 'count', { groupBy: 'time', splitBy: 'make' });
    expect(r.series.map((s: { key: string; values: string[] }) => [s.key, s.values.at(-1)])).toEqual([['AUDI', '1'], ['BMW', '1'], ['FIAT', '1'], ['KIA', '1'], ['__other', '1']]);
    const top = await run('adminB', 'vehicles', 'count', { groupBy: 'make', limit: 3 });
    expect([top.groups.length, top.truncated]).toEqual([3, true]);
  });

  it('a query outside the catalogue is rejected before reaching the database', async () => {
    const bad = (body: object) => as('adminA').post('/analytics/query', body).expect(400);
    await bad(query('invoices', 'password'));
    await bad(query('users', 'count'));
    await bad(query('invoices', 'constructor'));
    await bad(query('invoices', 'net', { groupBy: `customer'; DROP TABLE "Invoice"; --` }));
    await bad(query('invoices', 'net', { filters: [{ dimension: 'organizationId', value: f.orgs.B }] }));
    await bad(query('stock', 'products', { groupBy: 'time' }));
    // A filter's value goes as a parameter.
    expect((await run('adminA', 'workOrders', 'count', { filters: [{ dimension: 'make', value: `x' OR '1'='1` }] })).total).toBe('0');
  });

  it('another workshop sees nothing of A, not even filtering by one of its customers', async () => {
    const { groups } = await run('adminA', 'invoices', 'net', { groupBy: 'customer' });
    expect((await run('adminB', 'invoices', 'net')).total).toBe('0');
    expect((await run('adminB', 'invoices', 'net', { filters: [{ dimension: 'customer', value: groups[0].key }] }))).toMatchObject({ total: '0', filterLabels: [null] });
  });

  it('each data set asks for its permission, also inside a shared dashboard', async () => {
    await as('mecA').post('/analytics/query', query('workOrders', 'count')).expect(403);
    await as('recepA').get('/dashboards').expect(403);
    // The workshop manager does not see the wage cost.
    await as('jefeA').post('/analytics/query', query('workSessions', 'laborCost')).expect(403);
    await as('jefeA').post('/analytics/query', query('workSessions', 'minutes')).expect(200);

    const id = (await as('adminA').post('/dashboards', { name: 'Costes' }).expect(201)).body.id;
    const cost = (await as('adminA').post(`/dashboards/${id}/widgets`, { chart: 'stat', query: { dataset: 'workSessions', measure: 'laborCost' } }).expect(201)).body.id;
    const orders = (await as('adminA').post(`/dashboards/${id}/widgets`, chart()).expect(201)).body.id;
    await as('jefeA').get(`/dashboards/${id}`).expect(404);
    await as('adminA').patch(`/dashboards/${id}`, { shared: true }).expect(200);
    const data = (await as('jefeA').get(`/dashboards/${id}/data${params}`).expect(200)).body;
    expect(data[cost]).toBeNull();
    expect(data[orders].groups).toHaveLength(2);
    // A shared one can be seen and copied, but not changed; and it does not leave the workshop.
    await as('jefeA').post(`/dashboards/${id}/widgets`, chart()).expect(404);
    await as('jefeA').patch(`/dashboards/${id}`, { name: 'Mío' }).expect(404);
    await as('jefeA').delete(`/dashboards/${id}`).expect(404);
    await as('adminB').get(`/dashboards/${id}`).expect(404);
    await as('adminB').get(`/dashboards/${id}/data${params}`).expect(404);
    await as('adminB').post('/dashboards', { name: 'Copia', from: id }).expect(404);
    const copy = (await as('jefeA').post('/dashboards', { name: 'Copia', from: id }).expect(201)).body.id;
    expect((await as('jefeA').get(`/dashboards/${copy}`).expect(200)).body).toMatchObject({ mine: true, shared: false, widgets: [{}, {}] });
    await as('jefeA').post(`/dashboards/${copy}/widgets`, { chart: 'stat', query: { dataset: 'workSessions', measure: 'laborCost' } }).expect(403);
    // The office can have dashboards, but not share them.
    const own = (await as('contaA').post('/dashboards', { name: 'Caja' }).expect(201)).body.id;
    await as('contaA').patch(`/dashboards/${own}`, { shared: true }).expect(403);
  });

  it('a dashboard is copied from the general analytics and its cards are edited, moved and removed', async () => {
    const id = (await as('adminA').post('/dashboards', { name: 'General mío', from: 'general' }).expect(201)).body.id;
    const get = async () => (await as('adminA').get(`/dashboards/${id}`).expect(200)).body;
    const { widgets } = await get();
    expect(widgets).toHaveLength(GENERAL_WIDGETS.length);
    const data = (await as('adminA').get(`/dashboards/${id}/data${params}`).expect(200)).body;
    expect(data[widgets[0].id].total).toBe('200.00');
    // The same figures as the general analytics.
    const general = (await as('adminA').get(`/analytics${params}`).expect(200)).body;
    expect(data[widgets[0].id].total).toBe(general.revenue.invoicedNet.current);
    expect(data[widgets[1].id].total).toBe(general.revenue.collected);
    expect(data[widgets[2].id].total).toBe(general.revenue.averageTicket);

    await as('adminA').put(`/dashboards/${id}/widgets/${widgets[1].id}`, chart({ title: 'Marcas', span: 6 })).expect(200);
    await as('adminA').post(`/dashboards/${id}/widgets/${widgets[1].id}/move`, { position: 0 }).expect(200);
    await as('adminA').delete(`/dashboards/${id}/widgets/${widgets[0].id}`).expect(204);
    const after = (await get()).widgets;
    expect(after).toHaveLength(widgets.length - 1);
    expect(after[0]).toMatchObject({ id: widgets[1].id, title: 'Marcas', span: 6 });
    expect(after[1].id).toBe(widgets[2].id);
    await as('adminA').delete(`/dashboards/${id}/widgets/${widgets[0].id}`).expect(404);
    // A chart that makes no sense is not saved.
    await as('adminA').post(`/dashboards/${id}/widgets`, { chart: 'columns', query: { dataset: 'invoices', measure: 'average', groupBy: 'time', splitBy: 'customer' } }).expect(400);
    await as('adminA').post(`/dashboards/${id}/widgets`, { chart: 'stat', query: { dataset: 'invoices', measure: 'net', groupBy: 'time' } }).expect(400);
  });

  it('two changes at once do not overwrite each other, and there is only one home dashboard', async () => {
    const [a, b] = await Promise.all(['Uno', 'Dos'].map(async (name) => (await as('contaA').post('/dashboards', { name }).expect(201)).body.id));
    await Promise.all(Array.from({ length: 5 }, () => as('contaA').post(`/dashboards/${a}/widgets`, chart()).expect(201)));
    expect((await as('contaA').get(`/dashboards/${a}`).expect(200)).body.widgets).toHaveLength(5);
    await as('contaA').patch(`/dashboards/${a}`, { isHome: true }).expect(200);
    await as('contaA').patch(`/dashboards/${b}`, { isHome: true }).expect(200);
    const home = (await as('contaA').get('/dashboards').expect(200)).body.filter((d: { isHome: boolean }) => d.isHome);
    expect(home.map((d: { id: string }) => d.id)).toEqual([b]);
    await as('contaA').delete(`/dashboards/${b}`).expect(204);
    await as('contaA').get(`/dashboards/${b}`).expect(404);
  });
});
