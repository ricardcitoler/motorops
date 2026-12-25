import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { openCustomer } from './open-customer.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

/** Date of the day after tomorrow in Madrid, "YYYY-MM-DD". */
const inTwoDays = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(Date.now() + 2 * 86_400_000);

test('customer, vehicle, appointment and task are edited without redoing them', async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, "0"); // parallel workers: Date.now() coincided
  const customer = `Cliente E2E ${stamp}`;
  const plate = `${stamp}EDT`;
  const day = inTwoDays();
  const edit = () => page.getByRole('button', { name: 'Editar', exact: true });

  await login(page, 'admin@norte.motorops.test');
  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByLabel('NIF/CIF').fill('B12345678');
  await page.getByLabel('Teléfono').fill('600000000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await openCustomer(page, customer);

  // Customer: changes the phone and address; emptying the tax ID clears it.
  await edit().click();
  await page.getByLabel('Teléfono').fill('611222333');
  await page.getByLabel('NIF/CIF').fill('');
  await page.getByLabel('Dirección de facturación').fill('Calle Mayor 1, Madrid');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cliente actualizado.')).toBeVisible();
  await expect(page.getByText('611222333')).toBeVisible();
  await expect(page.getByText('Calle Mayor 1, Madrid')).toBeVisible();
  await expect(page.locator('dl > div').filter({ hasText: 'NIF/CIF' }).filter({ visible: true })).toContainText('—');

  // Vehicle: kilometres and model.
  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(plate);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('Ibiza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('link', { name: plate }).click();
  await expect(page.getByRole('heading', { name: plate })).toBeVisible();
  await edit().click();
  await page.getByLabel('Modelo').fill('Arona');
  await page.getByLabel('Kilómetros').fill('45000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Vehículo actualizado.')).toBeVisible();
  await expect(page.getByText('Seat Arona')).toBeVisible();
  await expect(page.getByText('45.000')).toBeVisible();

  // Appointment: its time is moved from the calendar.
  await page.getByRole('button', { name: 'Dar cita' }).click();
  await page.getByLabel('Inicio').fill(`${day}T10:00`);
  await page.getByLabel('Fin').fill(`${day}T11:00`);
  await page.getByLabel('Motivo').fill('Revisión');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cita creada.')).toBeVisible();
  await page.goto(`/agenda?fecha=${day}`);
  const appointment = page.getByRole('row').filter({ hasText: plate });
  await (await rowMenu(appointment)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Inicio').fill(`${day}T12:00`);
  await page.getByLabel('Fin').fill(`${day}T13:30`);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(appointment).toContainText('12:00–13:30');

  // Task: description and estimate.
  await page.goto('/vehiculos');
  await page.getByLabel('Buscar vehículos').fill(plate);
  await page.getByLabel('Buscar vehículos').press('Enter');
  await page.getByRole('link', { name: plate }).click();
  await page.getByRole('button', { name: 'Abrir OT' }).click();
  await page.getByLabel('Motivo de entrada').fill('Revisión anual');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: /^OT-\d{5}$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir tarea' }).click();
  await page.getByLabel('Descripción').fill('Cambio de aceite');
  await page.getByLabel('Minutos estimados').fill('30');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const task = page.getByRole('row').filter({ hasText: 'Cambio de aceite' });
  await (await rowMenu(task)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Descripción').fill('Cambio de aceite y filtro');
  await page.getByLabel('Minutos estimados').fill('45');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Cambio de aceite y filtro' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Cambio de aceite y filtro' })).toContainText('45 min');
});

test('the administrator edits and retires an employee and a product', async ({ page }) => {
  const code = `E2E${Date.now().toString().slice(-5)}`;
  const sku = `E2E-${Date.now().toString(36).toUpperCase()}`;
  await login(page, 'admin@norte.motorops.test');

  await page.getByRole('link', { name: 'Trabajadores' }).click();
  await page.getByRole('button', { name: 'Nuevo trabajador' }).click();
  await page.getByLabel('Código').fill(code);
  await page.getByLabel('Nombre').fill('Trabajador E2E');
  await page.getByLabel('Coste por hora (€)').fill('20');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const row = page.getByRole('row').filter({ hasText: code });
  await (await rowMenu(row)).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Nombre').fill('Trabajador E2E editado');
  await page.getByLabel('Coste por hora (€)').fill('22.75');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText('Trabajador E2E editado');
  await expect(row).toContainText('22,75');
  await (await rowMenu(row)).getByRole('button', { name: 'Dar de baja' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dar de baja' }).click();
  await expect(row).toContainText('Inactivo');
  await (await rowMenu(row)).getByRole('button', { name: 'Reactivar' }).click();
  await expect(row).toContainText('Activo');

  await page.getByRole('link', { name: 'Inventario' }).click();
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Descripción').fill('Filtro E2E');
  await page.getByLabel('Precio de venta sin IVA (€)').fill('10');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: sku })).toBeVisible();
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Precio de venta sin IVA (€)').fill('12.5');
  await page.getByLabel('Precio de compra').fill('10');
  await page.getByLabel('Marca').fill('Mann-Filter');
  await pick(page, 'Proveedor', 'Recambios Ejemplo');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Producto actualizado.')).toBeVisible();
  await expect(page.locator('dl > div').filter({ hasText: 'Precio de venta' })).toContainText('12,50');
  // The margin comes from the purchase price: buying at €10 and selling at 12.50 is 25 %.
  await expect(page.locator('dl > div').filter({ hasText: 'Margen' })).toContainText('25,0 %');
  // Make, model and supplier go under the part's title.
  await expect(page.locator('div:has(> div > h1) + p')).toContainText('Mann-Filter');
  await expect(page.locator('div:has(> div > h1) + p')).toContainText('de Recambios Ejemplo');
  await page.getByRole('button', { name: 'Dar de baja' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dar de baja' }).click();
  await page.getByRole('button', { name: 'Reactivar' }).click();
  await expect(page.getByRole('button', { name: 'Dar de baja' })).toBeVisible();
});
