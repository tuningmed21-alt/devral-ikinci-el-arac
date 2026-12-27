import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { emptyQuery } from '@/domain/query';
import { sql } from '@/server/db';
import { currentUser, toDealer } from '@/server/http';
import { searchListings } from '@/server/listings';
import { DealerView } from '@/views/dealer';

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ sayfa?: string }> };
const load = cache(async (slug: string) => { const u = await currentUser(); const [d] = await sql`SELECT d.*, EXISTS (SELECT 1 FROM dealer_follows f WHERE f.dealer_id = d.id AND f.user_id = ${u?.id ?? null}) AS followed FROM dealers d WHERE slug = ${slug} AND status = 'onayli'`; return d ?? null; });
export async function generateMetadata({ params }: P): Promise<Metadata> { const d = await load((await params).slug); return d ? { title: d.trade_name, description: `${d.trade_name} ilanları ve iletişim bilgileri.` } : { title: 'İşletme bulunamadı' }; }
export default async function Page({ params, searchParams }: P) { const d = await load((await params).slug); if (!d) notFound(); const listings = await searchListings({ ...emptyQuery(), page: Math.max(1, Number((await searchParams).sayfa) || 1) }, { dealerId: d.id, facets: false }); return <DealerView key={`${d.slug}-${listings.page}`} dealer={{ ...toDealer(d), followed: d.followed }} listings={listings} />; }
