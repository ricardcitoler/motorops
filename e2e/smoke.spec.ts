import { expect, test } from '@playwright/test';
import { login } from './login.js';

test('without a session, the web app leads to the sign-in page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});

test('the API answers healthy', async ({ request }) => {
  const res = await request.get(`${process.env.API_URL ?? 'http://localhost:3001'}/api/v1/health`);
  expect(await res.json()).toEqual({ status: 'ok', database: 'up' });
});

test('the language picker switches the sign-in page to Catalan', async ({ page }) => {
  await page.goto('/login');
  // Before hydrating, the select changes without telling React.
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Idioma').selectOption('ca');
  await expect(page.getByLabel('Contrasenya')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
});

test('if the server does not answer, the form says so and does not hang', async ({ page }) => {
  await page.route('**/api/v1/auth/login', (route) => route.abort());
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email').fill('nadie@ejemplo.test');
  await page.getByLabel('Contraseña').fill('contrasena-ficticia');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('El servidor no responde')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
});

test('an address that does not exist says so, offers a way out and lets you repair the machine', async ({ page }) => {
  await page.goto('/no/existe');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/');
  const machine = page.getByRole('button', { name: 'toca la rueda azul' });
  await expect(machine.locator('[data-lamp=wait]')).toBeVisible();
  await machine.click();
  // The light turns green when the wheel and its nut are in place.
  await expect(page.locator('[data-lamp=on]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'En marcha' })).toBeVisible();
});

test('a record that does not exist keeps the menu', async ({ page }) => {
  await login(page, 'jefe@norte.motorops.test');
  await page.goto('/clientes/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  await expect(page.getByRole('navigation').first()).toBeVisible();
});

test('the application can be installed', async ({ page, request }) => {
  await page.goto('/login');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: 'MotorOps', display: 'standalone', start_url: '/' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()['content-type']).toBe('image/png');
});
