import { expect, test } from '@playwright/test';
import { login } from './login';

test("help leads to the screen's section in another tab, and can be hidden", async ({ page, context }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/facturas/sin-facturar');
  const [wiki] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Ayuda de esta pantalla' }).click()]);
  await expect(wiki).toHaveURL(/\/wiki\/facturacion#trabajos-sin-facturar$/);
  await expect(wiki.getByRole('heading', { name: 'Trabajos sin facturar' })).toBeInViewport();
  await wiki.close();

  await page.getByRole('button', { name: 'Pantalla' }).click();
  await page.getByRole('radio', { name: 'Oculto' }).check({ force: true });
  await expect(page.getByRole('link', { name: 'Ayuda de esta pantalla' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ayuda de esta pantalla' })).toBeHidden();
});
