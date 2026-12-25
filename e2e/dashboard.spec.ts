import { expect, test } from '@playwright/test';
import { login } from './login.js';


test('the home page shows each role only its own', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  for (const label of ['OT abiertas', 'Citas hoy', 'Facturado sin IVA en el mes', 'Pendiente de cobro', 'Horas dedicadas a trabajos']) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  for (const name of [/^Entregas de hoy/, /^Llamadas por hacer/, /^Piezas que llegan/, /^Trabajos parados/, 'Cifras del mes']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Trabajadores en el mes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Margen bruto directo/ })).toBeVisible();
  // Long tables show five rows until unfolded.
  const margins = page.getByRole('table').last().getByRole('row');
  await expect(margins).toHaveCount(6);
  await page.getByRole('button', { name: /^Ver más/ }).last().click();
  expect(await margins.count()).toBeGreaterThan(6);
  await page.getByRole('button', { name: 'Ver menos' }).click();
  await expect(margins).toHaveCount(6);
  // Changing month does not shift the bar; the month is also chosen in the calendar, which has the way back to the current one.
  const next = page.getByRole('link', { name: 'Mes siguiente' });
  const place = async () => (({ x, width }) => ({ x, width }))((await next.boundingBox())!);
  const before = await place();
  await page.getByRole('link', { name: 'Mes anterior' }).click();
  await expect(page).toHaveURL(/mes=/);
  expect(await place()).toEqual(before);
  const period = page.getByRole('navigation', { name: 'Periodo' });
  await period.getByRole('heading').getByRole('button').click();
  await page.getByRole('button', { name: 'Año anterior' }).click();
  await page.getByRole('dialog', { name: 'Elegir fecha' }).getByRole('link', { name: /^marzo/ }).click();
  await expect(period.getByRole('heading')).toContainText(/marzo de \d{4}/i);
  expect(await place()).toEqual(before);
  await period.getByRole('heading').getByRole('button').click();
  await page.getByRole('link', { name: 'Mes actual' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('link', { name: 'Auditoría' }).click();
  await expect(page.getByRole('heading', { name: 'Auditoría' })).toBeVisible();

  // The workshop manager sees neither margins (wage cost) nor the audit log.
  await login(page, 'jefe@norte.motorops.test');
  await expect(page.getByRole('heading', { name: 'Trabajadores en el mes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Margen bruto directo/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Auditoría' })).toHaveCount(0);

  // The mechanic sees their work orders and low stock, without amounts or other people's times.
  await login(page, 'mecanico@norte.motorops.test');
  await expect(page.getByText('Mis OT abiertas', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stock bajo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Trabajos parados/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Llamadas por hacer/ })).toHaveCount(0);
  await expect(page.getByText('Pendiente de cobro')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Trabajadores en el mes' })).toHaveCount(0);
});
