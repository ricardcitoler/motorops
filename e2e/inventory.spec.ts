import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

test('the manager registers a part, receives it, fits it on a work order and returns what is left over', async ({ page }) => {
  const sku = `E2E-${Date.now().toString(36).toUpperCase()}`;
  await login(page, 'jefe@norte.motorops.test');
  await page.getByRole('link', { name: 'Inventario' }).click();
  // The seed leaves products below minimum.
  await page.getByRole('link', { name: 'Solo stock bajo' }).click();
  await expect(page.getByRole('link', { name: 'SON-LAM-01' })).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Descripción').fill('Escobilla limpiaparabrisas E2E');
  await page.getByLabel('Precio de venta sin IVA (€)').fill('10');
  await page.getByLabel('Stock mínimo').fill('2');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(sku);

  await page.getByRole('button', { name: 'Registrar entrada' }).click();
  await page.getByLabel('Cantidad (ud)').fill('5');
  await page.getByLabel('Coste unitario sin IVA (€)').fill('3');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const available = page.locator('dl > div').filter({ hasText: 'Disponible' });
  await expect(available).toContainText('5 ud');

  // The maintenance work order of the 1111KLM van is still in progress in the seed.
  await page.goto('/ordenes?q=1111KLM');
  await page.getByRole('row').filter({ hasText: '1111KLM' }).getByRole('link', { name: /^OT-/ }).click();
  await page.getByRole('button', { name: 'Añadir recambio' }).click();
  await pick(page, 'Producto', `${sku} · Escobilla limpiaparabrisas E2E`, true);
  await page.getByLabel('Cantidad', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const row = page.getByRole('row').filter({ hasText: sku });
  await expect(row).toContainText('Reservado');
  await row.getByRole('button', { name: 'Montar' }).click();
  await expect(row).toContainText('Montado');
  await expect(row).toContainText('3,00 €');

  await row.getByRole('button', { name: 'Devolver' }).click();
  await page.getByLabel('Cantidad (ud)').fill('1');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText('devuelto 1');

  await row.getByRole('link', { name: sku }).click();
  await expect(available).toContainText('4 ud');
  await expect(page.getByRole('cell', { name: 'Devolución' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Consumo' })).toBeVisible();
});
