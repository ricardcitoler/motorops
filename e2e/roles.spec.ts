import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { rowMenu } from './row-menu.js';

test('a custom role limits what its holder sees', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/trabajadores?pestana=roles');
  await page.getByRole('button', { name: 'Nuevo rol' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nombre').fill('E2E Comercial');
  // Ticking "create" also ticks "see", and unticking "see" unticks both.
  await form.getByLabel('Crear y editar clientes').check();
  await expect(form.getByLabel('Ver clientes')).toBeChecked();
  await form.getByLabel('Ver clientes').uncheck();
  await expect(form.getByLabel('Crear y editar clientes')).not.toBeChecked();
  await form.getByLabel('Crear y editar clientes').check();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row', { name: /E2E Comercial/ })).toContainText('Propio');

  const setRole = async (label: string) => {
    await page.goto('/trabajadores?pestana=accesos&q=nerea');
    await (await rowMenu(page.getByRole('row', { name: /nerea@norte/ }))).getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog').getByLabel('Rol').selectOption({ label });
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Acceso guardado.')).toBeVisible();
  };
  await setRole('E2E Comercial');
  const context = await browser.newContext();
  const other = await context.newPage();
  await login(other, 'nerea@norte.motorops.test');
  const nav = other.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Clientes' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Órdenes de trabajo' })).toHaveCount(0);
  await expect(other.getByText('E2E Comercial')).toBeVisible();
  await context.close();
  await setRole('Mecánico');

  await page.goto('/trabajadores?pestana=roles');
  await (await rowMenu(page.getByRole('row', { name: /E2E Comercial/ }))).getByRole('button', { name: 'Borrar rol' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar rol' }).click();
  await expect(page.getByRole('row', { name: /E2E Comercial/ })).toHaveCount(0);
});

test('the salesperson handles customers and contracts without seeing what things cost', async ({ page }) => {
  await login(page, 'comercial@norte.motorops.test');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(page.getByText('Comercial', { exact: true })).toBeVisible();
  for (const name of ['Clientes', 'Agenda', 'Facturas']) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  for (const name of ['Trabajadores', 'Tiempos', 'Compras', 'Analítica', 'Auditoría', 'Ajustes']) await expect(nav.getByRole('link', { name, exact: true })).toHaveCount(0);

  await page.goto('/inventario?q=SON-LAM-01');
  await expect(page.getByRole('row').filter({ hasText: 'SON-LAM-01' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /coste/i })).toHaveCount(0);
  await page.goto('/flota');
  await page.getByRole('main').getByRole('row').nth(1).getByRole('link').first().click();
  await page.waitForURL(/\/flota\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('main').getByText(/coste/i)).toHaveCount(0);
});
