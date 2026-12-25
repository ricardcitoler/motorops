import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Holidays and closing days (docs/adr/0073). The dates are far away so as not to cross the seed's.
test('the mechanic asks for days off, the manager approves them and they appear in the planning', async ({ page, browser }) => {
  const day = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 5, 1 + Math.floor(Math.random() * 28))).toISOString().slice(0, 10);
  await login(page, 'mecanico@norte.motorops.test');
  await page.goto('/mi-jornada');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Pedir días libres' }).click();
  const form = page.getByRole('dialog', { name: 'Pedir días libres' });
  await form.getByLabel('Primer día').fill(day);
  await form.getByLabel('Último día').fill(day);
  await form.getByLabel('Nota').fill('E2E mudanza');
  await form.getByRole('button', { name: 'Enviar petición' }).click();
  await expect(page.getByText('Petición enviada')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'E2E mudanza' })).toContainText('Pendiente');

  const boss = await (await browser.newContext()).newPage();
  await login(boss, 'admin@norte.motorops.test');
  // It is for next year and the page opens on this one: what is pending shows all the same.
  await boss.goto('/ausencias');
  await boss.waitForLoadState('networkidle');
  await boss.getByRole('listitem').filter({ hasText: 'E2E mudanza' }).getByRole('button', { name: 'Aprobar', exact: true }).click();
  await expect(boss.getByRole('listitem').filter({ hasText: 'E2E mudanza' })).toHaveCount(0);
  await boss.goto(`/ausencias?ano=${day.slice(0, 4)}`);
  await expect(boss.getByRole('row').filter({ hasText: 'E2E mudanza' })).toContainText('Aprobada');
  await boss.goto(`/planificacion?fecha=${day}`);
  await expect(boss.getByText(/No están: .*Mario/)).toBeVisible();
  await boss.context().close();

  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'E2E mudanza' })).toContainText('Aprobada');
});
