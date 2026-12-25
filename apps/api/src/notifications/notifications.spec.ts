import {
  channelOrder,
  consentAllowed,
  createRuleSchema,
  decideDelivery,
  destinationFor,
  formatAmount,
  nextSendSlot,
  renderHtml,
  renderSubject,
  renderTemplate,
  unknownVariables,
  type DeliveryContext,
} from '@motorops/shared';
import { DEFAULT_TEMPLATES, DEFAULT_WHATSAPP_TEMPLATES } from './defaults.js';

describe('template engine', () => {
  const vars = { customerName: 'Ana & Luis <b>', plate: '1234ABC' };

  it('replaces variables, allows spaces and leaves a missing one empty', () => {
    expect(renderTemplate('Hola, {{customerName}} ({{ plate }}) {{vehicle}}.', vars)).toBe('Hola, Ana & Luis <b> (1234ABC) .');
  });

  it('has no logic: whatever is not {{variable}} stays as it is', () => {
    expect(renderTemplate('{{#if plate}}x{{/if}} {plate} {{ 1 }}', vars)).toBe('{{#if plate}}x{{/if}} {plate} {{ 1 }}');
  });

  it("escapes the values and the template's text in the HTML", () => {
    expect(renderHtml('<p>{{customerName}}</p>\nMatrícula: {{plate}}', vars)).toBe('&lt;p&gt;Ana &amp; Luis &lt;b&gt;&lt;/p&gt;<br>\nMatrícula: 1234ABC');
  });

  it('the subject stays on one line', () => {
    expect(renderSubject('Hola\n{{plate}}  ', vars)).toBe('Hola 1234ABC');
  });

  it('detects variables the type does not declare', () => {
    expect(unknownVariables('VEHICLE_READY', 'Hola {{customerName}}', '{{invoiceTotal}} {{foo}} {{plate}}')).toEqual(['invoiceTotal', 'foo']);
    expect(unknownVariables('INVOICE_ISSUED', null, 'Total {{invoiceTotal}}')).toEqual([]);
  });

  it('default templates only use declared variables, in every language', () => {
    for (const [type, texts] of Object.entries(DEFAULT_TEMPLATES)) {
      for (const locale of ['es', 'ca', 'en'] as const) {
        expect(unknownVariables(type as keyof typeof DEFAULT_TEMPLATES, texts[locale].subject, texts[locale].body)).toEqual([]);
      }
    }
  });

  it('WhatsApp ones fit in 1,024 characters and do not include the address', () => {
    for (const [type, texts] of Object.entries(DEFAULT_WHATSAPP_TEMPLATES)) {
      for (const locale of ['es', 'ca', 'en'] as const) {
        const body = texts![locale].body;
        expect(body.length).toBeLessThanOrEqual(1024);
        expect(unknownVariables(type as keyof typeof DEFAULT_TEMPLATES, body)).toEqual([]);
        expect(body).not.toContain('{{workshopAddress}}');
      }
    }
  });

  it("amounts with the PDF's format and the customer's language", () => {
    // Intl separates the symbol with a non-breaking space.
    const plain = (v: string) => v.replace(/\s/g, ' ');
    expect(plain(formatAmount('1234.5', 'es'))).toBe('1234,50 €');
    expect(plain(formatAmount('1234.5', 'ca'))).toMatch(/^1\.?234,50 €$/);
  });
});

describe('resolving preferences', () => {
  const base: DeliveryContext = {
    ruleEnabled: true,
    override: null,
    category: 'BILLING',
    channels: ['EMAIL'],
    consents: {},
    destinations: { EMAIL: 'ana@test.es' },
    available: ['EMAIL'],
    conditionValid: true,
  };

  it('transactional messages are sent by default', () => {
    expect(decideDelivery(base)).toEqual({ send: true, channel: 'EMAIL', to: 'ana@test.es' });
  });

  it('reviews and promotions need a stored yes', () => {
    expect(consentAllowed('PROMOTIONS', undefined)).toBe(false);
    expect(consentAllowed('FEEDBACK', true)).toBe(true);
    expect(consentAllowed('BILLING', false)).toBe(false);
    expect(decideDelivery({ ...base, category: 'PROMOTIONS' })).toEqual({ send: false, reason: 'NO_CONSENT' });
  });

  it('rule disabled unless the customer enables it; exception that disables it', () => {
    expect(decideDelivery({ ...base, ruleEnabled: false })).toEqual({ send: false, reason: 'RULE_DISABLED' });
    expect(decideDelivery({ ...base, ruleEnabled: false, override: true }).send).toBe(true);
    expect(decideDelivery({ ...base, override: false })).toEqual({ send: false, reason: 'CUSTOMER_RULE_OFF' });
  });

  it('without consent or destination on a channel the fallback is tried', () => {
    const two = { ...base, channels: ['WHATSAPP', 'EMAIL'] as DeliveryContext['channels'], available: ['EMAIL', 'WHATSAPP'] as const };
    expect(decideDelivery({ ...two, destinations: { EMAIL: 'ana@test.es', WHATSAPP: null } })).toEqual({
      send: true,
      channel: 'EMAIL',
      to: 'ana@test.es',
      fallback: { from: 'WHATSAPP', reason: 'NO_DESTINATION' },
    });
    expect(decideDelivery({ ...two, consents: { WHATSAPP: false }, destinations: { EMAIL: 'a@b.es', WHATSAPP: '+34600000000' } })).toMatchObject({ channel: 'EMAIL' });
    expect(decideDelivery({ ...two, destinations: {} })).toEqual({ send: false, reason: 'NO_DESTINATION' });
  });

  it('a channel without a sender (WhatsApp in phase 1) is not used: the fallback is, if any', () => {
    expect(decideDelivery({ ...base, channels: ['WHATSAPP'], destinations: { WHATSAPP: '+34600000000' } })).toEqual({ send: false, reason: 'CHANNEL_UNAVAILABLE' });
    expect(decideDelivery({ ...base, channels: ['WHATSAPP', 'EMAIL'], destinations: { WHATSAPP: '+34600000000', EMAIL: 'ana@test.es' } })).toMatchObject({
      channel: 'EMAIL',
      fallback: { from: 'WHATSAPP', reason: 'CHANNEL_UNAVAILABLE' },
    });
  });

  it('the condition is checked last', () => {
    expect(decideDelivery({ ...base, conditionValid: false })).toEqual({ send: false, reason: 'CONDITION_CHANGED' });
    expect(decideDelivery({ ...base, ruleEnabled: false, conditionValid: false })).toEqual({ send: false, reason: 'RULE_DISABLED' });
  });

  it('the preferred channel goes first only if the rule has it', () => {
    expect(channelOrder('EMAIL', 'WHATSAPP', 'WHATSAPP')).toEqual(['WHATSAPP', 'EMAIL']);
    expect(channelOrder('EMAIL', null, 'WHATSAPP')).toEqual(['EMAIL']);
    expect(channelOrder('EMAIL', 'WHATSAPP', null)).toEqual(['EMAIL', 'WHATSAPP']);
  });

  it('valid destinations per channel', () => {
    expect(destinationFor('EMAIL', { email: ' ana@test.es ', phone: null })).toBe('ana@test.es');
    expect(destinationFor('EMAIL', { email: 'no-es-un-email', phone: null })).toBeNull();
    expect(destinationFor('WHATSAPP', { email: null, phone: '612 345 678' })).toBe('+34612345678');
    expect(destinationFor('WHATSAPP', { email: null, phone: '+33 6 12 34 56 78' })).toBe('+33612345678');
    expect(destinationFor('WHATSAPP', { email: null, phone: '912345678' })).toBeNull();
  });

  it('the rule is validated whole: fallback with a template, ordered slot and minutes in OFFSET', () => {
    const rule = { type: 'VEHICLE_READY', name: 'x', trigger: 'EVENT', primaryChannel: 'EMAIL', primaryTemplateId: crypto.randomUUID() };
    expect(createRuleSchema.safeParse(rule).success).toBe(true);
    expect(createRuleSchema.safeParse({ ...rule, trigger: 'OFFSET' }).success).toBe(false);
    expect(createRuleSchema.safeParse({ ...rule, fallbackChannel: 'WHATSAPP' }).success).toBe(false);
    expect(createRuleSchema.safeParse({ ...rule, fallbackChannel: 'EMAIL', fallbackTemplateId: crypto.randomUUID() }).success).toBe(false);
    expect(createRuleSchema.safeParse({ ...rule, sendFrom: '20:00', sendUntil: '09:00' }).success).toBe(false);
    expect(createRuleSchema.parse({ ...rule, skipWeekends: 'true', enabled: 'false' })).toMatchObject({ skipWeekends: true, enabled: false });
  });
});

describe('time slot (workshop time)', () => {
  const tz = 'Europe/Madrid';
  const window = { sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true };

  it('within the slot, now', () => {
    const at = new Date('2026-12-16T10:00:00Z'); // Wednesday 11:00
    expect(nextSendSlot(at, tz, window)).toEqual(at);
  });

  it('before opening, at the start time of the same day', () => {
    expect(nextSendSlot(new Date('2026-12-16T06:00:00Z'), tz, window)).toEqual(new Date('2026-12-16T08:00:00Z'));
  });

  it('the end is exclusive: at 20:00 it moves to the next day', () => {
    expect(nextSendSlot(new Date('2026-12-16T19:00:00Z'), tz, window)).toEqual(new Date('2026-12-17T08:00:00Z'));
  });

  it('Friday night or Saturday → Monday at 9:00', () => {
    expect(nextSendSlot(new Date('2026-12-18T20:30:00Z'), tz, window)).toEqual(new Date('2026-12-21T08:00:00Z'));
    expect(nextSendSlot(new Date('2026-12-19T10:00:00Z'), tz, window)).toEqual(new Date('2026-12-21T08:00:00Z'));
  });

  it('with weekends allowed, Saturday is valid', () => {
    const at = new Date('2026-12-19T10:00:00Z');
    expect(nextSendSlot(at, tz, { ...window, skipWeekends: false })).toEqual(at);
  });

  it('respects the clock change (29/03/2026: from UTC+1 to UTC+2)', () => {
    expect(nextSendSlot(new Date('2026-03-27T20:00:00Z'), tz, window)).toEqual(new Date('2026-03-30T07:00:00Z'));
  });

  it('without a slot or restriction, always now', () => {
    const at = new Date('2026-12-19T03:00:00Z');
    expect(nextSendSlot(at, tz, { sendFrom: null, sendUntil: null, skipWeekends: false })).toEqual(at);
  });
});
