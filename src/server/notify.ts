import 'server-only';
import nodemailer from 'nodemailer';
import { SITE_NAME } from '@/domain/site';
import { fillSmsTemplate } from '@/domain/sms';
import { sql } from './db';
import { env } from './env';

/** Türk telefon numarasını Meta WhatsApp Cloud API E.164 rakam biçimine (905xxxxxxxxx) çevirir. */
function toWhatsappDigits(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('0090') && d.length === 14) return d.slice(2);
  if (d.startsWith('90') && d.length === 12) return d;
  if (d.startsWith('0') && d.length === 11) return `90${d.slice(1)}`;
  if (d.startsWith('5') && d.length === 10) return `90${d}`;
  return d;
}

async function deliverWhatsapp(target: string, subject: string, body: string) {
  if (!env.whatsapp.enabled) {
    if (env.showCodes) { console.info(`[whatsapp] ${target}: ${subject}\n${body}`); return; }
    throw new Error('WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID tanımlı değil');
  }
  const to = toWhatsappDigits(target);
  const url = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;
  const headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${env.whatsapp.token}`,
  };

  if (env.whatsapp.templateName) {
    const tplRes = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: env.whatsapp.templateName,
          language: { code: env.whatsapp.templateLang || 'tr' },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: subject.slice(0, 120) },
                { type: 'text', text: body.slice(0, 500) },
              ],
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (tplRes.ok) return;
  }

  const txtRes = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { preview_url: true, body: `${subject}\n${body}`.trim().slice(0, 1500) },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!txtRes.ok) throw new Error(`WhatsApp servisi ${txtRes.status} döndürdü`);
}

async function deliver(m: { channel: string; target: string; subject: string; body: string }) {
  if (m.channel === 'email') {
    if (!env.smtp) { if (env.showCodes) { console.info(`[e-posta] ${m.target}: ${m.subject}\n${m.body}`); return; } throw new Error('SMTP_URL tanımlı değil'); }
    await nodemailer.createTransport(env.smtp).sendMail({ from: env.mailFrom || undefined, to: m.target, subject: m.subject, text: m.body });
  } else if (m.channel === 'whatsapp') {
    await deliverWhatsapp(m.target, m.subject, m.body);
  } else {
    if (!env.sms.url) { if (env.showCodes) { console.info(`[sms] ${m.target}: ${m.body}`); return; } throw new Error('SMS_URL tanımlı değil'); }
    const fill = (s: string) => fillSmsTemplate(s, m.target, m.body);
    const body = fill(env.sms.body || '{"to":"{{phone}}","message":"{{message}}"}');
    const r = await fetch(env.sms.url, { method: 'POST', headers: { 'content-type': 'application/json', ...(env.sms.auth ? { authorization: env.sms.auth } : {}) }, body, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`SMS servisi ${r.status} döndürdü`);
  }
}

/** Önce kuyruğa yazılır, hemen gönderilmeye çalışılır; başarısız olan zamanlı işte yeniden denenir. */
export async function send(channel: 'email' | 'sms' | 'whatsapp', target: string, subject: string, body: string, opts: { must?: boolean } = {}) {
  const text = channel === 'email' ? `${body}\n\n${SITE_NAME}\n${env.siteUrl}` : body;
  const [row] = await sql`INSERT INTO outbox (channel, target, subject, body) VALUES (${channel}, ${target}, ${subject}, ${text}) RETURNING id`;
  try { await deliver({ channel, target, subject, body: text }); await sql`UPDATE outbox SET sent_at = now(), body = '' WHERE id = ${row!.id}`; return true; }
  catch (e) { await sql`UPDATE outbox SET attempts = 1, last_error = ${String((e as Error).message).slice(0, 300)} WHERE id = ${row!.id}`; if (opts.must) console.error('Gönderilemedi:', channel, (e as Error).message); return false; }
}

export async function flushOutbox(max = 50) {
  const rows = await sql`SELECT id, channel, target, subject, body FROM outbox WHERE sent_at IS NULL AND attempts < 5 AND created_at > now() - interval '2 days' ORDER BY id LIMIT ${max}`;
  let ok = 0;
  for (const r of rows) try { await deliver(r as never); await sql`UPDATE outbox SET sent_at = now(), body = '' WHERE id = ${r.id}`; ok++; } catch (e) { await sql`UPDATE outbox SET attempts = attempts + 1, last_error = ${String((e as Error).message).slice(0, 300)} WHERE id = ${r.id}`; }
  return ok;
}

export type NoticeInput = { userId: string; title: string; body: string; href: string | null; mail?: boolean };

/** Çok sayıda bildirimi tek INSERT ile yazar; e-postaları da sınırlı bir kuyruk flush'ına bırakır. */
export async function noticeMany(items: NoticeInput[]) {
  if (!items.length) return;
  await sql`INSERT INTO notices ${sql(items.map((x) => ({ user_id: x.userId, title: x.title, body: x.body, href: x.href })))}`;
  const mail = items.filter((x) => x.mail);
  if (!mail.length) return;
  const ids = [...new Set(mail.map((x) => x.userId))];
  const users = await sql`SELECT id, email FROM users WHERE id = ANY(${ids}::uuid[]) AND email_verified_at IS NOT NULL AND status = 'active' AND NOT is_sample`;
  const email = new Map(users.map((u) => [u.id, u.email as string]));
  const outbox = mail.flatMap((x) => {
    const target = email.get(x.userId); if (!target) return [];
    const body = `${x.body}${x.href ? `\n\n${env.siteUrl}${x.href}` : ''}\n\n${SITE_NAME}\n${env.siteUrl}`;
    return [{ channel: 'email' as const, target, subject: x.title, body }];
  });
  if (!outbox.length) return;
  await sql`INSERT INTO outbox ${sql(outbox)}`;
  void flushOutbox(50).catch((e) => console.error('Bildirim kuyruğu gönderilemedi', e));
}

export async function notice(userId: string, title: string, body: string, href: string | null, mail = false) {
  await noticeMany([{ userId, title: title, body, href, mail }]);
}
