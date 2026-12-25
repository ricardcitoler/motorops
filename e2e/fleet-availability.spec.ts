import { expect, test } from '@playwright/test';
import { login } from './login.js';

// Free machines and overdue rentals (docs/adr/0054), with the seed's diesel one that has not come back.
test('the fleet says which rental is overdue and what is free on specific days', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/flota');
  await expect(page.getByText(/alquiler(es)? vencidos? sin devolver/)).toContainText('CD-001');
  await page.getByRole('link', { name: 'Disponibilidad' }).click();
  await page.waitForURL('**/flota/disponibilidad');
  const row = page.getByRole('row').filter({ hasText: 'CD-001' });
  await expect(row).toContainText('Tenía que haber vuelto');
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/flota/disponibilidad?desde=${day(20)}&hasta=${day(25)}`);
  await expect(page.getByText(/libres? todos esos días/)).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByText(/tenía que devolverla el/).first()).toBeVisible();
});
