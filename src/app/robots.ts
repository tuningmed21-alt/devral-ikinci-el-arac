import type { MetadataRoute } from 'next';
import { env, isProd } from '@/server/env';

const privatePaths = [
  '/api/', '/yonetim', '/hesabim', '/mesajlar', '/ilan-ver', '/giris',
  '/favoriler', '/garaj', '/karsilastir', '/bildirimler', '/davet/',
];

export default function robots(): MetadataRoute.Robots {
  if (!isProd) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/', disallow: privatePaths },
    sitemap: `${env.siteUrl}/sitemap.xml`,
  };
}
