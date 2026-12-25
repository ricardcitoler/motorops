import { expect, type Page } from '@playwright/test';

/**
 * Chooses a record in a search picker (`components/entity-picker.tsx`): types the term, waits for the
 * match and presses it. `text` identifies the row; it is searched by its first word, which is what the API
 * understands (the picker's title has separators that do not work as a search).
 */
export async function pick(page: Page, label: string, text: string, exact = false, term = text.split(' ')[0]) {
  const box = page.getByRole('combobox', { name: label, exact });
  await box.click();
  await box.fill(term);
  // Within the list: a table behind it may have buttons with the same name.
  const option = page.getByRole('listitem').getByRole('button', { name: text }).first();
  await expect(option).toBeVisible();
  await option.click();
}
