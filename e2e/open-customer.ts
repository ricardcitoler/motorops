import { expect, type Page } from '@playwright/test';

/** Opens the page of the customer just created by searching for it: with the tests in parallel it may fall on the second page. */
export async function openCustomer(page: Page, name: string) {
  await expect(page.getByText('Cliente creado.')).toBeVisible();
  await page.goto(`/clientes?q=${encodeURIComponent(name)}`);
  await page.getByRole('link', { name }).click();
}
