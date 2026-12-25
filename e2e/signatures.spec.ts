import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { openCustomer } from './open-customer.js';

test('the customer signs the deposit receipt on the tablet', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const customer = `Cliente E2E ${stamp}`;
  const plate = `${stamp}FIR`;
  await login(page, 'admin@norte.motorops.test');

  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await openCustomer(page, customer);
  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(plate);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('Ibiza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('link', { name: plate }).click();
  await page.getByRole('button', { name: 'Abrir OT' }).click();
  await page.getByLabel('Motivo de entrada').fill('Ruido al frenar');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('header [data-slot="badge"]')).toHaveText('Borrador');

  await page.getByRole('link', { name: 'Firmar' }).click();
  await expect(page.getByRole('heading', { name: 'Resguardo de depósito' })).toBeVisible();
  await expect(page.getByLabel('Nombre de quien firma')).toHaveValue(customer);
  await page.getByLabel('Kilómetros').fill('84210');
  await page.getByLabel('Daños visibles o estado del vehículo').fill('Rayón en el paragolpes trasero');
  await page.getByRole('button', { name: 'Guardar firma' }).click();
  await expect(page.getByText('Falta la firma del cliente.')).toBeVisible();

  const pad = await page.getByLabel('Zona de firma').boundingBox();
  await page.mouse.move(pad!.x + 40, pad!.y + pad!.height * 0.7);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(pad!.x + 40 + i * 25, pad!.y + pad!.height * (0.7 - 0.4 * Math.sin(i / 2)));
  await page.mouse.up();
  await page.getByRole('button', { name: 'Guardar firma' }).click();

  await expect(page.getByText(`${customer} ·`)).toBeVisible();
  await expect(page.getByText('84.210')).toBeVisible();
  const href = await page.getByRole('link', { name: 'Ver PDF' }).getAttribute('href');
  const pdf = await page.request.get(href!);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
});
