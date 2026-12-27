import { NextResponse, type NextRequest } from 'next/server';

/** Her sayfa isteğine tek kullanımlık anahtarla içerik güvenliği başlığı ekler */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID()); const dev = process.env.NODE_ENV === 'development';
  const host = request.headers.get('host') ?? '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const live = process.env.VERCEL_ENV === 'production' && !local;
  const csp = [`default-src 'self'`, `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' blob: data: https://*.public.blob.vercel-storage.com`, `font-src 'self'`, `connect-src 'self'${dev ? ' ws:' : ''}`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self' https://accounts.google.com`, `frame-ancestors 'none'`, ...(live ? ['upgrade-insecure-requests'] : [])].join('; ');
  const headers = new Headers(request.headers); headers.set('x-nonce', nonce); headers.set('content-security-policy', csp);
  const r = NextResponse.next({ request: { headers } }); r.headers.set('content-security-policy', csp); return r;
}
export const config = { matcher: [{ source: '/((?!api|foto|_next/static|_next/image|font|icon|robots.txt|sitemap.xml|manifest.webmanifest).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }] }] };
