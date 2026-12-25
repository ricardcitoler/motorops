import { createTenantFixture } from './fixtures.js';

describe('Global search (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};
  const search = async (who: string, q: string) =>
    (await f.http().get(`/api/v1/search?q=${encodeURIComponent(q)}`).set('Cookie', cookies[who]).expect(200)).body.hits as { kind: string; title: string; subtitle: string }[];
  const kinds = async (who: string, q: string) => (await search(who, q)).map((h) => h.kind);

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const who of ['adminA', 'mecA', 'adminB']) cookies[who] = await f.login(who);
    const organizationId = f.orgs.A;
    const { userId } = await f.prisma.membership.findUniqueOrThrow({ where: { id: f.memberships.adminA } });
    const customer = await f.prisma.customer.create({ data: { organizationId, name: 'Almacenes Buscados S.L.' } });
    const vehicle = await f.prisma.vehicle.create({ data: { organizationId, customerId: customer.id, plate: '4321BSC', make: 'Seat', model: 'Ibiza' } });
    const workOrder = await f.prisma.workOrder.create({ data: { organizationId, number: 7, customerId: customer.id, vehicleId: vehicle.id, complaint: 'Ruido' } });
    await f.prisma.quote.create({ data: { organizationId, workOrderId: workOrder.id, version: 1, total: '121', createdByUserId: userId } });
    const machine = await f.prisma.machine.create({ data: { organizationId, code: 'CE-900', category: 'FORKLIFT', make: 'Toyota', model: 'Traigo 48' } });
    await f.prisma.fleetContract.create({
      data: { organizationId, number: 31, machineId: machine.id, customerId: customer.id, type: 'RENTAL', startDate: new Date('2026-01-01'), amount: '55', billingPeriod: 'DAY', createdById: userId },
    });
    await f.prisma.catalogModel.create({ data: { organizationId, brand: 'Heli', model: 'CPD15SQ', type: 'COUNTERBALANCE_4W', capacityKg: 1500, sourceName: 'Ficha', checkedOn: new Date('2026-01-01') } });
    await f.prisma.courtesyVehicle.create({ data: { organizationId, plate: '9876CRT', make: 'Seat', model: 'Arona' } });
  });

  afterAll(() => f.cleanup());

  it('finds machines, contracts, quotes, catalogue and courtesy cars', async () => {
    expect(await search('adminA', 'traigo toyota')).toEqual([
      expect.objectContaining({ kind: 'machine', title: 'CE-900' }),
      expect.objectContaining({ kind: 'fleetContract', title: 'CF-00031', subtitle: expect.stringContaining('Almacenes Buscados') }),
    ]);
    expect(await kinds('adminA', 'CF-31')).toEqual(['fleetContract']);
    expect(await search('adminA', 'OT-7')).toEqual([
      expect.objectContaining({ kind: 'workOrder' }),
      expect.objectContaining({ kind: 'quote', title: 'OT-00007 · v1', subtitle: 'Almacenes Buscados S.L. · 121,00 € · Borrador' }),
    ]);
    expect(await search('adminA', 'heli cpd15')).toEqual([expect.objectContaining({ kind: 'catalogModel', title: 'Heli CPD15SQ' })]);
    // Make and model are different fields.
    expect(await kinds('adminA', 'seat ibiza')).toEqual(['vehicle']);
    expect(await kinds('adminA', '9876-crt')).toEqual(['courtesyVehicle']);
  });

  it('each role only finds what it can see, and no workshop what belongs to another', async () => {
    const seen = [...(await kinds('mecA', 'toyota')), ...(await kinds('mecA', 'almacenes'))];
    expect(seen).toContain('machine');
    expect(seen).not.toContain('fleetContract');
    expect(seen).not.toContain('quote');
    for (const q of ['toyota', 'almacenes', 'heli', 'seat']) expect(await search('adminB', q)).toEqual([]);
  });
});
