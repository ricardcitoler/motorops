import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

const MAIL = `http://localhost:${process.env.DEMO_MAIL_PORT ?? 8025}/api/v1`;

test('workshop settings: the administrator changes a rate and the others do not get in', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes del taller' })).toBeVisible();
  const save = async (days: string) => {
    await page.getByRole('button', { name: 'Editar' }).nth(1).click();
    const form = page.getByRole('dialog');
    const field = form.getByLabel('Días de validez de un presupuesto');
    const before = await field.inputValue();
    await field.fill(days);
    await form.getByRole('button', { name: 'Guardar' }).click();
    await expect(form).toBeHidden();
    return before;
  };
  const before = await save('21');
  await expect(page.getByText('21 días')).toBeVisible();
  await save(before);
  await login(page, 'recepcion@norte.motorops.test');
  await expect(page.getByRole('link', { name: 'Ajustes' })).toHaveCount(0);
  await page.goto('/ajustes');
  await expect(page.getByText('Solo un administrador puede cambiar los ajustes')).toBeVisible();
});

test('on a phone the menu opens with its button and closes on navigating', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.setViewportSize({ width: 390, height: 844 });
  const link = page.getByRole('link', { name: 'Clientes', exact: true });
  await expect(link).toBeHidden();
  await page.getByRole('button', { name: 'Abrir el menú' }).click();
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Clientes' })).toBeVisible();
  await expect(link).toBeHidden();
});

test("forgotten password: the email's link sets a new one and does not work twice", async ({ page, request }) => {
  const email = 'admin@sur.motorops.test';
  const password = process.env.SEED_PASSWORD ?? 'motorops-demo';
  const since = Date.now();
  await page.goto('/login');
  await page.getByRole('link', { name: 'He olvidado la contraseña' }).click();
  await page.waitForURL('/recuperar');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByText('Si ese email tiene cuenta')).toBeVisible();

  let link = '';
  await expect(async () => {
    const { messages } = await (await request.get(`${MAIL}/search?query=${encodeURIComponent(`to:${email} subject:contraseña`)}`)).json();
    const mail = messages.find((m: { Created: string }) => Date.parse(m.Created) >= since - 1000);
    const { Text } = await (await request.get(`${MAIL}/message/${mail.ID}`)).json();
    link = /\/restablecer#\S+/.exec(Text)![0];
  }).toPass({ timeout: 20_000 });

  // The same demo password is set, so as not to leave the account changed.
  for (const text of ['Contraseña cambiada', 'El enlace ya no vale']) {
    await page.goto('/login');
    await page.goto(link);
    await page.getByLabel('Contraseña nueva').fill(password);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByText(text)).toBeVisible();
  }
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo');
});

test('an email with an account in another workshop stays pending until confirmed from their inbox', async ({ page, request }) => {
  const email = 'recepcion@sur.motorops.test';
  const since = Date.now();
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/trabajadores?pestana=accesos');
  await page.getByRole('button', { name: 'Nuevo acceso' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Nombre').fill('E2E Recepción');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('Pendiente de confirmar');

  await expect(async () => {
    const { messages } = await (await request.get(`${MAIL}/search?query=${encodeURIComponent(`to:${email} subject:Confirma`)}`)).json();
    const mail = messages.find((m: { Created: string }) => Date.parse(m.Created) >= since - 1000);
    const { Text } = await (await request.get(`${MAIL}/message/${mail.ID}`)).json();
    expect(Text).toMatch(/\/restablecer#\S{40}/);
  }).toPass({ timeout: 20_000 });
});

async function csv(page: Page, name: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]);
  return { file: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
}

test('photos on a work order: uploaded reduced, shown on the vehicle and deleted', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/ordenes');
  await page.getByRole('row').nth(1).getByRole('link').first().click();
  const section = page.getByRole('main');
  // Large photo made in the browser: it is checked that it arrives reduced.
  const big = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 1500;
    c.getContext('2d')!.fillRect(0, 0, 3000, 1500);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles([
    { name: 'E2E golpe.png', mimeType: 'image/png', buffer: Buffer.from(big, 'base64') },
    { name: 'E2E informe.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') },
  ]);
  await expect(page.getByText('2 archivos añadidos')).toBeVisible();
  const photo = section.getByRole('img', { name: 'E2E golpe.jpg' });
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2000);
  await expect(section.getByText('E2E informe.pdf')).toBeVisible();

  await section.locator('a[href^="/vehiculos/"]').first().click();
  await page.waitForURL(/\/vehiculos\/./);
  await expect(page.getByRole('main').getByRole('img', { name: 'E2E golpe.jpg' })).toBeVisible();
  for (const name of ['E2E golpe.jpg', 'E2E informe.pdf']) {
    await page.getByRole('button', { name: `Borrar ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Borrar', exact: true }).click();
    await expect(page.getByRole('button', { name: `Borrar ${name}` })).toHaveCount(0);
  }
});

test("exports to CSV what is filtered, with each role's permissions", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/clientes?q=Lucía');
  const customers = await csv(page, 'Exportar');
  expect(customers.file).toMatch(/^Clientes \d{4}-\d{2}-\d{2}\.csv$/);
  const lines = customers.text.trimEnd().split('\r\n');
  expect(lines[0]).toBe('\uFEFFNombre o razón social;NIF/CIF;Email;Teléfono;Dirección de facturación;Vehículos y máquinas');
  expect(lines.slice(1).every((l) => l.includes('Lucía'))).toBe(true);

  await page.goto('/facturas');
  const invoices = (await csv(page, 'Exportar')).text.trim().split('\r\n');
  expect(invoices[0]).toContain('Base imponible;IVA;Total');
  expect(invoices[1]).toMatch(/;\d+,\d{2};\d+,\d{2};\d+,\d{2};/);
  expect(invoices.length).toBeGreaterThan(21); // More than one page.

  await page.goto('/compras/facturas?estado=pendientes');
  const received = (await csv(page, 'Exportar')).text.trim().split('\r\n');
  expect(received[0]).toContain('Base imponible;IVA;Total');
  // The amount depends on the day the seed is regenerated: tax base, VAT, total and what is left to pay, which is half.
  const amounts = /;([\d,]+);([\d,]+);([\d,]+);([\d,]+);/.exec(received.find((l) => l.includes('F26-04417'))!)!.slice(1).map((n) => Number(n.replace(',', '.')));
  expect(amounts[2]).toBeCloseTo(amounts[0] + amounts[1], 2);
  expect(amounts[3]).toBeCloseTo(amounts[2] / 2, 1);
  expect(received.join()).not.toContain('Borrador');

  await login(page, 'mecanico@norte.motorops.test');
  expect((await page.request.get('/exportar/invoices')).status()).toBe(403);
  expect((await page.request.get('/exportar/supplierInvoices')).status()).toBe(403);
  expect((await page.request.get('/exportar/otra')).status()).toBe(404);
});

test('the manager adds by hand a clock-in and time on a work order', async ({ page }) => {
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/tiempos?fecha=2020-01-08');
  await page.getByRole('button', { name: 'Añadir fichaje' }).click();
  await page.getByRole('dialog').getByLabel('Motivo').fill('E2E: se olvidó de fichar');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Fichaje añadido')).toBeVisible();
  await page.getByRole('button', { name: 'Añadir tiempo' }).click();
  await pick(page, 'OT', 'OT-00001', true, 'OT-00001');
  await page.getByRole('dialog').getByLabel('Motivo').fill('E2E: no lo imputó');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Tiempo añadido')).toBeVisible();
  await expect(page.getByText('OT-00001').first()).toBeVisible();
  const month = await csv(page, 'Exportar el mes');
  expect(month.text).toMatch(/;8\/1\/20, 8:00;8\/1\/20, 17:00;0 min;9,00;Sí/);
});

test('going back with a panel or a notice open does not leave the page blocked', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const blocked = () => page.evaluate(() => document.querySelectorAll('dialog:modal').length);
  await page.goto('/clientes');
  await page.getByRole('navigation').getByRole('link', { name: 'Vehículos', exact: true }).click();
  await page.waitForURL('/vehiculos');
  await page.getByRole('button', { name: 'Nuevo vehículo' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await page.waitForURL('/clientes');
  await expect.poll(blocked).toBe(0);

  await page.getByRole('row').nth(1).getByRole('link').first().click();
  await page.waitForURL(/\/clientes\/./);
  await page.getByRole('button', { name: 'Borrar cliente' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await page.waitForURL('/clientes');
  await expect.poll(blocked).toBe(0);
});
