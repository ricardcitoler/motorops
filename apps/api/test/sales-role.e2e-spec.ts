import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { rolePermissions } from '@motorops/shared';
import { RECORD_TYPES } from '../src/assistant/assistant.tools.js';
import { createTenantFixture } from './fixtures.js';

// Costs that cannot come from another calculation: if they appear in a response, they have leaked.
const HOURLY = '37.91';
const PART = '13.57';
const PARTS_USED = '27.14'; // two parts fitted
const MACHINE = '8642.11';
const EXTERNAL = '246.83';
const COSTS = [HOURLY, PART, PARTS_USED, MACHINE, EXTERNAL];
const leaks = (body: unknown) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return COSTS.filter((c) => text.includes(c) || text.includes(c.replace('.', ',')));
};

describe('Salesperson role: neither costs nor wages (docs/adr/0067)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let urls: string[];
  const ids: Record<string, string> = {};
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    put: (url: string, body: object) => f.http().put(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const create = async (url: string, body: object = {}) => (await as('adminA').post(url, body).expect(201)).body;

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], salesA: [['A', 'SALES']] });
    for (const name of ['adminA', 'salesA']) cookies[name] = await f.login(name);
    await f.app.listen(0, '127.0.0.1');

    ids.employees = (await create('/employees', { code: 'C01', name: 'Técnico Coste', hourlyCost: HOURLY })).id;
    ids.customers = (await create('/customers', { name: 'Cliente Coste' })).id;
    ids.vehicles = (await create('/vehicles', { customerId: ids.customers, plate: '7777CST', make: 'Seat', model: 'León' })).id;
    ids.suppliers = (await create('/suppliers', { name: 'Proveedor Coste' })).id;
    ids.products = (await create('/products', { sku: 'COSTE-01', name: 'Pieza Coste', sellPrice: '90' })).id;
    ids['delivery-notes'] = (await create('/delivery-notes', { supplierId: ids.suppliers, lines: [{ productId: ids.products, quantity: '10', unitCost: PART }], idempotencyKey: randomUUID() })).id;
    ids['work-orders'] = (await create('/work-orders', { vehicleId: ids.vehicles, complaint: 'Ruido' })).id;
    const { parts } = await create(`/work-orders/${ids['work-orders']}/parts`, { productId: ids.products, quantity: '2', idempotencyKey: randomUUID() });
    await f.prisma.workOrder.update({ where: { id: ids['work-orders'] }, data: { status: 'APPROVED' } });
    await create(`/parts/${parts[0].id}/consume`, { idempotencyKey: randomUUID() });
    ids['fleet/machines'] = (await create('/fleet/machines', { code: 'CST-1', category: 'FORKLIFT', make: 'Toyota', model: '8FBE15', acquisitionCost: MACHINE })).id;
    const repair = await create('/fleet/interventions', { machineId: ids['fleet/machines'], kind: 'REPAIR', fault: 'No levanta', externalCost: EXTERNAL });
    ids['fleet/interventions'] = repair.id;
    await create(`/fleet/interventions/${repair.id}/start`);
    await create(`/fleet/interventions/${repair.id}/parts`, { productId: ids.products, quantity: '2' });
    await create(`/fleet/interventions/${repair.id}/complete`, { work: 'Hecho', idempotencyKey: randomUUID() });
    ids['fleet/contracts'] = (await create('/fleet/contracts', { machineId: ids['fleet/machines'], customerId: ids.customers, type: 'RENTAL', startDate: '2026-01-10', endDate: '2026-01-20', amount: '50', billingPeriod: 'DAY' })).id;

    // Every read of the API: the lists, and the record and whatever hangs from each record created.
    const { paths } = JSON.parse(readFileSync(new URL('../../../docs/openapi.json', import.meta.url), 'utf8')) as { paths: Record<string, object> };
    const range = `from=${new Date(Date.now() - 20 * 86_400_000).toISOString()}&to=${new Date(Date.now() + 86_400_000).toISOString()}`;
    urls = Object.entries(paths)
      .filter(([, methods]) => 'get' in methods)
      .map(([path]) => path.replace('/api/v1', ''))
      .map((path) => path.replace(/^\/(.+?)\/\{\w+\}/, (all, kind: string) => (ids[kind] ? `/${kind}/${ids[kind]}` : all)))
      .filter((path) => !path.includes('{') && !/^\/(mcp|health|google-calendar)/.test(path))
      .flatMap((path) => (path === '/search' ? ['/search?q=coste'] : path === '/reports/advisor-export' ? [`${path}?year=2026&quarter=4`] : [path, `${path}?${range}`]));
  });
  afterAll(() => f.cleanup());

  const crawl = async (who: string) => {
    const found: { url: string; status: number; costs: string[] }[] = [];
    for (const url of urls) {
      const res = await as(who).get(url);
      found.push({ url, status: res.status, costs: leaks(res.text ?? '') });
    }
    return found;
  };

  it('the administrator finds every cost; the salesperson, none in any read', async () => {
    const admin = await crawl('adminA');
    expect(new Set(admin.flatMap((r) => r.costs))).toEqual(new Set(COSTS));
    const sales = await crawl('salesA');
    expect(sales.filter((r) => r.costs.length)).toEqual([]);
    expect(sales.filter((r) => r.status >= 500)).toEqual([]);
    const denied = ['/employees', '/purchase-orders', '/suppliers', '/supplier-invoices', '/delivery-notes', '/analytics', '/dashboards', '/audit-events', '/memberships', '/roles'];
    const open = ['/customers', '/vehicles', '/work-orders', '/products', '/invoices', '/fleet/machines', '/fleet/contracts', '/catalog/models'];
    const status = (url: string) => sales.find((r) => r.url === url)?.status;
    expect(Object.fromEntries(open.map((u) => [u, status(u)]))).toEqual(Object.fromEntries(open.map((u) => [u, 200])));
    expect(denied.filter((u) => status(u) !== 403)).toEqual([]);
  }, 30_000); // goes through every read: with the machine under load it takes more than 5 s

  it('nor does the assistant give them', async () => {
    await as('adminA').put('/assistant/settings/mcp', { enabled: true }).expect(200);
    const ask = async (who: string) => {
      const { key } = (await as(who).post('/assistant/mcp-keys', { name: 'Prueba', days: 30 }).expect(201)).body;
      const client = new Client({ name: 'test', version: '1' });
      await client.connect(new StreamableHTTPClientTransport(new URL('/api/v1/mcp', await f.app.getUrl()), { requestInit: { headers: { authorization: `Bearer ${key}` } } }));
      const answers: string[] = [];
      const tools = (await client.listTools()).tools.map((t) => t.name);
      // The ones their role lacks are not even offered.
      const call = async (name: string, args: Record<string, unknown>) => tools.includes(name) && answers.push(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]?.text ?? '');
      const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
      await call('search_records', { query: 'coste' });
      for (const type of RECORD_TYPES) {
        await call('list_records', { type, from: day(-20), to: day(1) });
        await call('list_records', { type });
        for (const id of Object.values(ids)) await call('get_record', { type, id });
      }
      await client.close();
      return { tools, answers };
    };
    const admin = await ask('adminA');
    const sales = await ask('salesA');
    expect(leaks(admin.answers.join('\n')).length).toBeGreaterThan(2);
    expect(sales.answers.filter((a) => leaks(a).length)).toEqual([]);
    // Measuring and making charts needs analytics.
    expect(sales.tools).not.toContain('query_data');
  }, 30_000);

  it('cannot do what is not theirs', async () => {
    expect(rolePermissions('SALES').filter((p) => /cost|employees|time\.|shifts|purchases|payables|analytics|settings|users|audit/i.test(p))).toEqual([]);
    await as('salesA').post('/customers', { name: 'Cliente nuevo' }).expect(201);
    await as('salesA').post('/invoices', { customerId: ids.customers }).expect(403);
    await as('salesA').post('/employees', { code: 'X', name: 'X', hourlyCost: '1' }).expect(403);
    await as('salesA').post(`/products/${ids.products}/entries`, { quantity: '1', unitCost: '1', idempotencyKey: randomUUID() }).expect(403);
  });
});
