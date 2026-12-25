import { expect, test } from '@playwright/test';
import { login } from './login.js';

const ADMIN = 'admin@norte.motorops.test';
const RECEPTION = 'recepcion@norte.motorops.test';

test('the company turns on its AI, which answers and draws charts, and connects another application through MCP', async ({ page, browser }) => {
  test.slow(); // goes through the whole assistant: 17 s alone, and with the other tests running it went over 30
  await login(page, ADMIN);
  const settings = () => page.evaluate(async () => (await fetch('/api/v1/assistant/settings')).json());
  const before = await settings();
  // It does not overwrite the AI someone may have configured in their demo database.
  test.skip(before.provider !== null || before.mcpEnabled || !before.available.includes('local'), 'El taller ya tiene su IA o no hay modelo local');
  const ask = page.getByRole('button', { name: 'Preguntar a la IA' });
  const panel = page.getByRole('dialog');

  try {
    // Turned off, the chat leads whoever can connect it to do so.
    await ask.click();
    await page.getByRole('link', { name: 'Conectar una IA' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Conexiones de IA' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar el chat' }).click();
    await page.getByRole('button', { name: 'Conectar: Modelo local' }).click();
    await panel.getByRole('button', { name: 'Ver los modelos disponibles' }).click();
    await expect(panel.getByText('Hay 1 modelo')).toBeVisible();
    await expect(panel.getByLabel('Modelo', { exact: true })).toHaveValue('e2e-model');
    await panel.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('IA conectada')).toBeVisible();
    await page.getByRole('button', { name: 'Probar conexión' }).click();
    await expect(page.getByText('La IA contesta')).toBeVisible();

    // What the model writes takes nothing outside: no images and no external links.
    await ask.click();
    const chat = page.getByRole('dialog', { name: 'Asistente' });
    await chat.getByLabel('Escribe tu pregunta').fill('¿Dónde veo las órdenes?');
    await chat.getByLabel('Escribe tu pregunta').press('Enter');
    await expect(chat.getByRole('link', { name: 'las órdenes' })).toBeVisible();
    await expect(chat.getByText('otra web')).toBeVisible();
    await expect(chat.getByRole('log').getByRole('link')).toHaveCount(1);
    await expect(chat.getByRole('img')).toHaveCount(0);
    // A table arrives line by line: half written it is not one yet.
    await expect(chat.getByRole('cell', { name: 'Abiertas' })).toBeVisible();
    // A number that does not come from the data is not shown as an answer.
    await chat.getByLabel('Escribe tu pregunta').fill('¿Cuánto vale esto?');
    await chat.getByLabel('Escribe tu pregunta').press('Enter');
    await expect(chat.getByText('No he podido contestar con datos comprobados')).toBeVisible();
    await expect(chat.getByText('Vale 987')).toHaveCount(0);

    // The same conversation at full page, and back to the chat over the screen it was on.
    await chat.getByRole('link', { name: 'Abrir a página completa' }).click();
    await expect(page).toHaveURL(/asistente\?chat=/);
    await expect(page.getByRole('log').getByText('¿Dónde veo las órdenes?')).toBeVisible();
    await expect(chat).toHaveCount(0);
    await page.getByRole('button', { name: 'Volver al chat flotante' }).click();
    await expect(page).toHaveURL(/conexiones$/);
    await expect(chat.getByRole('log').getByText('¿Dónde veo las órdenes?')).toBeVisible();

    // A chart, saved in a new dashboard.
    await chat.getByLabel('Escribe tu pregunta').fill('Hazme un gráfico de las órdenes por marca');
    await chat.getByRole('button', { name: 'Enviar' }).click();
    await expect(chat.getByText('Aquí lo tienes.')).toBeVisible();
    const chart = chat.getByRole('figure').filter({ hasText: 'Órdenes por marca' }).first();
    await expect(chart).toBeVisible();
    await page.evaluate(() => fetch('/api/v1/dashboards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'E2E IA', from: 'empty' }) }));
    await chart.getByRole('button', { name: 'Guardar en un panel' }).click();
    await chart.getByLabel('Panel').selectOption({ label: 'E2E IA' });
    await chart.getByRole('button', { name: 'Guardar aquí' }).click();
    await chart.getByRole('link', { name: 'Ver el panel' }).click();
    await expect(page).toHaveURL(/analitica\?panel=/);
    await expect(page.getByText('Órdenes por marca').first()).toBeVisible();

    // The conversation is stored: it is still in the list after reloading, and is renamed, shared and deleted from there.
    await page.goto('/asistente');
    const chats = page.getByRole('navigation', { name: 'Chats' });
    await chats.getByRole('button', { name: /^¿Dónde veo las órdenes\?/ }).click();
    await expect(page).toHaveURL(/chat=/);
    await page.reload();
    await expect(page.getByRole('log').getByText('Órdenes por marca').first()).toBeVisible();
    await expect(page.getByRole('log').getByText('¿Dónde veo las órdenes?')).toBeVisible();
    await chats.getByRole('button', { name: 'Acciones de ¿Dónde veo las órdenes?' }).click();
    await chats.getByRole('button', { name: 'Cambiar el nombre' }).click();
    await panel.getByLabel('Nombre del chat').fill('E2E chat');
    await panel.getByRole('button', { name: 'Guardar' }).click();
    await chats.getByRole('button', { name: 'Acciones de E2E chat' }).click();
    await chats.getByRole('button', { name: 'Compartir con el taller' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Compartir con el taller' }).click();
    await expect(chats.getByText(/· Compartido$/)).toBeVisible();
    await expect(page.getByText('lo podrán leer otros en el taller')).toBeVisible();
    // A colleague without analytics reads what is not data; the rest, not.
    const other = await browser.newContext();
    const theirs = await other.newPage();
    await login(theirs, RECEPTION);
    await theirs.goto(page.url());
    await expect(theirs.getByRole('log').getByText('¿Dónde veo las órdenes?')).toBeVisible();
    await expect(theirs.getByText('Faltan mensajes de este chat')).toBeVisible();
    await expect(theirs.getByRole('log').getByText('Aquí lo tienes.')).toHaveCount(0);
    await expect(theirs.getByText('solo Ana Admin puede seguirlo')).toBeVisible();
    await expect(theirs.getByLabel('Escribe tu pregunta')).toHaveCount(0);
    await other.close();
    await chats.getByRole('button', { name: 'Acciones de E2E chat' }).click();
    await chats.getByRole('button', { name: 'Borrar chat' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Borrar chat' }).click();
    await expect(chats.getByRole('button', { name: /E2E chat/ })).toHaveCount(0);
    await expect(page.getByRole('log').getByText('¿Dónde veo las órdenes?')).toHaveCount(0);

    // Asks for a new record: reviews it, saves it and it stays that way after reloading.
    await page.goto('/asistente');
    await page.getByLabel('Escribe tu pregunta').fill('Da de alta a un cliente');
    await page.keyboard.press('Enter');
    const change = page.getByRole('region', { name: 'Cliente nuevo' });
    await expect(change.getByText('Cliente E2E de la IA')).toBeVisible();
    await expect(change.getByText('Aún no está guardado')).toBeVisible();
    await change.getByRole('button', { name: 'Guardar' }).click();
    await expect(change.getByText('Guardado.')).toBeVisible();
    await page.reload();
    await expect(change.getByText('Guardado.')).toBeVisible();
    await expect(change.getByRole('button')).toHaveCount(0);
    await change.getByRole('link', { name: 'Abrir la ficha' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cliente E2E de la IA' })).toBeVisible();

    // MCP: allowed in Connections, the key is created in My account and works against the web app's address.
    await page.goto('/conexiones');
    await page.getByRole('button', { name: 'Permitir conexiones' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Permitir conexiones' }).click();
    await expect(page.getByText('Conexiones permitidas')).toBeVisible();
    await page.goto('/mi-cuenta');
    await page.getByRole('button', { name: 'Nueva clave' }).click();
    await panel.getByLabel('Nombre').fill('E2E clave');
    await panel.getByRole('button', { name: 'Crear clave' }).click();
    await expect(panel.getByRole('code')).toHaveCount(3);
    const [key, address] = await panel.getByRole('code').allTextContents();
    expect(address).toMatch(/\/api\/v1\/mcp$/);
    const call = () =>
      fetch(address, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
    const listed = await call();
    expect(listed.status).toBe(200);
    expect(await listed.text()).toContain('search_records');
    await panel.getByLabel('¿Qué quieres conectar?').selectOption({ label: 'Cursor' });
    await expect(panel.getByRole('code').last()).toContainText('"mcpServers"');
    await panel.getByRole('button', { name: 'Ya la he copiado' }).click();
    // Whoever manages connections sees it with its owner and revokes it from there.
    await page.goto('/conexiones');
    const row = page.getByRole('row').filter({ hasText: 'E2E clave' });
    await row.getByRole('button', { name: 'Revocar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revocar' }).click();
    await expect(row).toHaveCount(0);
    expect((await call()).status).toBe(401);
  } finally {
    await page.evaluate(async () => {
      const json = { 'content-type': 'application/json' };
      await fetch('/api/v1/assistant/settings', { method: 'DELETE', headers: json });
      await fetch('/api/v1/assistant/settings/mcp', { method: 'PUT', headers: json, body: '{"enabled":false}' });
    });
  }
});
