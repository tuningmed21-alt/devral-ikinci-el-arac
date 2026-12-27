import type { MetadataRoute } from 'next';
import { CATEGORIES } from '@/domain/categories';
import { env } from '@/server/env';
import { sql } from '@/server/db';
import { publicDealerVisible } from '@/server/listings';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const u = (p: string) => `${env.siteUrl}${p}`;
  const [rows, brands, dealers] = await Promise.all([
    // Google tek sitemap sınırı 50.000 URL'dir; güvenli tavan ve toplam kırpma uygulanır.
    sql`SELECT l.id, l.updated_at FROM listings l WHERE l.status = 'yayinda' AND NOT l.is_sample AND (l.expires_at IS NULL OR l.expires_at > now()) AND ${publicDealerVisible()} ORDER BY l.id LIMIT 45000`,
    sql`SELECT l.category, l.brand, max(l.updated_at) AS at FROM listings l WHERE l.status = 'yayinda' AND NOT l.is_sample AND ${publicDealerVisible()} GROUP BY 1, 2`,
    sql`SELECT slug, license_checked_at, created_at FROM dealers WHERE status = 'onayli' ORDER BY slug`,
  ]);
  const urls: MetadataRoute.Sitemap = [
    ...['/', '/acil-satilik', '/ilanlar', '/ilanlar/kara', '/ilanlar/deniz', '/kategoriler', '/talep', '/deger', '/oneri', '/guvenlik', '/galeri-basvurusu'].map((p) => ({ url: u(p) })),
    ...CATEGORIES.map((c) => ({ url: u(`/ilanlar/${c.slug}`) })),
    ...brands.map((b) => ({ url: u(`/ilanlar/${b.category}/${b.brand}`), lastModified: b.at })),
    ...dealers.map((d) => ({ url: u(`/galeri/${d.slug}`), lastModified: d.license_checked_at ?? d.created_at })),
    ...rows.map((r) => ({ url: u(`/ilan/${r.id}`), lastModified: r.updated_at })),
  ];
  return urls.slice(0, 49_000);
}
