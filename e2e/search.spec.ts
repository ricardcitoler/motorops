import { expect, test } from '@playwright/test';
import { login } from './login.js';

test('the global search finds customers, vehicles and work orders, and the mechanic only sees theirs', async ({ page }) => {
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/');
  await page.getByRole('button', { name: 'Buscar' }).click();
  const box = page.getByRole('textbox', { name: 'Buscar' });
  await box.fill('Lucía');
  await expect(page.getByText('Clientes', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Lucía Ejemplo Pérez').first()).toBeVisible();

  // A plate brings up the vehicle and its work orders.
  await box.fill('3333LMP');
  await expect(page.getByText('Vehículos', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // The mechanic does not see customers or invoices in the search.
  await login(page, 'mecanico@norte.motorops.test');
  await page.goto('/');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('textbox', { name: 'Buscar' }).fill('Lucía');
  await expect(page.getByText(/Nada que coincida|Órdenes de trabajo/)).toBeVisible();
  await expect(page.getByText('Clientes', { exact: true })).toHaveCount(0);
});
