import { expect, test } from '@playwright/test';
import { login } from './login.js';

test('importing customers from an Excel CSV: columns, check, errors and repeating', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  // As Excel saves it on Windows: ";" and its old encoding, not UTF-8.
  const csv = Buffer.from(`Razón social;Tfno contacto;Correo\r\nCliente E2E ${stamp} Peñón;600111222;\r\nCliente E2E ${stamp} Dos;;mal\r\n`, 'latin1');
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/clientes');
  await page.getByRole('link', { name: 'Importar' }).click();
  await expect(page.getByRole('heading', { name: 'Importar clientes' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  await page.getByLabel('Archivo CSV').setInputFiles({ name: 'x.xlsx', mimeType: 'text/csv', buffer: Buffer.from('PK\u0003\u0004') });
  await expect(page.getByText('Es un archivo de Excel')).toBeVisible();
  await page.getByLabel('Archivo CSV').setInputFiles({ name: 'clientes.csv', mimeType: 'text/csv', buffer: csv });
  await expect(page.getByText(`Por ejemplo: Cliente E2E ${stamp} Peñón`)).toBeVisible();
  // An unrecognised header is chosen by hand.
  await page.getByLabel('Teléfono').selectOption({ label: 'Tfno contacto' });
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.getByText('Se añadirá 1 registro. Aún no se ha guardado nada.')).toBeVisible();
  await expect(page.getByRole('row', { name: '3 Email: no es válido (mal)' })).toBeVisible();
  await page.getByRole('button', { name: 'Importar 1 registro' }).click();
  await expect(page.getByText('Se ha añadido 1 registro.')).toBeVisible();
  await page.getByRole('link', { name: 'Ver el listado' }).click();
  await page.getByRole('searchbox').or(page.getByLabel('Buscar clientes')).first().fill(stamp);
  await expect(page.getByRole('row').filter({ hasText: `Cliente E2E ${stamp} Peñón` })).toContainText('600111222');

  await page.goto('/clientes/importar');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Archivo CSV').setInputFiles({ name: 'clientes.csv', mimeType: 'text/csv', buffer: csv });
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.getByText('No hay nada nuevo que importar.')).toBeVisible();
});
