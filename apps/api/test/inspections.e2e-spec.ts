import { INSPECTION_POINTS, type InspectionDto } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(200)]);

describe('Inspection sheet (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let wo: string;
  let foreign: string;
  let sheet: InspectionDto;
  let token: string;
  let photo: string;

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object = {}) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    patch: (url: string, body: object) => f.http().patch(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
    delete: (url: string) => f.http().delete(`/api/v1${url}`).set('Cookie', cookies[name]),
  });
  const upload = (name: string, fields: Record<string, string>, file = png) => f.http().post('/api/v1/attachments').set('Cookie', cookies[name]).field(fields).attach('file', file, 'foto.png');
  const customer = (path = '') => f.http().get(`/api/v1/public/quotes/${token}${path}`);
  const item = (point: string) => sheet.items.find((i) => i.point === point)!.id;

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], jefeA: [['A', 'WORKSHOP_MANAGER']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'jefeA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    const customerId = (await as('recepA').post('/customers', { name: 'Cliente inspección', email: 'inspeccion@clientes.test' }).expect(201)).body.id;
    const vehicleId = (await as('recepA').post('/vehicles', { customerId, plate: '1000INS', make: 'Kia', model: 'Ceed' }).expect(201)).body.id;
    wo = (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Revisión' }).expect(201)).body.id;
    foreign = (await as('recepA').post('/work-orders', { vehicleId, complaint: 'Otra' }).expect(201)).body.id;
    const employee = await f.prisma.employee.create({ data: { organizationId: f.orgs.A, code: 'M1', name: 'M1', hourlyCost: '20', membershipId: f.memberships.mecA } });
    await as('jefeA').post(`/work-orders/${wo}/assignments`, { employeeId: employee.id }).expect(201);
  });
  afterAll(() => f.cleanup());

  it('the mechanic fills it in on their work order and on no other', async () => {
    expect((await as('mecA').get(`/work-orders/${wo}/inspection`).expect(200)).body).toMatchObject({ items: [], finishedAt: null });
    await as('mecA').post(`/work-orders/${foreign}/inspection`).expect(404);
    await as('adminB').get(`/work-orders/${wo}/inspection`).expect(404);
    sheet = (await as('mecA').post(`/work-orders/${wo}/inspection`).expect(201)).body;
    expect(sheet.items.map((i) => i.point)).toEqual(INSPECTION_POINTS);
    await as('mecA').post(`/work-orders/${wo}/inspection`).expect(409);
    await as('mecA').post(`/work-orders/${wo}/inspection/finish`).expect(409); // nothing checked

    const url = `/work-orders/${wo}/inspection/items`;
    await as('mecA').patch(`${url}/${item('brakesFront')}`, { result: 'URGENT', note: 'Pastillas a 1 mm' }).expect(200);
    await as('mecA').patch(`${url}/${item('battery')}`, { result: 'OK' }).expect(200);
    await as('mecA').patch(`${url}/${item('battery')}`, { result: 'VERDE' }).expect(400);
    await as('adminB').patch(`${url}/${item('battery')}`, { result: 'SOON' }).expect(404);
    sheet = (await as('mecA').post(url, { name: 'Gancho de remolque' }).expect(201)).body;
    expect(sheet.items.at(-1)).toMatchObject({ point: null, name: 'Gancho de remolque', result: null });
    expect(sheet.items.find((i) => i.point === 'brakesFront')).toMatchObject({ result: 'URGENT', note: 'Pastillas a 1 mm' });
  });

  it('photos go with their point: only images and only from their work order', async () => {
    photo = (await upload('mecA', { workOrderId: wo, inspectionItemId: item('brakesFront') }).expect(201)).body.id;
    await upload('mecA', { workOrderId: wo, inspectionItemId: item('brakesFront') }, Buffer.from('%PDF-1.7 prueba')).expect(422);
    await upload('recepA', { workOrderId: foreign, inspectionItemId: item('brakesFront') }).expect(404);
    sheet = (await as('mecA').get(`/work-orders/${wo}/inspection`).expect(200)).body;
    expect(sheet.items.find((i) => i.point === 'brakesFront')!.photos).toEqual([photo]);
  });

  it('the customer sees it in their link only when finished, without what was left unchecked or other photos', async () => {
    const internal = (await upload('mecA', { workOrderId: wo }).expect(201)).body.id;
    const pending = (await upload('mecA', { workOrderId: wo, inspectionItemId: item('lights') }).expect(201)).body.id;
    const quote = (await as('recepA').post(`/work-orders/${wo}/quotes`).expect(201)).body.id;
    await as('recepA').post(`/quotes/${quote}/lines`, { kind: 'OTHER', description: 'Frenos', quantity: '1', unitPrice: '100' }).expect(201);
    token = (await as('recepA').post(`/quotes/${quote}/send`).expect(201)).body.publicUrl.split('/').at(-1);
    expect((await customer().expect(200)).body.inspection).toBeNull();
    await customer(`/photos/${photo}`).expect(404);

    const done = (await as('mecA').post(`/work-orders/${wo}/inspection/finish`).expect(200)).body;
    expect(done).toMatchObject({ finishedByName: 'mecA', locked: false });
    const { inspection } = (await customer().expect(200)).body;
    expect(inspection.items).toMatchObject([{ point: 'brakesFront', result: 'URGENT', note: 'Pastillas a 1 mm', photos: [photo] }, { point: 'battery', result: 'OK' }]);
    expect(Buffer.compare((await customer(`/photos/${photo}`).expect(200)).body, png)).toBe(0);
    await customer(`/photos/${internal}`).expect(404);
    await customer(`/photos/${pending}`).expect(404);
    await f.http().get(`/api/v1/public/quotes/${'x'.repeat(43)}/photos/${photo}`).expect(404);
  });

  it('once finished it is not touched; it can be reopened until the customer accepts', async () => {
    const url = `/work-orders/${wo}/inspection`;
    await as('mecA').patch(`${url}/items/${item('battery')}`, { result: 'SOON' }).expect(409);
    await as('jefeA').delete(`/attachments/${photo}`).expect(409);
    await upload('mecA', { workOrderId: wo, inspectionItemId: item('battery') }).expect(409);
    await as('mecA').post(`${url}/reopen`).expect(200);
    expect((await customer().expect(200)).body.inspection).toBeNull();
    await as('mecA').patch(`${url}/items/${item('battery')}`, { result: 'SOON' }).expect(200);
    await as('mecA').post(`${url}/finish`).expect(200);

    // 90 days after expiring, the link stops opening the quote and its photos.
    const { validUntil } = await f.prisma.quote.findUniqueOrThrow({ where: { publicToken: token } });
    const daysAgo = (n: number) => f.prisma.quote.update({ where: { publicToken: token }, data: { validUntil: new Date(Date.now() - n * 86_400_000) } });
    await daysAgo(89);
    expect((await customer().expect(200)).body).toMatchObject({ status: 'EXPIRED', canDecide: false });
    await daysAgo(91);
    await customer().expect(404);
    await customer(`/photos/${photo}`).expect(404);
    await f.prisma.quote.update({ where: { publicToken: token }, data: { validUntil } });

    await f.http().post(`/api/v1/public/quotes/${token}/accept`).send({ name: 'Ana Cliente' }).expect(200);
    expect((await as('mecA').get(url).expect(200)).body.locked).toBe(true);
    await as('jefeA').post(`${url}/reopen`).expect(409);
    const actions = await f.prisma.auditEvent.findMany({ where: { resourceId: wo, action: { startsWith: 'inspection.' } }, orderBy: { at: 'asc' }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(['inspection.finish', 'inspection.reopen', 'inspection.finish']);
  });
});
