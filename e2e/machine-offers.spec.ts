import { expect, test } from '@playwright/test';
import { login } from './login';
import { pick } from './pick';

test('an offer comes from the catalogue, is sent, followed up and ends in a contract', async ({ page }) => {
  await login(page, 'comercial@norte.motorops.test');
  const name = `Cliente E2E Oferta ${Date.now()}`;
  await page.goto('/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByRole('dialog').getByLabel('Nombre').fill(name);
  await page.getByRole('dialog').getByLabel('Email').fill('oferta-e2e@example.test');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cliente creado.')).toBeVisible();

  await page.goto(`/catalogo?q=${encodeURIComponent('CPD15SQ')}`);
  await page.getByRole('link', { name: 'Heli CPD15SQ' }).click();
  await page.getByRole('button', { name: 'Preparar oferta' }).click();
  const form = page.getByRole('dialog');
  await pick(page, 'Cliente', name, false, name);
  await form.getByLabel('Operación').selectOption('RENTING');
  await form.getByLabel('Precio por máquina').fill('390');
  await form.getByRole('button', { name: 'Guardar' }).click();
  // A full-service lease without a term is not valid: the form says so.
  await expect(form.getByLabel('Plazo en meses')).toHaveAttribute('aria-invalid', 'true');
  await form.getByLabel('Plazo en meses').fill('48');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: /^OM-/ })).toBeVisible();
  await expect(page.getByText('Borrador', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Enviar por email' }).click();
  await expect(form.getByLabel('Email del cliente')).toHaveValue('oferta-e2e@example.test');
  await form.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Esperando respuesta')).toBeVisible();
  // It really goes out through the worker, with its PDF.
  await expect(page.getByText('Enviado', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Añadir máquina' })).toBeHidden();

  await page.getByRole('button', { name: 'Apuntar contacto' }).click();
  await form.getByLabel('Qué se ha hablado').fill('Lo consulta y llama');
  await form.getByLabel('Volver a llamar').fill(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }));
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Lo consulta y llama')).toBeVisible();
  const url = page.url();
  await page.goto('/ofertas?estado=llamar');
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Hoy');

  await page.goto(url);
  await page.getByRole('button', { name: 'El cliente acepta' }).click();
  await form.getByRole('button', { name: 'El cliente acepta' }).click();
  await expect(page.getByText('Aceptada', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Crear contrato' }).click();
  await expect(form.getByLabel('Importe')).toHaveValue('390.00');
  await expect(form.getByLabel('Tipo')).toHaveValue('RENTING');
  await expect(form.getByText(name)).toBeVisible();
});
