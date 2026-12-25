import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

test('goods without an order: delivery note, supplier invoice and payment', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const supplier = `E2E Suministros ${stamp}`;
  const sku = `E2E-AL${stamp}`;
  await login(page, 'jefe@norte.motorops.test');

  await page.goto('/proveedores');
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(supplier);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(supplier);
  await page.goto('/inventario');
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Descripción').fill('Bombilla E2E');
  await page.getByLabel('Precio de venta sin IVA (€)').fill('9');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(sku);

  await page.goto('/compras');
  await page.getByRole('link', { name: 'Albaranes', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo albarán' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.locator('[aria-invalid="true"]').first()).toBeVisible();
  await pick(page, 'Proveedor', supplier, true, supplier);
  await form.getByLabel('N.º del proveedor').fill(`ALB-${stamp}`);
  await pick(page, 'Recambio 1', `${sku} · Bombilla E2E`, true);
  await form.getByLabel('Cantidad').fill('10');
  await form.getByLabel('Coste unitario sin IVA (€)').fill('2,5');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^AC-\d{5}$/);
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('25,00 €');

  // The office invoices it and records the payment.
  await login(page, 'administracion@norte.motorops.test');
  await page.goto('/compras/facturas');
  await page.getByRole('button', { name: 'Nueva factura recibida' }).click();
  await pick(page, 'Proveedor', supplier, true, supplier);
  await page.getByLabel('N.º de la factura del proveedor').fill(`F-${stamp}`);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`F-${stamp}`);
  await page.getByRole('button', { name: 'Añadir a la factura' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Albarán ALB-${stamp}` })).toContainText('5,25 €');
  await page.getByRole('button', { name: 'Registrar factura' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Registrar factura' }).click();
  const badge = page.locator('div:has(> div > h1) ~ [data-slot="badge"]');
  await expect(badge).toHaveText('Por pagar');
  await page.getByRole('button', { name: 'Anotar pago' }).click();
  await expect(page.getByLabel('Importe (€)')).toHaveValue('30.25');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(badge).toHaveText('Pagada');
  await expect(page.getByRole('button', { name: 'Anotar pago' })).toHaveCount(0);

  // Two turn out faulty: they are returned and stay pending until the supplier credits them.
  await login(page, 'jefe@norte.motorops.test');
  await page.goto(`/compras/albaranes?q=ALB-${stamp}`);
  await page.getByRole('link', { name: /^AC-/ }).click();
  await page.waitForURL(/\/compras\/albaranes\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Devolver al proveedor' }).click();
  const back = page.getByRole('dialog');
  await back.getByLabel('Motivo').fill('Fundidas de fábrica');
  await back.getByRole('button', { name: 'Devolver', exact: true }).click();
  await expect(back.getByText('Escribe la cantidad de al menos un recambio')).toBeVisible();
  await back.getByLabel(sku).fill('11');
  await back.getByRole('button', { name: 'Devolver', exact: true }).click();
  await expect(back.getByText('solo se pueden devolver 10')).toBeVisible();
  await back.getByLabel(sku).fill('2');
  await back.getByRole('button', { name: 'Devolver', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^DV-\d{5}$/);
  await expect(page.getByText('Sin abonar')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('-5,00 €');
  const pdf = await page.request.get((await page.getByRole('link', { name: 'Documento de la devolución' }).getAttribute('href'))!);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
});

test('the work order shows what it has on order, and the contract, its pending instalments', async ({ page }) => {
  // The seed leaves the lambda sensor ordered for the 4444MNR work order, not received.
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/ordenes?q=4444MNR');
  await page.getByRole('row').filter({ hasText: '4444MNR' }).getByRole('link').first().click();
  await expect(page.getByRole('table', { name: 'Recambios pedidos para esta OT' })).toContainText('SON-LAM-01');
  await expect(page.getByRole('button', { name: 'Pedir recambio' })).toBeVisible();

  await login(page, 'administracion@norte.motorops.test');
  await page.goto('/flota/contratos');
  await expect(page.getByRole('button', { name: /Preparar facturas de cuotas/ })).toBeVisible();
  await page.getByRole('row').filter({ hasText: 'CD-001' }).filter({ hasText: 'Activo' }).getByRole('link').first().click();
  await expect(page.getByRole('table', { name: 'Pendientes de facturar' }).getByRole('button', { name: 'Preparar factura' }).first()).toBeVisible();
  await expect(page.getByRole('table', { name: 'Facturas de este contrato' })).toContainText('508,20 €');
});

test('the order is sent to the supplier by email with its PDF', async ({ page, request }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const supplier = `E2E Correo ${stamp}`;
  const to = `e2e-${stamp}@proveedor.example`;
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/proveedores');
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(supplier);
  await page.getByRole('dialog').getByLabel('Email').fill(to);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(supplier);

  await page.goto('/compras');
  await page.getByRole('button', { name: 'Nuevo pedido' }).click();
  await pick(page, 'Proveedor', supplier, true, supplier);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^PC-\d{5}$/);
  const code = await page.getByRole('heading', { level: 1 }).innerText();
  // Without lines there is nothing to send.
  await expect(page.getByRole('button', { name: 'Enviar por email' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Añadir línea' }).click();
  await pick(page, 'Recambio', 'PAS-FRE-01', true);
  await page.getByRole('dialog').getByLabel('Cantidad').fill('2');
  await page.getByRole('dialog').getByLabel('Coste unitario sin IVA (€)').fill('20');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await page.getByRole('button', { name: 'Enviar por email' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByLabel('Email del proveedor')).toHaveValue(to);
  await expect(form.getByLabel('Mensaje')).toHaveValue(new RegExp(`pedido ${code}`));
  await form.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText(`Email a ${to}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Volver a enviar por email' })).toBeVisible();

  const mailpit = `http://127.0.0.1:8025/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`;
  await expect.poll(async () => (await (await request.get(mailpit)).json()).messages.map((m: { Subject: string; Attachments: number }) => [m.Subject.split(' de ')[0], m.Attachments]), { timeout: 15_000 }).toEqual([[`Pedido ${code}`, 1]]);
});
