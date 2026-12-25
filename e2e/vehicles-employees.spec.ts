import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { openCustomer } from './open-customer.js';


test("the front desk adds a vehicle from the customer's page and finds it by plate", async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, "0"); // parallel workers: Date.now() coincided
  const customer = `Cliente E2E ${stamp}`;
  const plate = `${stamp}XYZ`;

  await login(page, 'recepcion@norte.motorops.test');
  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await openCustomer(page, customer);
  await expect(page.getByRole('heading', { name: customer })).toBeVisible();
  await expect(page.getByText('Este cliente no tiene ningún vehículo')).toBeVisible();

  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(`${stamp.slice(0, 3)} ${stamp.slice(3)}-xyz`);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('León');
  await page.getByLabel('Kilómetros').fill('123456');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: plate })).toBeVisible();
  await expect(page.getByRole('cell', { name: '123.456' })).toBeVisible();

  // Duplicate: the API answers 409 and the form explains it.
  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(plate);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('León');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Ya hay un vehículo con esa matrícula')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('link', { name: 'Vehículos' }).click();
  await page.getByLabel('Buscar vehículos').fill(plate.toLowerCase());
  await page.getByLabel('Buscar vehículos').press('Enter');
  await expect(page.getByRole('cell', { name: plate })).toBeVisible();
  await expect(page.getByRole('link', { name: customer })).toBeVisible();
});

test('the administrator creates employees and sees their cost; the workshop manager does not', async ({ page }) => {
  const code = `E2E${Date.now().toString().slice(-5)}`;
  await login(page, 'admin@norte.motorops.test');
  await page.getByRole('link', { name: 'Trabajadores' }).click();
  await page.getByRole('button', { name: 'Nuevo trabajador' }).click();
  await page.getByLabel('Código').fill(code);
  await page.getByLabel('Nombre').fill('Trabajador E2E');
  await page.getByLabel('Coste por hora (€)').fill('21.5');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Trabajador creado.')).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: code });
  await expect(row).toContainText('21,50');

  await login(page, 'jefe@norte.motorops.test');
  await page.getByRole('link', { name: 'Trabajadores' }).click();
  await expect(page.getByRole('cell', { name: 'Mario Mecánico' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Coste/hora' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nuevo trabajador' })).toHaveCount(0);
});
