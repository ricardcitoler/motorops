import { expect, test } from '@playwright/test';
import { login } from './login.js';


test('the mechanic clocks in, works and clocks out; the manager corrects the session with a reason', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 }); // tablet
  await login(page, 'mecanico@norte.motorops.test');
  await page.getByRole('link', { name: 'Mi jornada' }).click();
  await expect(page.getByText('Sin fichar')).toBeVisible();
  // One cannot start without clocking in.
  const task = page.getByRole('listitem').filter({ hasText: 'Cambiar filtro de habitáculo de la furgoneta' });
  await expect(task.getByRole('button', { name: 'Iniciar' })).toBeDisabled();

  await page.getByRole('button', { name: 'Fichar entrada' }).click();
  await expect(page.getByText(/Dentro desde las/)).toBeVisible();
  await task.getByRole('button', { name: 'Iniciar' }).click();
  await expect(page.getByText('Trabajando ahora')).toBeVisible();
  await expect(page.getByLabel('Tiempo de la sesión')).toHaveText(/^00:00:0\d$/);
  await expect(task.getByText('En marcha')).toBeVisible();

  // Clocking out with an active session asks for confirmation and closes it.
  await page.getByRole('button', { name: 'Fichar salida' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar la sesión y seguir' }).click();
  await expect(page.getByText('Sin fichar')).toBeVisible();
  await expect(page.getByText('Trabajando ahora')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Salida' })).toBeVisible();

  // The manager sees the session in Times and corrects it: it is recorded with the reason.
  await login(page, 'jefe@norte.motorops.test');
  await page.getByRole('link', { name: 'Tiempos' }).click();
  await page.getByLabel('Trabajador').selectOption({ label: 'Mario Mecánico (E01)' });
  const row = page.getByRole('row').filter({ hasText: 'Cambiar filtro de habitáculo de la furgoneta' }).filter({ hasText: 'Salida' });
  await row.getByRole('button', { name: 'Corregir' }).click();
  const form = page.getByRole('form', { name: 'Corregir sesión' });
  const start = await form.getByLabel('Inicio').inputValue();
  const earlier = new Date(Date.parse(`${start}:00Z`) - 10 * 60_000).toISOString().slice(0, 16);
  await form.getByLabel('Inicio').fill(earlier);
  await form.getByLabel('Motivo de la corrección').fill('E2E: empezó antes de fichar en la tablet');
  await form.getByRole('button', { name: 'Guardar corrección' }).click();
  await expect(page.getByText('Correcciones de este día')).toBeVisible();
  await expect(page.getByText('E2E: empezó antes de fichar en la tablet')).toBeVisible();
  await expect(row.getByRole('cell', { name: /1\d min$/ })).toBeVisible();

  // In Planning the session shows in the mechanic's column and links to its work order.
  await page.getByRole('link', { name: 'Planificación' }).click();
  await expect(page.getByTitle(/Cambiar filtro de habitáculo de la furgoneta/).first()).toHaveAttribute('href', /^\/ordenes\//);
});

// Bad connection (docs/adr/0074): the clock-in is not lost and the offline screen is ours. Here, and not in another file, because the same person clocks in.

test('without a network, the clock-in is stored with its time, survives a page change and is sent by itself afterwards', async ({ page, context }) => {
  await login(page, 'mecanico@norte.motorops.test');
  await page.goto('/mi-jornada');
  await expect(page.getByRole('button', { name: 'Fichar entrada' })).toBeEnabled();
  // The offline page comes from the service worker, which is only registered with the built web app (`offline.tsx`).
  const ready = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 10_000))]));
  test.skip(!ready, 'la web de desarrollo no registra el service worker');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Fichar entrada' }).click();
  await expect(page.getByText(/Sin conexión: se ha guardado en este aparato la entrada/)).toBeVisible();
  await expect(page.getByText(/Dentro desde las/)).toBeVisible();

  // Another page: ours, not the browser's, and it says the clock-in is still there.
  await page.goto('/ordenes');
  await expect(page.getByRole('heading', { name: 'No hay conexión' })).toBeVisible();
  await expect(page.getByText('Hay 1 fichaje guardado en este aparato')).toBeVisible();

  // The network returns: the page opens by itself and the clock-in goes out even if it is not the My workday one.
  const sent = page.waitForResponse((r) => r.url().endsWith('/attendance/clock-in') && r.ok());
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Órdenes de trabajo' })).toBeVisible();
  await sent;
  await page.goto('/mi-jornada');
  await expect(page.getByText(/Dentro desde las/)).toBeVisible();
  await expect(page.getByText(/Sin conexión: se ha guardado/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Fichar salida' }).click();
  await expect(page.getByText('Sin fichar')).toBeVisible();
});
