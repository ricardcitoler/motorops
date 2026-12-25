import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { login } from './login.js';

test('the office downloads the quarter for the accountant in a single Excel file', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.getByRole('link', { name: 'Facturas', exact: true }).click();
  await page.getByRole('button', { name: 'Para la gestoría' }).click();
  const dialog = page.getByRole('dialog', { name: 'Archivo para la gestoría' });
  await dialog.getByLabel('Trimestre').selectOption({ index: 0 });
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Descargar Excel' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^Gestoría \d{4} T[1-4]\.xlsx$/);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 2).toString()).toBe('PK');
  // One sheet per block: summary, issued, received and payments.
  for (const n of [1, 2, 3, 4]) expect(file.includes(`xl/worksheets/sheet${n}.xml`)).toBe(true);
  expect((await page.request.get('/exportar/gestoria?trimestre=2026-02-01')).status()).toBe(400);
});
