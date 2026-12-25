import { templateVariables, whatsappParameter } from '@motorops/shared';
import type { ChannelSender } from './deliveries.js';

/** Version of Meta's Graph API. */
const GRAPH = 'https://graph.facebook.com/v26.0';

/** A template's parameters do not allow line breaks, tabs or long gaps, and cannot be empty. */
const clean = (v: string | undefined) => v?.replace(/\s+/g, ' ').trim() || '-';

/** Each variable in the text is a named parameter of the template approved by Meta (customerName → customer_name). */
export const templateParameters = (body: string, variables: Record<string, string>) =>
  templateVariables(body).map((name) => ({ type: 'text', parameter_name: whatsappParameter(name), text: clean(variables[name]) }));

/** WhatsApp Business sender (Meta's Cloud API). Outside an open conversation only approved templates are sent. */
export const whatsappSender = (token: string, request: typeof fetch = fetch): ChannelSender => ({
  channel: 'WHATSAPP',
  async send({ to, whatsapp }) {
    if (!whatsapp) throw new Error('The WhatsApp template is missing');
    const { phoneNumberId, templateName, locale, parameters } = whatsapp;
    const res = await request(`${GRAPH}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: { name: templateName, language: { code: locale }, ...(parameters.length && { components: [{ type: 'body', parameters }] }) },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } } | null;
    const messageId = data?.messages?.[0]?.id;
    if (!res.ok || !messageId) throw new Error(`WhatsApp ${data?.error?.code ?? res.status}: ${data?.error?.message ?? 'invalid response'}`);
    return { messageId };
  },
});
