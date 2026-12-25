import { createCatalogModelSchema, residualLoads, type CatalogModelDto } from '@motorops/shared';
import { BASE_CATALOG } from '../src/catalog/base-catalog.js';
import { createTenantFixture } from './fixtures.js';

describe('Machinery catalogue (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const models = async (query: string, who = 'recepA') => (await as(who).get(`/catalog/models?pageSize=100&${query}`).expect(200)).body.items as CatalogModelDto[];
  const names = async (query: string) => (await models(query)).map((m) => m.model);
  const one = async (model: string) => (await models(`q=${encodeURIComponent(model)}`)).find((m) => m.model === model)!;

  beforeAll(async () => {
    f = await createTenantFixture({ jefeA: [['A', 'WORKSHOP_MANAGER']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['jefeA', 'recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());

  it('the starting sheets are valid, have a source and their capacity by height never exceeds the rated one', () => {
    for (const m of BASE_CATALOG) {
      expect(createCatalogModelSchema.safeParse(m).error, m.model).toBeUndefined();
      expect(m.sourceUrl, m.model).toMatch(/^https:/);
      for (const r of residualLoads(m.residualLoads ?? null)) {
        expect(r.kg, m.model).toBeLessThanOrEqual(m.capacityKg);
        expect(r.liftMm, m.model).toBeLessThanOrEqual(m.maxLiftMm!);
      }
    }
    expect(new Set(BASE_CATALOG.map((m) => `${m.brand} ${m.model}`)).size).toBe(BASE_CATALOG.length);
  });

  it('loads the starting sheets once and does not overwrite what was changed', async () => {
    await as('mecA').post('/catalog/base').expect(403);
    expect((await as('jefeA').post('/catalog/base').expect(201)).body.created).toBe(BASE_CATALOG.length);
    const m = await one('EJE 116');
    await as('jefeA').patch(`/catalog/models/${m.id}`, { specs: 'Cambiado' }).expect(200);
    expect((await as('jefeA').post('/catalog/base').expect(201)).body.created).toBe(0);
    expect((await one('EJE 116')).specs).toBe('Cambiado');
    expect((await as('recepA').get('/catalog/brands').expect(200)).body).toEqual(['Heli', 'Jungheinrich', 'Mora']);
  });

  it('with load and height it takes off what the machine loses up high', async () => {
    const low = await names('loadKg=1500&liftMm=3000&type=COUNTERBALANCE_3W');
    expect(low).toContain('CPD15SQ');
    // At 6 m the CPD15SQ only lifts 800 kg and the CPD20SQ, 1,100.
    const high = await names('loadKg=1000&liftMm=6000&type=COUNTERBALANCE_3W');
    expect(high).not.toContain('CPD15SQ');
    expect(high).toContain('CPD20SQ');
    // Without a published capacity at that height, it comes up all the same: it has to be asked for.
    expect(high).toContain('EFG 216');
    expect(await names('aisleMm=2800&type=REACH_TRUCK')).toEqual(expect.arrayContaining(['ETV 216']));
    expect(await names('aisleMm=2800&type=REACH_TRUCK')).not.toContain('CQD16 GA2S');
    expect((await models('environment=OUTDOOR')).every((m) => m.environment === 'OUTDOOR' || m.environment === 'BOTH')).toBe(true);
  });

  it('a sheet needs a source, a real link and is not repeated', async () => {
    const body = { brand: 'Heli', model: 'X1', type: 'OTHER', capacityKg: 1000, sourceName: 'Catálogo en papel', checkedOn: '2026-12-24' };
    await as('recepA').post('/catalog/models', { ...body, sourceName: '' }).expect(400);
    await as('recepA').post('/catalog/models', { ...body, sourceUrl: 'javascript:alert(1)' }).expect(400);
    await as('recepA').post('/catalog/models', { ...body, residualLoads: 'a 5 metros, 800' }).expect(400);
    const { id } = (await as('recepA').post('/catalog/models', body).expect(201)).body;
    expect((await as('recepA').post('/catalog/models', body).expect(409)).body.message).toBe('Ese modelo ya está en el catálogo');
    await as('mecA').post('/catalog/models', { ...body, model: 'X2' }).expect(403);
    await as('recepA').post(`/catalog/models/${id}/notes`, { text: 'Para toda la gama', wholeSeries: 'true' }).expect(409);
    await as('recepA').delete(`/catalog/models/${id}`).expect(204);
  });

  it('a note applies to its model or to the whole range, and outlives the model it was written on', async () => {
    const [a, b] = [await one('CPD15SQ'), await one('CPD20SQ')];
    await as('recepA').post(`/catalog/models/${a.id}/notes`, { text: 'Solo muelles bajos' }).expect(201);
    const shared = (await as('recepA').post(`/catalog/models/${a.id}/notes`, { kind: 'AVOID', text: 'Cámara frigorífica', wholeSeries: 'true' }).expect(201)).body;
    expect(shared).toMatchObject({ kind: 'AVOID', wholeSeries: true, authorName: 'recepA' });
    expect((await one('CPD15SQ')).notes).toHaveLength(2);
    expect((await one('CPD20SQ')).notes.map((n) => n.text)).toEqual(['Cámara frigorífica']);
    await as('mecA').post(`/catalog/models/${a.id}/notes`, { text: 'No puedo' }).expect(403);
    await as('jefeA').patch(`/catalog/notes/${shared.id}`, { kind: 'AVOID', text: 'Cámara de congelados', wholeSeries: 'true' }).expect(200);
    await as('jefeA').delete(`/catalog/models/${a.id}`).expect(204);
    expect((await as('recepA').get(`/catalog/models/${b.id}`).expect(200)).body.notes).toMatchObject([{ text: 'Cámara de congelados', authorName: 'jefeA' }]);
    await as('jefeA').delete(`/catalog/notes/${shared.id}`).expect(204);
  });

  it('shows the fleet machines of that model', async () => {
    await as('jefeA').post('/fleet/machines', { code: 'TP-9', category: 'PALLET_TRUCK', make: 'jungheinrich', model: 'eje 116' }).expect(201);
    expect((await as('mecA').get(`/catalog/models/${(await one('EJE 116')).id}`).expect(200)).body.machines).toMatchObject([{ code: 'TP-9' }]);
  });

  it('another workshop neither sees nor touches the catalogue', async () => {
    const m = await one('EJE 116');
    expect(await models('', 'adminB')).toEqual([]);
    await as('adminB').get(`/catalog/models/${m.id}`).expect(404);
    await as('adminB').post(`/catalog/models/${m.id}/notes`, { text: 'Ajena' }).expect(404);
    await as('adminB').delete(`/catalog/models/${m.id}`).expect(404);
  });
});
