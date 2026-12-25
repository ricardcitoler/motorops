import { expect, test } from '@playwright/test';
import { login } from './login';

test('the screens comply with their content policy, and nothing can be loaded from or sent to another address', async ({ page }) => {
  test.setTimeout(120_000);
  const blocked: string[] = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && blocked.push(`${page.url()}: ${m.text()}`));
  await login(page, 'admin@norte.motorops.test');
  for (const path of ['/', '/ordenes', '/agenda', '/analitica', '/clientes/importar', '/wiki', '/ajustes']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  expect(blocked).toEqual([]);

  // The browser cuts it before it leaves: that address does not exist.
  const tried = await page.evaluate(async () => {
    const seen: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) => seen.push(e.effectiveDirective));
    await fetch('https://otra.invalid/robo').catch(() => {});
    for (const [tag, attr] of [['img', 'src'], ['script', 'src']] as const) {
      const el = document.createElement(tag);
      el.setAttribute(attr, 'https://otra.invalid/x');
      await new Promise((r) => ((el.onerror = r), document.body.append(el)));
    }
    await new Promise((r) => setTimeout(r, 200));
    return seen;
  });
  expect(tried).toEqual(['connect-src', 'img-src', 'script-src-elem']);
});

test("the contract's PDF is still shown inside its page and the rest cannot be embedded", async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  const { items } = await (await page.request.get('/api/v1/fleet/contracts')).json();
  const pdf = await page.request.get(`/api/v1/fleet/contracts/${items[0].id}/pdf`);
  expect(pdf.headers()['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(pdf.headers()['content-security-policy']).not.toContain("frame-ancestors 'none'");
  expect((await page.request.get('/login')).headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});
