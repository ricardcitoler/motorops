import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTenantFixture } from './fixtures.js';

// Offers of catalogue machines: draft, sending with its stored PDF, follow-up, answer and permissions (docs/adr/0069).
describe('Machine offers (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let customer: string;
  let model: string;
  const today = new Date().toISOString().slice(0, 10);
  const plus = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const create = async (extra: object = {}) => (await as('ventasA').post('/machine-offers', { customerId: customer, modelId: model, type: 'SALE', amount: '18000', ...extra }).expect(201)).body;

  beforeAll(async () => {
    f = await createTenantFixture({ ventasA: [['A', 'SALES']], contaA: [['A', 'ACCOUNTING']], mecA: [['A', 'MECHANIC']], ventasB: [['B', 'SALES']] });
    for (const name of ['ventasA', 'contaA', 'mecA', 'ventasB']) cookies[name] = await f.login(name);
    customer = (await as('ventasA').post('/customers', { name: 'Almacenes Oferta', email: 'compras@oferta.test', phone: '600111222' }).expect(201)).body.id;
    model = (
      await as('ventasA')
        .post('/catalog/models', { brand: 'Marca', model: 'CPD25', type: 'COUNTERBALANCE_4W', power: 'ELECTRIC', capacityKg: 2500, loadCenterMm: 500, maxLiftMm: 6000, residualLoads: '4500: 2100\n6000: 1500', sourceName: 'Ficha de prueba', checkedOn: today })
        .expect(201)
    ).body.id;
  });

  afterAll(() => f.cleanup());

  it('it is prepared as a draft with several proposals and numbered per workshop', async () => {
    const offer = await create({ notes: 'Entrega en 6 semanas' });
    expect(offer).toMatchObject({ code: 'OM-00001', status: 'DRAFT', machines: ['Marca CPD25'], lines: [{ type: 'SALE', amount: '18000.00', billingPeriod: 'ONE_OFF', quantity: 1, months: null }] });
    await as('ventasA').post(`/machine-offers/${offer.id}/lines`, { modelId: model, type: 'RENTING', amount: '390' }).expect(400);
    const two = (await as('ventasA').post(`/machine-offers/${offer.id}/lines`, { modelId: model, type: 'RENTING', amount: '390', months: 60, includesMaintenance: 'true', details: 'Mástil tríplex' }).expect(201)).body;
    expect(two.lines).toMatchObject([{ type: 'SALE' }, { type: 'RENTING', billingPeriod: 'MONTH', months: 60, includesMaintenance: true }]);
    expect(two.machines).toEqual(['Marca CPD25']);
    const pdf = await as('contaA').get(`/machine-offers/${offer.id}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    await as('ventasA').delete(`/machine-offers/${offer.id}`).expect(204);
    // A model that is in an offer is not deleted from the catalogue.
    await create();
    await as('ventasA').delete(`/catalog/models/${model}`).expect(409);
  });

  it('once sent it is fixed with its PDF; a retry does not send two and it can be sent again', async () => {
    const offer = await create();
    const url = `/machine-offers/${offer.id}`;
    const body = { to: 'compras@oferta.test', message: 'Le mando la oferta.', nextContactOn: plus(3), idempotencyKey: crypto.randomUUID() };
    const sent = (await as('ventasA').post(`${url}/email`, body).expect(201)).body;
    expect(sent).toMatchObject({ status: 'SENT', nextContactOn: plus(3), emails: [{ to: 'compras@oferta.test', status: 'PENDING' }] });
    await as('ventasA').post(`${url}/email`, body).expect(201);
    const stored = await f.prisma.machineOffer.findUniqueOrThrow({ where: { id: offer.id } });
    expect(Buffer.from(stored.pdf!).subarray(0, 5).toString()).toBe('%PDF-');

    // What has been sent does not change, even if the sheet does.
    await as('ventasA').patch(url, { notes: 'Otra cosa' }).expect(409);
    await as('ventasA').post(`${url}/lines`, { modelId: model, type: 'SALE', amount: '1' }).expect(409);
    await as('ventasA').delete(`${url}/lines/${offer.lines[0].id}`).expect(409);
    await as('ventasA').delete(url).expect(409);
    await as('ventasA').patch(`/catalog/models/${model}`, { capacityKg: 2400 }).expect(200);
    const again = (await as('ventasA').post(`${url}/email`, { ...body, idempotencyKey: crypto.randomUUID() }).expect(201)).body;
    expect(again.emails).toHaveLength(2);
    expect(Buffer.from((await as('ventasA').get(`${url}/pdf`).responseType('blob').expect(200)).body).equals(Buffer.from(stored.pdf!))).toBe(true);

    const copy = (await as('ventasA').post(`${url}/duplicate`).expect(201)).body;
    expect(copy).toMatchObject({ status: 'DRAFT', nextContactOn: null, emails: [], lines: [{ amount: '18000.00' }] });
  });

  it('it is not sent empty or past its validity; a sent one expires by itself and can still be closed', async () => {
    const empty = await create();
    await as('ventasA').delete(`/machine-offers/${empty.id}/lines/${empty.lines[0].id}`).expect(200);
    await as('ventasA').post(`/machine-offers/${empty.id}/mark-sent`).expect(422);
    const old = await create({ validUntil: plus(-2) });
    await as('ventasA').post(`/machine-offers/${old.id}/mark-sent`).expect(409);
    await as('ventasA').patch(`/machine-offers/${old.id}`, { validUntil: plus(10) }).expect(200);
    const byHand = (await as('ventasA').post(`/machine-offers/${old.id}/mark-sent`).expect(201)).body;
    expect(byHand).toMatchObject({ status: 'SENT', emails: [] });

    await f.prisma.machineOffer.update({ where: { id: old.id }, data: { validUntil: new Date(plus(-2)) } });
    expect((await as('ventasA').get('/machine-offers?status=EXPIRED').expect(200)).body.items.map((o: { id: string }) => o.id)).toEqual([old.id]);
    expect((await as('ventasA').get('/machine-offers?status=SENT').expect(200)).body.items.map((o: { id: string }) => o.id)).not.toContain(old.id);
    await as('ventasA').post(`/machine-offers/${old.id}/email`, { to: 'a@b.test', message: 'x', idempotencyKey: crypto.randomUUID() }).expect(409);
    await as('ventasA').post(`/machine-offers/${old.id}/accept`).expect(201);
  });

  it('the follow-up appears on the home page on the due day and goes off with the answer', async () => {
    const offer = await create();
    const url = `/machine-offers/${offer.id}`;
    const due = async () => (await as('ventasA').get('/reports/today').expect(200)).body.offers.items.map((o: { id: string }) => o.id);
    await as('ventasA').post(`${url}/mark-sent`, { nextContactOn: plus(5) }).expect(201);
    expect(await due()).not.toContain(offer.id);
    const called = (await as('ventasA').post(`${url}/contacts`, { text: 'Lo mira con su socio', nextContactOn: plus(-1) }).expect(201)).body;
    expect(called.contacts).toMatchObject([{ text: 'Lo mira con su socio', authorName: 'ventasA' }]);
    expect(await due()).toContain(offer.id);
    expect((await as('ventasA').get('/machine-offers?due=true').expect(200)).body.items.map((o: { id: string }) => o.id)).toEqual([offer.id]);
    await as('ventasA').post(`${url}/reject`, {}).expect(400);
    expect((await as('ventasA').post(`${url}/reject`, { note: 'Ha comprado otra' }).expect(201)).body).toMatchObject({ status: 'REJECTED', nextContactOn: null, decisionNote: 'Ha comprado otra' });
    expect(await due()).not.toContain(offer.id);
    await as('ventasA').post(`${url}/accept`).expect(409);
    await as('ventasA').post(`${url}/contacts`, { text: 'x' }).expect(409);
  });

  it('each workshop sees its own, the office only reads and the mechanic does not get in', async () => {
    const offer = await create();
    const url = `/machine-offers/${offer.id}`;
    await as('contaA').get(url).expect(200);
    await as('contaA').post(`${url}/mark-sent`).expect(403);
    await as('mecA').get('/machine-offers').expect(403);
    expect((await as('mecA').get('/reports/today').expect(200)).body.offers).toBeNull();
    for (const path of [url, `${url}/pdf`]) await as('ventasB').get(path).expect(404);
    await as('ventasB').post(`${url}/mark-sent`).expect(404);
    await as('ventasB').post(`${url}/duplicate`).expect(404);
    await as('ventasB').post('/machine-offers', { customerId: customer, modelId: model, type: 'SALE', amount: '1' }).expect(404);
    const hits = (await as('ventasA').get(`/search?q=${offer.code}`).expect(200)).body.hits;
    expect(hits).toContainEqual(expect.objectContaining({ kind: 'machineOffer', id: offer.id, title: offer.code }));
  });
});
