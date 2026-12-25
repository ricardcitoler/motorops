import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Order list with promised date and mechanic, and board by status (docs/adr/0070).

test('the work order promises a date and appears on the board under its status', async ({ page }) => {
  await login(page, 'jefe@norte.motorops.test');
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const post = async (path: string, data: object) => {
    const res = await page.request.post(`/api/v1${path}`, { data });
    expect(res.ok(), `${path}: ${res.status()}`).toBe(true);
    return res.json();
  };
  await login(page, 'admin@norte.motorops.test');
  const customer = await post('/customers', { name: `Cliente E2E ${stamp}` });
  const vehicle = await post('/vehicles', { customerId: customer.id, plate: `${stamp}TAB`, make: 'Seat', model: 'Ibiza' });
  const wo = await post('/work-orders', { vehicleId: vehicle.id, complaint: 'Pierde aceite', promisedAt: '2021-03-04T17:00:00Z' });

  await page.goto('/ordenes?estado=retrasadas');
  const row = page.getByRole('row').filter({ hasText: `${stamp}TAB` });
  await expect(row).toContainText('Retrasada');

  await page.getByRole('link', { name: 'Tablero' }).click();
  const card = page.getByRole('link').filter({ hasText: `${stamp}TAB` });
  await expect(card).toContainText('Sin asignar');
  await page.getByLabel('Mecánico').selectOption({ label: 'Mario Mecánico' });
  await expect(page).toHaveURL(/mecanico=/);
  await expect(card).toBeHidden();
  await page.getByLabel('Mecánico').selectOption({ label: 'Sin asignar' });
  await card.click();
  await expect(page).toHaveURL(new RegExp(wo.id));

  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Fecha prometida').fill('2099-05-06T18:30');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('6/5/99, 18:30')).toBeVisible();
});
