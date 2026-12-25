import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

test('the manager registers a supplier, orders a part and receives it in two deliveries', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0'); // parallel workers
  const supplier = `E2E Recambios ${stamp}`;
  const sku = `E2E-PC${stamp}`;
  await login(page, 'jefe@norte.motorops.test');

  // The seed leaves a sent order for the lambda sensor.
  await page.getByRole('link', { name: 'Compras' }).click();
  await page.getByRole('link', { name: 'Solo pendientes de recibir' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Recambios Ejemplo' }).first()).toContainText('Enviado');

  await page.getByRole('link', { name: 'Inventario' }).click();
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Descripción').fill('Correa de distribución E2E');
  await page.getByLabel('Precio de venta sin IVA (€)').fill('90');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(sku);

  await page.getByRole('link', { name: 'Compras' }).click();
  await page.getByRole('link', { name: 'Proveedores' }).click();
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(supplier);
  await page.getByLabel('Plazo de entrega (días)').fill('3');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(supplier);

  await page.getByRole('link', { name: 'Compras' }).click();
  await page.getByRole('button', { name: 'Nuevo pedido' }).click();
  await pick(page, 'Proveedor', supplier, true);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('header, section').getByText('Borrador').first()).toBeVisible();

  await page.getByRole('button', { name: 'Añadir línea' }).click();
  await pick(page, 'Recambio', `${sku} · Correa de distribución E2E`, true);
  await page.getByLabel('Cantidad', { exact: true }).fill('3');
  await page.getByLabel('Coste unitario sin IVA (€)').fill('40');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('120,00 €');

  await page.getByRole('button', { name: 'Marcar como enviado' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Marcar como enviado' }).click();
  const received = page.getByLabel(`Recibido de ${sku}`);
  await expect(received).toHaveValue('3');
  await received.fill('1');
  await page.getByRole('button', { name: 'Registrar recepción' }).click();
  await expect(page.locator('div:has(> div > h1) ~ [data-slot="badge"]')).toHaveText('Recibido en parte');
  await expect(page.getByLabel(`Recibido de ${sku}`)).toHaveValue('2');
  await page.getByRole('button', { name: 'Registrar recepción' }).click();
  await expect(page.locator('div:has(> div > h1) ~ [data-slot="badge"]')).toHaveText('Recibido');
  await expect(page.getByRole('button', { name: 'Registrar recepción' })).toHaveCount(0);

  await page.getByRole('link', { name: sku }).click();
  await expect(page.locator('dl > div').filter({ hasText: 'Disponible' })).toContainText('3 ud');
  await expect(page.locator('dl > div').filter({ hasText: 'Coste medio' })).toContainText('40,00');
});
