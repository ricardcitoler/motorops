import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import nodemailer from 'nodemailer';
import { createPrismaClient } from '@motorops/db';
import { QUEUES } from '@motorops/shared';
import { sendAccountNotices } from './account-notices.js';
import { noticeMissingClockOuts } from './clock-outs.js';
import { syncGoogleCalendars } from './google-calendar.js';
import { sendPasswordResets } from './password-resets.js';
import { planReminders } from './reminders.js';
import { smtpOptions } from './smtp.js';
import { whatsappSender } from './whatsapp.js';
import { deliver, MAX_ATTEMPTS, sweep, type ChannelSender } from './deliveries.js';

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL is not set');
const connection = () => new Redis(redisUrl, { maxRetriesPerRequest: null });

const prisma = createPrismaClient();
// In development, Mailpit: emails are seen at http://localhost:8025.
const mailer = nodemailer.createTransport(smtpOptions(process.env));
const from = process.env.MAIL_FROM ?? 'MotorOps <avisos@motorops.test>';
// One sender per channel. Without Meta's credentials (docs/adr/0015), WhatsApp notifications go out through the fallback channel.
const senders: ChannelSender[] = [
  {
    channel: 'EMAIL',
    send: (m) => mailer.sendMail({ from, to: m.to, replyTo: m.replyTo ?? undefined, subject: m.subject ?? '', text: m.text, html: m.html, attachments: m.attachments }),
  },
];
if (process.env.WHATSAPP_TOKEN) senders.push(whatsappSender(process.env.WHATSAPP_TOKEN));

const queue = new Queue(QUEUES.email, { connection: connection() });
const worker = new Worker(QUEUES.email, (job) => deliver(prisma, senders, job.data.id as string), { connection: connection() });

// Outbox relay: every 2 s it queues the due notifications the API left in PostgreSQL.
let sweeping = false;
const timer = setInterval(async () => {
  if (sweeping) return;
  sweeping = true;
  try {
    await sweep(prisma, (id, jobId) =>
      queue.add('send', { id }, { jobId, attempts: MAX_ATTEMPTS, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: 1000 }),
    );
  } catch (err) {
    console.error('[worker] outbox', err instanceof Error ? err.message : err);
  } finally {
    sweeping = false;
  }
}, 2000);

// Password recovery and account notices: every 5 s, with the same mail server.
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
let resetting = false;
const resetTimer = setInterval(async () => {
  if (resetting) return;
  resetting = true;
  try {
    await sendPasswordResets(prisma, (m) => mailer.sendMail({ from, ...m }), origin);
    await sendAccountNotices(prisma, (m) => mailer.sendMail({ from, ...m }), origin);
  } catch (err) {
    console.error('[worker] password recovery', err instanceof Error ? err.message : err);
  } finally {
    resetting = false;
  }
}, 5000);
// Reminders for appointments, MOTs and services, and missing clock-outs: on start and every 5 min.
let planning = false;
const plan = async () => {
  if (planning) return;
  planning = true;
  try {
    const created = await planReminders(prisma);
    await noticeMissingClockOuts(prisma);
    // Internal notices are kept for 60 days.
    await prisma.staffNotice.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 60 * 86_400_000) } } });
    if (created) console.log(`[worker] reminders created: ${created}`);
  } catch (err) {
    console.error('[worker] reminders', err instanceof Error ? err.message : err);
  } finally {
    planning = false;
  }
};
void plan();
const reminderTimer = setInterval(plan, 5 * 60_000);

// Google Calendar: every 30 s, only if the server has credentials.
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
let syncing = false;
const googleTimer = setInterval(async () => {
  if (syncing || !clientId || !clientSecret) return;
  syncing = true;
  try {
    await syncGoogleCalendars(prisma, { clientId, clientSecret });
  } catch (err) {
    console.error('[worker] google', err instanceof Error ? err.message : err);
  } finally {
    syncing = false;
  }
}, 30_000);

worker.on('ready', () => console.log(`[worker] listening to queue "${QUEUES.email}"`));
worker.on('completed', (job, result) => console.log(`[worker] notification ${job.data.id}: ${result}`));
worker.on('failed', (job, err) => console.warn(`[worker] notification ${job?.data.id} attempt ${job?.attemptsMade}: ${err.message}`));
worker.on('error', (err) => console.error('[worker]', err.message));

const shutdown = async () => {
  clearInterval(timer);
  clearInterval(reminderTimer);
  clearInterval(googleTimer);
  clearInterval(resetTimer);
  await worker.close();
  await queue.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
