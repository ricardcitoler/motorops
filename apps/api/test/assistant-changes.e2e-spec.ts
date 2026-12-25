import { randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { FakeModel } from '@nestjs/ai/testing';
import { CHANGE_TYPES, type ChangeDto, type ChangeType } from '@motorops/shared';
import { AiProviders } from '../src/assistant/ai-providers.js';
import { CHANGES } from '../src/assistant/changes.service.js';
import { createTenantFixture } from './fixtures.js';

describe('New records and edits proposed by the AI (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  let model: FakeModel;
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const calls: Record<string, (name: string, args: object) => Promise<{ error: boolean; text: string; data: any }>> = {};
  const tools: Record<string, string[]> = {};
  const as = (name: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'patch') => (path: string, body?: object) => {
      const r = f.http()[method](`/api/v1${path}`).set('Cookie', cookies[name]);
      return body ? r.send(body) : r;
    };
    return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch') };
  };
  const fields = (o: Record<string, string | null>) => Object.entries(o).map(([field, value]) => ({ field, value }));
  const propose = (who: string, type: ChangeType, values: Record<string, string | null>, id: string | null = null) => calls[who]('propose_change', { action: id === null ? 'create' : 'update', type, id, fields: fields(values) });
  const save = (who: string, id: string) => as(who).post(`/assistant/changes/${id}/save`);

  beforeAll(async () => {
    process.env.AI_SECRET_KEY = 'secreto-de-pruebas';
    const providers = { available: () => ['anthropic'], model: () => model, models: async () => ['modelo-a'] };
    f = await createTenantFixture(
      { adminA: [['A', 'ADMIN']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], contaA: [['A', 'ACCOUNTING']], adminB: [['B', 'ADMIN']] },
      (b) => b.overrideProvider(AiProviders).useValue(providers),
    );
    await f.app.listen(0, '127.0.0.1');
    const url = new URL('/api/v1/mcp', await f.app.getUrl());
    await Promise.all(Object.keys(f.memberships).map(async (name) => (cookies[name] = await f.login(name))));
    await as('adminA').put('/assistant/settings', { provider: 'anthropic', model: 'modelo-a', apiKey: 'clave-de-prueba' }).expect(200);
    for (const who of ['adminA', 'adminB']) await as(who).put('/assistant/settings/mcp', { enabled: true }).expect(200);
    for (const who of Object.keys(f.memberships)) {
      const { key } = (await as(who).post('/assistant/mcp-keys', { name: 'x', days: 30 }).expect(201)).body;
      const client = new Client({ name: 'test', version: '1' });
      await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${key}` } } }));
      tools[who] = (await client.listTools()).tools.map((t) => t.name);
      calls[who] = async (name, args) => {
        const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
        const text = (r.content as { text: string }[])[0]?.text ?? '';
        return { error: !!r.isError, text, data: r.isError ? null : JSON.parse(text) };
      };
    }
    ids.customer = (await as('adminA').post('/customers', { name: 'Ana', phone: '600' }).expect(201)).body.id;
    ids.vehicle = (await as('adminA').post('/vehicles', { customerId: ids.customer, plate: '1111IAA', make: 'Seat', model: 'X' }).expect(201)).body.id;
    ids.order = (await as('adminA').post('/work-orders', { vehicleId: ids.vehicle, complaint: 'Ruido' }).expect(201)).body.id;
    ids.foreign = (await as('adminB').post('/customers', { name: 'Ajeno' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  it('proposing changes nothing; it is only saved when the person confirms it, once and audited', async () => {
    const { data } = await propose('recepA', 'customer', { phone: '611 22 33 44', email: 'ana@example.com', name: 'Ana' }, ids.customer);
    expect(data).toMatchObject({ saved: false, action: 'update', label: 'Ana', rows: [{ field: 'phone', before: '600', after: '611 22 33 44' }, { field: 'email', before: null, after: 'ana@example.com' }] });
    expect((await as('recepA').get(`/customers/${ids.customer}`)).body.phone).toBe('600');
    expect((await as('recepA').get('/assistant/changes').expect(200)).body.map((c: ChangeDto) => c.id)).toEqual([data.proposalId]);
    const both = await Promise.all([save('recepA', data.proposalId), save('recepA', data.proposalId)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await as('recepA').get(`/customers/${ids.customer}`)).body).toMatchObject({ name: 'Ana', phone: '611 22 33 44', email: 'ana@example.com' });
    expect((await as('recepA').get('/assistant/changes')).body).toEqual([]);
    const [event] = await f.prisma.auditEvent.findMany({ where: { organizationId: f.orgs.A, action: 'assistant.update' } });
    expect(event).toMatchObject({ resourceType: 'Customer', resourceId: ids.customer, before: { phone: '600', email: null } });
    expect((await as('adminA').post(`/assistant/changes/${data.proposalId}/discard`)).status).toBe(404);
  });

  it('nobody else sees it or saves it, and the MCP key cannot confirm', async () => {
    const { proposalId } = (await propose('recepA', 'customer', { name: 'Nuevo' })).data;
    for (const who of ['adminA', 'adminB']) {
      await as(who).get(`/assistant/changes/${proposalId}`).expect(404);
      await save(who, proposalId).expect(404);
    }
    const { key } = (await as('recepA').post('/assistant/mcp-keys', { name: 'y', days: 30 }).expect(201)).body;
    await f.http().post(`/api/v1/assistant/changes/${proposalId}/save`).set('Authorization', `Bearer ${key}`).expect(401);
    expect(tools.recepA).toContain('propose_change');
    expect(tools.recepA.filter((t) => /save|confirm/.test(t))).toEqual([]);
    expect((await as('recepA').post(`/assistant/changes/${proposalId}/discard`).expect(200)).body.status).toBe('DISCARDED');
    await save('recepA', proposalId).expect(409);
    expect(await f.prisma.customer.count({ where: { organizationId: f.orgs.A, name: 'Nuevo' } })).toBe(0);
  });

  it("each type asks for its screen's permission, when proposing and when saving", async () => {
    const base: Record<ChangeType, [string, object]> = {
      customer: ['/customers', { name: 'P' }], vehicle: ['/vehicles', { plate: '9999PPP', make: 'S', model: 'X' }], supplier: ['/suppliers', { name: 'P' }], product: ['/products', { sku: 'P', name: 'P', sellPrice: '1' }],
      machine: ['/fleet/machines', { code: 'P', category: 'FORKLIFT', make: 'S', model: 'X' }], workOrder: ['/work-orders', { vehicleId: ids.vehicle, complaint: 'P' }], workTask: [`/work-orders/${ids.order}/tasks`, { description: 'P' }],
      appointment: ['/appointments', { vehicleId: ids.vehicle, startAt: '2027-01-04T09:00:00Z', endAt: '2027-01-04T10:00:00Z', reason: 'P' }],
    };
    for (const who of ['mecA', 'contaA', 'recepA']) {
      const { permissions } = (await as(who).get('/me').expect(200)).body;
      for (const type of CHANGE_TYPES) {
        const [path, body] = base[type];
        const allowed = permissions.includes(CHANGES[type].create.permission);
        const real = await as(who).post(path, allowed ? {} : body); // with permission, the empty body gives 400 and creates nothing
        expect([who, type, real.status === 403]).toEqual([who, type, !allowed]);
        const values = Object.fromEntries(Object.entries({ ...body, ...(type === 'workTask' && { workOrderId: ids.order }) }).map(([k, v]) => [k, String(v).replace(':00Z', '')]));
        expect([who, type, (await propose(who, type, values)).error]).toEqual([who, type, !allowed]);
      }
    }
    // Whoever loses the permission can no longer save what they proposed.
    const { proposalId } = (await propose('contaA', 'customer', { name: 'Tarde' })).data;
    await f.prisma.membership.updateMany({ where: { organizationId: f.orgs.A, user: { memberships: { some: { role: 'ACCOUNTING' } } } }, data: { role: 'MECHANIC' } });
    await save('contaA', proposalId).expect(403);
    expect(await f.prisma.customer.count({ where: { name: 'Tarde' } })).toBe(0);
  });

  it("creates each type with its relations by name and times in the workshop's zone", async () => {
    const make = async (type: ChangeType, values: Record<string, string | null>, id: string | null = null) => {
      const r = await propose('adminA', type, values, id);
      expect([type, r.error && r.text]).toEqual([type, false]);
      const res = await save('adminA', r.data.proposalId);
      expect([type, res.status, res.body.message]).toEqual([type, 200, undefined]);
      return res.body as ChangeDto;
    };
    const car = await make('vehicle', { customerId: ids.customer, plate: '2222 bbb', make: 'Seat', model: 'Ibiza', year: '2020', itvDueDate: '2027-03-01' });
    expect(car.rows).toContainEqual({ field: 'customerId', kind: 'text', before: null, after: 'Ana' });
    expect(car.rows).toContainEqual({ field: 'plate', kind: 'text', before: null, after: '2222BBB' });
    const vehicleId = car.path!.split('/').at(-1)!;
    expect((await as('adminA').get(car.path!.replace('/vehiculos/', '/vehicles/'))).body).toMatchObject({ plate: '2222BBB', year: 2020, itvDueDate: '2027-03-01' });
    const date = await make('appointment', { vehicleId, startAt: '2027-01-11T09:30', endAt: '2027-01-11T10:30', reason: 'Revisión' });
    expect(date).toMatchObject({ notifies: true, path: '/agenda' });
    const [booked] = (await as('adminA').get('/appointments?from=2027-01-11T00:00:00Z&to=2027-01-12T00:00:00Z')).body;
    expect(booked.startAt).toBe('2027-01-11T08:30:00.000Z');
    await make('appointment', { status: 'CANCELLED' }, booked.id);
    const order = await make('workOrder', { vehicleId, complaint: 'No arranca', priority: 'HIGH' });
    const workOrderId = order.path!.split('/').at(-1)!;
    const task = await make('workTask', { workOrderId, description: 'Mirar batería', billable: 'false' });
    expect(task.path).toBe(order.path);
    const { tasks } = (await as('adminA').get(`/work-orders/${workOrderId}`)).body;
    expect(tasks).toMatchObject([{ description: 'Mirar batería', billable: false }]);
    await make('workTask', { description: 'Cambiar batería' }, tasks[0].id);
    const supplier = await make('supplier', { name: 'Recambios X' });
    const product = await make('product', { sku: 'bat-1', name: 'Batería', sellPrice: '90.5', supplierId: supplier.path!.split('/').at(-1)! });
    expect(product.rows).toContainEqual({ field: 'supplierId', kind: 'text', before: null, after: 'Recambios X' });
    await make('machine', { code: 'CE-1', category: 'FORKLIFT', make: 'Heli', model: 'CPD15' });
    // "90.50" and "90.5" are the same: there is nothing to change.
    expect((await propose('adminA', 'product', { sellPrice: '90.50' }, product.path!.split('/').at(-1)!)).text).toContain('nada que cambiar');
  });

  it('a wrong proposal comes back explained, and nothing crosses workshops', async () => {
    const wrong = async (...args: Parameters<typeof propose>) => {
      const r = await propose(...args);
      expect(r.error).toBe(true);
      return r.text;
    };
    expect(await wrong('adminA', 'customer', { organizationId: f.orgs.B, name: 'X' })).toContain('no tiene organizationId');
    expect(await wrong('adminA', 'customer', { phone: '1' })).toContain('name*');
    expect(await wrong('adminA', 'appointment', { vehicleId: ids.vehicle, startAt: '2027-01-11T09:30:00Z', endAt: '2027-01-11T10:30', reason: 'x' })).toContain('hora del taller');
    expect(await wrong('adminA', 'vehicle', { customerId: ids.foreign, plate: '3333CCC', make: 'S', model: 'X' })).toContain('customerId');
    expect(await wrong('adminA', 'customer', { name: 'X' }, 'Ana')).toContain('search_records');
    await wrong('adminA', 'customer', { name: 'Robado' }, ids.foreign);
    await wrong('mecA', 'workTask', { status: 'DONE' }, randomUUID());
  });

  it('if the record changes meanwhile, or the proposal expires, it is not saved; if it fails, it can be retried', async () => {
    const { proposalId } = (await propose('adminA', 'customer', { phone: '1' }, ids.customer)).data;
    await as('adminA').patch(`/customers/${ids.customer}`, { phone: '2' }).expect(200);
    expect((await save('adminA', proposalId).expect(409)).body.message).toContain('ha cambiado');
    expect((await as('adminA').get(`/assistant/changes/${proposalId}`)).body.status).toBe('PENDING');
    await as('adminA').patch(`/customers/${ids.customer}`, { phone: '611 22 33 44' }).expect(200);
    await save('adminA', proposalId).expect(200);
    const old = (await propose('adminA', 'customer', { name: 'Vieja' })).data.proposalId;
    await f.prisma.assistantChange.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await as('adminA').get(`/assistant/changes/${old}`)).body.expired).toBe(true);
    await save('adminA', old).expect(409);
  });

  it('the same new record is not proposed twice', async () => {
    const { proposalId } = (await propose('adminA', 'customer', { name: 'Repetida', phone: '1' })).data;
    expect((await propose('adminA', 'customer', { phone: '1', name: 'Repetida' })).data.proposalId).toBe(proposalId);
    await save('adminA', proposalId).expect(200);
    expect((await propose('adminA', 'customer', { name: 'Repetida', phone: '1' })).text).toContain('ya está guardada');
  });

  it('the chat keeps the proposal without its data, and the model knows afterwards whether it was saved', async () => {
    const chatId = randomUUID();
    model = new FakeModel();
    model.reply({ toolCalls: [{ name: 'propose_change', input: { action: 'create', type: 'customer', id: null, fields: fields({ name: 'Del chat', phone: '+34 699 000 111' }) } }] }, 'Revísalo.');
    await as('adminA').post('/assistant/chat', { chatId, text: 'Da de alta a Del chat' }).expect(200);
    await vi.waitFor(async () => expect(await f.prisma.chatMessage.count({ where: { chatId } })).toBe(2));
    const stored = (await as('adminA').get(`/assistant/chats/${chatId}`)).body.messages[1].parts[0];
    expect(stored).toMatchObject({ type: 'tool-propose_change', output: { proposalId: expect.any(String) } });
    expect(JSON.stringify(stored)).not.toContain('699 000 111');
    await save('adminA', stored.output.proposalId).expect(200);
    model = new FakeModel();
    model.reply('Hecho.');
    await as('adminA').post('/assistant/chat', { chatId, text: 'Ahora su coche' }).expect(200);
    await vi.waitFor(async () => expect(await f.prisma.chatMessage.count({ where: { chatId } })).toBe(4));
    const { id } = await f.prisma.customer.findFirstOrThrow({ where: { organizationId: f.orgs.A, name: 'Del chat' } });
    expect(JSON.stringify(model.lastCall)).toContain(`ya guardada, no la repitas; id ${id}`);
  });
});
