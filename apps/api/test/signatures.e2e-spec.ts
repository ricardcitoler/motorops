import QRCode from 'qrcode';
import { createTenantFixture } from './fixtures.js';

describe("Customer's signature on reception and delivery (e2e)", () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  let workOrder: string;
  let vehicle: string;
  let png: string;

  beforeAll(async () => {
    f = await createTenantFixture({ recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
    const customer = (await as('recepA').post('/customers', { name: 'Cliente Firma' }).expect(201)).body.id;
    vehicle = (await as('recepA').post('/vehicles', { customerId: customer, plate: '4321FIR', make: 'Seat', model: 'Ibiza', odometer: 1000 }).expect(201)).body.id;
    workOrder = (await as('recepA').post('/work-orders', { vehicleId: vehicle, complaint: 'Ruido al frenar' }).expect(201)).body.id;
    // Any real PNG will do as a stroke.
    png = `data:image/png;base64,${(await QRCode.toBuffer('firma')).toString('base64')}`;
  });

  afterAll(() => f.cleanup());

  const as = (name: string) => ({
    get: (url: string) => f.http().get(`/api/v1${url}`).set('Cookie', cookies[name]),
    post: (url: string, body: object) => f.http().post(`/api/v1${url}`).set('Cookie', cookies[name]).send(body),
  });
  const sign = (who: string, body: object) =>
    as(who).post(`/work-orders/${workOrder}/signatures`, { kind: 'RECEPTION', signerName: 'Ana Pérez', image: png, ...body });

  it('reception: stores the signature with km and damage, updates the km and generates the receipt', async () => {
    await sign('mecA', {}).expect(403);
    await sign('recepA', { image: 'data:image/png;base64,AAAA' }).expect(422);
    await sign('recepA', { image: `data:image/png;base64,${Buffer.from('<svg>'.repeat(40)).toString('base64')}` }).expect(422);
    const wo = (await sign('recepA', { odometer: 1520, damages: 'Arañazo en la puerta trasera derecha', signerTaxId: '00000000T' }).expect(201)).body;
    expect(wo.odometerIn).toBe(1520);
    expect(wo.signatures).toEqual([expect.objectContaining({ kind: 'RECEPTION', signerName: 'Ana Pérez', odometer: 1520 })]);
    expect((await as('recepA').get(`/vehicles/${vehicle}`).expect(200)).body.odometer).toBe(1520);
    await sign('recepA', {}).expect(409);
    const pdf = await as('recepA').get(`/work-orders/${workOrder}/signatures/RECEPTION/pdf`).buffer(true).expect(200).expect('content-type', 'application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    await as('recepA').get(`/work-orders/${workOrder}/signatures/DELIVERY/pdf`).expect(404);
    await as('recepA').get(`/work-orders/${workOrder}/signatures/OTRA/pdf`).expect(400);
    await as('adminB').get(`/work-orders/${workOrder}/signatures/RECEPTION/pdf`).expect(404);
    await as('adminB').post(`/work-orders/${workOrder}/signatures`, { kind: 'DELIVERY', signerName: 'X', image: png }).expect(404);
  });

  it('delivery: only with the work order completed; the signature is neither modified nor deleted', async () => {
    await sign('recepA', { kind: 'DELIVERY' }).expect(409);
    await f.prisma.workOrder.update({ where: { id: workOrder }, data: { status: 'COMPLETED' } });
    await sign('recepA', { kind: 'RECEPTION' }).expect(409);
    const wo = (await sign('recepA', { kind: 'DELIVERY', odometer: 1530 }).expect(201)).body;
    expect(wo.signatures.map((s: { kind: string }) => s.kind)).toEqual(['RECEPTION', 'DELIVERY']);
    const stored = await f.prisma.workOrderSignature.findFirstOrThrow({ where: { workOrderId: workOrder, kind: 'RECEPTION' } });
    expect(stored.terms).toContain('Dejo el vehículo');
    await expect(f.prisma.workOrderSignature.update({ where: { id: stored.id }, data: { signerName: 'Otro' } })).rejects.toThrow();
    await expect(f.prisma.workOrderSignature.delete({ where: { id: stored.id } })).rejects.toThrow();
  });
});
