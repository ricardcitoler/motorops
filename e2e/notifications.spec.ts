import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

test('a template with variables and preview is created and edited', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones?pestana=plantillas');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Añadir plantilla' }).click();
  await page.getByLabel('Nombre').fill('E2E Vehículo listo');
  await page.getByLabel('Evento').selectOption({ label: 'Vehículo listo' });
  await page.getByLabel('Asunto').fill('E2E Tu coche');
  await page.getByLabel('Texto').fill('Hola');
  await page.getByRole('button', { name: 'Guardar' }).click();

  // Creating it opens its editor: a variable is inserted and the preview fills it in with a real customer.
  const editor = page.getByRole('region', { name: 'Plantilla «E2E Vehículo listo»' });
  await expect(editor).toBeVisible();
  const body = editor.getByLabel('Texto');
  await body.fill('Hola ');
  await body.press('End');
  await editor.getByRole('button', { name: 'Insertar Cliente' }).click();
  await expect(body).toHaveValue('Hola {{customerName}}');
  await editor.getByRole('button', { name: 'Actualizar vista previa' }).click();
  await expect(editor.getByTestId('template-preview')).not.toContainText('{{');
  await editor.getByRole('button', { name: 'Guardar versión nueva' }).click();
  await expect(page.getByText('Plantilla guardada (versión 2)')).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E Vehículo listo/ })).toContainText('v2');
});

test('a category of email notifications is removed from a customer', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/clientes?q=Lucía Ejemplo Pérez');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Lucía Ejemplo Pérez' }).click();
  await page.getByRole('navigation', { name: 'Clientes' }).getByRole('link', { name: 'Comunicaciones' }).click();
  const box = page.getByRole('checkbox', { name: 'Revisiones por Email' });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByText('Revisiones por Email: no')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Revisiones por Email' })).not.toBeChecked();
  await expect(page.getByRole('row', { name: /Revisiones/ })).toContainText('mostrador');
});

test('a default WhatsApp template is edited from its "Editar" (Edit) button', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones?pestana=plantillas');
  await page.waitForLoadState('networkidle');
  await (await rowMenu(page.getByRole('row', { name: /Vehículo listo \(WhatsApp\)/ }).first())).getByRole('link', { name: 'Editar' }).click();
  const editor = page.getByRole('region', { name: /Plantilla «Vehículo listo \(WhatsApp\)»/ });
  const body = editor.getByLabel('Texto');
  const original = await body.inputValue();
  await body.fill(`${original} Gracias.`);
  await editor.getByRole('button', { name: 'Guardar versión nueva' }).click();
  await expect(page.getByText(/Plantilla guardada \(versión \d+\)/)).toBeVisible();
  await expect(editor.getByTestId('template-preview')).toContainText('Gracias.');
  // The text is left as it was (another version).
  await editor.getByLabel('Texto').fill(original);
  await editor.getByRole('button', { name: 'Guardar versión nueva' }).click();
});

test('notifications say WhatsApp is not connected yet', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones?pestana=avisos');
  await expect(page.getByText('Mientras no esté conectado')).toBeVisible();
  await expect(page.getByRole('row', { name: /Vehículo listo/ }).first()).toContainText('WhatsApp');
});

test('a broadcast to chosen customers is scheduled and cancelled', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/comunicaciones?pestana=comunicados');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo comunicado' }).click();
  await page.getByLabel('Envío').fill('2030-08-01T10:00');
  await page.getByLabel('Asunto').fill('E2E Cerramos en agosto');
  await page.getByLabel('Texto').fill('Hola, {{customerName}}: el taller cierra la primera semana de agosto.');
  await page.getByLabel('Destinatarios').selectOption({ label: 'Elegidos a mano' });
  await pick(page, 'Buscar cliente', 'Lucía Ejemplo');
  await page.getByRole('button', { name: 'Programar envío' }).click();
  await expect(page.getByText('Comunicado programado')).toBeVisible();
  const row = page.getByRole('row', { name: /E2E Cerramos en agosto/ });
  await expect(row).toContainText('1 cliente');
  await expect(row).toContainText('Programado');
  await (await rowMenu(row)).getByRole('button', { name: 'Cancelar envío' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar envío' }).click();
  await expect(row).toContainText('Cancelado');
});
