import { randomUUID } from 'node:crypto';
import { FakeModel } from '@nestjs/ai/testing';
import { AiProviders } from '../src/assistant/ai-providers.js';
import { RECORD_TYPES, RECORDS } from '../src/assistant/assistant.tools.js';
import { createTenantFixture } from './fixtures.js';

// In its own file: the chat allows 20 questions per minute.
describe('Assistant conversations (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  let model: FakeModel;
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const as = (name: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string, body?: object) => {
      const r = f.http()[method](`/api/v1${path}`).set('Cookie', cookies[name]);
      return body ? r.send(body) : r;
    };
    return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') };
  };
  const ask = (who: string, text: string, chatId: string) => as(who).post('/assistant/chat', { chatId, text });

  beforeAll(async () => {
    process.env.AI_SECRET_KEY = 'secreto-de-pruebas';
    const providers = { available: () => ['anthropic'], model: () => model, models: async () => ['modelo-a'] };
    f = await createTenantFixture(
      { adminA: [['A', 'ADMIN']], jefeA: [['A', 'WORKSHOP_MANAGER']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] },
      (b) => b.overrideProvider(AiProviders).useValue(providers),
    );
    await Promise.all(Object.keys(f.memberships).map(async (name) => (cookies[name] = await f.login(name))));
    for (const who of ['adminA', 'adminB']) await as(who).put('/assistant/settings', { provider: 'anthropic', model: 'modelo-a', apiKey: 'clave-de-prueba' }).expect(200);
    const customerId = (await as('adminA').post('/customers', { name: 'Cliente 1111IAA' }).expect(201)).body.id;
    const vehicleId = (await as('adminA').post('/vehicles', { customerId, plate: '1111IAA', make: 'Seat', model: 'X' }).expect(201)).body.id;
    ids['1111IAA'] = (await as('adminA').post('/work-orders', { vehicleId, complaint: 'Ruido' }).expect(201)).body.id;
  });

  afterAll(() => f.cleanup());

  type Tool = { name: string; input: object };
  /** An answered question, with the tools it uses; returns the conversation. */
  const talk = async (who: string, text: string, tools: Tool[], reply: string, chatId: string = randomUUID()) => {
    model = new FakeModel();
    if (tools.length) model.reply({ toolCalls: tools }, reply);
    else model.reply(reply);
    const { text: stream } = await ask(who, text, chatId).expect(200);
    expect(stream).not.toContain('tool-output-error');
    await vi.waitFor(async () => {
      const last = await f.prisma.chatMessage.findFirst({ where: { chatId }, orderBy: { createdAt: 'desc' } });
      expect(last?.role).toBe('assistant');
      expect((last!.parts as { type: string }[]).at(-1)?.type).toBe('text'); // it is stored in parts: the text comes at the end
    }, 10_000);
    return chatId;
  };
  const today = new Date().toISOString().slice(0, 10);
  const chart = { name: 'query_data', input: { dataset: 'workOrders', measure: 'count', groupBy: 'make', chart: 'bars', title: 'Por marca', from: `${today.slice(0, 7)}-01`, to: today } };

  it('they are stored, and the next question remembers what came before without the browser sending it', async () => {
    const id = await talk('jefeA', '¿Órdenes por marca?', [chart], 'Una de Seat.');
    await talk('jefeA', 'Guárdalo', [], 'Hecho.', id);
    const sent = JSON.stringify(model.lastCall);
    expect(sent).toContain('Una de Seat.');
    expect(sent).toContain('En pantalla hay un gráfico');
    const chat = (await as('jefeA').get(`/assistant/chats/${id}`).expect(200)).body;
    expect(chat).toMatchObject({ title: '¿Órdenes por marca?', shared: false, mine: true, hidden: false });
    expect(chat.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(chat.messages[1].parts).toEqual([
      expect.objectContaining({ type: 'tool-query_data', state: 'output-available', output: expect.objectContaining({ title: 'Por marca' }) }),
      { type: 'text', text: expect.stringMatching(/^Una de Seat\.\n\n\*\*Fechas del gráfico:\*\* /) },
    ]);
    expect((await as('jefeA').get('/assistant/chats').expect(200)).body.items[0].id).toBe(id);
  });

  it('they are private: neither an administrator nor another workshop sees, changes or writes in them', async () => {
    const id = await talk('jefeA', 'Privada', [], 'Vale.');
    for (const who of ['adminA', 'adminB']) {
      expect((await as(who).get('/assistant/chats').expect(200)).text).not.toContain(id);
      await as(who).get(`/assistant/chats/${id}`).expect(404);
      await as(who).patch(`/assistant/chats/${id}`, { shared: true }).expect(404);
      await as(who).delete(`/assistant/chats/${id}`).expect(404);
    }
    await ask('adminA', 'Hola', id).expect(409);
    // A shared one can be read, but only its owner changes and continues it; and it does not leave the workshop.
    await as('jefeA').patch(`/assistant/chats/${id}`, { shared: true, title: 'Para todos' }).expect(200);
    expect((await as('adminA').get(`/assistant/chats/${id}`).expect(200)).body).toMatchObject({ title: 'Para todos', mine: false });
    await ask('adminA', 'Hola', id).expect(409);
    await as('adminA').patch(`/assistant/chats/${id}`, { title: 'Mía' }).expect(404);
    await as('adminA').delete(`/assistant/chats/${id}`).expect(404);
    await as('adminB').get(`/assistant/chats/${id}`).expect(404);
    await as('jefeA').patch(`/assistant/chats/${id}`, { shared: false }).expect(200);
    await as('adminA').get(`/assistant/chats/${id}`).expect(404);
    await as('jefeA').delete(`/assistant/chats/${id}`).expect(204);
    expect(await f.prisma.chatMessage.count({ where: { chatId: id } })).toBe(0);
  });

  it('once shared, each one only sees what their role allows: also what was said later', async () => {
    const id = await talk('adminA', '¿Cómo se usa?', [{ name: 'read_wiki', input: { page: 'resumen' } }], 'Así se usa.');
    await talk('adminA', '¿Quién trabaja aquí?', [{ name: 'list_records', input: { type: 'employee' } }], 'Trabaja Fulano.', id);
    await talk('adminA', '¿Y Fulano qué tal?', [], 'Fulano bien.', id);
    await as('adminA').patch(`/assistant/chats/${id}`, { shared: true }).expect(200);
    const seen = async (who: string) => (await as(who).get(`/assistant/chats/${id}`).expect(200)).text;
    expect(await seen('adminA')).toContain('Fulano bien.');
    for (const who of ['recepA', 'mecA']) {
      const text = await seen(who);
      expect(text).toContain('Así se usa.');
      expect(text).not.toContain('Fulano bien');
      expect(text).not.toContain('Trabaja Fulano');
      expect(text).toContain('"hidden":true');
    }
  });

  it('what was already shown is stored even if the person leaves while the model is still writing', async () => {
    const chatId = randomUUID();
    const propose = { name: 'propose_change', input: { action: 'create', type: 'customer', id: null, fields: [{ field: 'name', value: 'A medias' }] } };
    model = new FakeModel();
    model.reply({ toolCalls: [propose] }, { text: 'Revísalo.', delay: 3000 });
    await f.app.listen(0, '127.0.0.1');
    const leaving = new AbortController();
    const res = await fetch(new URL('/api/v1/assistant/chat', await f.app.getUrl()), {
      method: 'POST',
      headers: { cookie: cookies.adminA, 'content-type': 'application/json', origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' },
      body: JSON.stringify({ chatId, text: 'Da de alta a A medias' }),
      signal: leaving.signal,
    });
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    let seen = '';
    while (!seen.includes('tool-output-available')) seen += new TextDecoder().decode((await reader.read()).value);
    leaving.abort();
    await vi.waitFor(async () => {
      const { messages } = (await as('adminA').get(`/assistant/chats/${chatId}`).expect(200)).body;
      expect(messages[1]?.parts).toEqual([expect.objectContaining({ type: 'tool-propose_change', output: { proposalId: expect.any(String) } })]);
    });
  });

  it('does not show a figure that is not in the data: it repeats and, if it insists, says it does not know', async () => {
    const texts = (stream: string) => [...stream.matchAll(/"type":"text-delta".*?"delta":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join('');
    model = new FakeModel().reply({ toolCalls: [chart] }, 'Hay 987 órdenes.', 'Hay 1 orden de Seat.');
    const fixed = await ask('recepA', '¿Cuántas órdenes?', randomUUID()).expect(200);
    expect(texts(fixed.text)).toBe('Hay 1 orden de Seat.');
    expect(JSON.stringify(model.lastCall)).toContain('Cifras sin origen: 987');
    model = new FakeModel().reply('Son 987.', 'Son 986.', 'Son 985.');
    const stubborn = await ask('recepA', '¿Cuánto cuesta?', randomUUID()).expect(200);
    expect(texts(stubborn.text)).toMatch(/^No he podido contestar con datos comprobados.*985/);
  });

  it('removes from the catalogue search what the person did not write, and adds the notice, which does not reach the next question', async () => {
    await as('adminA').post('/catalog/base').expect(201);
    const id = randomUUID();
    await talk('adminA', 'Una diésel para un patio', [], 'Vale.', id);
    const chat = await talk('adminA', '¿Cuál es la más grande del catálogo?', [{ name: 'find_catalog_machines', input: { rank: 'WIDEST', power: 'DIESEL', loadKg: 1000 } }], 'La Mora EP160RA, por peso.', id);
    const last = await f.prisma.chatMessage.findFirstOrThrow({ where: { chatId: chat }, orderBy: { createdAt: 'desc' } });
    expect(JSON.stringify(last.parts)).toContain('Se han comparado las 71 fichas. [Verlas en orden](/catalogo?orden=capacityKg&dir=desc)');
    await talk('adminA', 'Gracias', [], 'De nada.', id);
    expect(JSON.stringify(model.lastCall)).toContain('La Mora EP160RA, por peso.');
    expect(JSON.stringify(model.lastCall)).not.toContain('Se han comparado');
  });

  it('each tool records the permissions of what it shows', async () => {
    // Few questions: the limit is 20 per minute for the whole file.
    const needs = async (who: string, ...tools: Tool[]) => {
      const chatId = await talk(who, 'x', tools, 'y');
      return (await f.prisma.chatMessage.findFirstOrThrow({ where: { chatId, role: 'assistant' } })).needs;
    };
    const lists = RECORD_TYPES.map((type) => ({ name: 'list_records', input: { type, ...(type === 'appointment' && { from: today, to: today }) } }));
    await as('adminA').post('/products', { sku: 'IA-1', name: 'Filtro', sellPrice: '1' }).expect(201);
    const all = await needs('adminA', ...lists, { name: 'get_record', input: { type: 'workOrder', id: ids['1111IAA'] } });
    // Data that only comes out with one more permission, too.
    expect(all).toEqual(expect.arrayContaining([...RECORD_TYPES.map((t) => RECORDS[t].permission), 'workOrders.viewAll', 'inventory.viewCost']));
    const found = await needs('adminA', { name: 'search_records', input: { q: 'Cliente 1111IAA' } });
    expect(found).toEqual(expect.arrayContaining(['customers.view', 'workOrders.view', 'workOrders.viewAll']));
    expect(found).not.toContain('employees.view');
    const metric = await needs('adminA', chart);
    expect(metric).toEqual(expect.arrayContaining(['workOrders.view', 'workOrders.viewAll']));
    expect(metric).not.toContain('billing.view');
    expect(await needs('adminA', { name: 'find_catalog_machines', input: { loadKg: 1000 } })).toContain('catalog.view');
    // What a mechanic sees of "their" orders is not seen by another without permission to see them all.
    expect(await needs('mecA', { name: 'list_records', input: { type: 'workOrder' } })).toContain('own:workOrders.viewAll');
  });
});
