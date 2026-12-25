import { expect, test } from '@playwright/test';
import { login } from './login.js';

test("staff notices are apart from the customers' and are turned off and on", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones');
  await page.getByRole('link', { name: 'Al equipo' }).click();
  const row = page.getByRole('row').filter({ hasText: 'Salida sin fichar de otra persona' });
  await expect(row).toContainText('Encendido');
  await expect(page.getByRole('link', { name: 'Plantillas' })).toHaveCount(0); // that is for customers
  await page.waitForLoadState('networkidle');
  await row.getByRole('button', { name: 'Apagar' }).click();
  await expect(row).toContainText('Apagado');
  await row.getByRole('button', { name: 'Encender' }).click();
  await expect(row).toContainText('Encendido');
  await page.getByRole('link', { name: 'A clientes' }).click();
  await expect(page.getByRole('link', { name: 'Plantillas' })).toBeVisible();
});
