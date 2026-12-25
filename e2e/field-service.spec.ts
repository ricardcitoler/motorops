import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Job sheet at the customer's site (docs/adr/0051): breakdown, photo, closing, signature and invoice.
test("a breakdown at the customer's site ends up signed on the tablet and on an invoice", async ({ page }) => {
  const id = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const customer = `Cliente E2E ${id}`;
  await login(page, 'admin@norte.motorops.test');
  const post = async (url: string, data: object = {}) => {
    const res = await page.request.post(`/api/v1${url}`, { data });
    expect(res.ok(), `${url} ${res.status()}`).toBe(true);
    return (await res.json()).id as string;
  };
  const customerId = await post('/customers', { name: customer });
  const machineId = await post('/fleet/machines', { code: `E2E-${id}`, category: 'FORKLIFT', make: 'Toyota', model: '8FBE15' });
  const today = new Date().toISOString().slice(0, 10);
  const contract = await post('/fleet/contracts', { machineId, customerId, type: 'RENTAL', startDate: today, amount: '50', billingPeriod: 'DAY' });
  await post(`/fleet/contracts/${contract}/activate`);

  await page.goto(`/flota/${machineId}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nueva intervención' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Avería o motivo').fill('No eleva');
  await form.getByLabel('Dónde').selectOption('CUSTOMER_SITE');
  await form.getByLabel('Dirección o punto kilométrico').fill('Nave 4');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForURL('**/flota/intervenciones/**');
  await expect(page.getByRole('link', { name: customer })).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await form.getByLabel('Trabajo realizado').fill('Latiguillo cambiado');
  await form.getByLabel('Mano de obra (minutos)').fill('90');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('link', { name: 'Que firme el cliente' }).click();
  await page.waitForURL('**/firmar');
  await expect(page.getByText('Latiguillo cambiado').filter({ visible: true })).toBeVisible();
  await page.getByLabel('Nombre de quien firma').fill('Ana Pérez');
  const area = page.getByLabel('Zona de firma');
  await area.scrollIntoViewIfNeeded();
  const pad = (await area.boundingBox())!;
  await page.mouse.move(pad.x + 40, pad.y + pad.height * 0.7);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(pad.x + 40 + i * 20, pad.y + pad.height * (0.7 - 0.4 * Math.sin(i / 2)));
  await page.mouse.up();
  await page.getByRole('button', { name: 'Guardar firma' }).click();
  await expect(page.getByText(/^Firmado por Ana Pérez/)).toBeVisible();
  const pdf = await page.request.get((await page.getByRole('link', { name: 'Ver parte en PDF' }).getAttribute('href'))!);
  expect(pdf.headers()['content-type']).toContain('application/pdf');

  await page.getByRole('button', { name: 'Crear factura' }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForURL('**/facturas/**');
  await expect(page.getByRole('row').filter({ hasText: 'Mano de obra' })).toContainText('67,50');
});
