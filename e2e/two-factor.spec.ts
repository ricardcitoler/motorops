import { expect, test } from '@playwright/test';
import { stepAt, totp } from '../apps/api/src/auth/totp.js';
import { login } from './login.js';
import { rowMenu } from './row-menu.js';

const MAIL = `http://localhost:${process.env.DEMO_MAIL_PORT ?? 8025}/api/v1`;

test('enable the second factor, sign in with a code, with a recovery one, and have an administrator remove it', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = `e2e-${Date.now()}@norte.motorops.test`;
  const password = 'contrasena-de-prueba';
  await login(page, 'admin@norte.motorops.test');
  const created = await page.evaluate(
    async (body) => (await fetch('/api/v1/memberships', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status,
    { email, name: 'E2E Segundo Factor', role: 'MECHANIC', password },
  );
  expect(created).toBe(201);

  const context = await browser.newContext();
  const own = await context.newPage();
  const enter = async () => {
    await context.clearCookies();
    await own.goto('/login');
    await own.getByLabel('Email').fill(email);
    await own.getByLabel('Contraseña').fill(password);
    await own.getByRole('button', { name: 'Entrar' }).click();
  };
  const heading = own.getByRole('heading', { level: 1 });
  await enter();
  await expect(heading).toContainText('Taller Demo');

  await own.goto('/mi-cuenta');
  await expect(own.getByText('Sin activar')).toBeVisible();
  await own.getByRole('button', { name: 'Activar' }).click();
  const panel = own.getByRole('dialog');
  await panel.getByLabel('Contraseña actual').fill(password);
  await panel.getByRole('button', { name: 'Continuar' }).click();
  await expect(panel.getByRole('img', { name: 'Código QR' })).toBeVisible();
  await own.screenshot({ path: 'test-results/2fa-qr.png' });
  const secret = (await panel.locator('code').innerText()).replaceAll(' ', '');
  await panel.getByLabel('Código', { exact: true }).fill(totp(secret, stepAt(Date.now())));
  await panel.getByRole('button', { name: 'Activar' }).click();
  await expect(panel.getByRole('listitem')).toHaveCount(10);
  const codes = await panel.getByRole('listitem').allInnerTexts();
  await own.screenshot({ path: 'test-results/2fa-codigos.png' });
  await panel.getByRole('button', { name: 'Ya los he guardado' }).click();
  await expect(own.getByText('Te quedan 10 códigos de recuperación')).toBeVisible();
  await expect(own.getByRole('button', { name: 'Desactivar' })).toBeVisible();
  await own.screenshot({ path: 'test-results/2fa-cuenta.png' });

  // The password alone does not get one in; a wrong code says so and allows another try.
  await enter();
  const code = own.getByLabel('Código', { exact: true });
  await code.fill('ZZZZ-ZZZZ-ZZZZ-ZZZZ');
  await own.screenshot({ path: 'test-results/2fa-login.png' });
  await own.getByRole('button', { name: 'Entrar' }).click();
  await expect(own.getByText('El código no es válido')).toBeVisible();
  // The one after that used to enable it: it has not arrived yet, but one step of drift is allowed.
  await code.fill(totp(secret, stepAt(Date.now()) + 1));
  await own.getByRole('button', { name: 'Entrar' }).click();
  await expect(heading).toContainText('Taller Demo');

  await enter();
  await code.fill(codes[0]);
  await own.getByRole('button', { name: 'Entrar' }).click();
  await expect(heading).toContainText('Taller Demo');

  // The account's owner receives the notices.
  const subjects = async () => {
    const { messages } = (await (await page.request.get(`${MAIL}/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { Subject: string }[] };
    return messages.map((m) => m.Subject).sort();
  };
  await expect.poll(subjects, { timeout: 20_000 }).toEqual(['Has activado el segundo factor en MotorOps', 'Se ha usado un código de recuperación en MotorOps']);

  await page.goto(`/trabajadores?pestana=accesos&q=${encodeURIComponent(email)}`);
  const row = page.getByRole('row').filter({ hasText: email });
  await (await rowMenu(row)).getByRole('button', { name: 'Quitar el segundo factor' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar el segundo factor' }).click();
  await expect(page.getByText('Segundo factor quitado')).toBeVisible();
  await enter();
  await expect(heading).toContainText('Taller Demo');
  await context.close();
});
