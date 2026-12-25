import * as z from 'zod';
import { type Permission } from './permissions.js';

// Importing lists from a CSV: what can be imported, its columns and the result.

export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

interface ImportField {
  name: string;
  required?: boolean;
  /** Other names the column usually comes with, without accents or signs and in lowercase (`headerKey`). */
  aliases: string[];
}

const vehicle: ImportField[] = [
  { name: 'make', required: true, aliases: ['marca', 'fabricante', 'make', 'brand'] },
  { name: 'model', required: true, aliases: ['modelo', 'model', 'version'] },
  { name: 'customer', aliases: ['cliente', 'client', 'titular', 'propietario', 'nombrecliente', 'nifcliente', 'cifcliente', 'customer'] },
  { name: 'year', aliases: ['ano', 'any', 'anofabricacion', 'year'] },
];

export const IMPORTS = {
  customers: {
    permission: 'customers.manage',
    fields: [
      { name: 'name', required: true, aliases: ['nombre', 'nom', 'cliente', 'client', 'razonsocial', 'raosocial', 'nombreorazonsocial', 'nombrefiscal', 'name'] },
      { name: 'taxId', aliases: ['nif', 'cif', 'dni', 'nifcif', 'cifnif', 'dninif', 'nie', 'taxid'] },
      { name: 'email', aliases: ['email', 'correo', 'correoelectronico', 'correu', 'mail'] },
      { name: 'phone', aliases: ['telefono', 'telefon', 'movil', 'mobil', 'tel', 'tlf', 'telefono1', 'phone'] },
      { name: 'billingAddress', aliases: ['direccion', 'direcciondefacturacion', 'adreca', 'adrecadefacturacio', 'domicilio', 'address'] },
      { name: 'postalCode', aliases: ['cp', 'codigopostal', 'codipostal', 'cpostal', 'zip'] },
      { name: 'city', aliases: ['poblacion', 'poblacio', 'ciudad', 'ciutat', 'localidad', 'localitat', 'municipio', 'city'] },
    ],
  },
  suppliers: {
    permission: 'purchases.manage',
    fields: [
      { name: 'name', required: true, aliases: ['nombre', 'nom', 'proveedor', 'proveidor', 'razonsocial', 'nombrefiscal', 'name'] },
      { name: 'taxId', aliases: ['nif', 'cif', 'nifcif', 'cifnif', 'taxid'] },
      { name: 'contactName', aliases: ['contacto', 'contacte', 'personadecontacto', 'contact'] },
      { name: 'email', aliases: ['email', 'correo', 'correoelectronico', 'correu', 'mail'] },
      { name: 'phone', aliases: ['telefono', 'telefon', 'movil', 'tel', 'tlf', 'phone'] },
      { name: 'notes', aliases: ['notas', 'notes', 'observaciones', 'observacions'] },
    ],
  },
  vehicles: {
    permission: 'vehicles.manage',
    fields: [
      { name: 'plate', aliases: ['matricula', 'placa', 'plate'] },
      { name: 'vin', aliases: ['bastidor', 'vin', 'vinbastidor', 'numerodebastidor', 'nbastidor', 'bastidoronumerodeserie', 'bastidoonumerodeserie', 'chasis'] },
      ...vehicle,
      { name: 'odometer', aliases: ['kilometros', 'quilometres', 'km', 'kms', 'kilometraje', 'odometer'] },
      { name: 'itvDueDate', aliases: ['itv', 'caducidaditv', 'caducidaddelaitv', 'caducitatdelaitv', 'caducitatitv', 'fechaitv', 'vencimientoitv', 'proximaitv'] },
      { name: 'nextServiceDate', aliases: ['proximarevision', 'properarevisio', 'revision', 'fecharevision'] },
    ],
  },
  machines: {
    permission: 'vehicles.manage',
    fields: [
      { name: 'vin', aliases: ['serie', 'numerodeserie', 'nserie', 'nodeserie', 'numserie', 'bastidor', 'serial', 'serialnumber'] },
      { name: 'plate', aliases: ['matricula', 'placa', 'plate'] },
      ...vehicle,
      { name: 'odometer', aliases: ['horas', 'hores', 'horasdeuso', 'horesdus', 'horometro', 'horometre', 'hours'] },
      { name: 'nextServiceDate', aliases: ['proximarevision', 'properarevisio', 'revision', 'fecharevision'] },
    ],
  },
  products: {
    permission: 'inventory.manage',
    fields: [
      { name: 'sku', required: true, aliases: ['sku', 'codigo', 'codi', 'referencia', 'ref', 'codigoarticulo', 'articulo'] },
      { name: 'name', required: true, aliases: ['descripcion', 'descripcio', 'nombre', 'nom', 'producto', 'producte', 'recambio', 'denominacion', 'name'] },
      { name: 'sellPrice', required: true, aliases: ['pvp', 'precioventa', 'preciodeventa', 'preudevenda', 'precio', 'preu', 'venta', 'tarifa', 'sellprice'] },
      { name: 'costPrice', aliases: ['coste', 'cost', 'preciocompra', 'preciodecompra', 'preudecompra', 'preciocoste', 'compra', 'costprice'] },
      { name: 'stock', aliases: ['stock', 'existencias', 'existencies', 'cantidad', 'quantitat', 'unidades', 'enstock', 'fisico', 'disponible'] },
      { name: 'minStock', aliases: ['stockminimo', 'stockminim', 'estocminim', 'minimo', 'minim', 'minstock'] },
      { name: 'unit', aliases: ['unidad', 'unitat', 'unidaddemedida', 'um', 'unit'] },
      { name: 'manufacturerRef', aliases: ['referenciafabricante', 'referenciadelfabricante', 'referenciadelfabricant', 'reffabricante', 'refproveedor', 'oem'] },
      { name: 'brand', aliases: ['marca', 'fabricante', 'brand'] },
      { name: 'model', aliases: ['modelo', 'model'] },
      { name: 'category', aliases: ['categoria', 'familia', 'category'] },
      { name: 'barcode', aliases: ['codigodebarras', 'codidebarres', 'codigobarras', 'ean', 'ean13', 'barcode'] },
      { name: 'supplier', aliases: ['proveedor', 'proveidor', 'proveedorhabitual', 'supplier'] },
    ],
  },
} as const satisfies Record<string, { permission: Permission; fields: ImportField[] }>;

export type ImportKind = keyof typeof IMPORTS;
export const IMPORT_KINDS = Object.keys(IMPORTS) as [ImportKind, ...ImportKind[]];
export type ImportFieldName<K extends ImportKind = ImportKind> = { [P in K]: (typeof IMPORTS)[P]['fields'][number]['name'] }[K];
export const importFields = (kind: ImportKind): readonly ImportField[] => IMPORTS[kind].fields;

/** "Nº de Serie " → "nodeserie": that is how the file's headers are compared with the known names. */
export const headerKey = (header: string) =>
  header
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Which column of the file goes to each field (`field → position`). */
export type ImportMapping = Record<string, number>;

/** Proposes each field's column by its header; no column is used twice. */
export function guessMapping(kind: ImportKind, headers: string[]): ImportMapping {
  const keys = headers.map(headerKey);
  const mapping: ImportMapping = {};
  for (const { name, aliases } of importFields(kind)) {
    const index = [headerKey(name), ...aliases].map((a) => keys.indexOf(a)).find((i) => i >= 0 && !Object.values(mapping).includes(i));
    if (index !== undefined) mapping[name] = index;
  }
  return mapping;
}

/** Goes with the file in the form. Without `confirm` it is only checked. */
export const importOptionsSchema = z.object({
  mapping: z
    .string()
    .max(2000)
    .transform((text, ctx): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Not JSON' });
        return z.NEVER;
      }
    })
    .pipe(z.record(z.string(), z.number().int().min(0).max(500))),
  confirm: z.stringbool().optional(),
});
export type ImportOptions = z.infer<typeof importOptionsSchema>;

export const IMPORT_ISSUES = ['REQUIRED', 'INVALID', 'NOT_FOUND', 'AMBIGUOUS', 'TAKEN'] as const;
export type ImportIssueCode = (typeof IMPORT_ISSUES)[number];

export interface ImportIssueDto {
  /** Row of the file as seen in Excel (the header is 1). */
  row: number;
  field: string;
  code: ImportIssueCode;
  value: string;
}

export interface ImportResultDto {
  /** New records: those to be created or, with `done`, those created. */
  created: number;
  /** They were already in the workshop or repeated in the file: they are left alone. */
  existing: number;
  failed: number;
  /** The first rows with problems. */
  issues: ImportIssueDto[];
  done: boolean;
}
