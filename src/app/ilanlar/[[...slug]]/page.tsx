import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCategory } from '@/domain/categories';
import { parseQuery, queryHref } from '@/domain/query';
import { searchListings } from '@/server/listings';
import { BrowseView } from '@/views/browse';
import { headline } from '@/domain/headline';

type P = { params: Promise<{ slug?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
async function read({ params, searchParams }: P) {
  const slug = ((await params).slug ?? []).map(decodeURIComponent); const sp = new URLSearchParams(); for (const [k, v] of Object.entries(await searchParams)) if (v !== undefined) sp.set(k, Array.isArray(v) ? v.join(',') : v);
  if (slug.length > 4 || (slug[0] && !['kara', 'deniz'].includes(slug[0]) && !getCategory(slug[0]))) notFound(); return parseQuery(sp, slug);
}
export async function generateMetadata(p: P): Promise<Metadata> {
  const q = await read(p); const title = headline(q); const narrow = Object.keys(q.ranges).length + Object.keys(q.enums).length + q.flags.length + q.cities.length + q.sellers.length > 1 || !!q.q || q.page > 1;
  return { title, description: `${title}. Fiyat değerlendirmesi, değişiklik geçmişi ve şeffaf bilgilerle, üye olmadan bak.`, alternates: { canonical: queryHref({ ...q, page: 1, sort: 'yeni' }) }, ...(narrow ? { robots: { index: false, follow: true } } : {}) };
}
export default async function Page(p: P) { const q = await read(p); const result = await searchListings(q); return <BrowseView query={q} result={result} />; }
