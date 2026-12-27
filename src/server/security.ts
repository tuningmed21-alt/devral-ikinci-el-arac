import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { env } from './env';

// OWASP'ın scrypt için önerdiği eşdeğer ayarlardan biri: N=2^15, r=8, p=3
const N = 2 ** 15, R = 8, P = 3;
const derive = (pw: string, salt: Buffer, n = N, r = R, p = P) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 64, { N: n, r, p, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) { const salt = randomBytes(16); return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${(await derive(pw, salt)).toString('base64')}`; }
export async function verifyPassword(pw: string, stored: string) {
  const [, n, r, p, salt, hash] = stored.split('$'); if (!salt || !hash) return false;
  const want = Buffer.from(hash, 'base64'); const got = await derive(pw, Buffer.from(salt, 'base64'), +n!, +r!, +p!);
  return want.length === got.length && timingSafeEqual(want, got);
}
/** Kullanıcı yoksa da aynı süreyi harcamak için */
export const fakeVerify = () => derive('x', Buffer.alloc(16)).then(() => false);

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const mac = (s: string) => createHmac('sha256', env.secret).update(s).digest('hex');
export const safeEqual = (a: string, b: string) => { const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b)); return timingSafeEqual(x, y); };

const key = () => createHash('sha256').update(`plate:${env.secret}`).digest();
export function encrypt(s: string) { const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); }
export function decrypt(s: string | null): string | null {
  if (!s) return null;
  try { const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return null; }
}
