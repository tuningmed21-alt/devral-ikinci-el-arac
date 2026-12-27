import 'server-only';
import { isIP } from 'node:net';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import type { User } from '@/domain/types';
import { isLoopbackHost, isProd, trustProxy, vercelProxy } from './env';
import { sql } from './db';
import { newToken, sha256 } from './security';

export class HttpError extends Error { constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); } }
export const bad = (m: string, fields?: Record<string, string>): never => { throw new HttpError(422, m, fields); };
export const notFound = (m = 'Aradığın kayıt bulunamadı.'): never => { throw new HttpError(404, m); };

const ipValue = (value: string | null | undefined) => {
  const ip = value?.trim().replace(/^\[|\]$/g, '');
  return ip && isIP(ip) ? ip : null;
};
const forwardedIp = (value: string | null | undefined, fromEnd = false) => {
  const parts = value?.split(',').map((x) => x.trim()).filter(Boolean) ?? [];
  const list = fromEnd ? parts.reverse() : parts;
  for (const part of list) { const ip = ipValue(part); if (ip) return ip; }
  return null;
};

export async function requestInfo() {
  const h = await headers();
  // Güvenilmeyen istemci başlıkları rate-limit ve trafik kaydında asla IP olarak kullanılamaz.
  const ip = vercelProxy
    ? forwardedIp(h.get('x-vercel-forwarded-for')) ?? ipValue(h.get('x-real-ip')) ?? '0.0.0.0'
    : trustProxy
      ? forwardedIp(h.get('x-forwarded-for'), true) ?? ipValue(h.get('x-real-ip')) ?? '0.0.0.0'
      : '0.0.0.0';
  const port = trustProxy ? h.get('x-forwarded-port') : null;
  return { ip, port, agent: (h.get('user-agent') ?? '').slice(0, 200) };
}

const PROD_COOKIE = '__Host-oturum';
const LOCAL_COOKIE = 'oturum';
const DAYS = 30;
async function shouldUseSecureCookie(): Promise<boolean> {
  if (!isProd) return false;
  const h = await headers();
  return !(isLoopbackHost(h.get('host')) && h.get('x-forwarded-proto') !== 'https');
}
export async function startSession(userId: string) {
  const token = newToken(); const { ip, agent } = await requestInfo(); const expires = new Date(Date.now() + DAYS * 86400_000);
  const secure = await shouldUseSecureCookie();
  const cookieName = secure ? PROD_COOKIE : LOCAL_COOKIE;
  await sql`INSERT INTO sessions (token_hash, user_id, expires_at, ip, agent) VALUES (${sha256(token)}, ${userId}, ${expires}, ${ip}, ${agent})`;
  (await cookies()).set(cookieName, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', expires });
}
export async function endSession() {
  const jar = await cookies();
  const secure = await shouldUseSecureCookie();
  const t = (jar.get(PROD_COOKIE) ?? jar.get(LOCAL_COOKIE))?.value;
  if (t) await sql`DELETE FROM sessions WHERE token_hash = ${sha256(t)}`;
  if (secure) jar.set(PROD_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  jar.set(LOCAL_COOKIE, '', { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 0 });
}
export async function currentTokenHash() {
  const jar = await cookies();
  const t = (jar.get(PROD_COOKIE) ?? jar.get(LOCAL_COOKIE))?.value;
  return t ? sha256(t) : null;
}

export const userColumns = () => sql`u.id, u.first_name, u.last_name, u.email, u.phone, u.role, u.email_verified_at, u.phone_verified_at, u.identity_verified_at, u.show_full_name, u.marketing, u.avatar_url, (u.google_sub IS NOT NULL) AS has_google, (u.password_hash LIKE 'scrypt%') AS has_password, u.created_at, u.status,
  (SELECT to_jsonb(d) FROM dealers d WHERE d.user_id = u.id) AS dealer`;
export function toDealer(d: Record<string, any>, own = false): import('@/domain/types').Dealer {
  return { id: d.id, slug: d.slug, tradeName: d.trade_name, legalName: d.legal_name, licenseNo: d.license_no, ...(own ? { taxNo: d.tax_no, note: d.note } : {}), city: d.city, district: d.district, address: d.address, phone: d.phone, about: d.about, type: d.type, status: d.status, licenseCheckedAt: d.license_checked_at ? new Date(d.license_checked_at).toISOString() : null, since: new Date(d.created_at).toISOString() };
}
export function toUser(r: Record<string, any>): User {
  return { id: r.id, firstName: r.first_name, lastName: r.last_name, email: r.email, phone: r.phone, role: r.role, emailVerified: !!r.email_verified_at, phoneVerified: !!r.phone_verified_at, identityVerified: !!r.identity_verified_at, showFullName: r.show_full_name, marketing: r.marketing, avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url.startsWith('/') ? r.avatar_url : null, hasGoogle: !!r.has_google, hasPassword: r.has_password !== false, dealer: r.dealer ? toDealer(r.dealer, true) : null, createdAt: new Date(r.created_at).toISOString() };
}
export const currentUser = cache(async (): Promise<User | null> => {
  const h = await currentTokenHash(); if (!h) return null;
  const [r] = await sql`SELECT ${userColumns()}, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ${h} AND s.expires_at > now() AND u.status = 'active'`;
  if (!r) return null;
  if (Date.now() - new Date(r.last_seen_at).getTime() > 3600_000) await sql`UPDATE sessions SET last_seen_at = now() WHERE token_hash = ${h}`;
  return toUser(r);
});
export async function requireUser(): Promise<User> { const u = await currentUser(); if (!u) throw new HttpError(401, 'Bu işlem için giriş yapmalısın.'); return u; }
export async function requireStaff(admin = false): Promise<User> { const u = await requireUser(); if (u.role !== 'admin' && (admin || u.role !== 'moderator')) throw new HttpError(403, 'Bu işlem için yetkin yok.'); return u; }

/** Basit sabit pencereli sınır; sunucusuz ortamda örnekler arasında paylaşılması için veritabanında. */
export async function limit(name: string, who: string, max: number, seconds: number) {
  const key = `${name}:${who}`;
  const [r] = await sql`INSERT INTO rate_limits (key, count, reset_at) VALUES (${key}, 1, now() + ${seconds} * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END, reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END RETURNING count`;
  if (r!.count > max) throw new HttpError(429, 'Çok sık denedin. Biraz bekleyip yeniden dene.');
}
export async function audit(actor: string | null, action: string, entity: string, id: string | number, meta: unknown = {}) {
  const { ip } = await requestInfo().catch(() => ({ ip: null }));
  await sql`INSERT INTO audit (actor_id, action, entity, entity_id, meta, ip) VALUES (${actor}, ${action}, ${entity}, ${String(id)}, ${sql.json(meta as never)}, ${ip})`;
}
