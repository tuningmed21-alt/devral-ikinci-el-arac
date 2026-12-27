import 'server-only';
const e = process.env;
export const isTestMode = e.ALLOW_TEST_MODE === '1';
/** Vercel'de production ortamı mı (önizleme ve yerel geliştirme değil) */
export const isProd = e.VERCEL_ENV ? e.VERCEL_ENV === 'production' : e.NODE_ENV === 'production' && !isTestMode;
export const isPreview = e.VERCEL_ENV === 'preview';
/** Önizleme de gerçek yayın ortamıdır; yalnız açık test bayrağıyla yerel EİDS denemesi yapılabilir. */
export const enforceEidsPublication = isProd || (isPreview && !isTestMode);
const need = (k: string) => { const v = e[k]; if (!v) throw new Error(`${k} ortam değişkeni tanımlı değil (bkz. .env.example)`); return v; };

const rawSiteUrl = (e.SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/$/, '');
let canonicalOrigin = 'http://localhost:3000';
try { canonicalOrigin = new URL(rawSiteUrl).origin; } catch { /* geçersiz ayar derlemeyi bozmasın; güvenli yerel fallback */ }
export const siteOrigin = canonicalOrigin;
export const siteHost = new URL(siteOrigin).host;
export const vercelProxy = e.VERCEL === '1';
export const trustProxy = vercelProxy || e.TRUST_PROXY === '1';

const prodAllowedOrigins = new Set<string>([
  siteOrigin,
  'https://neyebinsem.vercel.app',
  'https://neyebinsem.com',
  'https://www.neyebinsem.com',
  'https://binelim.vercel.app',
  'https://devral-rho.vercel.app',
  'https://binelim.com',
  'https://www.binelim.com',
]);
for (const value of (e.ALLOWED_ORIGINS ?? '').split(',')) {
  const origin = value.trim().replace(/\/$/, '');
  if (origin) prodAllowedOrigins.add(origin);
}

const allowedOrigins = new Set<string>([...prodAllowedOrigins, 'http://localhost:3000', 'http://127.0.0.1:3000']);
for (const key of ['VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_URL', 'VERCEL_BRANCH_URL']) {
  const value = e[key]?.trim(); if (value) allowedOrigins.add(`https://${value.replace(/^https?:\/\//, '').replace(/\/$/, '')}`);
}

export const isLoopbackHost = (host: string | null | undefined): boolean =>
  !!host && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host.trim());

/** Yalnız kanonik üretim origin'lerine, açıkça izin verilen preview origin'lere veya yerel loopback eşleşmesine izin ver. */
export function isAllowedOrigin(value: string, reqHost?: string | null): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    if (isLoopbackHost(reqHost) && u.protocol === 'http:' && u.host.toLowerCase() === reqHost!.trim().toLowerCase()) {
      return true;
    }
    const origin = u.origin;
    return isProd ? prodAllowedOrigins.has(origin) : allowedOrigins.has(origin);
  } catch { return false; }
}

/** OAuth redirect URI'si için doğrulanmış izinli origin listesinden eşleşen adresi veya kanonik origin'i kullan. */
export function requestOrigin(req: Request): string {
  const directHost = req.headers.get('host');
  if (isLoopbackHost(directHost) && req.headers.get('x-forwarded-proto') !== 'https') {
    return `http://${directHost!.trim()}`;
  }
  const host = (req.headers.get('x-forwarded-host') || directHost || '').split(',')[0]?.trim();
  if (host) {
    const proto = (req.headers.get('x-forwarded-proto') || '').split(',')[0]?.trim() || (/^(localhost|127\.)/.test(host) ? 'http' : 'https');
    const candidate = `${proto}://${host}`;
    if (isAllowedOrigin(candidate, directHost)) {
      return new URL(candidate).origin;
    }
  }
  return siteOrigin;
}

export const env = {
  get databaseUrl() { return need('DATABASE_URL'); },
  get secret() { const s = need('APP_SECRET'); if (s.length < 32) throw new Error('APP_SECRET en az 32 karakter olmalı'); return s; },
  siteUrl: rawSiteUrl,
  cronSecret: e.CRON_SECRET ?? '',
  smtp: e.SMTP_URL ?? '',
  mailFrom: e.MAIL_FROM ?? '',
  sms: { url: e.SMS_URL ?? '', auth: e.SMS_AUTH_HEADER ?? '', body: e.SMS_BODY_TEMPLATE ?? '' },
  whatsapp: {
    token: (e.WHATSAPP_TOKEN ?? '').trim(),
    phoneNumberId: (e.WHATSAPP_PHONE_NUMBER_ID ?? '').trim(),
    templateName: (e.WHATSAPP_TEMPLATE_NAME ?? '').trim(),
    templateLang: (e.WHATSAPP_TEMPLATE_LANG ?? 'tr').trim(),
    apiVersion: (e.WHATSAPP_API_VERSION ?? 'v21.0').trim(),
    get enabled() { return !!(this.token && this.phoneNumberId); },
  },
  vapid: {
    publicKey: (e.VAPID_PUBLIC_KEY || e.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim(),
    privateKey: (e.VAPID_PRIVATE_KEY ?? '').trim(),
    subject: (e.VAPID_SUBJECT || 'mailto:bildirim@neyebinsem.com').trim(),
    get enabled() { return !!(this.publicKey && this.privateKey); },
  },
  google: {
    clientId: (e.GOOGLE_CLIENT_ID || e.GOOGLE_OAUTH_CLIENT_ID || '').trim(),
    clientSecret: (e.GOOGLE_CLIENT_SECRET || e.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(),
    get enabled() { return !!(this.clientId && this.clientSecret); },
  },
  blob: !!(e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID),
  /** Fotoğraftan taşıt tanıma: OpenAI uyumlu görsel-anlama APIsi. Boşsa tanıma devre dışı kalır, elle ilan devam eder. */
  vision: {
    url: (e.VISION_API_URL ?? '').replace(/\/$/, ''),
    key: e.VISION_API_KEY ?? '',
    model: e.VISION_MODEL ?? '',
    get enabled() { return !!(this.url && this.key && this.model); },
  },
  /** kapali: üretimde EİDS kapsamındaki ilan yayımlanamaz. deneme: yalnız geliştirme. canli: Bakanlık EİDS servisi zorunlu. */
  eids: {
    mode: (e.EIDS_MODE === 'canli' ? 'canli' : e.EIDS_MODE === 'deneme' && !isProd ? 'deneme' : 'kapali') as 'kapali' | 'deneme' | 'canli',
    firmaKodu: e.EIDS_FIRMA_KODU ?? '',
    user: e.EIDS_KULLANICI ?? '',
    pass: e.EIDS_SIFRE ?? '',
    base: (e.EIDS_BASE_URL ?? 'https://ws.gtb.gov.tr:8443').replace(/\/$/, ''),
    login: e.EIDS_LOGIN_URL ?? 'https://eids.ticaret.gov.tr/oturum',
  },
  /** Yalnız yerel ve önizleme: doğrulama kodunu yanıtta gösterir. */
  showCodes: e.SHOW_CODES === '1' && !isProd,
};
