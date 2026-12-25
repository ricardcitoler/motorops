import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

// Customers' machines (docs/adr/0050): without a plate, with a serial number and hours of use.
test("a customer's forklift comes in without a plate and gets a work order", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const serial = `E2E-${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`;
  const res = await page.request.post('/api/v1/customers', { data: { name: `Cliente E2E ${serial}` } });
  expect(res.ok()).toBe(true);

  await page.goto('/vehiculos');
  await page.getByRole('button', { name: 'Nueva máquina' }).click();
  const form = page.getByRole('dialog');
  await pick(page, 'Cliente', `Cliente E2E ${serial}`, false, serial);
  await form.getByLabel('Marca').fill('Toyota');
  await form.getByLabel('Modelo').fill('8FBE15');
  await form.getByLabel('Horas de uso').fill('6120');
  await expect(form.getByLabel('Caducidad de la ITV')).toHaveCount(0);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.getByText('Indica el número de serie o la matrícula')).toBeVisible();
  await form.getByLabel('Número de serie').fill(serial.toLowerCase());
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: serial })).toBeVisible();
  await expect(page.getByText('6120')).toBeVisible();

  await page.getByRole('button', { name: 'Abrir OT' }).click();
  await form.getByLabel('Motivo de entrada').fill('No eleva');
  await form.getByLabel('Horas de uso a la entrada').fill('6200');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('header [data-slot="badge"]')).toHaveText('Borrador');
  await expect(page.locator('header').getByText(serial, { exact: true })).toBeVisible();
  await expect(page.getByText('Horas de uso a la entrada')).toBeVisible();

  await page.goto(`/vehiculos?q=${serial}`);
  await page.getByRole('link', { name: 'Solo máquinas' }).click();
  await expect(page.getByRole('row').filter({ hasText: serial })).toContainText('6200 h');
  await page.getByRole('link', { name: 'Solo vehículos' }).click();
  await expect(page.getByText('Nada coincide con la búsqueda.')).toBeVisible();
});
