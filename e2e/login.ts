import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

const password = process.env.SEED_PASSWORD ?? 'motorops-demo';
// test-results is emptied at the start of each run: sessions are only reused within the same run.
const dir = 'test-results/.auth';

/** Only one manages to create the file, even if several arrive at once. */
const first = (lock: string) => {
  mkdirSync(dir, { recursive: true });
  try {
    writeFileSync(lock, '', { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
};

/**
 * Signs in as `email`, reusing the session from the first time in this run. That way the suite does not hit the
 * limit of 5 sign-ins per account every 15 minutes (signing in through the form is tested in auth-customers).
 * Specs run in parallel: the first to arrive signs in and the others wait for its session.
 * The session is shared between specs: do not press "Salir" (Sign out) with these accounts, it would close everyone else's session.
 */
export async function login(page: Page, email: string) {
  const file = `${dir}/${email}.json`;
  await page.context().clearCookies();
  if (!first(`${dir}/${email}.lock`)) await expect.poll(() => existsSync(file), { timeout: 20_000 }).toBe(true).catch(() => {});
  if (existsSync(file)) {
    await page.context().addCookies(JSON.parse(readFileSync(file, 'utf8')));
    await page.goto('/');
    if (!page.url().endsWith('/login')) {
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo');
      return;
    }
  }
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Taller Demo');
  writeFileSync(`${file}.tmp`, JSON.stringify(await page.context().cookies()));
  renameSync(`${file}.tmp`, file); // in one go: nobody reads a half-written session
}
