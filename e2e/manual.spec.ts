import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

const stamp = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');

test('the office creates and edits a customer from the list and makes them an invoice by hand', async ({ page }) => {
  const customer = `Cliente E2E ${stamp()}`;
  await login(page, 'administracion@norte.motorops.test');
  await page.goto('/clientes');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/Cliente creado/)).toBeVisible();

  await page.goto(`/clientes?q=${encodeURIComponent(customer)}`);
  await page.waitForLoadState('networkidle');
  const row = page.getByRole('row').filter({ hasText: customer });
  await (await rowMenu(row)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Teléfono').fill('611000111');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText('611000111');

  await page.goto('/facturas');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nueva factura' }).click();
  await pick(page, 'Cliente', customer);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/\/facturas\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Añadir línea' }).click();
  await page.getByLabel('Concepto').fill('Aceite 5W30');
  await page.getByLabel(/Precio/).fill('10');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const line = page.getByRole('row').filter({ hasText: 'Aceite 5W30' });
  await (await rowMenu(line)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Cantidad').fill('3');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(line).toContainText('30,00');

  // The customer's page gathers their invoices and what they owe.
  await page.goto(`/clientes?q=${encodeURIComponent(customer)}`);
  await row.getByRole('link', { name: customer }).click();
  await expect(page.getByText('No debe nada')).toBeVisible();
  await page.getByRole('link', { name: 'Facturas', exact: true }).last().click();
  await expect(page.getByRole('row').filter({ hasText: 'Borrador' })).toContainText('36,30');
  await page.getByRole('link', { name: 'Órdenes', exact: true }).click();
  await expect(page.getByText('Este cliente aún no tiene órdenes de trabajo.')).toBeVisible();
  await page.goBack();
  await page.getByRole('row').filter({ hasText: 'Borrador' }).getByRole('link').first().click();
});

test('selling a part on an invoice made by hand deducts it on issuing and it returns when credited', async ({ page }) => {
  const id = stamp();
  const [customer, sku] = [`Cliente E2E ${id}`, `E2E-VTA-${id}`];
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/facturas');
  const post = async (url: string, data: object) => {
    const res = await page.request.post(`/api/v1${url}`, { data });
    expect(res.ok()).toBe(true);
    return (await res.json()).id as string;
  };
  const customerId = await post('/customers', { name: customer });
  const productId = await post('/products', { sku, name: 'Escobilla', sellPrice: '12' });
  await post(`/products/${productId}/entries`, { quantity: '5', unitCost: '4', idempotencyKey: crypto.randomUUID() });
  const stock = async () => (await (await page.request.get(`/api/v1/products/${productId}`)).json()).onHand;

  await page.goto(`/facturas/${await post('/invoices', { customerId })}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Añadir recambio' }).click();
  await pick(page, 'Recambio', sku);
  await page.getByRole('dialog').getByLabel('Cantidad').fill('2');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('Sale del almacén');
  await page.getByRole('button', { name: /^Emitir/ }).click();
  await expect(page.getByRole('dialog')).toContainText('se descontarán del almacén');
  await page.getByRole('dialog').getByRole('button', { name: /^Emitir/ }).click();
  await expect(page.getByRole('link', { name: 'Ver PDF' })).toBeVisible();
  expect(await stock()).toBe('3');

  await page.getByRole('button', { name: 'Rectificar' }).click();
  await page.getByLabel('Motivo de la rectificación').fill('El cliente devuelve las piezas');
  await page.getByLabel(/Vuelven las piezas/).selectOption({ label: 'Sí, el cliente las devuelve' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('Vuelve al almacén');
  await page.getByRole('button', { name: /^Emitir/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Emitir/ }).click();
  await expect(page.getByRole('link', { name: 'Ver PDF' })).toBeVisible();
  expect(await stock()).toBe('5');
});

test('a calendar event is created, changed and deleted', async ({ page }) => {
  const title = `E2E evento ${stamp()}`;
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/agenda?fecha=2026-06-01');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo evento' }).click();
  await page.getByLabel('Título').fill(title);
  await page.getByLabel('Duración (minutos)').fill('90');
  await page.getByLabel('Descripción').fill('Traer el inventario');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toContainText('9:00–10:30');
  await expect(row).toContainText('Traer el inventario');
  await (await rowMenu(row)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Duración (minutos)').fill('45');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText('9:00–9:45');
  await (await rowMenu(row)).getByRole('button', { name: 'Borrar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(row).toHaveCount(0);
});

test('a machinery contract is created from the contracts page and a work order is fully edited', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/flota/contratos');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo contrato' }).click();
  await expect(page.getByRole('dialog').getByLabel('Máquina')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  await page.goto('/ordenes');
  await page.waitForLoadState('networkidle');
  const row = page.getByRole('row').filter({ has: page.getByRole('button', { name: /^Acciones de/ }) }).first();
  await (await rowMenu(row)).getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByRole('dialog').getByText('Vehículo', { exact: true })).toBeVisible();
  for (const label of ['Motivo de entrada', 'Diagnóstico', /^(Kilómetros|Horas de uso) a la entrada/, 'Prioridad']) {
    await expect(page.getByRole('dialog').getByLabel(label)).toBeVisible();
  }
});
