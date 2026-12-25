import { createTenantFixture } from './fixtures.js';

const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(200)]);

describe('Photos and files (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let vehicleId: string;
  let workOrderId: string;
  let otherWorkOrderId: string;

  const get = (name: string, url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]);
  const post = (name: string, url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body);
  const upload = (name: string, owner: Record<string, string>, file: Buffer = png, filename = 'foto.png') =>
    f.http().post('/api/v1/attachments').set('Cookie', cookies[name]).field(owner).attach('file', file, filename);

  beforeAll(async () => {
    f = await createTenantFixture({ jefeA: [['A', 'WORKSHOP_MANAGER']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], contaA: [['A', 'ACCOUNTING']], adminB: [['B', 'ADMIN']] });
    for (const name of ['jefeA', 'recepA', 'mecA', 'contaA', 'adminB']) cookies[name] = await f.login(name);
    const customerId = (await post('recepA', '/customers', { name: 'Cliente fotos' }).expect(201)).body.id;
    vehicleId = (await post('recepA', '/vehicles', { customerId, plate: '1212FTO', make: 'Seat', model: 'Ibiza' }).expect(201)).body.id;
    workOrderId = (await post('recepA', '/work-orders', { vehicleId, complaint: 'Golpe' }).expect(201)).body.id;
    otherWorkOrderId = (await post('recepA', '/work-orders', { vehicleId, complaint: 'Otra' }).expect(201)).body.id;
    const employee = await f.prisma.employee.create({ data: { organizationId: f.orgs.A, code: 'M1', name: 'M1', hourlyCost: '20', membershipId: f.memberships.mecA } });
    await post('jefeA', `/work-orders/${workOrderId}/assignments`, { employeeId: employee.id }).expect(201);
  });
  afterAll(() => f.cleanup());

  it('the mechanic uploads to their work order, and only theirs; the vehicle gathers those of its work orders', async () => {
    const { body } = await upload('mecA', { workOrderId }, png, 'año "golpe".png').expect(201);
    expect(body).toMatchObject({ filename: 'año golpe.png', mimeType: 'image/png', size: png.length, canDelete: true });
    await upload('mecA', { workOrderId: otherWorkOrderId }).expect(404);
    await upload('mecA', { vehicleId }).expect(403);
    await upload('contaA', { workOrderId }).expect(403);
    await upload('recepA', { vehicleId }).expect(201);
    await upload('recepA', { workOrderId: otherWorkOrderId }).expect(201);
    expect((await get('recepA', `/attachments?vehicleId=${vehicleId}`).expect(200)).body).toHaveLength(3);
    expect((await get('mecA', `/attachments?workOrderId=${workOrderId}`).expect(200)).body).toHaveLength(1);

    const file = await get('mecA', `/attachments/${body.id}`).expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(file.body, png)).toBe(0);
  });

  it('rejects what is neither photo nor PDF, what is too large and both owners at once', async () => {
    await upload('recepA', { workOrderId }, Buffer.from('<script>alert(1)</script>'), 'foto.png').expect(422);
    await upload('recepA', { workOrderId }, Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)])).expect(413);
    await upload('recepA', { workOrderId, vehicleId }).expect(400);
    await upload('recepA', {}).expect(400);
  });

  it('another workshop does not see them; whoever uploaded it or a manager deletes it, and it is recorded', async () => {
    const mine = (await upload('recepA', { workOrderId }).expect(201)).body.id;
    const url = `/api/v1/attachments/${mine}`;
    await get('adminB', `/attachments/${mine}`).expect(404);
    await get('adminB', `/attachments?workOrderId=${workOrderId}`).expect(404);
    await upload('adminB', { workOrderId }).expect(404);
    await f.http().delete(url).set('Cookie', cookies.adminB).expect(404);
    await f.http().delete(url).set('Cookie', cookies.mecA).expect(403);
    await f.http().delete(url).set('Cookie', cookies.jefeA).expect(204);
    await get('recepA', `/attachments/${mine}`).expect(404);
    expect(await f.prisma.auditEvent.count({ where: { organizationId: f.orgs.A, action: 'attachment.delete', resourceId: mine } })).toBe(1);
  });
});
