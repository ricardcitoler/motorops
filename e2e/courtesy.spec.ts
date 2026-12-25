import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

test('the manager registers a courtesy car, the front desk lends it and collects it', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e4)).padStart(4, '0');
  const plate = `E2E${stamp}`;

  await login(page, 'jefe@norte.motorops.test');
  await page.getByRole('link', { name: 'Sustitución' }).click();
  await expect(page.getByRole('heading', { name: 'Vehículos de sustitución' })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo vehículo de sustitución' }).click();
  await page.getByLabel('Matrícula').fill(`e2e-${stamp}`);
  await page.getByLabel('Marca').fill('Fiat');
  await page.getByLabel('Modelo').fill('500');
  await page.getByLabel('Kilómetros').fill('1000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Vehículo de sustitución añadido.')).toBeVisible();
  await expect(page).toHaveURL(/\/sustitucion\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Fiat 500')).toBeVisible();
  // The status is in the header: the same text also appears in the edit form and in the filters.
  await expect(page.locator('main [data-slot="badge"]').first()).toHaveText('Disponible');

  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/sustitucion');
  await page.getByLabel('Buscar vehículos de sustitución').fill(plate.toLowerCase());
  await page.getByLabel('Buscar vehículos de sustitución').press('Enter');
  await page.getByRole('link', { name: plate }).click();
  await page.getByRole('button', { name: 'Prestar' }).click();
  await pick(page, 'Cliente', 'Lucía Ejemplo Pérez');
  await page.getByLabel('Combustible a la salida').selectOption({ label: '¾' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Coche prestado.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Préstamo en curso' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lucía Ejemplo Pérez' })).toBeVisible();

  // Fewer kilometres than on departure: the API rejects it and the notice explains it.
  await page.getByRole('button', { name: 'Recoger' }).click();
  await page.getByLabel('Kilómetros a la vuelta').fill('900');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Salió con 1000 km')).toBeVisible();
  await page.getByLabel('Kilómetros a la vuelta').fill('1180');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Coche recogido. Ya está disponible.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Préstamo en curso' })).toHaveCount(0);
  const row = page.getByRole('row').filter({ hasText: 'Lucía Ejemplo Pérez' });
  await expect(row).toContainText('180 km');
  await expect(row).toContainText('¾ → ¾');
  await expect(page.getByText('1180 km', { exact: true })).toBeVisible();
});
