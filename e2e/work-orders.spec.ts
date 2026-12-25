import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { openCustomer } from './open-customer.js';
import { pick } from './pick.js';


/** Tomorrow's date in Madrid, "YYYY-MM-DD". */
const tomorrow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(Date.now() + 86_400_000);

test('reception → diagnosis → approval → work', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, "0"); // parallel workers: Date.now() coincided
  const customer = `Cliente E2E ${stamp}`;
  const plate = `${stamp}OTE`;
  const day = tomorrow();

  // Front desk: customer, vehicle and appointment for tomorrow.
  await login(page, 'recepcion@norte.motorops.test');
  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await openCustomer(page, customer);
  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(plate);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('Ibiza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('link', { name: plate }).click();
  await expect(page.getByRole('heading', { name: plate })).toBeVisible();

  await page.getByRole('button', { name: 'Dar cita' }).click();
  await page.getByLabel('Inicio').fill(`${day}T10:00`);
  await page.getByLabel('Fin').fill(`${day}T11:00`);
  await page.getByLabel('Motivo').fill('Ruido al frenar');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cita creada.')).toBeVisible();

  // The appointment shows at 10:00 workshop time and is received: it opens the work order.
  await page.goto(`/agenda?fecha=${day}`);
  const row = page.getByRole('row').filter({ hasText: plate });
  await expect(row).toContainText('10:00–11:00');
  await row.getByRole('button', { name: 'Recepcionar' }).click();
  await expect(page.getByRole('heading', { name: /^OT-\d{5}$/ })).toBeVisible();
  const url = page.url();
  const status = page.locator('header [data-slot="badge"]');
  await expect(status).toHaveText('Borrador');
  await page.getByRole('button', { name: 'Pasar a diagnóstico' }).click();
  await expect(status).toHaveText('Diagnóstico');

  // Workshop manager: diagnosis, task, assignment and approval request.
  await login(page, 'jefe@norte.motorops.test');
  await page.goto(url);
  await page.getByRole('button', { name: 'Escribir diagnóstico' }).click();
  await page.getByLabel('Diagnóstico').fill('Pastillas delanteras gastadas');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Pastillas delanteras gastadas')).toBeVisible();
  await page.getByRole('button', { name: 'Añadir tarea' }).click();
  await page.getByLabel('Descripción').fill('Cambiar pastillas delanteras');
  await page.getByLabel('Minutos estimados').fill('60');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Sin aprobar' })).toBeVisible();
  await page.getByRole('button', { name: 'Asignar', exact: true }).click();
  await pick(page, 'Trabajador', 'Mario Mecánico');
  await page.getByLabel('Tarea').selectOption({ label: 'Cambiar pastillas delanteras' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Mario Mecánico' })).toBeVisible();
  await page.getByRole('button', { name: 'Pedir aprobación' }).click();
  await expect(status).toHaveText('Pendiente de aprobación');

  // The front desk records the customer's approval.
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto(url);
  await page.getByRole('button', { name: 'Registrar aprobación' }).click();
  await page.getByLabel('Nota (opcional)').fill('Aceptado por teléfono');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('cell', { name: 'Aprobada' })).toBeVisible();
  await expect(page.getByText('Aceptado por teléfono')).toBeVisible();

  // The manager starts the work; the mechanic sees their work order and starts the task.
  await login(page, 'jefe@norte.motorops.test');
  await page.goto(url);
  await page.getByRole('button', { name: 'Empezar trabajos' }).click();
  await expect(status).toHaveText('En curso');

  await login(page, 'mecanico@norte.motorops.test');
  await page.getByRole('link', { name: 'Órdenes de trabajo' }).click();
  await page.getByRole('row').filter({ hasText: plate }).getByRole('link').first().click();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH'); // Reloading earlier would cancel it.
  await page.getByLabel('Estado de Cambiar pastillas delanteras').selectOption('IN_PROGRESS');
  await saved;
  await page.reload();
  await expect(page.getByLabel('Estado de Cambiar pastillas delanteras')).toHaveValue('IN_PROGRESS');
  await expect(page.getByRole('button', { name: 'Poner en espera' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pasar a control de calidad' })).toHaveCount(0);
});

test('receiving in a single form a vehicle that had never come and one that is already there', async ({ page }) => {
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const plate = `${stamp}RCP`;
  await login(page, 'recepcion@norte.motorops.test');
  await page.goto('/ordenes');
  await page.getByRole('button', { name: 'Recibir vehículo' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Matrícula').fill(plate.toLowerCase());
  await expect(form.getByText('Es la primera vez que viene')).toBeVisible();
  await form.getByLabel('Marca').fill('Seat');
  await form.getByLabel('Modelo').fill('Ibiza');
  await form.getByLabel('Motivo de entrada').fill('Pierde aceite');
  await form.getByRole('button', { name: 'Abrir la orden' }).click();
  await expect(form.getByText('Elige el cliente o da de alta uno nuevo')).toBeVisible();
  await form.getByLabel('Fecha prometida').fill(`${tomorrow()}T18:30`);
  await form.getByRole('button', { name: 'Es un cliente nuevo' }).click();
  await form.getByLabel('Nombre o razón social').fill(`Cliente E2E ${stamp}`);
  await form.getByRole('button', { name: 'Abrir la orden' }).click();
  const heading = page.getByRole('heading', { name: /^OT-\d{5}$/ });
  await expect(heading).toBeVisible();
  const code = await heading.innerText();
  await expect(page.getByText(/18:30/).first()).toBeVisible();

  // The second time the plate is enough, and it warns of the order that is still open.
  await page.goto('/ordenes');
  await page.getByRole('button', { name: 'Recibir vehículo' }).click();
  await form.getByLabel('Matrícula').fill(plate);
  await expect(form.getByText(`Cliente E2E ${stamp}`)).toBeVisible();
  await expect(form.getByRole('link', { name: code })).toBeVisible();
  await expect(form.getByLabel('Marca')).toHaveCount(0);
});
