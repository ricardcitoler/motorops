import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Rental delivery and return (docs/adr/0052): checked on leaving and on returning, and it comes back "to be checked".
test('a rented machine comes back with new damage and is left to be checked', async ({ page }) => {
  const id = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  await login(page, 'admin@norte.motorops.test');
  const post = async (url: string, data: object = {}) => {
    const res = await page.request.post(`/api/v1${url}`, { data });
    expect(res.ok(), `${url} ${res.status()}`).toBe(true);
    return (await res.json()).id as string;
  };
  const customerId = await post('/customers', { name: `Cliente E2E ${id}` });
  const machineId = await post('/fleet/machines', { code: `E2E-${id}`, category: 'FORKLIFT', make: 'Toyota', model: '8FBE15', hourMeter: 100 });
  const contract = await post('/fleet/contracts', { machineId, customerId, type: 'RENTAL', startDate: new Date().toISOString().slice(0, 10), amount: '50', billingPeriod: 'DAY' });
  await post(`/fleet/contracts/${contract}/activate`);

  const point = (name: string) => page.getByRole('listitem').filter({ hasText: name });
  await page.goto(`/flota/contratos/${contract}/entrega`);
  await page.waitForLoadState('networkidle');
  await point('Luces').getByRole('button', { name: 'Correcto' }).click();
  await page.getByRole('button', { name: 'Guardar comprobación' }).click();
  await expect(page.getByRole('link', { name: 'Que firme el cliente' })).toBeVisible();

  await page.goto(`/flota/contratos/${contract}/devolucion`);
  await page.waitForLoadState('networkidle');
  await page.getByLabel(/Horas/).fill('160');
  await point('Luces').getByRole('button', { name: 'Dañado' }).click();
  await point('Luces').getByRole('textbox').fill('Faro roto');
  await page.getByRole('button', { name: 'Guardar comprobación' }).click();
  await expect(page.getByRole('link', { name: 'Que firme el cliente' })).toBeVisible();

  await page.goto(`/flota/contratos/${contract}`);
  await expect(page.getByText('1 daño nuevo')).toBeVisible();
  await post(`/fleet/contracts/${contract}/close`, { endDate: new Date().toISOString().slice(0, 10) });
  await page.goto(`/flota/${machineId}`);
  await expect(page.locator('[data-slot="badge"]', { hasText: 'Por revisar' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Revisada, dejar disponible' }).click();
  await expect(page.locator('[data-slot="badge"]', { hasText: 'Disponible' }).first()).toBeVisible();

  // The mechanic opens the machine's page and its maintenance, without the contracts.
  await login(page, 'mecanico@norte.motorops.test');
  await page.goto(`/flota/${machineId}`);
  await expect(page.getByRole('heading', { name: 'Reparaciones y mantenimientos' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contratos' })).toHaveCount(0);
});
