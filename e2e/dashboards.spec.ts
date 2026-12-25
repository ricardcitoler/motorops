import { expect, test } from '@playwright/test';
import { login } from './login.js';
import { rowMenu } from './row-menu.js';

test('a user creates their dashboard, adds a custom chart, edits it, moves it and removes it', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  await page.goto('/analitica');

  // Customising copies the general analytics into a dashboard of one's own.
  await page.getByRole('button', { name: 'Personalizar' }).click();
  let modal = page.getByRole('dialog');
  await modal.getByLabel('Nombre').fill('E2E Mi panel');
  await modal.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Panel creado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'E2E Mi panel' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Imputado sobre presencia' })).toBeVisible();

  // An empty one, with a custom chart.
  await page.getByRole('button', { name: 'Nuevo panel' }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('Nombre').fill('E2E Cobros');
  await modal.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Este panel está vacío')).toBeVisible();

  const add = async (dataset: string, chart: string, title: string) => {
    await page.getByRole('button', { name: 'Añadir gráfico' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Datos', { exact: true }).selectOption({ label: dataset });
    await form.getByLabel('Tipo de gráfico').selectOption({ label: chart });
    await form.getByLabel('Título').fill(title);
    await expect(form.getByRole('region', { name: 'Vista previa' })).not.toContainText('Calculando');
    return form;
  };
  let form = await add('Cobros', 'Columnas', 'E2E Cobrado');
  await form.getByLabel('Dividir por').selectOption({ label: 'Forma de pago' });
  await expect(form.getByRole('region', { name: 'Vista previa' }).getByRole('listitem').filter({ hasText: 'Transferencia' })).toBeVisible();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Gráfico añadido')).toBeVisible();
  form = await add('Existencias del almacén', 'Cifra', 'E2E Almacén');
  await form.getByRole('button', { name: 'Guardar' }).click();

  const cards = page.getByRole('main').getByRole('region', { name: /^E2E/ });
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toHaveAccessibleName('E2E Cobrado');
  await expect(cards.nth(1)).toContainText('Datos de ahora mismo');

  // Editing keeps what was chosen and changes the type.
  await (await rowMenu(cards.nth(0))).getByRole('button', { name: 'Editar gráfico' }).click();
  form = page.getByRole('dialog');
  await expect(form.getByLabel('Dividir por')).toHaveValue('method');
  await form.getByLabel('Tipo de gráfico').selectOption({ label: 'Tabla' });
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(cards.nth(0).getByRole('table')).toBeVisible();

  await (await rowMenu(cards.nth(1))).getByRole('button', { name: 'Mover antes' }).click();
  await expect(cards.nth(0)).toHaveAccessibleName('E2E Almacén');

  await (await rowMenu(cards.nth(0))).getByRole('button', { name: 'Quitar del panel' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Quitar del panel' }).click();
  await expect(cards).toHaveCount(1);
});

test('a shared dashboard is seen by another user, who cannot change it nor see data their role does not allow', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  // From the page, with its cookie: `page.request` does not send a Secure cookie over http.
  const post = (path: string, data: unknown) =>
    page.evaluate(async ([path, body]) => {
      const res = await fetch(`/api/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    }, [path, JSON.stringify(data)]);
  const { id } = await post('/dashboards', { name: 'E2E Compartido', from: 'empty' });
  const stat = (dataset: string, measure: string) => ({ kind: 'chart', title: `E2E ${measure}`, span: 3, chart: 'stat', query: { dataset, measure, groupBy: null } });
  await post(`/dashboards/${id}/widgets`, stat('workOrders', 'count'));
  await post(`/dashboards/${id}/widgets`, stat('workSessions', 'laborCost'));
  await page.goto(`/analitica?panel=${id}`);
  await page.getByRole('button', { name: 'Acciones de E2E Compartido' }).click();
  await page.getByRole('button', { name: 'Compartir con el taller' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Compartir con el taller' }).click();
  await expect(page.getByText('Compartido con el taller.')).toBeVisible();

  await login(page, 'jefe@norte.motorops.test');
  await page.goto(`/analitica?panel=${id}`);
  await expect(page.getByText(/Panel compartido por/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Añadir gráfico' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'E2E count' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'E2E laborCost' })).toContainText('Tu rol no puede ver estos datos.');
});
