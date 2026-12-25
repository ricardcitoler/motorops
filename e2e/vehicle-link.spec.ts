import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

test('a vehicle is created from the list and linked to another customer', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  // Create from the vehicle list
  await page.goto('/vehiculos');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo vehículo' }).click();
  await pick(page, 'Cliente', 'Lucía Ejemplo Pérez');
  await page.getByLabel('Matrícula').fill('E2E 9988 ZZ');
  await page.getByLabel('Marca').fill('E2E Marca');
  await page.getByLabel('Modelo').fill('E2E Modelo');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('9988ZZ');

  // Link it to another customer from its page
  await page.goto('/clientes?q=Marcos Prueba Gil');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Marcos Prueba Gil' }).click();
  await page.getByRole('button', { name: 'Vincular vehículo existente' }).click();
  await page.getByLabel('Busca el vehículo').fill('9988ZZ');
  await page.getByRole('listitem').getByRole('button', { name: 'Vincular' }).click();
  await page.locator('dialog[aria-labelledby="confirm-text"]').getByRole('button', { name: 'Vincular' }).click();
  await expect(page.getByRole('cell', { name: /9988ZZ/ })).toBeVisible();

  // A customer without vehicles is flagged on their page and in the list.
  await page.goto('/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre').fill('Cliente E2E sin vehículos');
  await page.getByRole('button', { name: 'Guardar' }).click();
  // Behind the open panel the search box cannot be used.
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByLabel('Buscar clientes').fill('Cliente E2E sin vehículos');
  await expect(page.getByRole('row', { name: /Cliente E2E sin vehículos/ }).getByText('Sin vehículos', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Cliente E2E sin vehículos' }).click();
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}/);
  await expect(page.getByText('Este cliente no tiene ningún vehículo')).toBeVisible();
});

test('deleting only works if nothing uses the record', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  // A newly created customer can be deleted; one with vehicles and work orders, not.
  await page.goto('/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre').fill('Cliente E2E borrable');
  await page.getByRole('button', { name: 'Guardar' }).click();
  // Behind the open panel the search box cannot be used.
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByLabel('Buscar clientes').fill('Cliente E2E borrable');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Cliente E2E borrable' }).click();
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Borrar cliente' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar cliente' }).click();
  await page.waitForURL(/\/clientes(\?|$)/);

  await page.goto('/clientes?q=Lucía Ejemplo');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Lucía Ejemplo Pérez' }).click();
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Borrar cliente' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar cliente' }).click();
  await expect(page.getByText('No se puede borrar')).toBeVisible();
});

test('a vehicle without a customer warns until one is linked', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/vehiculos');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo vehículo' }).click();
  await page.getByLabel('Matrícula').fill('E2E 4455 SC');
  await page.getByLabel('Marca').fill('E2E Marca');
  await page.getByLabel('Modelo').fill('E2E Modelo');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForURL(/\/vehiculos\/[0-9a-f-]{36}/);
  await expect(page.getByText('no tiene cliente asignado')).toBeVisible();

  // In the list it is flagged, and on the customer's page it can be linked.
  await page.goto('/vehiculos?q=4455SC');
  await expect(page.getByRole('cell', { name: 'Sin cliente' })).toBeVisible();
  await page.goto('/clientes?q=Marcos Prueba Gil');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Marcos Prueba Gil' }).click();
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Vincular vehículo existente' }).click();
  await page.getByLabel('Busca el vehículo').fill('4455SC');
  await page.getByRole('listitem').getByRole('button', { name: 'Vincular' }).click();
  await page.locator('dialog[aria-labelledby="confirm-text"]').getByRole('button', { name: 'Vincular' }).click();
  await expect(page.getByRole('cell', { name: /4455SC/ })).toBeVisible();
});
