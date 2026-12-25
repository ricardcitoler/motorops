import { expect, test } from '@playwright/test';
import { login } from './login.js';

test("the workshop's logo is uploaded from Settings and replaces the brand in the sidebar", async ({ page }) => {
  await login(page, 'admin@sur.motorops.test');
  await page.goto('/ajustes');
  // With a retry: the button does not open the picker until the page responds.
  await expect(async () => {
    const chooser = page.waitForEvent('filechooser', { timeout: 1000 });
    await page.getByRole('button', { name: 'Subir logo' }).click();
    await (await chooser).setFiles('apps/api/test/logo.jpg');
  }).toPass();
  await expect(page.getByText('Logo guardado.')).toBeVisible();
  const brand = page.getByRole('complementary').getByRole('img', { name: /Taller Demo/ });
  await expect(brand).toBeVisible();
  // The image has really been downloaded.
  await expect.poll(() => brand.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Quitar logo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar logo' }).click();
  await expect(page.getByText('Logo quitado.')).toBeVisible();
  await expect(page.getByRole('complementary').getByRole('link', { name: /MotorOps/ })).toBeVisible();
});
