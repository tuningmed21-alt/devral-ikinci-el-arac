import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { SITE_NAME, SITE_TAGLINE } from '@/domain/site';
import { env } from '@/server/env';
import { getSettings } from '@/server/settings';
import { Shell } from '@/views/shell';
import './globals.css';

export const metadata: Metadata = { metadataBase: new URL(env.siteUrl), title: { default: `${SITE_NAME}: ${SITE_TAGLINE}`, template: `%s | ${SITE_NAME}` }, description: 'Otomobil, motosiklet, kamyon, karavan, tekne ve daha fazlası. Üye olmadan bak, ücretsiz ilan ver.', alternates: { canonical: "/" }, robots: { index: true, follow: true }, openGraph: { siteName: SITE_NAME, locale: 'tr_TR', type: 'website', title: `${SITE_NAME}: ${SITE_TAGLINE}`, description: 'Otomobil, motosiklet, kamyon, karavan, tekne ve daha fazlası. Üye olmadan bak, ücretsiz ilan ver.', images: [{ url: '/gorsel/neyebinsem-logo.webp', width: 1200, height: 630, alt: SITE_NAME }] }, twitter: { card: 'summary_large_image', images: ['/gorsel/neyebinsem-logo.webp'] }, applicationName: SITE_NAME, icons: { icon: '/icon-512.png?v=2', apple: '/apple-touch-icon.png?v=2' }, formatDetection: { telephone: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#171A1F' }, { media: '(prefers-color-scheme: dark)', color: '#171A1F' }] };
export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { children: ReactNode }) {
  const { announcement } = await getSettings();
  return <html lang="tr" data-theme="pistachio" suppressHydrationWarning><head><link rel="preload" href="/font/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossOrigin="" /><link rel="preload" href="/font/outfit-latin.woff2" as="font" type="font/woff2" crossOrigin="" /></head><body><Shell announcement={announcement}>{children}</Shell></body></html>;
}
