import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { test } from 'node:test';
import nodemailer from 'nodemailer';
import { smtpOptions } from './smtp.js';

test('Mailpit goes without encryption or user; with a user, always encrypted', () => {
  assert.deepEqual(smtpOptions({}), { host: '127.0.0.1', port: 1025, secure: false });
  assert.partialDeepStrictEqual(smtpOptions({ SMTP_HOST: 'smtp.taller.test', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASSWORD: 'p' }), { secure: false, requireTLS: true, auth: { user: 'u', pass: 'p' } });
  assert.equal(smtpOptions({ SMTP_PORT: '465', SMTP_USER: 'u', SMTP_PASSWORD: 'p' }).secure, true);
  assert.throws(() => smtpOptions({ SMTP_USER: 'u' }), /SMTP_PASSWORD/);
});

test('if the server does not encrypt, it receives neither the password nor the message', async () => {
  let heard = '';
  const server = createServer((s) => {
    s.write('220 hola\r\n');
    s.on('error', () => {});
    s.on('data', (d) => {
      heard += d;
      s.write(/^EHLO/.test(String(d)) ? '250-hola\r\n250 AUTH PLAIN LOGIN\r\n' : '502 no\r\n');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  const mailer = nodemailer.createTransport(smtpOptions({ SMTP_PORT: String(port), SMTP_USER: 'u', SMTP_PASSWORD: 'p' }));
  await assert.rejects(mailer.sendMail({ from: 'a@a.test', to: 'b@b.test', text: 'privado' }));
  assert.doesNotMatch(heard, /^AUTH|MAIL FROM|privado/m);
  server.close();
});
