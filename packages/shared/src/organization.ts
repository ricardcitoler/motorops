import * as z from 'zod';
import { moneySchema } from './employees.js';
import { optionalText } from './fields.js';

// Workshop settings

/** Workshop logo: JPEG prepared by the web app (600 px at most on its longest side). */
export const LOGO_MAX_BYTES = 1024 * 1024;

/** Zones offered by the settings screen; the API accepts any the server knows. */
export const TIMEZONES = ['Europe/Madrid', 'Atlantic/Canary', 'Europe/Lisbon', 'Europe/Paris', 'Europe/Andorra'] as const;

const isTimeZone = (tz: string) => {
  try {
    return !!new Intl.DateTimeFormat('es-ES', { timeZone: tz });
  } catch {
    return false;
  }
};

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    legalName: optionalText(200),
    taxId: z
      .string()
      .trim()
      .toUpperCase()
      .max(20)
      .regex(/^[A-Z0-9-]*$/, 'Invalid tax ID')
      .transform((v) => v.replaceAll('-', '') || null)
      .nullish(),
    address: optionalText(300),
    email: z.email().max(180).nullish(),
    timezone: z.string().max(60).refine(isTimeZone, 'Invalid time zone'),
    laborRate: moneySchema,
    defaultTaxRate: z
      .union([z.string(), z.number()])
      .transform(String)
      .pipe(z.string().trim().regex(/^(100|\d{1,2}(\.\d{1,2})?)$/, 'Invalid percentage')),
    paymentTermsDays: z.coerce.number().int().min(0).max(365),
    quoteValidityDays: z.coerce.number().int().min(1).max(365),
  })
  .partial();
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

export interface OrganizationDto {
  name: string;
  legalName: string | null;
  taxId: string | null;
  address: string | null;
  email: string | null;
  timezone: string;
  laborRate: string;
  defaultTaxRate: string;
  paymentTermsDays: number;
  quoteValidityDays: number;
}

/** Hours without a good backup after which a warning is given. */
export const BACKUP_LATE_HOURS = 48;

/** Server backups. `installed`: the backup service has worked here at some point. */
export interface BackupStatusDto {
  installed: boolean;
  lastOkAt: string | null;
  lastSize: number | null;
  lastErrorAt: string | null;
  /** Installed and without a recent good backup. */
  late: boolean;
  /** Server folder chosen to keep them. Null: none, and they stay on the same disk as the data. */
  folder: string | null;
  /** Folder of the program on the server's computer, if it is Windows. */
  program: string | null;
  /** That computer opens its folder dialog from the web button. */
  button: boolean;
}
