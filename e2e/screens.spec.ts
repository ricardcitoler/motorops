import { expect, type Page, test } from '@playwright/test';
import { login } from './login';

/**
 * Goes through every screen in the menu, and the first record of each list, looking for what the naked eye misses: text with little
 * contrast or fields without a name (axe), clipped text and pages wider than the screen. A new screen gets in by itself by being in the menu.
 */
const AXE = require.resolve('axe-core/axe.min.js');
const ID = /[0-9a-f]{8}-[0-9a-f-]{27}/;

async function screens(page: Page, english: boolean) {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: english ? 'Main' : 'Principal' });
  await expect(nav.getByRole('link').first()).toBeAttached();
  const menu = await nav.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
  expect(menu.length).toBeGreaterThan(15);
  return [...menu, '/agenda?vista=semana', '/planificacion?vista=semana', '/ordenes?vista=tablero', '/facturas/sin-facturar', '/flota/contratos', '/flota/disponibilidad', '/mi-cuenta'];
}

/** What looks wrong on the open page. */
function layoutProblems() {
  const width = document.documentElement.clientWidth;
  const wide = document.documentElement.scrollWidth - width;
  const found = wide > 0 ? [`la página se sale ${wide} px`] : [];
  for (const e of document.querySelectorAll<HTMLElement>('main *')) {
    const box = e.getBoundingClientRect();
    const style = getComputedStyle(e);
    if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden' || e.closest('.sr-only, svg') || !e.innerText?.trim()) continue;
    const text = e.innerText.trim().replace(/\s+/g, ' ').slice(0, 50);
    // What is cut with an ellipsis or scrolled with a finger is done on purpose.
    const clips = ['hidden', 'clip'].includes(style.overflowX) && style.textOverflow !== 'ellipsis';
    if (clips && e.scrollWidth > e.clientWidth + 1) found.push(`cortado: ${text}`);
    if (e.children.length || e.closest('[data-slot=table-container], .overflow-x-auto, .overflow-auto, .truncate')) continue;
    if (box.right > width + 1 || box.left < -1) found.push(`fuera de la pantalla: ${text}`);
    if (style.overflowX === 'visible' && style.display !== 'inline' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2) found.push(`no cabe en su caja: ${text}`);
  }
  return [...new Set(found)];
}

async function axeProblems(page: Page) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: typeof import('axe-core') }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.any[0]?.data?.contrastRatio ?? ''}: ${n.html.slice(0, 160)}`));
  });
}

const VIEWS = [
  { name: 'móvil', width: 390, height: 844, dark: false },
  { name: 'móvil en inglés', width: 390, height: 844, dark: false, english: true },
  { name: 'ordenador', width: 1280, height: 800, dark: false },
  { name: 'ordenador en oscuro', width: 1280, height: 800, dark: true },
  { name: 'ordenador en inglés', width: 1280, height: 800, dark: false, english: true },
];
const PARTS = 2;

for (const view of VIEWS)
  for (let part = 0; part < PARTS; part++)
    test(`screens are readable and fit, on ${view.name} (${part + 1} of ${PARTS})`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.addInitScript((theme) => localStorage.setItem('theme', theme), view.dark ? 'dark' : 'light');
      await login(page, 'admin@norte.motorops.test');
      if (view.english) await page.context().addCookies([{ name: 'locale', value: 'en', url: new URL(page.url()).origin }]);
      const problems: Record<string, string[]> = {};
      const look = async (path: string) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        const found = [...(await page.evaluate(layoutProblems)), ...(await axeProblems(page))];
        if (found.length) problems[path.replace(ID, '…')] = found;
      };
      const all = await screens(page, !!view.english); // on a phone the menu is closed: it is read before shrinking the window
      await page.setViewportSize(view);
      for (const path of all.filter((_, i) => i % PARTS === part)) {
        await look(path);
        const base = path.split('?')[0];
        const links = await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
        const record = links.find((h) => h.startsWith(`${base === '/' ? '-' : base}/`) && ID.test(h) && !h.includes('/api/'));
        if (record && base === path) await look(record);
      }
      expect(problems).toEqual({});
    });
