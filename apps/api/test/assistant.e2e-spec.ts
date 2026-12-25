import { randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { FakeModel, providerError } from '@nestjs/ai/testing';
import { RECORD_TYPES, RECORDS } from '../src/assistant/assistant.tools.js';
import { AiProviders } from '../src/assistant/ai-providers.js';
import { createTenantFixture } from './fixtures.js';

const KEY = 'clave-de-prueba-del-proveedor';

describe('AI assistant and MCP server (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  let model: FakeModel;
  let url: URL;
  /** Which provider and key each model was requested with. */
  const used: { provider: string; key: string | null }[] = [];
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const as = (name: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'delete') => (path: string, body?: object) => {
      const r = f.http()[method](`/api/v1${path}`).set('Cookie', cookies[name]);
      return body ? r.send(body) : r;
    };
    return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
  };
  const ask = (who: string, text = '¿Qué tal?', chatId: string = randomUUID()) => as(who).post('/assistant/chat', { chatId, text });
  const mcpKey = async (who: string) => (await as(who).post('/assistant/mcp-keys', { name: 'Claude', days: 30 }).expect(201)).body as { id: string; key: string };
  const connect = async (key: string, headers: Record<string, string> = {}) => {
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${key}`, ...headers } } }));
    const call = async (name: string, args: object = {}) => {
      const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
      const text = (r.content as { text: string }[])[0]?.text ?? '';
      return { error: !!r.isError, text, data: r.isError ? null : JSON.parse(text) };
    };
    return { client, call, tools: async () => (await client.listTools()).tools.map((t) => t.name) };
  };

  beforeAll(async () => {
    process.env.AI_SECRET_KEY = 'secreto-de-pruebas';
    const providers = {
      available: () => ['anthropic', 'openai'],
      model: (c: { provider: string; key: string | null }) => (used.push(c), model),
      models: async (c: { key: string | null }) => (c.key === KEY ? ['modelo-a', 'modelo-b'] : []),
    };
    f = await createTenantFixture(
      { adminA: [['A', 'ADMIN']], jefeA: [['A', 'WORKSHOP_MANAGER']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] },
      (b) => b.overrideProvider(AiProviders).useValue(providers),
    );
    await f.app.listen(0, '127.0.0.1');
    url = new URL('/api/v1/mcp', await f.app.getUrl());
    await Promise.all(Object.keys(f.memberships).map(async (name) => (cookies[name] = await f.login(name))));
    for (const [who, plate] of [['adminA', '1111IAA'], ['adminB', '2222IAB']]) {
      const customerId = (await as(who).post('/customers', { name: `Cliente ${plate}` }).expect(201)).body.id;
      const vehicleId = (await as(who).post('/vehicles', { customerId, plate, make: 'Seat', model: 'X' }).expect(201)).body.id;
      ids[plate] = (await as(who).post('/work-orders', { vehicleId, complaint: `Ruido ${plate}` }).expect(201)).body.id;
      ids[`cliente ${plate}`] = customerId;
    }
  });

  afterAll(() => f.cleanup());

  describe('settings', () => {
    it('it starts off: no chat and no keys', async () => {
      expect((await as('recepA').get('/assistant/status').expect(200)).body).toEqual({ chat: false, mcp: false });
      await ask('adminA').expect(409);
      await as('adminA').post('/assistant/mcp-keys', { name: 'Claude' }).expect(409);
    });

    it('only whoever manages settings touches them, and the key never comes back', async () => {
      await as('jefeA').get('/assistant/settings').expect(403);
      await as('jefeA').put('/assistant/settings', { provider: 'anthropic', model: 'modelo-a', apiKey: KEY }).expect(403);
      await as('jefeA').put('/assistant/settings/mcp', { enabled: true }).expect(403);
      await as('adminA').put('/assistant/settings', { provider: 'anthropic', model: 'modelo-a' }).expect(422);
      await as('adminA').put('/assistant/settings', { provider: 'local', model: 'modelo-a' }).expect(422);
      await as('adminA').put('/assistant/settings', { provider: 'anthropic', model: 'otro', apiKey: KEY }).expect(422);
      expect((await as('adminA').post('/assistant/settings/models', { provider: 'anthropic', apiKey: KEY }).expect(200)).body).toEqual(['modelo-a', 'modelo-b']);
      const saved = await as('adminA').put('/assistant/settings', { provider: 'anthropic', model: 'modelo-a', apiKey: KEY }).expect(200);
      expect(saved.body).toMatchObject({ provider: 'anthropic', model: 'modelo-a', hasKey: true });
      expect(saved.text).not.toContain(KEY);
      // Changing the model does not ask for the key again; changing the provider does: the stored one is not sent to another.
      await as('adminA').put('/assistant/settings', { provider: 'anthropic', model: 'modelo-b' }).expect(200);
      await as('adminA').post('/assistant/settings/models', { provider: 'openai' }).expect(422);
      const row = await f.prisma.aiSettings.findUniqueOrThrow({ where: { organizationId: f.orgs.A } });
      expect(row.encryptedKey).not.toContain(KEY);
      const audit = await f.prisma.auditEvent.findMany({ where: { organizationId: f.orgs.A, action: 'ai.update' } });
      expect(audit).toHaveLength(2);
      expect(JSON.stringify(audit)).not.toContain(KEY);
      // The other workshop is still off.
      expect((await as('adminB').get('/assistant/status').expect(200)).body).toEqual({ chat: false, mcp: false });
    });
  });

  describe('chat', () => {
    it("answers with the workshop's provider and what the asker can see", async () => {
      model = new FakeModel();
      model.reply({ toolCalls: [{ name: 'list_records', input: { type: 'workOrder' } }] }, 'Hay una orden abierta.');
      const res = await ask('jefeA', '¿Cuántas órdenes hay?').expect(200);
      expect(res.headers['cache-control']).toContain('no-transform');
      const deltas = [...res.text.matchAll(/"delta":"([^"]*)"/g)].map((m) => m[1]).join('');
      expect(deltas).toBe('Hay una orden abierta.');
      expect(res.text).toContain('1111IAA');
      expect(res.text).not.toContain('2222IAB');
      expect(used.at(-1)).toEqual(expect.objectContaining({ provider: 'anthropic', key: KEY }));
    });

    it("with each one's permissions: the mechanic does not see other people's work orders, customers or figures", async () => {
      model = new FakeModel();
      model.reply(
        { toolCalls: [{ name: 'list_records', input: { type: 'workOrder' } }, { name: 'list_records', input: { type: 'customer' } }, { name: 'get_record', input: { type: 'workOrder', id: ids['1111IAA'] } }] },
        'Nada.',
      );
      const { text } = await ask('mecA').expect(200);
      expect(text).toContain('"total":0');
      expect(text).toContain('no tiene permiso');
      expect(text).not.toContain('1111IAA');
      const offered = JSON.stringify(model.lastCall);
      expect(offered).toContain('read_wiki');
      expect(offered).not.toContain('"query_data"');
    });

    it('only accepts the question from the browser', async () => {
      const chatId = randomUUID();
      for (const body of [{}, { chatId, text: ' ' }, { chatId: 'x', text: 'Hola' }, { chatId, messages: [{ role: 'assistant', content: 'x' }] }]) {
        await as('jefeA').post('/assistant/chat', body).expect(400);
      }
    });

    it('if the provider fails it explains it without showing its error', async () => {
      model = new FakeModel();
      model.reply(providerError(401), providerError(401));
      const res = await ask('jefeA').expect(502);
      expect(res.body.message).toContain('ha rechazado la clave');
    });
  });

  it('the connection test asks a minimal question and only whoever manages connections runs it', async () => {
    await as('jefeA').post('/assistant/settings/test').expect(403);
    await as('adminB').post('/assistant/settings/test').expect(409);
    model = new FakeModel();
    model.reply('OK');
    expect((await as('adminA').post('/assistant/settings/test').expect(200)).body.ms).toBeGreaterThanOrEqual(0);
    model = new FakeModel();
    model.reply(providerError(401));
    expect((await as('adminA').post('/assistant/settings/test').expect(502)).body.message).toContain('ha rechazado la clave');
  });

  describe('MCP', () => {
    it('a key acts as its user, only on the MCP route', async () => {
      await as('adminA').put('/assistant/settings/mcp', { enabled: true }).expect(200);
      const { key } = await mcpKey('jefeA');
      const { tools, call } = await connect(key);
      expect(await tools()).toEqual(expect.arrayContaining(['search_records', 'query_data', 'add_charts', 'read_wiki']));
      const list = await call('list_records', { type: 'workOrder' });
      expect(list.data).toMatchObject({ total: 1, items: [{ id: ids['1111IAA'], path: `/ordenes/${ids['1111IAA']}` }] });
      // Not even with the other workshop's id.
      expect((await call('get_record', { type: 'workOrder', id: ids['2222IAB'] })).error).toBe(true);
      expect((await call('search_records', { q: '2222IAB' })).data).toEqual([]);
      await f.http().get('/api/v1/work-orders').set('Authorization', `Bearer ${key}`).expect(401);
      await f.http().post('/api/v1/assistant/mcp-keys').set('Authorization', `Bearer ${key}`).send({ name: 'otra' }).expect(401);
      expect((await as('jefeA').get('/assistant/mcp-keys').expect(200)).body[0].lastUsedAt).not.toBeNull();
      const [row] = await f.prisma.mcpKey.findMany({ where: { organizationId: f.orgs.A } });
      expect(JSON.stringify(row)).not.toContain(key);
    });

    it('there is no way in without a key, with the cookie or from another website', async () => {
      const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
      const post = () => f.http().post('/api/v1/mcp').set('Accept', 'application/json, text/event-stream').send(body);
      await post().expect(401);
      await post().set('Cookie', cookies.adminA).expect(401);
      await post().set('Authorization', `Bearer motorops_0123456789abcdef_${'a'.repeat(43)}`).expect(401);
      const { key } = await mcpKey('recepA');
      await post().set('Authorization', `Bearer ${key}`).set('Origin', 'https://otra.example').expect(403);
    });

    it('each record type asks for the same permission as its screen', async () => {
      const { call, tools } = await connect((await mcpKey('mecA')).key);
      const me = (await as('mecA').get('/me').expect(200)).body.permissions as string[];
      const range = { from: '2026-01-01', to: '2026-01-07' };
      for (const type of RECORD_TYPES) {
        const r = await call('list_records', { type, ...(type === 'appointment' ? range : {}) });
        expect([type, r.error]).toEqual([type, !me.includes(RECORDS[type].permission)]);
      }
      expect(await tools()).not.toContain('query_data');
      const admin = await connect((await mcpKey('adminA')).key);
      for (const type of RECORD_TYPES) expect([type, (await admin.call('list_records', { type, ...(type === 'appointment' ? range : {}) })).error]).toEqual([type, false]);
    });

    it("recommends catalogue machines with the workshop's criterion and their source", async () => {
      await as('jefeA').post('/catalog/base').expect(201);
      const { body } = await as('jefeA').get('/catalog/models?q=ETV 216').expect(200);
      const etv = body.items.find((m: { model: string }) => m.model === 'ETV 216');
      await as('jefeA').post(`/catalog/models/${etv.id}/notes`, { text: 'Estanterías de más de 6 metros' }).expect(201);
      const { call } = await connect((await mcpKey('mecA')).key);
      const { data } = await call('find_catalog_machines', { loadKg: 1000, liftMm: 7000, environment: 'INDOOR' });
      expect(data.criteria).toEqual(['Recomendar Jungheinrich ETV 216: Estanterías de más de 6 metros']);
      expect(data.machines[0]).toMatchObject({ summary: expect.stringContaining('no está publicado'), path: `/catalogo/${etv.id}`, source: expect.stringContaining('https://') });
      expect(data.machines.map((m: { summary: string }) => m.summary).join('\n')).toContain('a 7 m levanta 1.100 kg');
      // A model by its full name, with what it lifts at each height.
      const named = (await call('find_catalog_machines', { model: 'Heli CPD15SQ' })).data;
      expect(named).toMatchObject({ total: 1, machines: [{ summary: expect.stringContaining('800 kg a 6 m') }] });
      // Whether or not it can handle the case is said by the program, not the model.
      const fits = async (input: object) => (await call('find_catalog_machines', { model: 'Heli CPD15SQ', ...input })).data.machines[0].summary as string;
      expect(await fits({ loadKg: 1000, liftMm: 6000, aisleMm: 2000 })).toMatch(/NO puede con 1.000 kg a esa altura.*NO cabe en un pasillo de 2 m/);
      expect(await fits({ loadKg: 700, liftMm: 6000, aisleMm: 5000 })).toMatch(/SÍ puede con 700 kg.*SÍ cabe en un pasillo de 5 m/);
      // The largest in the whole catalogue, not of the three per make that are shown.
      const most = (await call('find_catalog_machines', { rank: 'MOST_LOAD' })).data;
      expect(most.answer).toContain('La que más peso carga, mirando las 71 fichas: Mora EP160RA (16.000 kg). Detrás: Mora EP150RA (15.000 kg)');
      expect(most.machines[0].summary).toContain('Mora EP160RA');
      expect((await call('find_catalog_machines', { rank: 'NARROWEST_AISLE', type: 'REACH_TRUCK' })).data.machines).not.toHaveLength(0);
      const both = (await call('find_catalog_machines', { model: 'ETV 214, ETV 216', aisleMm: 2700 })).data.machines.map((m: { summary: string }) => m.summary).sort((a: string, b: string) => a.localeCompare(b));
      expect(both).toEqual([expect.stringMatching(/ETV 214.*SÍ cabe en un pasillo de 2,7 m/), expect.stringMatching(/ETV 216.*NO cabe en un pasillo de 2,7 m/)]);
      // Conditions carried over from another question: the unneeded ones are removed and it says which.
      const mud = (await call('find_catalog_machines', { loadKg: 1200, liftMm: 5000, aisleMm: 3000, environment: 'OUTDOOR', power: 'ELECTRIC', type: 'ROUGH_TERRAIN' })).data;
      expect(mud).toMatchObject({ notMet: ['eléctrica'], searchedWith: 'carga de 1.200 kg, altura de 5 m, carretilla todoterreno' });
      expect(mud.machines[0].summary).toContain('todoterreno');
      // The aisle is a physical limit: better none than one that does not fit.
      expect((await call('find_catalog_machines', { loadKg: 3000, aisleMm: 1500, environment: 'INDOOR', power: 'DIESEL' })).data).toMatchObject({ total: 0, machines: [] });
      // The make is not swapped for another.
      expect((await call('find_catalog_machines', { brand: 'Toyota', environment: 'INDOOR' })).data).toMatchObject({ total: 0, machines: [] });
      expect((await call('find_catalog_machines', { loadKg: 90000 })).data).toMatchObject({ total: 0, machines: [] });
      expect((await call('find_catalog_machines', { type: 'grande' })).text).toContain('REACH_TRUCK');
    });

    it("tells customers' machines apart, with hours instead of kilometres", async () => {
      const customerId = ids['cliente 1111IAA'];
      await as('adminA').post('/vehicles', { kind: 'MACHINE', customerId, make: 'Heli', model: 'CPD25', vin: 'SERIE-77', odometer: 5400 }).expect(201);
      const { call } = await connect((await mcpKey('adminA')).key);
      expect((await call('list_records', { type: 'vehicle' })).data.counted).toContain('1 vehículos y 1 máquinas de clientes');
      const [item] = (await call('list_records', { type: 'vehicle', kind: 'MACHINE' })).data.items;
      expect(item).toMatchObject({ serialNumber: 'SERIE-77', usageHours: 5400 });
      expect(item).not.toHaveProperty('odometer');
      expect((await call('search_records', { q: 'serie-77' })).data[0]).toMatchObject({ kind: 'vehicle', title: 'SERIE-77' });
    });

    it('what is pending collection includes an invoice from two years ago', async () => {
      const { id } = (await as('adminA').post('/invoices', { customerId: ids['cliente 1111IAA'] }).expect(201)).body;
      await as('adminA').post(`/invoices/${id}/lines`, { kind: 'OTHER', description: 'Varios', quantity: '1', unitPrice: '100', discountPct: '0', taxRate: '21' }).expect(201);
      await as('adminA').post(`/invoices/${id}/issue`, { sendEmail: false }).expect(201);
      await f.prisma.$transaction([
        f.prisma.$executeRaw`SELECT set_config('motorops.allow_purge', 'on', true)`,
        f.prisma.invoice.update({ where: { id }, data: { issuedAt: new Date(Date.now() - 730 * 86_400_000) } }),
      ]);
      const { call } = await connect((await mcpKey('adminA')).key);
      const today = new Date().toISOString().slice(0, 10);
      const owed = { dataset: 'invoices', measure: 'pending', from: '2000-01-01', to: today };
      const { data } = await call('query_data', owed);
      expect(data).toMatchObject({ result: { total: '121.00', previous: null } });
      expect(data.summary[0]).toBe('Facturas sin cobrar: 1');
      expect(data.summary[1]).toContain('121,00');
      expect(data.note).toContain('de cualquier fecha');
      // For everything else the one-year cap still applies.
      expect((await call('query_data', { ...owed, measure: 'total' })).error).toBe(true);
    });

    it('the program sorts the largest and smallest in a list', async () => {
      const { call } = await connect((await mcpKey('jefeA')).key);
      const prices = async (dir: string) => (await call('list_records', { type: 'product', sortBy: 'price', dir })).data.items.map((p: { sellPrice: string }) => Number(p.sellPrice));
      const down = await prices('desc');
      expect(down).toEqual([...down].sort((a: number, b: number) => b - a));
      expect((await call('list_records', { type: 'employee', sortBy: 'price' })).text).toContain('employee se puede ordenar por: nada');
      expect((await call('list_records', { type: 'catalogModel', sortBy: 'price' })).text).toContain('rank');
    });

    it("computes figures and saves charts only in one's own dashboards", async () => {
      const { call } = await connect((await mcpKey('jefeA')).key);
      const { today, datasets } = (await call('list_datasets')).data;
      expect(datasets.map((d: { key: string }) => d.key)).toContain('workOrders');
      const query = { dataset: 'workOrders', measure: 'count', groupBy: 'make' };
      const period = { from: `${today.slice(0, 7)}-01`, to: today };
      expect((await call('query_data', { ...query, ...period, chart: 'bars' })).data).toMatchObject({ chart: 'bars', result: { groups: [{ key: 'SEAT' }], series: [{ values: ['1'] }] } });
      expect((await call('query_data', { ...query, groupBy: null, ...period })).data).toMatchObject({ chart: null, result: { total: '1', previous: '0' } });
      // Lines without dates cannot be drawn: bars come out, instead of ending up without a chart.
      expect((await call('query_data', { ...query, ...period, chart: 'line' })).data).toMatchObject({ chart: 'bars' });
      expect((await call('query_data', { ...query, ...period, measure: 'howMany' })).text).toContain('measures count');
      const made = (await call('add_charts', { newDashboardName: 'De la IA', charts: [{ title: 'Marcas', chart: 'bars', query }] })).data;
      expect((await as('jefeA').get(`/dashboards/${made.dashboardId}`).expect(200)).body).toMatchObject({ name: 'De la IA', widgets: [{ title: 'Marcas' }] });
      const admin = await connect((await mcpKey('adminA')).key);
      expect((await admin.call('add_charts', { dashboardId: made.dashboardId, charts: [{ chart: 'bars', query }] })).error).toBe(true);
      expect((await call('add_charts', { charts: [{ chart: 'bars', query }] })).error).toBe(true);
    });

    it("the administration wiki is only for the administrator and the quote's link does not come out", async () => {
      const jefe = await connect((await mcpKey('jefeA')).key);
      const admin = await connect((await mcpKey('adminA')).key);
      expect((await jefe.call('read_wiki', { page: 'inventario' })).data.text).toContain('#');
      expect((await jefe.call('read_wiki', { page: 'despliegue' })).error).toBe(true);
      expect((await admin.call('read_wiki', { page: 'despliegue' })).error).toBe(false);
      const quote = (await as('adminA').post(`/work-orders/${ids['1111IAA']}/quotes`, {}).expect(201)).body.id;
      await f.prisma.quote.update({ where: { id: quote }, data: { status: 'SENT', sentAt: new Date(), validUntil: new Date(Date.now() + 86_400_000), publicToken: `secreto-${randomUUID()}` } });
      const { text } = await admin.call('get_record', { type: 'workOrder', id: ids['1111IAA'] });
      expect(text).toContain(quote);
      expect(text).not.toContain('secreto-');
      // Instants arrive in workshop time, not in UTC.
      expect(text).not.toMatch(/T\d\d:\d\d:\d\d/);
    });

    it('it stops working when revoked, expired, when the user is deactivated and when MCP is turned off', async () => {
      const works = async (key: string) => {
        const res = await f.http().post('/api/v1/mcp').set('Accept', 'application/json, text/event-stream').set('Authorization', `Bearer ${key}`).send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
        return res.status === 401 ? false : res.status;
      };
      const one = await mcpKey('recepA');
      expect(await works(one.key)).toBe(200);
      await as('jefeA').delete(`/assistant/mcp-keys/${one.id}`).expect(404);
      await as('recepA').delete(`/assistant/mcp-keys/${one.id}`).expect(204);
      expect(await works(one.key)).toBe(false);

      // Whoever manages connections sees and revokes those of their whole workshop, and only theirs.
      const other = await mcpKey('recepA');
      await as('jefeA').get('/assistant/settings/mcp-keys').expect(403);
      expect((await as('adminA').get('/assistant/settings/mcp-keys').expect(200)).body).toContainEqual(expect.objectContaining({ id: other.id, userName: expect.any(String) }));
      expect((await as('adminB').get('/assistant/settings/mcp-keys').expect(200)).body).toEqual([]);
      await as('adminB').delete(`/assistant/settings/mcp-keys/${other.id}`).expect(404);
      await as('adminA').delete(`/assistant/settings/mcp-keys/${other.id}`).expect(204);
      expect(await works(other.key)).toBe(false);

      const two = await mcpKey('recepA');
      await f.prisma.mcpKey.update({ where: { id: two.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await works(two.key)).toBe(false);

      const three = await mcpKey('recepA');
      await f.prisma.membership.update({ where: { id: f.memberships.recepA }, data: { active: false } });
      expect(await works(three.key)).toBe(false);
      await f.prisma.membership.update({ where: { id: f.memberships.recepA }, data: { active: true } });
      expect(await works(three.key)).toBe(200);

      await as('adminA').put('/assistant/settings/mcp', { enabled: false }).expect(200);
      expect(await works(three.key)).toBe(false);
    });
  });

  it("turning the assistant off deletes the provider's key", async () => {
    expect((await as('adminA').delete('/assistant/settings').expect(200)).body).toMatchObject({ provider: null, model: null, hasKey: false });
    await ask('adminA').expect(409);
  });
});
