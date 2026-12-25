import { randomUUID } from 'node:crypto';
import {
  Body, Controller, ForbiddenException, Injectable, Module, Param, ParseEnumPipe, Post, UnprocessableEntityException, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Can, Policy } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma } from '@motorops/db';
import {
  can, createCustomerSchema, createProductSchema, createSupplierSchema, createVehicleSchema, IMPORT_KINDS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importFields, importOptionsSchema,
  IMPORTS, parseCsv, quantitySchema,
  type ImportFieldName, type ImportIssueCode, type ImportIssueDto, type ImportKind, type ImportOptions, type ImportResultDto,
} from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { parseDay, parseNumber } from './parse.js';

type Tx = Prisma.TransactionClient;
type Cells = Partial<Record<ImportFieldName, string>>;

/** A row that cannot be imported: which field and why. */
class RowIssue extends Error {
  constructor(
    readonly field: string,
    readonly code: ImportIssueCode,
  ) {
    super(code);
  }
}

/** What to do with the rows of a type: `add` leaves the record ready, says it was already there (false) or throws RowIssue; `save` creates everything. */
interface Importer {
  add: (cells: Cells) => boolean;
  save: () => Promise<unknown>;
}

const ISSUES_SHOWN = 100;

@Policy()
export class ImportPolicy {
  /** The service checks each type's permission. */
  run(user: AuthUser | null) {
    return IMPORT_KINDS.some((kind) => can(user, IMPORTS[kind].permission));
  }
}

/**
 * Import a list from a CSV (docs/adr/0064). Checking and saving are the same pass: without `confirm` nothing is written.
 * What is already in the workshop is not touched, so the file can be fixed and run again.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly inventory: InventoryService,
  ) {}

  async run(kind: ImportKind, { mapping, confirm = false }: ImportOptions, text: string): Promise<ImportResultDto> {
    const user = this.auth.requireUser();
    const { organizationId } = user;
    if (!can(user, IMPORTS[kind].permission)) throw new ForbiddenException('Your role cannot import this list');
    const rows = parseCsv(text).slice(1);
    if (rows.length > IMPORT_MAX_ROWS) throw new UnprocessableEntityException(`The file has more than ${IMPORT_MAX_ROWS} rows: split it into several`);
    const fields = importFields(kind).filter((f) => mapping[f.name] !== undefined);

    return this.prisma.client.$transaction(
      async (tx) => {
        // One at a time per workshop: the second sees what the first created.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`import:${organizationId}`}))`;
        const importer = await this.importer(kind, tx, organizationId);
        const result: ImportResultDto = { created: 0, existing: 0, failed: 0, issues: [], done: confirm };
        rows.forEach((row, i) => {
          if (row.every((c) => !c)) return;
          const cells: Cells = Object.fromEntries(fields.map((f) => [f.name, row[mapping[f.name]] ?? '']).filter(([, v]) => v));
          try {
            const missing = importFields(kind).find((f) => f.required && !cells[f.name as ImportFieldName]);
            if (missing) throw new RowIssue(missing.name, 'REQUIRED');
            if (importer.add(cells)) result.created++;
            else result.existing++;
          } catch (error) {
            if (!(error instanceof RowIssue)) throw error;
            result.failed++;
            const issue: ImportIssueDto = { row: i + 2, field: error.field, code: error.code, value: (cells[error.field as ImportFieldName] ?? '').slice(0, 80) };
            if (result.issues.length < ISSUES_SHOWN) result.issues.push(issue);
          }
        });
        if (confirm && result.created) {
          await importer.save();
          const { created, existing, failed } = result;
          await tx.auditEvent.create({
            data: { organizationId, actorUserId: user.id, action: 'import.create', resourceType: `Import_${kind}`, resourceId: organizationId, after: { created, existing, failed } },
          });
        }
        return result;
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  private importer(kind: ImportKind, tx: Tx, organizationId: string): Promise<Importer> {
    switch (kind) {
      case 'customers':
        return this.customers(tx, organizationId);
      case 'suppliers':
        return this.suppliers(tx, organizationId);
      case 'vehicles':
        return this.vehicles(tx, organizationId, 'VEHICLE');
      case 'machines':
        return this.vehicles(tx, organizationId, 'MACHINE');
      case 'products':
        return this.products(tx, organizationId);
    }
  }

  private async customers(tx: Tx, organizationId: string): Promise<Importer> {
    const known = await tx.customer.findMany({ where: { organizationId }, select: { name: true, taxId: true } });
    const taxIds = new Set(known.flatMap((c) => (c.taxId ? [key(c.taxId)] : [])));
    // By name: whether it has a tax ID (true) or not. Two companies with the same name and different tax IDs are two customers.
    const names = new Map<string, boolean>();
    const remember = (name: string, taxId: string | null | undefined) => {
      names.set(key(name), (names.get(key(name)) ?? true) && !!taxId);
      if (taxId) taxIds.add(key(taxId));
    };
    for (const c of known) remember(c.name, c.taxId);
    const data: Prisma.CustomerCreateManyInput[] = [];
    return {
      add: ({ postalCode, city, billingAddress, ...cells }) => {
        const place = [postalCode, city].filter(Boolean).join(' ');
        const address = [billingAddress, place].filter(Boolean).join(', ');
        const c = check(createCustomerSchema, { ...cells, billingAddress: address });
        if (c.taxId && taxIds.has(key(c.taxId))) return false;
        const same = names.get(key(c.name));
        if (same !== undefined && (!c.taxId || !same)) return false;
        remember(c.name, c.taxId);
        data.push({ ...c, organizationId });
        return true;
      },
      save: () => tx.customer.createMany({ data }),
    };
  }

  private async suppliers(tx: Tx, organizationId: string): Promise<Importer> {
    const known = await tx.supplier.findMany({ where: { organizationId }, select: { name: true, taxId: true } });
    const taken = new Set(known.flatMap((s) => [`n:${key(s.name)}`, ...(s.taxId ? [`t:${key(s.taxId)}`] : [])]));
    const data: Prisma.SupplierCreateManyInput[] = [];
    return {
      add: (cells) => {
        const s = check(createSupplierSchema, cells);
        const keys = [`n:${key(s.name)}`, ...(s.taxId ? [`t:${key(s.taxId)}`] : [])];
        if (keys.some((k) => taken.has(k))) return false;
        keys.forEach((k) => taken.add(k));
        data.push({ ...s, organizationId });
        return true;
      },
      save: () => tx.supplier.createMany({ data }),
    };
  }

  private async vehicles(tx: Tx, organizationId: string, kind: 'VEHICLE' | 'MACHINE'): Promise<Importer> {
    const [known, customers] = await Promise.all([
      tx.vehicle.findMany({ where: { organizationId }, select: { kind: true, plate: true, vin: true, make: true } }),
      tx.customer.findMany({ where: { organizationId }, select: { id: true, name: true, taxId: true } }),
    ]);
    // A machine's serial number is repeated across makes; a vehicle's VIN is not.
    const keysOf = (v: { kind: string; plate?: string | null; vin?: string | null; make: string }) => [
      ...(v.plate ? [`p:${v.plate}`] : []),
      ...(v.vin ? [v.kind === 'MACHINE' ? `s:${key(v.make)}:${v.vin}` : `v:${v.vin}`] : []),
    ];
    const taken = new Set(known.flatMap(keysOf));
    const owners = new Map<string, string[]>();
    for (const c of customers) for (const k of new Set([c.taxId, c.name].filter((v) => !!v).map((v) => key(v!)))) owners.set(k, [...(owners.get(k) ?? []), c.id]);
    const data: Prisma.VehicleCreateManyInput[] = [];
    return {
      add: ({ customer, year, odometer, itvDueDate, nextServiceDate, ...cells }) => {
        const v = check(createVehicleSchema, {
          ...cells,
          kind,
          year: numberOf('year', year),
          odometer: numberOf('odometer', odometer),
          itvDueDate: dayOf('itvDueDate', itvDueDate),
          nextServiceDate: dayOf('nextServiceDate', nextServiceDate),
        });
        const keys = keysOf({ ...v, kind });
        if (keys.some((k) => taken.has(k))) return false;
        const found = customer ? (owners.get(key(customer)) ?? []) : null;
        if (found?.length === 0) throw new RowIssue('customer', 'NOT_FOUND');
        if (found && found.length > 1) throw new RowIssue('customer', 'AMBIGUOUS');
        keys.forEach((k) => taken.add(k));
        data.push({ ...v, customerId: found?.[0] ?? null, organizationId, itvDueDate: v.itvDueDate && new Date(v.itvDueDate), nextServiceDate: v.nextServiceDate && new Date(v.nextServiceDate) });
        return true;
      },
      save: () => tx.vehicle.createMany({ data }),
    };
  }

  private async products(tx: Tx, organizationId: string): Promise<Importer> {
    const [known, suppliers] = await Promise.all([
      tx.product.findMany({ where: { organizationId }, select: { sku: true, barcode: true } }),
      tx.supplier.findMany({ where: { organizationId }, select: { id: true, name: true, taxId: true } }),
    ]);
    const skus = new Set(known.map((p) => p.sku));
    const barcodes = new Set(known.flatMap((p) => (p.barcode ? [p.barcode] : [])));
    const supplierIds = new Map(suppliers.flatMap((s) => [s.taxId, s.name].filter((v) => !!v).map((v) => [key(v!), s.id] as const)));
    const data: Prisma.ProductCreateManyInput[] = [];
    const stock: { productId: string; quantity: string; unitCost: string }[] = [];
    return {
      add: ({ supplier, stock: onHand, costPrice, sellPrice, minStock, ...cells }) => {
        const p = check(createProductSchema, {
          ...cells,
          costPrice: money('costPrice', costPrice),
          sellPrice: money('sellPrice', sellPrice),
          minStock: numberOf('minStock', minStock),
        });
        if (skus.has(p.sku)) return false;
        if (p.barcode && barcodes.has(p.barcode)) throw new RowIssue('barcode', 'TAKEN');
        const supplierId = supplier ? supplierIds.get(key(supplier)) : null;
        if (supplierId === undefined) throw new RowIssue('supplier', 'NOT_FOUND');
        const quantity = numberOf('stock', onHand);
        // A zero is not an entry; a negative cannot be held.
        const some = quantity !== undefined && Number(quantity) !== 0;
        if (some && !quantitySchema.safeParse(quantity).success) throw new RowIssue('stock', 'INVALID');
        skus.add(p.sku);
        if (p.barcode) barcodes.add(p.barcode);
        const id = randomUUID();
        data.push({ ...p, id, supplierId, organizationId });
        // The average cost allows four decimals: it is not rounded to cents there.
        stock.push({ productId: id, quantity: some ? quantity : '0', unitCost: new Prisma.Decimal(numberOf('costPrice', costPrice) ?? 0).toFixed(4) });
        return true;
      },
      save: async () => {
        await tx.product.createMany({ data });
        await this.inventory.openingStock(tx, stock);
      },
    };
  }
}

/** To compare texts written by people: without capitals or extra spaces. */
const key = (text: string) => text.trim().replace(/\s+/g, ' ').toUpperCase();

/** Validates with the same schema as creating it by hand. */
function check<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } } }, value: object): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new RowIssue(String(parsed.error.issues[0].path[0]), 'INVALID');
}

function numberOf(field: ImportFieldName, text: string | undefined) {
  if (!text) return undefined;
  const value = parseNumber(text);
  if (value === null) throw new RowIssue(field, 'INVALID');
  return value;
}

/** Old programs export prices with more decimals: they are rounded to cents. */
function money(field: ImportFieldName, text: string | undefined) {
  const value = numberOf(field, text);
  return value === undefined ? undefined : new Prisma.Decimal(value).toFixed(2);
}

function dayOf(field: ImportFieldName, text: string | undefined) {
  if (!text) return undefined;
  const value = parseDay(text);
  if (value === null) throw new RowIssue(field, 'INVALID');
  return value;
}

@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  /** Checks the file or, with `confirm`, creates what is missing. */
  @Post(':kind')
  @Can(ImportPolicy, 'run')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 3, fieldSize: 2000 } }))
  run(
    @Param('kind', new ParseEnumPipe(Object.fromEntries(IMPORT_KINDS.map((k) => [k, k])) as Record<ImportKind, ImportKind>)) kind: ImportKind,
    @Body({ schema: importOptionsSchema }) options: ImportOptions,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    if (!file?.buffer.length) throw new UnprocessableEntityException('The file is missing');
    return this.imports.run(kind, options, file.buffer.toString('utf8'));
  }
}

@Module({ imports: [InventoryModule], controllers: [ImportsController], providers: [ImportsService, ImportPolicy] })
export class ImportsModule {}
