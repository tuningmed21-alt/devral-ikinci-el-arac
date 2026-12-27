import type { Metadata } from 'next';
import Link from 'next/link';
import { parseQuery } from '@/domain/query';
import { SITE_NAME } from '@/domain/site';
import { searchListings } from '@/server/listings';
import { BrowseView } from '@/views/browse';
import { OpportunityRadarCard } from '@/views/radar';
import { Icon } from '@/views/ui';

export const metadata: Metadata = {
  title: 'Acil Satılık İlanlar',
  description: `${SITE_NAME} acil satılık ikinci el otomobil, SUV, motosiklet, ticari ve deniz taşıtı fırsatları.`,
  alternates: { canonical: '/acil-satilik' },
};

export default async function AcilSatilikPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const spObj = await searchParams;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(spObj)) {
    if (Array.isArray(v)) {
      if (v[0]) sp.set(k, v[0]);
    } else if (v) {
      sp.set(k, v);
    }
  }
  sp.set('acil', '1');
  const q = parseQuery(sp);
  const res = await searchListings(q);

  return (
    <>
      <section className="wrap urgent-hero">
        <div className="urgent-hero-box">
          <div className="stack-s">
            <span className="tag urgent" style={{ justifySelf: 'start' }}>
              <Icon n="bolt" /> ACİL SATILIK BÖLÜMÜ
            </span>
            <h1>Acil Satılık Fırsat İlanları</h1>
            <p className="soft">
              Hızlı satış yapmak isteyen araç sahiplerinin doğrudan <b>Acil Satılık</b> olarak işaretlediği en güncel fırsatlar tek bölümde.
            </p>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <Link href="/ilan-ver" className="btn main">
              <Icon n="bolt" /> Acil Satılık İlan Ver (Ücretsiz)
            </Link>
          </div>
        </div>
        <OpportunityRadarCard />
      </section>
      <BrowseView query={q} result={res} />
    </>
  );
}
