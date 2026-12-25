import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Periodic review (docs/adr/0055): sheet on the tablet, result, PDF and repair with the defects.
test('a review with a defect ends in its PDF and in a repair', async ({ page }) => {
  const id = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  await login(page, 'jefe@norte.motorops.test');
  const res = await page.request.post('/api/v1/fleet/machines', { data: { code: `E2E-${id}`, category: 'FORKLIFT', make: 'Toyota', model: '8FBE15', hourMeter: 100 } });
  expect(res.ok()).toBe(true);
  await page.goto(`/flota/${(await res.json()).id}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nueva revisión' }).click();
  await page.waitForURL('**/flota/revisiones/**');
  await page.waitForLoadState('networkidle');
  const brake = page.getByRole('group', { name: 'Freno de servicio' });
  await brake.getByRole('button', { name: 'Defecto' }).click();
  await brake.getByRole('textbox').fill('Frena tarde');
  await page.getByRole('button', { name: 'Marcar el resto correcto' }).click();
  await page.getByRole('button', { name: 'Guardar comprobación' }).click();
  await page.getByRole('button', { name: 'Terminar revisión' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByLabel('¿Puede trabajar?')).toHaveValue('UNFIT');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('[data-slot="badge"]', { hasText: 'No usar hasta repararla' })).toBeVisible();
  const pdf = await page.request.get((await page.getByRole('link', { name: 'Ver hoja en PDF' }).getAttribute('href'))!);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Apuntar la reparación' }).click();
  await expect(form.getByRole('textbox')).toHaveValue(/Freno de servicio \(Frena tarde\)/);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForURL('**/flota/intervenciones/**');
});
