import { expect, test, type Page } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

// Quote link, vehicle dates, weekly calendar and WhatsApp connection (docs/adr/0015).

const random = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');

/** Starting data through the API, with the browser's session. */
async function create(page: Page, path: string, data: object = {}) {
  const res = await page.request.post(`/api/v1${path}`, { data });
  expect(res.ok(), `${path}: ${res.status()}`).toBe(true);
  return res.json();
}

async function sentQuote(page: Page, locale = 'es') {
  const stamp = random();
  const customer = await create(page, '/customers', { name: `Cliente E2E ${stamp}`, email: `e2e-${stamp}@clientes.test` });
  if (locale !== 'es') expect((await page.request.patch(`/api/v1/customers/${customer.id}`, { data: { locale } })).ok()).toBe(true);
  const vehicle = await create(page, '/vehicles', { customerId: customer.id, plate: `${stamp}ENL`, make: 'Seat', model: 'Ibiza' });
  const wo = await create(page, '/work-orders', { vehicleId: vehicle.id, complaint: 'Frena mal' });
  await create(page, `/work-orders/${wo.id}/transitions`, { to: 'DIAGNOSIS' });
  await create(page, `/work-orders/${wo.id}/tasks`, { description: 'Cambiar pastillas', estimatedMinutes: 60 });
  await create(page, `/work-orders/${wo.id}/transitions`, { to: 'PENDING_APPROVAL' });
  const quote = await create(page, `/work-orders/${wo.id}/quotes`);
  const sent = await create(page, `/quotes/${quote.id}/send`);
  return { stamp, customer, vehicle, wo, quote, url: sent.publicUrl as string };
}

test('the customer accepts the quote from their phone, without an account, and the workshop sees it approved', async ({ page, browser }) => {
  await login(page, 'admin@norte.motorops.test');
  const { stamp, wo, quote, url } = await sentQuote(page);
  await page.goto(`/presupuestos/${quote.id}`);
  await expect(page.getByRole('link', { name: 'Ver como cliente' })).toHaveAttribute('href', url);

  const guest = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await guest.goto(url);
  await expect(guest.getByRole('heading', { name: 'Tu presupuesto' })).toBeVisible();
  await expect(guest.getByText(`${stamp}ENL`)).toBeVisible();
  await expect(guest.getByText('Cambiar pastillas')).toBeVisible();
  await expect(guest.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  // Nothing overflows the phone's width.
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guest.waitForLoadState('networkidle');
  await guest.getByLabel('Tu nombre').fill('Ana E2E');
  await guest.getByRole('button', { name: 'Aceptar presupuesto' }).click();
  await expect(guest.getByText('Presupuesto aceptado por Ana E2E')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Aceptar presupuesto' })).toBeHidden();
  await guest.context().close();

  await page.reload();
  await expect(page.getByText('Aceptado por Ana E2E')).toBeVisible();
  await expect(page.getByText('El cliente, desde su enlace')).toBeVisible();
  await page.goto(`/ordenes/${wo.id}`);
  await expect(page.locator('header [data-slot="badge"]')).toHaveText('Aprobada');

  // And the bell says so without having to open the order.
  await page.goto('/clientes');
  await page.getByRole('button', { name: /^Avisos/ }).click();
  const notices = page.getByRole('dialog', { name: 'Avisos' });
  await notices.getByRole('link', { name: `Ana E2E ha aceptado el presupuesto de ${stamp}ENL` }).click();
  await expect(page).toHaveURL(new RegExp(`/ordenes/${wo.id}$`));
  await expect(notices).toBeHidden();
});

test("the link comes in the customer's language, can be rejected, and a made-up one is explained", async ({ page, browser }) => {
  await login(page, 'admin@norte.motorops.test');
  const { quote, url } = await sentQuote(page, 'ca');
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByRole('heading', { name: 'El teu pressupost' })).toBeVisible();
  await guest.waitForLoadState('networkidle');
  await guest.getByRole('button', { name: "No l'accepto" }).click();
  await guest.getByLabel('Motiu (opcional)').fill('Ho faré més endavant');
  await guest.getByRole('button', { name: 'Rebutjar pressupost' }).click();
  await expect(guest.getByText(/Pressupost rebutjat el/)).toBeVisible();
  await guest.goto(url.slice(0, -5) + 'AAAAA');
  await expect(guest.getByRole('heading', { name: 'Este enlace no es válido' })).toBeVisible();
  await guest.context().close();
  await page.goto(`/presupuestos/${quote.id}`);
  await expect(page.getByText('Ho faré més endavant')).toBeVisible();
});

test("the vehicle's page stores the MOT and the next service", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const stamp = random();
  const vehicle = await create(page, '/vehicles', { plate: `E2E${stamp}`, make: 'Seat', model: 'Ibiza' });
  await page.goto(`/vehiculos/${vehicle.id}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Caducidad de la ITV').fill('2027-09-15');
  await page.getByRole('dialog').getByLabel('Próxima revisión').fill('2027-03-02');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('15/9/27')).toBeVisible();
  await expect(page.getByText('2/3/27')).toBeVisible();
});

test('the weekly calendar splits appointments by lift and by mechanic', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const stamp = random();
  const lift = `E2E elevador ${stamp}`;
  const customer = await create(page, '/customers', { name: `Cliente E2E ${stamp}` });
  await create(page, '/vehicles', { customerId: customer.id, plate: `${stamp}AGE`, make: 'Seat', model: 'Ibiza' });

  await page.goto('/agenda?fecha=2027-05-12&vista=semana');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Añadir elevador' }).click();
  await page.getByRole('dialog').getByLabel('Nombre').fill(lift);
  await page.getByRole('button', { name: 'Guardar' }).click();
  const row = page.getByRole('row').filter({ hasText: lift });
  await expect(row).toBeVisible();

  await page.getByRole('button', { name: 'Nueva cita' }).click();
  await pick(page, 'Vehículo', `${stamp}AGE`);
  await page.getByLabel('Inicio').fill('2027-05-12T10:00');
  await page.getByLabel('Fin').fill('2027-05-12T11:00');
  await page.getByLabel('Motivo').fill('Frenos');
  await pick(page, 'Elevador', lift, true, stamp);
  await pick(page, 'Mecánico', 'Mario', true);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText(`${stamp}AGE`);
  await expect(row).toContainText('10:00–11:00');

  await page.getByRole('link', { name: 'Por mecánico' }).click();
  await expect(page.getByRole('row').filter({ hasText: `${stamp}AGE` })).toContainText('Mario');
  await page.getByRole('link', { name: 'Por elevador' }).click();
  // Out of use, it still shows the appointment it already had.
  await (await rowMenu(row)).getByRole('button', { name: 'Dejar de usar' }).click();
  await expect(row).toContainText('fuera de uso');
  await row.getByRole('link', { name: new RegExp(`${stamp}AGE`) }).click();
  await expect(page).toHaveURL(/fecha=2027-05-12/);
  await expect(page.getByRole('row').filter({ hasText: `${stamp}AGE` })).toContainText(lift);
});

test("WhatsApp asks for Meta's number and the template gives the text with its variables", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones?pestana=avisos');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('row', { name: /ITV próxima/ })).toContainText('30 días antes');
  await page.getByRole('button', { name: 'Conectar WhatsApp' }).click();
  await page.getByLabel('Identificador del número en Meta').fill('+34 600 000 000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Es un número largo que da Meta, no el teléfono')).toBeVisible();

  await page.goto('/comunicaciones?pestana=plantillas');
  await page.waitForLoadState('networkidle');
  await (await rowMenu(page.getByRole('row', { name: /Vehículo listo \(WhatsApp\)/ }).first())).getByRole('link', { name: 'Editar' }).click();
  await expect(page.getByRole('region', { name: /Plantilla «Vehículo listo/ })).toContainText('{{customer_name}}');
});
