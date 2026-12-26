import { expect, test } from '@playwright/test';
import { offsetsOf, orderOf } from '../apps/web/src/lib/mechanism/forklift';

test('the forklift parts never go through each other, apart, together or on the way', () => {
  const clash: string[] = [];
  for (let step = 0; step <= 200; step++) orderOf(offsetsOf(step / 200, 0), clash);
  for (let step = 0; step <= 20; step++) orderOf(offsetsOf(0, step / 20), clash);
  expect([...new Set(clash)]).toEqual([]);
});

test('an address that does not exist shows the forklift, which is put together and taken apart by keyboard', async ({ page }) => {
  await page.goto('/no/existe');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/');
  const forklift = page.getByRole('button', { name: /carretilla/ });
  // It comes apart on its own; the frame is at its widest when it finishes.
  await expect(forklift.locator('svg')).toHaveAttribute('viewBox', '0.00 0.00 640.00 425.00');
  await forklift.press('Enter');
  const fixed = page.getByRole('button', { name: /¡Montada/ });
  await expect(fixed.locator('[data-lamp="wait"]')).toBeAttached({ timeout: 10_000 });
  await fixed.press('Enter');
  await expect(forklift.locator('[data-lamp="wait"]')).toHaveCount(0);
});
