import { expect, test, type Page } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

// Job templates (docs/adr/0040) and inspection sheet (docs/adr/0041).

const random = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');

/** Starting data through the API, with the browser's session. */
async function create(page: Page, path: string, data: object = {}) {
  const res = await page.request.post(`/api/v1${path}`, { data });
  expect(res.ok(), `${path}: ${res.status()}`).toBe(true);
  return res.json();
}
async function workOrder(page: Page) {
  const stamp = random();
  const customer = await create(page, '/customers', { name: `Cliente E2E ${stamp}`, email: `e2e-${stamp}@clientes.test` });
  const vehicle = await create(page, '/vehicles', { customerId: customer.id, plate: `${stamp}INS`, make: 'Seat', model: 'Ibiza' });
  return { stamp, wo: await create(page, '/work-orders', { vehicleId: vehicle.id, complaint: 'Frena mal' }) };
}

test('a job template builds the quote in one go and warns of what is missing in the warehouse', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const { stamp, wo } = await workOrder(page);
  await create(page, '/products', { sku: `E2E-${stamp}`, name: 'Pastillas de prueba', sellPrice: '40' });

  await page.getByRole('link', { name: 'Trabajos predefinidos' }).click();
  await expect(page.getByRole('link', { name: 'Frenos delanteros' })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click();
  await page.getByRole('dialog').getByLabel('Trabajo').fill(`E2E Frenos ${stamp}`);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: `E2E Frenos ${stamp}` })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir tarea' }).click();
  await page.getByRole('dialog').getByLabel('Tarea').fill('Cambiar pastillas');
  await page.getByRole('dialog').getByLabel('Minutos').fill('30');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Cambiar pastillas' })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir recambio' }).click();
  await pick(page, 'Recambio', `E2E-${stamp}`);
  await page.getByRole('dialog').getByLabel('Cantidad').fill('2');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const part = page.getByRole('row').filter({ hasText: `E2E-${stamp}` });
  await expect(part).toContainText('80,00');
  // Correcting the quantity changes the price: 1 h × €45 / 2 + €40.
  await (await rowMenu(part)).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Cantidad').fill('1');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('62,50 €')).toBeVisible();

  await page.goto(`/ordenes/${wo.id}`);
  await page.getByRole('button', { name: 'Añadir trabajo predefinido' }).click();
  await pick(page, 'Trabajo', `E2E Frenos ${stamp}`, false, stamp);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Presupuesto v1' })).toBeVisible();
  await expect(page.getByText('Falta en el almacén')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Cambiar pastillas' })).toBeVisible();
  await expect(page.getByText('75,63 €')).toBeVisible(); // 62,50 + 21 %
  await page.goto(`/ordenes/${wo.id}`);
  await expect(page.getByRole('cell', { name: 'Cambiar pastillas' })).toBeVisible();
});

test('the inspection is filled in on the tablet and the customer sees it, with its photo, before accepting', async ({ page, browser }) => {
  await login(page, 'admin@norte.motorops.test');
  const { wo } = await workOrder(page);
  await create(page, `/work-orders/${wo.id}/tasks`, { description: 'Cambiar pastillas', estimatedMinutes: 60 });
  await create(page, `/work-orders/${wo.id}/transitions`, { to: 'DIAGNOSIS' });
  const quote = await create(page, `/work-orders/${wo.id}/quotes`);
  const { publicUrl } = await create(page, `/quotes/${quote.id}/send`);

  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(`/ordenes/${wo.id}`);
  await page.getByRole('button', { name: 'Empezar inspección' }).click();
  await page.waitForURL('**/inspeccion');
  const brakes = page.getByRole('group', { name: 'Frenos delanteros' });
  await brakes.getByRole('button', { name: 'Urgente' }).click();
  await brakes.getByLabel('Nota de Frenos delanteros').fill('Pastillas a 1 mm');
  await brakes.getByLabel('Foto de Frenos delanteros').setInputFiles('apps/api/test/logo.jpg');
  await expect(brakes.getByRole('img', { name: 'Frenos delanteros, foto 1' })).toBeVisible();
  await page.getByRole('group', { name: 'Batería' }).getByRole('button', { name: 'Bien' }).click();
  await page.getByRole('button', { name: 'Añadir punto' }).click();
  await page.getByLabel('Qué se revisa').fill('Gancho de remolque');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('group', { name: 'Gancho de remolque' }).getByRole('button', { name: 'Pronto' }).click();
  await expect(page.getByText('3 de 17 puntos revisados')).toBeVisible();
  // A note is not lost on finishing even without leaving the field.
  await page.getByLabel('Nota de Gancho de remolque').fill('Tiene óxido');
  await page.getByRole('button', { name: 'Terminar inspección' }).click();
  await expect(page.getByRole('dialog')).toContainText('Quedan 14 puntos sin revisar');
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar inspección' }).click();
  await expect(page.getByText(/^Terminada por/)).toBeVisible();
  await expect(page.getByText('Tiene óxido')).toBeVisible();

  const guest = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await guest.goto(publicUrl);
  await expect(guest.getByRole('heading', { name: 'Cómo está tu vehículo' })).toBeVisible();
  await expect(guest.getByText('Pastillas a 1 mm')).toBeVisible();
  const photo = guest.getByRole('img', { name: 'Frenos delanteros, foto 1' });
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(guest.getByText('Neumáticos delanteros')).toBeHidden();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guest.waitForLoadState('networkidle');
  await guest.getByRole('button', { name: 'Aceptar presupuesto' }).click();
  await expect(guest.getByText(/Presupuesto aceptado por/)).toBeVisible();
  await guest.context().close();

  // Once accepted, it is their proof: it can no longer be reopened.
  await page.reload();
  await expect(page.getByText('El cliente ya ha aceptado un presupuesto con esta inspección')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reabrir' })).toBeHidden();
});
