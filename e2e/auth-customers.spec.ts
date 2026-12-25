import { expect, test, type Page } from '@playwright/test';

// It uses the demo users from `pnpm db:seed`.
const password = process.env.SEED_PASSWORD ?? 'motorops-demo';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo');
}

test('the front desk sees and creates customers only from its workshop', async ({ page }) => {
  await login(page, 'recepcion@norte.motorops.test');
  await page.getByRole('link', { name: 'Clientes' }).click();
  await expect(page.getByRole('cell', { name: 'Lucía Ejemplo Pérez' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Autoescuela Demo Sur' })).toHaveCount(0);

  const name = `Cliente E2E ${Date.now()}`;
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  // Validation in the browser with the API's schema: error under each field, without calling the API.
  await page.getByRole('dialog').getByLabel('Email').fill('no-es-un-email');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByLabel('Nombre o razón social')).toHaveAccessibleDescription('Obligatorio');
  await expect(page.getByRole('dialog').getByLabel('Email')).toHaveAccessibleDescription('Email no válido');
  await page.getByLabel('Nombre o razón social').fill(name);
  await page.getByRole('dialog').getByLabel('Email').fill('e2e@example.test');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cliente creado.')).toBeVisible();
  await page.getByLabel('Buscar clientes').fill(name);
  await page.getByLabel('Buscar clientes').press('Enter');
  await expect(page.getByRole('cell', { name })).toBeVisible();
});

test('the mechanic has no access to customers', async ({ page }) => {
  await login(page, 'mecanico@norte.motorops.test');
  await expect(page.getByRole('link', { name: 'Clientes' })).toHaveCount(0);
  await page.goto('/clientes');
  await expect(page.getByText('Tu rol no tiene acceso')).toBeVisible();
});

test('a user of two workshops switches workshop and signs out', async ({ page }) => {
  await login(page, 'gerente@motorops.test');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo Norte');
  await page.getByLabel('Taller').selectOption({ label: 'Taller Demo Sur' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo Sur');
  await page.getByRole('link', { name: 'Clientes' }).click();
  await expect(page.getByRole('cell', { name: 'Autoescuela Demo Sur' })).toBeVisible();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('if the session expires with a half-filled form, one signs in again on top and it is saved in the same workshop', async ({ page }) => {
  await login(page, 'gerente@motorops.test');
  // It is not the workshop they enter by default: on returning, it has to stay in this one.
  await page.getByLabel('Taller').selectOption({ label: 'Taller Demo Sur' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo Sur');
  await page.goto('/clientes');
  const name = `Cliente E2E ${Date.now()}`;
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre o razón social').fill(name);
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Guardar' }).click();

  const gate = page.getByRole('dialog', { name: 'Tu sesión ha caducado' });
  await gate.getByRole('button', { name: 'Ahora no' }).click();
  await expect(page.getByText('Lo escrito sigue aquí')).toBeVisible();
  await expect(page.getByLabel('Nombre o razón social')).toHaveValue(name);

  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(gate.getByLabel('Email')).toHaveValue('gerente@motorops.test');
  await gate.getByLabel('Contraseña').fill('no-es-esta');
  await gate.getByRole('button', { name: 'Entrar' }).click();
  await expect(gate.getByLabel('Contraseña')).toHaveAccessibleDescription('Email o contraseña incorrectos.');
  await gate.getByLabel('Contraseña').fill(password);
  await gate.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Cliente creado.')).toBeVisible();
  await expect(page.getByLabel('Taller')).toContainText('Taller Demo Sur');
  await page.getByLabel('Buscar clientes').fill(name);
  await expect(page.getByRole('cell', { name })).toBeVisible();
});
