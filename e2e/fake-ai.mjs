// Fake model for the tests: it speaks OpenAI's protocol, like Ollama. For a question with "gráfico" it asks for the
// query_data tool, for one with "da de alta" it proposes a customer, and it answers with what it receives; the rest get a fixed text with an internal link, an external one and an image.
import { createServer } from 'node:http';

const month = () => {
  const today = new Date().toISOString().slice(0, 10);
  return { from: `${today.slice(0, 7)}-01`, to: today };
};
const CHART = () => ({ title: 'Órdenes por marca', chart: 'bars', dataset: 'workOrders', measure: 'count', groupBy: 'make', ...month() });

createServer(async (req, res) => {
  if (req.url === '/v1/models') return res.setHeader('content-type', 'application/json').end(JSON.stringify({ data: [{ id: 'e2e-model' }] }));
  if (req.method !== 'POST') return res.writeHead(404).end();
  let body = '';
  for await (const part of req) body += part;
  const { messages, stream } = JSON.parse(body);
  // The connection test asks for the whole answer.
  if (!stream) {
    const message = { role: 'assistant', content: 'OK' };
    return res.setHeader('content-type', 'application/json').end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'e2e-model', choices: [{ index: 0, message, finish_reason: 'stop' }] }));
  }
  const last = messages.at(-1);
  const send = (delta, finish_reason = null) => res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'e2e-model', choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  res.setHeader('content-type', 'text/event-stream');
  const asks = last.role === 'user' && /gráfico/i.test(JSON.stringify(last.content));
  const creates = last.role === 'user' && /da de alta/i.test(JSON.stringify(last.content));
  // It makes up a figure and does not correct itself: the API does not show it.
  if (/cuánto vale/i.test(JSON.stringify(messages.filter((m) => m.role === 'user').at(-1).content)) || /sin origen/.test(JSON.stringify(last.content))) {
    send({ role: 'assistant', content: 'Vale 987 €.' });
    send({}, 'stop');
  } else if (creates) {
    // With a different name each time: the same new record is not proposed twice in an hour.
    const fields = [{ field: 'name', value: `Cliente E2E de la IA ${Date.now()}` }, { field: 'phone', value: '600 11 22 33' }];
    send({ role: 'assistant', tool_calls: [{ index: 0, id: 'call-2', type: 'function', function: { name: 'propose_change', arguments: JSON.stringify({ action: 'create', type: 'customer', id: null, fields }) } }] });
    send({}, 'tool_calls');
  } else if (asks) {
    send({ role: 'assistant', tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'query_data', arguments: JSON.stringify(CHART()) } }] });
    send({}, 'tool_calls');
  } else {
    const text = last.role === 'tool' ? 'Aquí lo tienes.' : 'Mira **[las órdenes](/ordenes)**, [otra web](https://fuera.example/?q=1) y ![foto](https://fuera.example/i.png).\n\n| Estado | Órdenes |\n|---|---|\n| Abiertas | varias |';
    // It keeps thinking after proposing a change: enough time to save it and reload before it finishes.
    if (last.role === 'tool' && /proposalId/.test(JSON.stringify(last.content))) await new Promise((r) => setTimeout(r, 1500));
    for (const word of text.split(/(?<=\s)/)) {
      send({ role: 'assistant', content: word });
      await new Promise((r) => setTimeout(r, 30)); // like a real one: the web app paints each piece
    }
    send({}, 'stop');
  }
  res.end('data: [DONE]\n\n');
}).listen(Number(process.env.FAKE_AI_PORT ?? 3099), '127.0.0.1');
