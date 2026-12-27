import type { Metadata } from 'next';
import { emptyQuery } from '@/domain/query';
import { categoryCounts, featuredShowcaseListings, searchListings } from '@/server/listings';
import { SITE_NAME } from '@/domain/site';
import { env } from '@/server/env';
import { HomeView } from '@/views/home';
import { JsonLd } from '@/views/jsonld';

export const metadata: Metadata = { alternates: { canonical: '/' } };
export default async function Page() {
  const [latest, urgent, sea, drops, counts, showcase] = await Promise.all([
    searchListings(emptyQuery(), { facets: false, size: 9 }),
    searchListings({ ...emptyQuery(), flags: ['acil'] }, { facets: false, size: 8 }),
    searchListings({ ...emptyQuery(), realm: 'deniz' }, { facets: false, size: 10 }),
    searchListings({ ...emptyQuery(), flags: ['fiyat-dusen'] }, { facets: false, size: 10 }),
    categoryCounts(),
    featuredShowcaseListings(8),
  ]);
  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: env.siteUrl, inLanguage: 'tr', potentialAction: { '@type': 'SearchAction', target: `${env.siteUrl}/ilanlar?q={q}`, 'query-input': 'required name=q' } }} />
      <HomeView latest={latest.items} urgent={urgent.items} sea={sea.items} drops={drops.items} counts={counts} showcase={showcase} google={env.google.enabled} />
    </>
  );
}
