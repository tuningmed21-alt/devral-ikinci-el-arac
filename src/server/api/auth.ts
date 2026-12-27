import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { DOC_VERSIONS, SITE_NAME } from '@/domain/site';
import { isMobile, normalizePhone } from '@/domain/text';
import { sql } from '../db';
import { audit, bad, currentTokenHash, currentUser, endSession, HttpError, limit, requestInfo, requireUser, startSession, toUser, userColumns } from '../http';
import { send } from '../notify';
import { fakeVerify, hashPassword, mac, newCode, safeEqual, verifyPassword } from '../security';
import { env, t, z, type Routes } from './kit';
import { requestOrigin } from '../env';
import { flushStorageDeletions, lockUserStorage, queueStorageDeletions } from '../storage';

const safeNext = (n: string | null | undefined) => (n && /^\/(?![/\\])/.test(n) ? n : '/');
const b64url = (b: Buffer) => b.toString('base64url');

function originOf(req: Request): string {
  return requestOrigin(req);
}

async function issueCode(userId: string, purpose: 'email' | 'phone' | 'reset', target: string) {
  await limit(`kod-${purpose}`, target, 5, 3600);
  const code = newCode();
  await sql`UPDATE codes SET used_at = now() WHERE user_id = ${userId} AND purpose = ${purpose} AND used_at IS NULL`;
  const [r] = await sql`INSERT INTO codes (user_id, purpose, target, code_hash, expires_at) VALUES (${userId}, ${purpose}, ${target}, '', now() + interval '10 minutes') RETURNING id`;
  await sql`UPDATE codes SET code_hash = ${mac(`${r!.id}:${code}`)} WHERE id = ${r!.id}`;
  const text = {
    email: `E-posta adresini doğrulamak için kodun: ${code}\nKod 10 dakika geçerlidir. Bu kodu kimseyle paylaşma.`,
    phone: `${SITE_NAME} telefon dogrulama kodun: ${code}. Yalniz numarani dogrulamak icindir, kimseyle paylasma.`,
    reset: `Şifreni yenilemek için kodun: ${code}\nKod 10 dakika geçerlidir. Bunu sen istemediysen bu iletiyi yok say.`,
  }[purpose];
  const sent = await send(purpose === 'phone' ? 'sms' : 'email', target, purpose === 'reset' ? 'Şifre yenileme kodun' : 'Doğrulama kodun', text, { must: true });
  if (!sent && !env.showCodes) throw new HttpError(503, purpose === 'phone' ? 'SMS şu anda gönderilemiyor. Biraz sonra yeniden dene.' : 'E-posta şu anda gönderilemiyor. Biraz sonra yeniden dene.');
  return env.showCodes ? { testCode: code } : {};
}

async function consumeCode(userId: string, purpose: string, code: string): Promise<string> {
  const [c] = await sql`UPDATE codes SET attempts = attempts + 1 WHERE id = (SELECT id FROM codes WHERE user_id = ${userId} AND purpose = ${purpose} AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC, id DESC LIMIT 1) RETURNING id, code_hash, target, attempts`;
  if (!c) return bad('Kodun süresi dolmuş. Yeni kod iste.');
  if (c.attempts > 5) return bad('Çok fazla yanlış deneme. Yeni kod iste.');
  if (!safeEqual(mac(`${c.id}:${code}`), c.code_hash)) return bad('Kod yanlış.');
  await sql`UPDATE codes SET used_at = now() WHERE user_id = ${userId} AND purpose = ${purpose} AND used_at IS NULL`;
  return c.target;
}

export async function consent(userId: string, kind: keyof typeof DOC_VERSIONS, granted: boolean) {
  const { ip, agent } = await requestInfo();
  await sql`INSERT INTO consents (user_id, kind, version, granted, ip, agent) VALUES (${userId}, ${kind}, ${DOC_VERSIONS[kind]}, ${granted}, ${ip}, ${agent})`;
}

export async function sessionInfo() {
  const user = await currentUser();
  if (!user) return { user: null, unread: 0, notices: 0 };
  const [c] = await sql`SELECT (SELECT count(*)::int FROM threads th WHERE (th.buyer_id = ${user.id} AND th.last_at > th.buyer_read_at) OR (th.seller_id = ${user.id} AND th.last_at > th.seller_read_at)) AS unread, (SELECT count(*)::int FROM notices WHERE user_id = ${user.id} AND read_at IS NULL) AS notices`;
  return { user, unread: c!.unread, notices: c!.notices };
}

function deriveNamesFromEmail(email: string): { firstName: string; lastName: string } {
  const local = (email.split('@')[0] ?? 'uye')
    .replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ._-]+/g, ' ')
    .replace(/[._-]+/g, ' ')
    .trim();
  const parts = local.split(/\s+/).filter((p) => p.length >= 2);
  const cap = (w: string) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1, 40).toLocaleLowerCase('tr-TR');
  const firstName = parts[0] ? cap(parts[0]) : 'Üye';
  const lastName = parts[1] ? cap(parts[1]) : 'Kullanıcı';
  return { firstName, lastName };
}

function fbConfig() {
  const clientId = process.env.FACEBOOK_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim() ?? '';
  return { enabled: Boolean(clientId && clientSecret), clientId, clientSecret };
}

function igConfig() {
  const clientId = (process.env.INSTAGRAM_CLIENT_ID ?? process.env.FACEBOOK_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.INSTAGRAM_CLIENT_SECRET ?? process.env.FACEBOOK_CLIENT_SECRET ?? '').trim();
  return { enabled: Boolean(process.env.INSTAGRAM_CLIENT_ID && clientId && clientSecret), clientId, clientSecret };
}

const KNOWN_DESKTOP_GOOGLE_CLIENTS = new Set(
  (process.env.KNOWN_DESKTOP_GOOGLE_CLIENTS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
);

function isGoogleWebReady(): boolean {
  return env.google.enabled && !KNOWN_DESKTOP_GOOGLE_CLIENTS.has(env.google.clientId);
}

export const authRoutes: Routes = {
  'GET /session': async () => sessionInfo(),
  'GET /auth/providers': async () => ({
    google: env.google.enabled,
    googleWebReady: isGoogleWebReady(),
    facebook: fbConfig().enabled,
    instagram: igConfig().enabled,
  }),

  // ——— Facebook & Instagram (Meta OAuth 2.0)
  'GET /auth/facebook': async ({ url, req }) => {
    const next = safeNext(url.searchParams.get('devam'));
    const terms = url.searchParams.get('sozlesme') !== '0';
    const fb = fbConfig();
    if (!fb.enabled) {
      return new Response(null, {
        status: 303,
        headers: {
          location: `/giris?devam=${encodeURIComponent(next)}&hata=${encodeURIComponent('Facebook ile giriş yakında açılacak. Şimdilik Google, e-posta veya telefon numaranla saniyeler içinde giriş yapabilirsin.')}`,
        },
      });
    }
    const state = b64url(randomBytes(24));
    const origin = originOf(req);
    const redirectUri = `${origin}/api/auth/facebook/callback`;
    const payload = Buffer.from(JSON.stringify({ state, next, redirectUri, terms, at: Date.now() })).toString('base64url');
    const sig = mac(`fboauth:${payload}`);
    const secure = origin.startsWith('https') ? '; Secure' : '';
    const cookie = `fb_oauth=${payload}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
    const authUrl = new URL('https://www.facebook.com/v20.0/dialog/oauth');
    authUrl.searchParams.set('client_id', fb.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'email,public_profile');
    authUrl.searchParams.set('state', state);
    return new Response(null, { status: 302, headers: { location: authUrl.toString(), 'set-cookie': cookie, 'cache-control': 'no-store' } });
  },

  'GET /auth/facebook/callback': async ({ url, req }) => {
    const fail = (msg: string, next = '/') =>
      new Response(null, {
        status: 303,
        headers: { location: `/giris?devam=${encodeURIComponent(safeNext(next))}&hata=${encodeURIComponent(msg)}`, 'set-cookie': 'fb_oauth=; Path=/; Max-Age=0' },
      });
    const fb = fbConfig();
    if (!fb.enabled) return fail('Facebook ile giriş yapılandırılmamış.');
    if (url.searchParams.get('error')) return fail('Facebook ile giriş iptal edildi.');
    const raw = /(?:^|;\s*)fb_oauth=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '';
    const [payload, sig] = raw.split('.');
    if (!payload || !sig || !safeEqual(sig, mac(`fboauth:${payload}`))) return fail('Oturum doğrulaması geçersiz.');
    let saved: { state: string; next: string; redirectUri: string; terms?: boolean; at: number };
    try { saved = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return fail('Oturum verisi okunamadı.'); }
    if (Date.now() - saved.at > 600_000) return fail('Giriş süresi doldu. Yeniden dene.', saved.next);
    const code = url.searchParams.get('code') ?? '';
    if (!code || url.searchParams.get('state') !== saved.state) return fail('Güvenlik doğrulaması başarısız.', saved.next);
    try {
      const tokenUrl = new URL('https://graph.facebook.com/v20.0/oauth/access_token');
      tokenUrl.searchParams.set('client_id', fb.clientId);
      tokenUrl.searchParams.set('client_secret', fb.clientSecret);
      tokenUrl.searchParams.set('redirect_uri', saved.redirectUri);
      tokenUrl.searchParams.set('code', code);
      const tokenRes = await fetch(tokenUrl);
      const tokenData = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
      if (!tokenRes.ok || !tokenData?.access_token) return fail('Facebook bağlantısı tamamlanamadı.', saved.next);
      const meRes = await fetch(`https://graph.facebook.com/me?fields=id,first_name,last_name,name,email&access_token=${encodeURIComponent(tokenData.access_token)}`);
      const me = (await meRes.json().catch(() => null)) as { id?: string; email?: string; first_name?: string; last_name?: string; name?: string } | null;
      if (!meRes.ok || !me?.id) return fail('Facebook profil bilgileri alınamadı.', saved.next);
      const email = (me.email?.trim().toLowerCase() || `fb-${me.id}@uye.neyebinsem.local`);
      const firstName = (me.first_name || me.name?.split(' ')[0] || 'Üye').trim().slice(0, 50);
      const lastName = (me.last_name || me.name?.split(' ').slice(1).join(' ') || 'Kullanıcı').trim().slice(0, 50);
      let [u] = await sql`SELECT id, status FROM users WHERE lower(email) = ${email} AND status <> 'deleted' LIMIT 1`;
      if (u) {
        if (u.status === 'suspended') return fail('Bu üyelik askıya alındı.', saved.next);
      } else {
        const [created] = await sql`INSERT INTO users (email, password_hash, first_name, last_name, email_verified_at) VALUES (${email}, ${`oauth:facebook:${randomBytes(16).toString('hex')}`}, ${firstName}, ${lastName}, ${me.email ? new Date() : null}) RETURNING id, status`;
        u = created!;
        await consent(u.id, 'sozlesme', true);
        await audit(u.id, 'facebook-kayit', 'user', u.id);
      }
      await startSession(u.id);
      return new Response(null, { status: 303, headers: { location: safeNext(saved.next), 'set-cookie': 'fb_oauth=; Path=/; Max-Age=0', 'cache-control': 'no-store' } });
    } catch {
      return fail('Facebook ile giriş sırasında bir sorun oluştu.', saved.next);
    }
  },

  'GET /auth/instagram': async ({ url }) => {
    const next = safeNext(url.searchParams.get('devam'));
    const ig = igConfig();
    if (!ig.enabled) {
      return new Response(null, {
        status: 303,
        headers: {
          location: `/giris?devam=${encodeURIComponent(next)}&hata=${encodeURIComponent('Instagram ile giriş yakında açılacak. Şimdilik Google, e-posta veya telefon numaranla saniyeler içinde giriş yapabilirsin.')}`,
        },
      });
    }
    return new Response(null, { status: 302, headers: { location: `/api/auth/facebook?devam=${encodeURIComponent(next)}&sozlesme=1` } });
  },

  // ——— Google OAuth 2.0 + PKCE (S256)
  'GET /auth/google': async ({ url, req }) => {
    const next = safeNext(url.searchParams.get('devam'));
    const terms = url.searchParams.get('sozlesme') === '1';
    if (!env.google.enabled) {
      return new Response(null, {
        status: 303,
        headers: { location: `/giris?devam=${encodeURIComponent(next)}&hata=${encodeURIComponent('Google ile giriş henüz yapılandırılmadı. Yönetici Vercel ortam değişkenlerine GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET eklediğinde anında aktif olur.')}` },
      });
    }
    const state = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const origin = originOf(req);
    const redirectUri = `${origin}/api/auth/google/callback`;
    const payload = Buffer.from(JSON.stringify({ state, verifier, next, redirectUri, terms, at: Date.now() })).toString('base64url');
    const sig = mac(`goauth:${payload}`);
    const secure = origin.startsWith('https') ? '; Secure' : '';
    const cookie = `g_oauth=${payload}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', env.google.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    return new Response(null, { status: 302, headers: { location: authUrl.toString(), 'set-cookie': cookie, 'cache-control': 'no-store' } });
  },

  'GET /auth/google/callback': async ({ url, req }) => {
    const fail = (msg: string, next = '/') => new Response(null, {
      status: 303,
      headers: { location: `/giris?devam=${encodeURIComponent(safeNext(next))}&hata=${encodeURIComponent(msg)}`, 'set-cookie': 'g_oauth=; Path=/; Max-Age=0' },
    });
    if (!env.google.enabled) return fail('Google ile giriş yapılandırılmamış.');
    if (url.searchParams.get('error')) return fail('Google ile giriş iptal edildi.');

    const raw = /(?:^|;\s*)g_oauth=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '';
    const [payload, sig] = raw.split('.');
    if (!payload || !sig || !safeEqual(sig, mac(`goauth:${payload}`))) return fail('Oturum doğrulaması geçersiz. Yeniden dene.');

    let saved: { state: string; verifier: string; next: string; redirectUri: string; terms?: boolean; at: number };
    try { saved = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return fail('Oturum verisi okunamadı.'); }
    if (Date.now() - saved.at > 600_000) return fail('Google giriş süresi doldu. Yeniden dene.', saved.next);

    const code = url.searchParams.get('code') ?? '';
    const state = url.searchParams.get('state') ?? '';
    if (!code || state !== saved.state) return fail('Güvenlik doğrulaması başarısız. Yeniden dene.', saved.next);

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: env.google.clientId,
          client_secret: env.google.clientSecret,
          redirect_uri: saved.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: saved.verifier,
        }),
      });
      const tokenData = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
      if (!tokenRes.ok || !tokenData?.access_token) return fail('Google bağlantısı tamamlanamadı. Yeniden dene.', saved.next);

      const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await userRes.json().catch(() => null)) as {
        sub?: string; email?: string; email_verified?: boolean; given_name?: string; family_name?: string; name?: string; picture?: string;
      } | null;
      if (!userRes.ok || !profile?.sub || !profile?.email) return fail('Google hesap bilgileri alınamadı.', saved.next);
      if (profile.email_verified !== true) return fail('Google hesabındaki e-posta adresi doğrulanmış olmalı.', saved.next);

      const email = profile.email.trim().toLowerCase();
      const firstName = (profile.given_name || profile.name?.split(' ')[0] || email.split('@')[0] || 'Üye').trim().slice(0, 50);
      const lastName = (profile.family_name || profile.name?.split(' ').slice(1).join(' ') || 'Kullanıcı').trim().slice(0, 50);
      // Üçüncü taraf profil resmi istemciye IP sızdırmasın; varsayılan baş harf avatar gösterimi kullanılır.
      const avatarUrl: string | null = null;

      let [u] = await sql`SELECT id, email, role, status, google_sub, email_verified_at, password_hash FROM users WHERE (google_sub = ${profile.sub} OR lower(email) = ${email}) AND status <> 'deleted' ORDER BY (google_sub = ${profile.sub}) DESC LIMIT 1`;

      if (u) {
        if (u.google_sub && u.google_sub !== profile.sub) return fail('Bu üyelik başka bir Google hesabına bağlı. Destek sayfasından yazabilirsin.', saved.next);
        if (u.status === 'suspended') return fail('Bu üyelik askıya alındı. Destek sayfasından yazabilirsin.', saved.next);
        const needsLink = !u.google_sub;
        if (needsLink && !u.email_verified_at) return fail('Bu üyeliğin e-postası doğrulanmadan Google hesabına bağlanamaz. Önce mevcut şifrenle giriş yapıp e-postanı doğrula.', saved.next);
        const rotatePassword = needsLink && String(u.password_hash).startsWith('scrypt');
        if (needsLink) {
          const oauthPassword = `oauth:google:${randomBytes(16).toString('hex')}`;
          await sql.begin(async (tx) => {
            await tx`UPDATE users SET google_sub = ${profile.sub!}, avatar_url = NULL, email_verified_at = coalesce(email_verified_at, ${new Date()}), password_hash = ${rotatePassword ? oauthPassword : u!.password_hash} WHERE id = ${u!.id}`;
            await tx`DELETE FROM sessions WHERE user_id = ${u!.id}`;
          });
          await audit(u.id, 'google-hesap-baglandi', 'user', u.id);
        } else {
          await sql`UPDATE users SET avatar_url = NULL, email_verified_at = coalesce(email_verified_at, ${new Date()}) WHERE id = ${u.id}`;
          await audit(u.id, 'google-giris', 'user', u.id);
        }
      } else {
        if (!saved.terms) return fail('Yeni üyelik için önce Üyelik sözleşmesini kabul et. E-posta ile kayıt sayfasını kullanabilirsin.', saved.next);
        const [created] = await sql`INSERT INTO users (email, password_hash, first_name, last_name, email_verified_at, google_sub, avatar_url) VALUES (${email}, ${`oauth:google:${randomBytes(16).toString('hex')}`}, ${firstName}, ${lastName}, ${new Date()}, ${profile.sub}, ${avatarUrl}) RETURNING id, email, role`;
        u = created!;
        await consent(u.id, 'sozlesme', true);
        await audit(u.id, 'google-kayit', 'user', u.id);
      }

      await startSession(u.id);
      return new Response(null, {
        status: 303,
        headers: { location: safeNext(saved.next), 'set-cookie': 'g_oauth=; Path=/; Max-Age=0', 'cache-control': 'no-store' },
      });
    } catch {
      return fail('Google ile giriş sırasında beklenmeyen bir sorun oluştu. Yeniden dene.', saved.next);
    }
  },

  'POST /auth/register': async ({ body }) => {
    const { ip } = await requestInfo(); await limit('kayit', ip, 10, 3600);
    const b = await body(z.object({
      firstName: z.string().trim().max(50, 'Ad en fazla 50 karakter olabilir.').optional().default(''),
      lastName: z.string().trim().max(50, 'Soyad en fazla 50 karakter olabilir.').optional().default(''),
      email: t.email,
      password: t.password,
      terms: z.literal(true, { error: 'Üyelik sözleşmesini onaylamalısın.' }),
      marketing: z.boolean().default(false),
    }));
    const auto = deriveNamesFromEmail(b.email);
    const firstName = b.firstName.length >= 2 ? b.firstName : auto.firstName;
    const lastName = b.lastName.length >= 2 ? b.lastName : auto.lastName;
    const [dup] = await sql`SELECT 1 FROM users WHERE lower(email) = ${b.email} AND status <> 'deleted'`; if (dup) bad('Bu e-posta adresiyle bir üyelik var. Giriş yap veya şifreni yenile.', { email: 'Bu adres kullanılıyor.' });
    const [u] = await sql`INSERT INTO users (email, password_hash, first_name, last_name, marketing) VALUES (${b.email}, ${await hashPassword(b.password)}, ${firstName}, ${lastName}, ${b.marketing}) RETURNING id`;
    await consent(u!.id, 'sozlesme', true); if (b.marketing) await consent(u!.id, 'ticari', true);
    await startSession(u!.id);
    const extra = await issueCode(u!.id, 'email', b.email).catch((e) => ({ warning: (e as Error).message }));
    const [r] = await sql`SELECT ${userColumns()} FROM users u WHERE u.id = ${u!.id}`; return { user: toUser(r!), ...extra };
  },
  'POST /auth/quick-entry': async ({ body }) => {
    const { ip } = await requestInfo();
    await limit('hizli-eposta-ip', ip, 25, 900);
    const b = await body(z.object({
      email: t.email,
      password: z.string().min(6, 'Şifre en az 6 karakter olmalı.').max(200),
      terms: z.boolean().optional().default(true),
      marketing: z.boolean().optional().default(false),
    }));
    await limit('hizli-eposta', b.email, 10, 900);

    const [existing] = await sql`SELECT u.password_hash, ${userColumns()} FROM users u WHERE lower(u.email) = ${b.email} AND u.status <> 'deleted' AND NOT u.is_sample LIMIT 1`;
    if (existing) {
      if (existing.status === 'suspended') throw new HttpError(403, 'Bu üyelik askıya alındı. Destek sayfasından yazabilirsin.');
      if (!existing.password_hash.startsWith('scrypt')) {
        throw new HttpError(401, 'Bu e-posta daha önce şifresiz girişle açılmış. Alttaki “Şifremi unuttum” bağlantısından yeni şifre belirleyebilirsin.');
      }
      const ok = await verifyPassword(b.password, existing.password_hash);
      if (!ok) {
        throw new HttpError(401, 'Bu e-posta adresi kayıtlı ancak girdiğin şifre eşleşmedi. “Göster” düğmesiyle şifreni kontrol et veya “Şifremi unuttum” bağlantısını kullan.');
      }
      await startSession(existing.id);
      return { user: toUser(existing), created: false };
    }

    if (!b.terms) return bad('Devam etmek için Üyelik Sözleşmesi onay kutusunu işaretle.');
    const auto = deriveNamesFromEmail(b.email);
    const [u] = await sql`INSERT INTO users (email, password_hash, first_name, last_name, marketing) VALUES (${b.email}, ${await hashPassword(b.password)}, ${auto.firstName}, ${auto.lastName}, ${b.marketing}) RETURNING id`;
    await consent(u!.id, 'sozlesme', true);
    if (b.marketing) await consent(u!.id, 'ticari', true);
    await startSession(u!.id);
    await issueCode(u!.id, 'email', b.email).catch(() => {});
    const [r] = await sql`SELECT ${userColumns()} FROM users u WHERE u.id = ${u!.id}`;
    return { user: toUser(r!), created: true };
  },
  'POST /auth/phone-quick': async ({ body }) => {
    const { ip } = await requestInfo(); await limit('tel-giris-ip', ip, 25, 900);
    const b = await body(z.object({
      phone: z.string().min(7, 'Cep telefonu numaranı yaz.').max(25),
      password: z.string().min(6, 'Şifre en az 6 karakter olmalı.').max(200),
      mode: z.enum(['giris', 'uye-ol', 'auto']).optional().default('auto'),
      terms: z.boolean().optional().default(true),
    }));
    const p = normalizePhone(b.phone);
    if (!p || !isMobile(p)) return bad('Geçerli bir cep telefonu yaz (örn: 0539 718 74 86).', { phone: '05xx ile başlayan numaranı yaz.' });
    await limit('tel-giris', p, 10, 900);

    const [existing] = await sql`SELECT u.password_hash, ${userColumns()} FROM users u WHERE u.phone = ${p} AND u.status <> 'deleted' AND NOT u.is_sample ORDER BY (u.phone_verified_at IS NOT NULL) DESC, u.created_at ASC LIMIT 1`;
    if (existing) {
      if (existing.status === 'suspended') throw new HttpError(403, 'Bu üyelik askıya alındı.');
      const ok = existing.password_hash.startsWith('scrypt') ? await verifyPassword(b.password, existing.password_hash) : await fakeVerify();
      if (!ok) {
        throw new HttpError(401, 'Bu telefon numarası kayıtlı ancak girdiğin şifre eşleşmedi. “Göster” düğmesiyle şifreni kontrol et.');
      }
      await startSession(existing.id);
      return { user: toUser(existing), created: false };
    }

    if (!b.terms) return bad('Devam etmek için Üyelik Sözleşmesi onay kutusunu işaretle.');
    const synthEmail = `tel-${p.replace(/\D/g, '')}-${randomBytes(2).toString('hex')}@uye.neyebinsem.local`;
    const [u] = await sql`INSERT INTO users (email, phone, password_hash, first_name, last_name, marketing) VALUES (${synthEmail}, ${p}, ${await hashPassword(b.password)}, ${'Üye'}, ${p.slice(-4)}, false) RETURNING id`;
    await consent(u!.id, 'sozlesme', true);
    await startSession(u!.id);
    const [r] = await sql`SELECT ${userColumns()} FROM users u WHERE u.id = ${u!.id}`;
    return { user: toUser(r!), created: true };
  },
  'POST /auth/login': async ({ body }) => {
    const b = await body(z.object({ email: t.email, password: z.string().min(1, 'Şifreni yaz.').max(200) })); const { ip } = await requestInfo();
    await limit('giris-ip', ip, 30, 900); await limit('giris', b.email, 8, 900);
    const [u] = await sql`SELECT u.password_hash, ${userColumns()} FROM users u WHERE lower(u.email) = ${b.email} AND u.status <> 'deleted' AND NOT u.is_sample`;
    const ok = u && u.password_hash.startsWith('scrypt') ? await verifyPassword(b.password, u.password_hash) : await fakeVerify();
    if (!u || !ok) throw new HttpError(401, u && !u.password_hash.startsWith('scrypt') ? 'Bu hesap Google ile açılmış. “Google ile devam et” düğmesini kullan veya şifreni yenile.' : 'E-posta veya şifre yanlış.');
    if (u.status === 'suspended') throw new HttpError(403, 'Bu üyelik askıya alındı. Ayrıntı için destek sayfasından yazabilirsin.');
    await startSession(u.id); return { user: toUser(u) };
  },
  'POST /auth/logout': async () => { await endSession(); },
  'POST /auth/email/send': async () => { const u = await requireUser(); if (u.emailVerified) bad('E-posta adresin zaten doğrulanmış.'); return issueCode(u.id, 'email', u.email); },
  'POST /auth/email/verify': async ({ body }) => {
    const u = await requireUser();
    const { code } = await body(z.object({ code: z.string().regex(/^\d{6}$/, 'Kod 6 haneli olmalı.') }));
    await consumeCode(u.id, 'email', code);
    await sql`UPDATE users SET email_verified_at = now() WHERE id = ${u.id}`;
  },
  'POST /auth/phone/send': async ({ body }) => {
    const u = await requireUser(); const { phone } = await body(z.object({ phone: z.string() })); const p = normalizePhone(phone);
    if (!p || !isMobile(p)) return bad('Geçerli bir cep telefonu yaz.', { phone: '05xx ile başlayan numaranı yaz.' });
    const [dup] = await sql`SELECT 1 FROM users WHERE phone = ${p} AND phone_verified_at IS NOT NULL AND status <> 'deleted' AND id <> ${u.id}`; if (dup) bad('Bu numara başka bir üyelikte doğrulanmış.');
    return issueCode(u.id, 'phone', p);
  },
  'POST /auth/phone/verify': async ({ body }) => { const u = await requireUser(); const { code } = await body(z.object({ code: z.string().regex(/^\d{6}$/, 'Kod 6 haneli olmalı.') })); const p = await consumeCode(u.id, 'phone', code); await sql`UPDATE users SET phone = ${p}, phone_verified_at = now(), identity_checked_at = now() WHERE id = ${u.id}`; await audit(u.id, 'telefon-dogrulandi', 'user', u.id); },
  'POST /auth/forgot': async ({ body }) => {
    const { email } = await body(z.object({ email: t.email })); const { ip } = await requestInfo(); await limit('unuttum', ip, 10, 3600);
    const warning = 'Şifre yenileme e-postası şu anda gönderilemiyor. Biraz sonra yeniden dene.';
    if (!env.smtp && !env.showCodes) return { warning };
    const [u] = await sql`SELECT id FROM users WHERE lower(email) = ${email} AND status = 'active' AND NOT is_sample`;
    if (!u) return {};
    return issueCode(u.id, 'reset', email).catch(() => ({ warning }));
  },
  'POST /auth/reset': async ({ body }) => {
    const b = await body(z.object({ email: t.email, code: z.string().regex(/^\d{6}$/, 'Kod 6 haneli olmalı.'), password: t.password })); const { ip } = await requestInfo(); await limit('yenile', ip, 15, 3600);
    const [u] = await sql`SELECT id FROM users WHERE lower(email) = ${b.email} AND status = 'active'`; if (!u) return bad('Kod yanlış veya süresi dolmuş.');
    await consumeCode(u.id, 'reset', b.code); await sql`UPDATE users SET password_hash = ${await hashPassword(b.password)}, email_verified_at = coalesce(email_verified_at, now()) WHERE id = ${u.id}`;
    await sql`DELETE FROM sessions WHERE user_id = ${u.id}`; await audit(u.id, 'sifre-yenilendi', 'user', u.id); await startSession(u.id);
  },

  'PATCH /me': async ({ body }) => {
    const u = await requireUser();
    const b = await body(z.object({ firstName: t.text(2, 50, 'Ad').optional(), lastName: t.text(2, 50, 'Soyad').optional(), showFullName: z.boolean().optional(), marketing: z.boolean().optional(), phone: z.string().max(25).optional() }));
    if (u.identityVerified && ((b.firstName !== undefined && b.firstName !== u.firstName) || (b.lastName !== undefined && b.lastName !== u.lastName))) bad('Kimliğin doğrulandığı için adını veya soyadını buradan değiştiremezsin. Destek sayfasından yaz.');
    let phone = u.phone;
    if (b.phone !== undefined) {
      const p = b.phone.trim() ? normalizePhone(b.phone) : null;
      if (b.phone.trim() && (!p || !isMobile(p))) bad('Geçerli bir cep telefonu yaz.', { phone: '05xx ile başlayan numaranı yaz.' });
      phone = p;
    }
    await sql`UPDATE users SET first_name = ${b.firstName ?? u.firstName}, last_name = ${b.lastName ?? u.lastName}, show_full_name = ${b.showFullName ?? u.showFullName}, marketing = ${b.marketing ?? u.marketing}, phone_verified_at = CASE WHEN phone IS DISTINCT FROM ${phone} THEN NULL ELSE phone_verified_at END, phone = ${phone} WHERE id = ${u.id}`;
    if (phone !== u.phone) await sql`UPDATE codes SET used_at = now() WHERE user_id = ${u.id} AND purpose = 'phone' AND used_at IS NULL`;
    if (b.marketing !== undefined && b.marketing !== u.marketing) await consent(u.id, 'ticari', b.marketing);
  },
  'POST /me/password': async ({ body }) => {
    const u = await requireUser(); await limit('sifre', u.id, 8, 900);
    if (!u.emailVerified && (env.smtp || env.showCodes)) bad('Şifre belirlemek için önce e-posta adresini doğrula.');
    const b = await body(z.object({ current: z.string().max(200).default(''), password: t.password }));
    const [r] = await sql`SELECT password_hash FROM users WHERE id = ${u.id}`;
    if (r!.password_hash.startsWith('scrypt') && !(await verifyPassword(b.current, r!.password_hash))) bad('Şu anki şifren yanlış.', { current: 'Şifre yanlış.' });
    await sql`UPDATE users SET password_hash = ${await hashPassword(b.password)} WHERE id = ${u.id}`;
    const current = await currentTokenHash(); if (!current) throw new HttpError(401, 'Oturumun doğrulanamadı. Yeniden giriş yap.');
    await sql`DELETE FROM sessions WHERE user_id = ${u.id} AND token_hash <> ${current}`;
    await audit(u.id, 'sifre-degisti', 'user', u.id);
  },
  'GET /me/sessions': async () => { const u = await requireUser(); const cur = await currentTokenHash(); return (await sql`SELECT id, token_hash, created_at, last_seen_at, ip, agent FROM sessions WHERE user_id = ${u.id} AND expires_at > now() ORDER BY last_seen_at DESC`).map((s) => ({ id: s.id, current: s.token_hash === cur, createdAt: s.created_at, lastSeenAt: s.last_seen_at, ip: s.ip, agent: s.agent })); },
  'DELETE /me/sessions/:id': async ({ p }) => { const u = await requireUser(); const id = z.uuid().safeParse(p.id); if (!id.success) throw new HttpError(404, 'Oturum bulunamadı.'); await sql`DELETE FROM sessions WHERE user_id = ${u.id} AND id = ${id.data}`; },
  'GET /me/export': async () => {
    const u = await requireUser(); await limit('disa-aktar', u.id, 5, 3600); const q = async (s: PromiseLike<unknown>) => s;
    const [consents, listings, favorites, saved, garage, messages, cases, requests, sessions, photos] = await Promise.all([
      q(sql`SELECT kind, version, granted, created_at FROM consents WHERE user_id = ${u.id}`),
      q(sql`SELECT id, category, title, description, price, year, usage, city, district, attrs, panels, status, created_at, published_at FROM listings WHERE user_id = ${u.id}`),
      q(sql`SELECT listing_id, note, created_at FROM favorites WHERE user_id = ${u.id}`),
      q(sql`SELECT name, query, notify, created_at FROM saved_searches WHERE user_id = ${u.id}`),
      q(sql`SELECT data, created_at FROM garage WHERE user_id = ${u.id}`),
      q(sql`SELECT m.thread_id, CASE WHEN m.sender_id = ${u.id} THEN m.body ELSE '[karşı tarafın mesajı]' END AS body, m.created_at, m.warn, CASE WHEN m.sender_id = ${u.id} THEN m.visit ELSE NULL END AS visit, (m.sender_id = ${u.id}) AS mine FROM messages m JOIN threads t ON t.id = m.thread_id WHERE t.buyer_id = ${u.id} OR t.seller_id = ${u.id} ORDER BY m.created_at`),
      q(sql`SELECT kind, subject, body, name, email, phone, url, status, created_at FROM cases WHERE user_id = ${u.id}`),
      q(sql`SELECT category, brand_name, series_name, year_min, year_max, budget_max, km_max, city, district, fuel, gear, notes, contact_name, contact_phone, contact_email, status, created_at FROM buyer_requests WHERE user_id = ${u.id}`),
      q(sql`SELECT created_at, last_seen_at, ip, agent FROM sessions WHERE user_id = ${u.id}`),
      q(sql`SELECT p.id, p.listing_id, p.url, p.thumb, p.sort, p.created_at FROM photos p JOIN listings l ON l.id = p.listing_id WHERE l.user_id = ${u.id} ORDER BY p.listing_id, p.sort`),
    ]);
    return new Response(JSON.stringify({ hazirlandi: new Date().toISOString(), uyelik: u, onaylar: consents, ilanlar: listings, favoriler: favorites, aramalar: saved, garaj: garage, talepler: requests, mesajlar: messages, fotoğraflar: photos, basvurular: cases, oturumlar: sessions }, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="verilerim.json"', 'cache-control': 'no-store' } });
  },
  'POST /me/delete': async ({ body }) => {
    const u = await requireUser(); await limit('sil', u.id, 5, 900);
    const b = await body(z.object({ password: z.string().max(200) }));
    const [r] = await sql`SELECT password_hash FROM users WHERE id = ${u.id}`;
    if (r!.password_hash.startsWith('scrypt')) {
      if (!(await verifyPassword(b.password, r!.password_hash))) bad('Şifre yanlış.', { password: 'Şifre yanlış.' });
    } else if (b.password.trim().toLocaleUpperCase('tr-TR') !== 'SİL' && b.password.trim().toUpperCase() !== 'SIL') {
      bad('Onaylamak için SİL yaz.', { password: 'SİL yazmalısın.' });
    }
    if (u.role === 'admin') bad('Yönetici üyeliği buradan silinemez.');
    let photoKeys: string[] = [];
    await sql.begin(async (tx) => {
      await lockUserStorage(tx, u.id);
      const photoRows = await tx`SELECT p.storage_key, p.thumb_key FROM photos p JOIN listings l ON l.id = p.listing_id WHERE l.user_id = ${u.id}`;
      photoKeys = [...new Set(photoRows.flatMap((x) => [x.storage_key, x.thumb_key]).filter((x): x is string => typeof x === 'string' && !!x))];
      await tx`UPDATE listings SET status = 'kaldirildi', updated_at = now() WHERE user_id = ${u.id}`;
      await queueStorageDeletions(photoKeys, tx);
      await tx`DELETE FROM photos WHERE listing_id IN (SELECT id FROM listings WHERE user_id = ${u.id})`;
      await tx`UPDATE buyer_requests SET user_id = NULL, contact_name = '', contact_phone = '', contact_email = '', notes = '' WHERE user_id = ${u.id}`;
      await tx`UPDATE cases SET user_id = NULL, name = '', email = '', phone = '', body = '[üyelik silindi; başvuru kaydı saklanıyor]', url = '' WHERE user_id = ${u.id}`;
      await tx`UPDATE users SET status = 'deleted', deleted_at = now(), marketing = false, password_hash = '', google_sub = NULL WHERE id = ${u.id}`;
      for (const x of ['sessions', 'favorites', 'saved_searches', 'garage', 'notices', 'dealer_follows'] as const) await tx`DELETE FROM ${tx(x)} WHERE user_id = ${u.id}`;
      await tx`UPDATE dealers SET status = 'askida' WHERE user_id = ${u.id}`;
    });
    let storageRetry = false;
    try {
      const result = await flushStorageDeletions();
      const pending = photoKeys.length ? await sql`SELECT count(*)::int AS n FROM storage_deletions WHERE storage_key = ANY(${photoKeys}::text[])` : [];
      storageRetry = result.failed > 0 || !!pending[0]?.n;
    } catch { storageRetry = true; }
    await audit(u.id, 'uyelik-silindi', 'user', u.id, { depoSilmeKuyrugu: photoKeys.length, depoSilmeErtelemesi: storageRetry });
    await endSession();
    return { ok: true, storageRetry };
  },
};
