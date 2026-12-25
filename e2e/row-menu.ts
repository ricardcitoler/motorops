import type { Locator } from '@playwright/test';

/** Opens the "⋯" menu at the end of a row and returns its panel. */
export async function rowMenu(row: Locator) {
  await row.getByRole('button', { name: /^Acciones de/ }).click();
  return row.locator('[popover]:popover-open');
}
