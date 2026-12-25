import type SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';

/**
 * Mail server according to the SMTP_* variables (docs/adr/0080). With a user, the connection is always encrypted: if the server does not
 * support it, sending fails instead of exposing the password and the customers' data. Without a user it is Mailpit, locally.
 */
export function smtpOptions(env: NodeJS.ProcessEnv): SMTPTransport.Options {
  const port = Number(env.SMTP_PORT || 1025);
  const user = env.SMTP_USER?.trim();
  if (user && !env.SMTP_PASSWORD) throw new Error('SMTP_USER needs SMTP_PASSWORD');
  return {
    host: env.SMTP_HOST || '127.0.0.1',
    port,
    // 465 encrypts from the start; the others (587) switch to encryption with STARTTLS.
    secure: port === 465,
    ...(user && { auth: { user, pass: env.SMTP_PASSWORD! }, requireTLS: true, tls: { minVersion: 'TLSv1.2' } }),
  };
}
