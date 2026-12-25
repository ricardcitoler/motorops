import { expect, test, type Page } from '@playwright/test';
import { login } from './login.js';

// Online booking (docs/adr/0031): the customer asks for a time without an account and the front desk answers from the calendar.

const random = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');

async function fill(guest: Page, stamp: string) {
  await guest.goto('/cita/taller-demo-norte');
  await expect(guest.getByRole('heading', { name: 'Pide cita' })).toBeVisible();
  await guest.waitForLoadState('networkidle');
  await guest.getByLabel('Tu nombre').fill(`Cliente E2E ${stamp}`);
  await guest.getByLabel('Teléfono').fill('600 123 123');
  await guest.getByLabel('Email').fill(`e2e-${stamp}@clientes.test`);
  await guest.getByLabel('Matrícula').fill(`${stamp} cit`);
  await guest.getByLabel('Marca').fill('Seat');
  await guest.getByLabel('Modelo').fill('Arona');
  await guest.getByLabel('¿Qué necesitas?').fill('Revisión antes de un viaje');
}

test('the customer asks for a time from their phone and the front desk confirms it', async ({ page, browser }) => {
  const stamp = random();
  const guest = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await fill(guest, stamp);
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Without a time it is not sent and it is explained.
  await guest.getByRole('button', { name: 'Pedir cita' }).click();
  await expect(guest.getByText('Elige una hora.')).toBeVisible();
  await guest.getByRole('radio').first().check({ force: true });
  await guest.getByRole('button', { name: 'Pedir cita' }).click();
  await expect(guest.getByText('Solicitud enviada')).toBeVisible();
  await guest.context().close();

  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/agenda');
  const row = page.getByRole('row').filter({ hasText: `Cliente E2E ${stamp}` });
  await expect(row).toContainText('Vehículo nuevo');
  await row.getByRole('button', { name: 'Confirmar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cita confirmada.')).toBeVisible();
  await expect(row).toBeHidden();
  await page.goto(`/vehiculos?q=${stamp}CIT`);
  await expect(page.getByRole('row').filter({ hasText: `Cliente E2E ${stamp}` })).toBeVisible();
});

test('the front desk rejects a request with a message', async ({ page, browser }) => {
  const stamp = random();
  const guest = await (await browser.newContext()).newPage();
  await fill(guest, stamp);
  await guest.getByRole('radio').last().check({ force: true });
  await guest.getByRole('button', { name: 'Pedir cita' }).click();
  await expect(guest.getByText('Solicitud enviada')).toBeVisible();
  await guest.goto('/cita/no-existe');
  await expect(guest.getByText('Esta página no está disponible')).toBeVisible();
  await guest.context().close();

  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/agenda');
  const row = page.getByRole('row').filter({ hasText: `Cliente E2E ${stamp}` });
  await row.getByRole('button', { name: 'Rechazar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mensaje para el cliente (opcional)').fill('Ese día cerramos');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Solicitud rechazada.')).toBeVisible();
  await expect(row).toBeHidden();
});
