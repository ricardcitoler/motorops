import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { openCustomer } from './open-customer.js';
import { pick } from './pick.js';
import { rowMenu } from './row-menu.js';

// Full flow from the spec: customer/vehicle → work order → accepted quote → work → consumption → closing →
// PDF invoice → test email (Mailpit) → payment.
test('from the work order to the payment, with a quote, a PDF invoice and email', async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, "0"); // parallel workers: Date.now() coincided
  const customer = `Cliente E2E ${stamp}`;
  const email = `e2e-${stamp}@clientes.test`;
  const plate = `${stamp}FAC`;

  await login(page, 'admin@norte.motorops.test');

  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(customer);
  await page.getByRole('dialog').getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await openCustomer(page, customer);
  await page.getByRole('button', { name: 'Añadir vehículo' }).click();
  await page.getByLabel('Matrícula').fill(plate);
  await page.getByLabel('Marca').fill('Seat');
  await page.getByLabel('Modelo').fill('Ibiza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('link', { name: plate }).click();
  await page.getByRole('button', { name: 'Abrir OT' }).click();
  await page.getByLabel('Motivo de entrada').fill('Frena mal');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const status = page.locator('header [data-slot="badge"]');
  await expect(status).toHaveText('Borrador');
  const otUrl = page.url();

  // Diagnosis: a 1 h task and some pads (€48) → €93 + 21 % = €112.53.
  await page.getByRole('button', { name: 'Pasar a diagnóstico' }).click();
  await expect(status).toHaveText('Diagnóstico');
  await page.getByRole('button', { name: 'Añadir tarea' }).click();
  await page.getByLabel('Descripción').fill('Cambiar pastillas delanteras');
  await page.getByLabel('Minutos estimados').fill('60');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Añadir recambio' }).click();
  await pick(page, 'Producto', 'PAS-FRE-01', true);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'PAS-FRE-01' })).toContainText('Reservado');
  await page.getByRole('button', { name: 'Pedir aprobación' }).click();
  await expect(status).toHaveText('Pendiente de aprobación');

  // Quote: prepared from the work order, sent and its acceptance recorded (which approves the work order).
  await page.getByRole('button', { name: 'Preparar presupuesto' }).click();
  await expect(page.getByRole('heading', { name: 'Presupuesto v1' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '112,53 €' })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar al cliente' }).click();
  await expect(page.getByRole('dialog')).toContainText(email);
  await page.getByRole('dialog').getByRole('button', { name: 'Enviar al cliente' }).click();
  // The page refreshes by itself until the worker has sent it.
  await expect(page.getByText(`Email a ${email}`)).toContainText('Enviado', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Registrar aceptación' }).click();
  await page.getByLabel('Acepta', { exact: true }).fill('Cliente E2E');
  await page.getByLabel('Cómo se aceptó').fill('Firma en el mostrador');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Aceptado por Cliente E2E')).toBeVisible();

  // Work: start, finish the task, fit the part, quality control and complete.
  await page.goto(otUrl);
  await expect(status).toHaveText('Aprobada');
  await page.getByRole('button', { name: 'Empezar trabajos' }).click();
  await expect(status).toHaveText('En curso');
  await page.getByLabel('Estado de Cambiar pastillas delanteras').selectOption('DONE');
  const part = page.getByRole('row').filter({ hasText: 'PAS-FRE-01' });
  await part.getByRole('button', { name: 'Montar' }).click();
  await expect(part).toContainText('Montado');
  await page.getByRole('button', { name: 'Pasar a control de calidad' }).click();
  await expect(status).toHaveText('Control de calidad');
  await page.getByRole('button', { name: 'Completar' }).click();
  await expect(status).toHaveText('Completada');

  // Finished and without an invoice: it is on the list, can be set aside with a reason and put back.
  await page.goto(`/facturas/sin-facturar?q=${plate}`);
  const job = page.getByRole('row').filter({ hasText: plate });
  await expect(job).toContainText('En el taller');
  await page.waitForLoadState('networkidle');
  await (await rowMenu(job)).getByRole('button', { name: 'No se cobra' }).click();
  await page.getByRole('dialog').getByLabel('Motivo').fill('Garantía');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Ningún trabajo coincide con la búsqueda.')).toBeVisible();
  await page.getByRole('link', { name: 'No se cobran' }).click();
  await expect(job).toContainText('Garantía');
  await job.getByRole('link').first().click();
  await expect(page.getByText('No se cobra: Garantía')).toBeVisible();
  await page.getByRole('button', { name: 'Sí se cobra' }).click();
  await expect(page.getByText('No se cobra: Garantía')).toBeHidden();

  // Invoice: from the accepted quote, issued and sent by email.
  await page.getByRole('button', { name: 'Preparar factura' }).click();
  await expect(page.getByRole('heading', { name: 'Factura Borrador' })).toBeVisible();
  await page.getByRole('button', { name: `Emitir y enviar a ${email}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: `Emitir y enviar a ${email}` }).click();
  await expect(page.getByRole('heading', { name: /^Factura F\d{4}-\d{5}$/ })).toBeVisible();
  const pdf = await page.request.get(await page.getByRole('link', { name: 'Ver PDF' }).getAttribute('href').then((h) => h!));
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
  // VeriFactu (not sent) and electronic invoice.
  await expect(page.getByRole('heading', { name: 'Registro VeriFactu' })).toBeVisible();
  await expect(page.getByText('No enviado (pruebas locales)')).toBeVisible();
  const xml = await page.request.get(await page.getByRole('link', { name: 'Facturae (XML)' }).getAttribute('href').then((h) => h!));
  expect(await xml.text()).toContain('<SchemaVersion>3.2.2</SchemaVersion>');

  // The worker sends it to Mailpit with the PDF attached.
  await expect
    .poll(async () => {
      const res = await page.request.get(`http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
      const { messages } = (await res.json()) as { messages: { Attachments: number }[] };
      return messages[0]?.Attachments ?? 0;
    }, { timeout: 30_000 })
    .toBe(1);
  await expect(async () => {
    await page.reload();
    await expect(page.getByText('Enviado', { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  // Partial payment and then the rest.
  await page.getByRole('button', { name: 'Registrar cobro' }).click();
  await page.getByLabel('Importe (€)').fill('50');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cobro parcial')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar cobro' }).click();
  await expect(page.getByLabel('Importe (€)')).toHaveValue('62.53');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Pagada', { exact: true })).toBeVisible();
});
