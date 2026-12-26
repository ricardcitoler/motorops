import { expect, test, type Page } from '@playwright/test';
import { login } from './login.js';
import { pick } from './pick.js';

/** Bars of an EAN-13 ("101…"), to show them to the fake camera. */
function ean13(code: string) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const flip = (s: string) => s.replace(/[01]/g, (b) => (b === '0' ? '1' : '0'));
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][Number(code[0])];
  const digits = [...code].slice(1).map(Number);
  const left = digits.slice(0, 6).map((d, i) => (parity[i] === 'L' ? L[d] : [...flip(L[d])].reverse().join('')));
  const right = digits.slice(6).map((d) => flip(L[d]));
  return `101${left.join('')}01010${right.join('')}101`;
}

/** Random internal code (prefix 20), with its check digit. */
function randomCode() {
  const body = `20${String(Math.floor(Math.random() * 1e10)).padStart(10, '0')}`;
  const sum = [...body].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

/** Replaces the camera with a canvas showing the code in `show`. */
const fakeCamera = (page: Page) =>
  page.addInitScript(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const draw = () => {
      const c = canvas.getContext('2d')!;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 640, 480);
      c.fillStyle = '#000';
      [...((window as never as { bars?: string }).bars ?? '')].forEach((bar, i) => bar === '1' && c.fillRect(130 + i * 4, 120, 4, 240));
    };
    setInterval(draw, 50);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(20);
  });
const show = (page: Page, code: string | null) => page.evaluate((bars) => void ((window as never as { bars: string }).bars = bars), code ? ean13(code) : '');

test("the camera saves a part's code, counts what arrives and chooses it on a work order", async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const [sku, supplier, code, other] = [`E2E-SC${stamp}`, `E2E Escáner ${stamp}`, randomCode(), randomCode()];
  await fakeCamera(page);
  await login(page, 'jefe@norte.motorops.test');

  await page.getByRole('link', { name: 'Inventario' }).click();
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo producto' });
  await form.getByLabel('SKU').fill(sku);
  await form.getByLabel('Descripción').fill('Pastillas con código');
  await form.getByLabel('Precio de venta sin IVA (€)').fill('30');
  const scanner = page.getByRole('dialog', { name: 'Leer código de barras' });
  await form.getByRole('button', { name: 'Escanear' }).click();
  // Escape closes only the reader, not the form underneath.
  await expect(scanner).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scanner).toHaveCount(0);
  await expect(form.getByLabel('SKU')).toHaveValue(sku);
  await form.getByRole('button', { name: 'Escanear' }).click();
  await show(page, code);
  await expect(form.getByRole('textbox', { name: 'Código de barras' })).toHaveValue(code);
  await expect(scanner).toHaveCount(0);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(sku);
  await show(page, null);

  await page.getByRole('link', { name: 'Compras' }).click();
  await page.getByRole('link', { name: 'Proveedores' }).click();
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(supplier);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(supplier);
  await page.getByRole('link', { name: 'Compras' }).click();
  await page.getByRole('button', { name: 'Nuevo pedido' }).click();
  await pick(page, 'Proveedor', supplier, true);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Añadir línea' }).click();
  await pick(page, 'Recambio', sku, true, sku);
  await page.getByLabel('Cantidad', { exact: true }).fill('3');
  await page.getByLabel('Coste unitario sin IVA (€)').fill('10');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Marcar como enviado' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Marcar como enviado' }).click();

  const received = page.getByLabel(`Recibido de ${sku}`);
  await expect(received).toHaveValue('3');
  await page.getByRole('button', { name: 'Escanear lo que llega' }).click();
  const status = scanner.getByRole('status');
  await show(page, other);
  await expect(status).toContainText('no es de ningún recambio pendiente');
  await show(page, code);
  await expect(status).toHaveText(`${sku}: 1 de 3 ud`);
  // The same code held still in front of the camera does not count again.
  await page.waitForTimeout(2000);
  await expect(received).toHaveValue('1');
  await show(page, null);
  await page.waitForTimeout(1500);
  await show(page, code);
  await expect(status).toHaveText(`${sku}: 2 de 3 ud`);
  await scanner.getByRole('button', { name: 'Listo' }).click();
  await expect(received).toHaveValue('2');
  await page.getByRole('button', { name: 'Registrar recepción' }).click();
  await expect(received).toHaveValue('1');
  await show(page, null);

  // By plate: which orders fit on the first page depends on the time of day.
  await page.goto('/ordenes?q=1111KLM');
  await page.getByRole('row').filter({ hasText: '1111KLM' }).filter({ hasText: 'En curso' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'Añadir recambio' }).click();
  const part = page.getByRole('dialog').filter({ has: page.getByLabel('Cantidad') });
  await part.getByRole('button', { name: 'Escanear' }).click();
  await show(page, other);
  await expect(status).toContainText(`Ningún recambio tiene el código ${other}`);
  await show(page, code);
  await expect(scanner).toHaveCount(0);
  await expect(part).toContainText(`${sku} · Pastillas con código`);
  await part.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toBeVisible();
});

test('without a camera it explains why and reads the code from a photo', async ({ page }) => {
  const code = randomCode();
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await login(page, 'jefe@norte.motorops.test');
  await page.getByRole('link', { name: 'Inventario' }).click();
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.getByRole('button', { name: 'Escanear' }).click();
  const scanner = page.getByRole('dialog', { name: 'Leer código de barras' });
  await expect(scanner).toContainText('dirección segura (https)');
  const photo = await page.evaluate((bars) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 400 });
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 800, 400);
    c.fillStyle = '#000';
    [...bars].forEach((bar, i) => bar === '1' && c.fillRect(150 + i * 5, 80, 5, 240));
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }, ean13(code));
  await scanner.getByLabel('Hacer una foto').setInputFiles({ name: 'codigo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await expect(page.getByRole('textbox', { name: 'Código de barras' })).toHaveValue(code);
});
