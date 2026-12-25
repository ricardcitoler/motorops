import { expect, test } from '@playwright/test';
import { login } from './login.js';

const total = (page: import('@playwright/test').Page) => page.getByRole('row').nth(1).getByRole('cell').nth(4);

test('tables sort by column and filter by amount and date', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');

  // Sort by total: the first row changes when reversing the direction.
  await page.goto('/facturas?orden=total&dir=asc');
  const asc = await total(page).innerText();
  await page.getByRole('button', { name: 'Total Ordenar de mayor a menor' }).click();
  await expect(page).toHaveURL(/dir=desc/);
  await expect(total(page)).not.toHaveText(asc);

  // Third press: back to the screen's own order.
  await page.getByRole('button', { name: 'Total Quitar el orden' }).click();
  await expect(page).not.toHaveURL(/orden=/);
  await expect(page).not.toHaveURL(/dir=/);

  // Amount: with a minimum, no invoice goes below it.
  await page.goto('/facturas');
  await page.getByRole('spinbutton', { name: 'Total' }).fill('300');
  await expect(page).toHaveURL(/min=300/);
  await page.waitForLoadState('networkidle');
  const amounts = async () =>
    (await page.getByRole('row').getByRole('cell').nth(4).allInnerTexts()).map((c) => Number(c.replace(/[^\d,-]/g, '').replace(',', '.')));
  await expect.poll(async () => Math.min(...(await amounts()))).toBeGreaterThanOrEqual(300);

  // Inventory: price range between two values.
  await page.goto('/inventario');
  await page.getByLabel('Comparación').selectOption('between');
  await page.getByRole('spinbutton', { name: 'Precio', exact: true }).fill('10');
  await page.getByRole('spinbutton', { name: 'Hasta (importe)' }).fill('30');
  await expect(page).toHaveURL(/min=10/);
  await expect(page).toHaveURL(/max=30/);
  await expect(page.getByRole('row').nth(1)).toBeVisible();

  // Orders: the date range is kept when changing page.
  await page.goto('/ordenes?estado=todas');
  // Without waiting for hydration, `fill` changes the field but React is not listening yet.
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Desde').fill('2026-12-01');
  await expect(page).toHaveURL(/desde=2026-12-01/);
  await page.getByRole('link', { name: 'Siguiente' }).click();
  await expect(page).toHaveURL(/desde=2026-12-01/);
  await expect(page).toHaveURL(/page=2/);
});
