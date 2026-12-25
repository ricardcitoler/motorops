import { expect, test } from '@playwright/test';
import { login } from './login';

test('searches by load and height, creates a sheet and notes when to recommend it', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/catalogo');
  await expect(page.getByRole('heading', { name: 'Catálogo de máquinas' })).toBeVisible();

  // At 6 metres the CPD15SQ is down to 800 kg: with 1,000 kg it cannot come up.
  await page.getByLabel('Tipo', { exact: true }).selectOption('COUNTERBALANCE_3W');
  await expect(page.getByRole('link', { name: 'Heli CPD15SQ' })).toBeVisible();
  await page.getByLabel('Carga (kg)').fill('1000');
  await page.getByLabel('Altura (m)').fill('6');
  await expect(page.getByRole('link', { name: 'Heli CPD15SQ' })).toBeHidden();
  await expect(page.getByRole('row', { name: /Heli CPD20SQ/ })).toContainText('1.100 kg');
  await expect(page.getByRole('row', { name: /EFG 216/ })).toContainText('Sin publicar');

  await page.goto('/catalogo');
  await page.getByLabel('Buscar en el catálogo').fill('heli cpd15sq');
  await expect(page.getByRole('link', { name: 'Heli CPD20SQ' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Heli CPD15SQ' })).toBeVisible();

  const model = `E2E ${Date.now()}`;
  await page.getByRole('button', { name: 'Nueva ficha' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Marca').fill('Prueba');
  await form.getByLabel('Modelo').fill(model);
  await form.getByLabel('Tipo').selectOption('STACKER');
  await form.getByLabel('Capacidad nominal (kg)').fill('1200');
  await form.getByRole('button', { name: 'Guardar' }).click();
  // Without a source there is no sheet.
  await expect(form.getByLabel('De dónde salen los datos')).toHaveAttribute('aria-invalid', 'true');
  await form.getByLabel('De dónde salen los datos').fill('Catálogo en papel');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: `Prueba ${model}` })).toBeVisible();

  await page.getByRole('button', { name: 'Añadir anotación' }).click();
  await page.getByRole('dialog').getByLabel('En qué casos').fill('Almacén pequeño con estantes bajos');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Almacén pequeño con estantes bajos')).toBeVisible();
  await page.goto(`/catalogo?q=${encodeURIComponent('estantes bajos')}`);
  await expect(page.getByRole('link', { name: `Prueba ${model}` })).toBeVisible();
});
