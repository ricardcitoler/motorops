import { guessMapping, parseCsv, type ImportKind } from '@motorops/shared';
import { createTenantFixture } from './fixtures.js';

describe('Importing from CSV (e2e)', () => {
  let f: Awaited<ReturnType<typeof createTenantFixture>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    f = await createTenantFixture({ adminA: [['A', 'ADMIN']], recepA: [['A', 'RECEPTION']], mecA: [['A', 'MECHANIC']], adminB: [['B', 'ADMIN']] });
    for (const name of ['adminA', 'recepA', 'mecA', 'adminB']) cookies[name] = await f.login(name);
  });
  afterAll(() => f.cleanup());

  const upload = (who: string, kind: string, csv: string, confirm = false, mapping: object = guessMapping(kind as ImportKind, parseCsv(csv)[0] ?? [])) =>
    f.http().post(`/api/v1/imports/${kind}`).set('Cookie', cookies[who]).field('mapping', JSON.stringify(mapping)).field('confirm', String(confirm)).attach('file', Buffer.from(csv), 'lista.csv');
  const get = async (who: string, url: string) => (await f.http().get(`/api/v1${url}`).set('Cookie', cookies[who]).expect(200)).body;

  it('customers: checks without saving, imports, and repeating neither duplicates nor touches what is there', async () => {
    const csv = 'Razón social;NIF;Correo;Dirección;CP;Población\nTalleres Uno;b11;uno@x.es;C/ Mayor 1;08001;Barcelona\n;B12\nMalo;B13;no-es-email\n\nTalleres Uno;B14\nTalleres Uno;B11\nSin NIF\nsin  nif\n';
    const checked = (await upload('recepA', 'customers', csv).expect(201)).body;
    expect(checked).toEqual({
      created: 3, existing: 2, failed: 2, done: false,
      issues: [{ row: 3, field: 'name', code: 'REQUIRED', value: '' }, { row: 4, field: 'email', code: 'INVALID', value: 'no-es-email' }],
    });
    expect((await get('recepA', '/customers')).total).toBe(0);

    expect((await upload('recepA', 'customers', csv, true).expect(201)).body).toMatchObject({ created: 3, done: true });
    const { items, total } = await get('recepA', '/customers?q=uno@x.es');
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ name: 'Talleres Uno', taxId: 'b11', billingAddress: 'C/ Mayor 1, 08001 Barcelona' });
    expect((await upload('recepA', 'customers', csv, true).expect(201)).body).toMatchObject({ created: 0, existing: 5 });
    expect((await get('recepA', '/customers')).total).toBe(3);
    expect(await f.prisma.auditEvent.count({ where: { organizationId: f.orgs.A, action: 'import.create' } })).toBe(1);
    // The other workshop sees nothing and does not clash with those tax IDs.
    expect((await upload('adminB', 'customers', csv).expect(201)).body.created).toBe(3);
  });

  it('vehicles and machines: links the customer by tax ID or name and warns if not found or if there are several', async () => {
    const cars = 'Matrícula;Marca;Modelo;Cliente;Km;ITV\n1234 bcd;Seat;Ibiza;B11;123.456 km;31/12/2026\n1235BCD;Seat;León;Nadie;;\n1236BCD;Seat;León;Talleres Uno;;\n1237BCD;Seat;León;;;31/02/2026\n;Seat;León;;;\n1238BCD;Fiat;Panda;;;\n';
    const result = (await upload('recepA', 'vehicles', cars, true).expect(201)).body;
    expect(result).toMatchObject({ created: 2, failed: 4 });
    expect(result.issues.map((i: { row: number; field: string; code: string }) => [i.row, i.field, i.code])).toEqual([
      [3, 'customer', 'NOT_FOUND'], [4, 'customer', 'AMBIGUOUS'], [5, 'itvDueDate', 'INVALID'], [6, 'plate', 'INVALID'],
    ]);
    const [car] = (await get('recepA', '/vehicles?q=1234BCD')).items;
    expect(car).toMatchObject({ plate: '1234BCD', customerName: 'Talleres Uno', odometer: 123456, itvDueDate: '2026-12-31', kind: 'VEHICLE' });

    const machines = 'Nº de serie;Marca;Modelo;Horas;Cliente\nab-1;Heli;CPD15;1.200;Sin NIF\nab-1;Mora;MA15;;\nAB-1;heli;CPD15;;\n';
    expect((await upload('recepA', 'machines', machines, true).expect(201)).body).toMatchObject({ created: 2, existing: 1, failed: 0 });
    expect((await get('recepA', '/vehicles?kind=MACHINE&q=CPD15')).items[0]).toMatchObject({ plate: null, vin: 'AB-1', odometer: 1200, customerName: 'Sin NIF' });
  });

  it('suppliers and parts: prices, stock with its movement and usual supplier', async () => {
    expect((await upload('adminA', 'suppliers', 'Proveedor;NIF\nRecambios Sur;B77\nrecambios sur;\n', true).expect(201)).body).toMatchObject({ created: 1, existing: 1 });
    const csv = 'Referencia;Descripción;PVP;Coste;Stock;Proveedor;EAN\nFIL 1;Filtro;1.234,50 €;0,0345;12,5;Recambios Sur;841\nFIL2;Filtro 2;10;;-3;;\nFIL3;Filtro 3;10;;0;;841\nFIL4;Filtro 4;abc;;;;\nFIL5;Filtro 5;7;;0;;\nFIL6;Filtro 6;7;;;Nadie;\n';
    const result = (await upload('adminA', 'products', csv, true).expect(201)).body;
    expect(result.issues.map((i: { row: number; field: string; code: string }) => [i.row, i.field, i.code])).toEqual([
      [3, 'stock', 'INVALID'], [4, 'barcode', 'TAKEN'], [5, 'sellPrice', 'INVALID'], [7, 'supplier', 'NOT_FOUND'],
    ]);
    const { items } = await get('adminA', '/products?sort=sku&dir=asc');
    expect(items).toEqual([
      expect.objectContaining({ sku: 'FIL1', sellPrice: '1234.50', costPrice: '0.03', onHand: '12.5', supplierName: 'Recambios Sur' }),
      expect.objectContaining({ sku: 'FIL5', onHand: '0', costPrice: null }),
    ]);
    const movements = await f.prisma.stockMovement.findMany({ where: { organizationId: f.orgs.A } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ productId: items[0].id, type: 'ENTRY' });
    expect(movements[0].unitCost?.toString()).toBe('0.0345');
    // Repeating with different stock does not change the existing one.
    expect((await upload('adminA', 'products', 'Referencia;Descripción;PVP;Stock\nFIL1;Otro;1;99\n', true).expect(201)).body).toMatchObject({ created: 0, existing: 1 });
    expect((await get('adminA', `/products/${items[0].id}`))).toMatchObject({ name: 'Filtro', onHand: '12.5' });
  });

  it('permissions, file and columns', async () => {
    const csv = 'Nombre\nX\n';
    await upload('mecA', 'customers', csv).expect(403);
    await upload('recepA', 'suppliers', csv).expect(403);
    await upload('adminA', 'invoices', csv, false, {}).expect(400);
    await upload('adminA', 'customers', '').expect(422);
    await upload('adminA', 'customers', csv, false, { name: -1 }).expect(400);
    // Without choosing the required column, every row says so.
    expect((await upload('adminA', 'customers', csv, false, {}).expect(201)).body.issues[0]).toMatchObject({ field: 'name', code: 'REQUIRED' });
  });

  it('5,000 parts at once', async () => {
    const csv = `Ref;Nombre;PVP;Stock\n${Array.from({ length: 5000 }, (_, i) => `BULK${i};Pieza ${i};1,5;2`).join('\n')}`;
    expect((await upload('adminB', 'products', csv, true).expect(201)).body).toMatchObject({ created: 5000, failed: 0 });
    expect((await get('adminB', '/products?q=BULK4999')).items[0].onHand).toBe('2');
    await upload('adminB', 'products', `${csv}\nUNO;Más;1;1`).expect(422);
  }, 60_000);
});
