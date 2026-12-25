import { expect, test } from '@playwright/test';
import { login } from './login.js';

test('analytics shows the charts by section and is trimmed by role', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.getByRole('link', { name: 'Analítica' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Analítica' })).toBeVisible();
  for (const name of ['Facturación', 'Clientes y vehículos', 'Taller', 'Compras', 'Equipo']) {
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  }
  await expect(page.getByRole('term').filter({ hasText: /^Facturado sin IVA$/ })).toBeVisible();

  // Tooltip on hovering a bucket and a table with the same data.
  const chart = page.getByRole('figure', { name: 'Base facturada por tipo de línea' });
  await chart.getByRole('button').last().hover();
  await expect(chart.getByRole('status')).toContainText('Mano de obra');
  await chart.getByText('Ver los datos').click();
  await expect(chart.getByRole('table')).toBeVisible();

  // Changing the period switches to monthly buckets.
  await page.getByRole('link', { name: '12 meses' }).click();
  await expect(page).toHaveURL(/periodo=12m/);

  // The front desk and the mechanic do not have it.
  await login(page, 'recepcion@norte.motorops.test');
  await expect(page.getByRole('link', { name: 'Analítica' })).toHaveCount(0);
  await page.goto('/analitica');
  await expect(page.getByText('Tu rol no tiene acceso a la analítica.')).toBeVisible();
});
