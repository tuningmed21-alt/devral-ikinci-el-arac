import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getCategory } from '@/domain/categories';
import { formatPrice } from '@/domain/text';
import { provinceName } from '@/domain/geo';
import { env } from '@/server/env';
import { currentUser } from '@/server/http';
import { getListing, rateListing, similar } from '@/server/listings';
import { DetailView } from '@/views/detail';
import { JsonLd } from '@/views/jsonld';

type P = { params: Promise<{ id: string }> };
const load = cache(async (id: string) => { if (!/^\d{1,15}$/.test(id)) return null; const u = await currentUser(); const l = await getListing(Number(id), u?.id, !!u && u.role !== 'user'); return l && getCategory(l.category) ? { l, u } : null; });
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const x = await load((await params).id); if (!x) return { title: 'İlan bulunamadı', robots: { index: false } }; const { l } = x;
  const title = `${l.title}, ${formatPrice(l.price)}`; const description = `${l.year} ${l.brandName} ${l.seriesName}, ${provinceName(l.city)}. ${l.description.slice(0, 120)}`;
  const ogImages = l.status === 'yayinda'
    ? [{ url: `/api/share-card/${l.id}`, width: 1200, height: 630, alt: title }]
    : l.photos[0] && !l.photos[0].url.endsWith('.svg') ? [l.photos[0].url] : [];
  return {
    title,
    description,
    alternates: { canonical: `/ilan/${l.id}` },
    openGraph: { title, description, images: ogImages },
    twitter: { card: 'summary_large_image', title, description, images: l.status === 'yayinda' ? [`/api/share-card/${l.id}`] : [] },
    ...(l.status !== 'yayinda' || l.isSample ? { robots: { index: false, follow: true } } : {}),
  };
}
export default async function Page({ params }: P) {
  const x = await load((await params).id); if (!x) notFound(); const { l, u } = x; const [rating, more] = await Promise.all([rateListing(l), similar(l)]); const abs = (s: string) => new URL(s, env.siteUrl).href; const c = getCategory(l.category)!;
  return <>{l.status === 'yayinda' && !l.isSample ? <JsonLd data={{ '@context': 'https://schema.org', '@type': c.realm === 'kara' && c.usage === 'km' ? 'Vehicle' : 'Product', name: l.title, description: l.description.slice(0, 500), image: l.photos.map((p) => abs(p.url)), brand: { '@type': 'Brand', name: l.brandName }, model: l.modelName ?? l.seriesName, ...(c.usage === 'km' ? { vehicleModelDate: String(l.year), ...(l.usage !== null ? { mileageFromOdometer: { '@type': 'QuantitativeValue', value: l.usage, unitCode: 'KMT' } } : {}) } : {}), itemCondition: 'https://schema.org/UsedCondition', offers: { '@type': 'Offer', price: l.price, priceCurrency: 'TRY', availability: 'https://schema.org/InStock', url: abs(`/ilan/${l.id}`) } }} /> : null}<DetailView key={l.id} data={{ listing: l, rating, similar: more, isOwner: l.seller.id === u?.id }} /></>;
}
