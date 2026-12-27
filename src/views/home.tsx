'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, getCategory, REALM_NAMES, type Realm } from '@/domain/categories';
import type { Art } from '@/domain/gorsel';
import { understand } from '@/domain/nl';
import { queryHref } from '@/domain/query';
import { formatPrice, nf } from '@/domain/text';
import type { Listing, MeritKey } from '@/domain/types';
import { asset } from '@/client/asset';
import { Card, facts } from './card';
import { openAiCarFinder } from './assistant';
import { RecentRail } from './saved';
import { AiEmblem, Icon, Shot } from './ui';
import { VoiceMicButton } from './voice';
import { OpportunityRadarCard } from './radar';
import { PhotoSearchModal } from './photo-search';
import styles from './home.module.css';

const TRIES = ['Antalya’da 2018 üstü Egea', '1,2 milyona kadar dizel Duster', '14 metre yelkenli Muğla', '150 bine kadar PCX', 'Damperli kamyon', 'Togg T10X 40 bin km altı'];

const BANNERS = [
  {
    no: 1,
    src: '/gorsel/banner-1.webp',
    alt: 'NeyeBinsem.com — Ücretsiz taşıt ilanı',
    label: 'İlan ver',
    href: '/ilan-ver',
    ai: false,
  },
  {
    no: 2,
    src: '/gorsel/banner-2.webp',
    alt: 'NeyeBinsem.com — Karada ve denizde ikinci el taşıtlar',
    label: 'Kara ve deniz taşıtları',
    href: '/ilanlar',
    ai: false,
  },
  {
    no: 3,
    src: '/gorsel/banner-3.webp',
    alt: 'NeyeBinsem.com — Bir fotoğrafla ilana başla',
    label: 'Bir fotoğrafla başla',
    href: '/ilan-ver',
    ai: false,
  },
  {
    no: 4,
    src: '/gorsel/banner-4.webp',
    alt: 'NeyeBinsem.com — Tarif et, araç danışmanı bulsun',
    label: 'Danışmana sor',
    href: '#yapay-zeka',
    ai: true,
  },
] as const;

function BannerCarousel() {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = BANNERS.length;
  const go = (n: number) => setIdx(((n % count) + count) % count);

  useEffect(() => {
    if (paused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setIdx((cur) => (cur + 1) % count);
    }, 5600);
    return () => window.clearInterval(id);
  }, [paused, count]);

  return (
    <section
      className={`banner-sec wrap ${styles.promos}`}
      aria-roledescription="carousel"
      aria-label="Öne çıkan duyurular"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div
        className="banner-stage"
        onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX ?? null;
          touchX.current = null;
          if (start !== null && end !== null && Math.abs(end - start) > 40) {
            go(end < start ? idx + 1 : idx - 1);
          }
        }}
      >
        <div className="banner-track" style={{ transform: `translate3d(-${idx * 100}%, 0, 0)` }}>
          {BANNERS.map((b, i) => {
            const img = (
              <img
                src={asset(b.src)}
                alt={b.alt}
                width={2172}
                height={724}
                loading="lazy"
              />
            );
            return b.ai ? (
              <button
                key={b.no}
                type="button"
                className="banner-slide"
                aria-hidden={i !== idx}
                tabIndex={i === idx ? 0 : -1}
                onClick={() => openAiCarFinder()}
              >
                {img}
              </button>
            ) : (
              <Link
                key={b.no}
                href={b.href}
                className="banner-slide"
                aria-hidden={i !== idx}
                tabIndex={i === idx ? 0 : -1}
              >
                {img}
              </Link>
            );
          })}
        </div>
        <button
          type="button"
          className="banner-nav prev"
          onClick={() => go(idx - 1)}
          aria-label="Önceki afiş"
        >
          <Icon n="left" />
        </button>
        <button
          type="button"
          className="banner-nav next"
          onClick={() => go(idx + 1)}
          aria-label="Sonraki afiş"
        >
          <Icon n="right" />
        </button>
      </div>
      <div className="banner-tabs" role="tablist" aria-label="Afiş seçimi">
        {BANNERS.map((b, i) => (
          <button
            key={b.no}
            type="button"
            role="tab"
            aria-selected={i === idx}
            className={`banner-tab${i === idx ? ' is-active' : ''}`}
            onClick={() => go(i)}
          >
            <span className="banner-tab-no num">{b.no}</span>
            <span className="banner-tab-label">{b.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const FRONT: [string, string, string][] = [
  ['otomobil', 'kirmizi', 'n'],
  ['suv-arazi-pickup', 'yesil', 'f'],
  ['motosiklet', 'turuncu', 'f'],
  ['kamyon-kamyonet', 'kirmizi', 'f'],
  ['karavan', 'gri', 'f'],
  ['yelkenli', 'lacivert', 's'],
  ['motoryat', 'lacivert', 'f'],
  ['klasik', 'bej', 'f'],
];

export function Ask({ initial = '', autoFocus, showRealms }: { initial?: string; autoFocus?: boolean; showRealms?: boolean }) {
  const router = useRouter();
  const [v, set] = useState(initial);
  const [realm, setRealm] = useState<'' | Realm>('');
  const [photoOpen, setPhotoOpen] = useState(false);
  const examples = useMemo(() => TRIES.filter((t) => !realm || getCategory(understand(t).query.category)?.realm === realm), [realm]);
  const go = (t: string) => {
    const q = understand(t).query;
    if (realm && !q.category && !q.realm) q.realm = realm;
    router.push(queryHref(q));
  };
  const form = (
    <>
      <form className="ask" role="search" onSubmit={(e) => { e.preventDefault(); go(v); }}>
        <Icon n="search" />
        <label className="sr" htmlFor="cumle-arama">Taşıt ara</label>
        <input
          id="cumle-arama"
          value={v}
          autoFocus={autoFocus}
          onChange={(e) => set(e.target.value)}
          placeholder={realm === 'deniz' ? 'Tekne türü, boy, marka' : 'Marka, model, bütçe'}
          list={showRealms ? 'arama-ornekleri' : undefined}
          enterKeyHint="search"
          autoComplete="off"
        />
        <button type="button" className="round" aria-label="Fotoğrafla benzer araç ara" title="Fotoğrafla ara" onClick={() => setPhotoOpen(true)}><Icon n="camera" /></button>
        <VoiceMicButton compact label="Sesle ara" onText={(t) => set(t)} onFinal={(t) => go(t)} />
        <button className="btn main">Ara</button>
      </form>
      {photoOpen ? <PhotoSearchModal onClose={() => setPhotoOpen(false)} /> : null}
    </>
  );
  if (!showRealms) return form;
  return (
    <section className={styles.hero} aria-label="İkinci el taşıt ara">
      <picture className={styles.cover}>
        {realm !== 'deniz' ? <source media="(max-width: 700px)" srcSet={asset('/gorsel/kapak-dar.webp')} /> : null}
        <img src={asset(realm === 'deniz' ? '/gorsel/deniz.webp' : '/gorsel/kapak-genis.webp')} alt="" width={1760} height={1000} fetchPriority="high" />
      </picture>
      <div className={styles.console}>
        <p className={styles.kicker}>Otomobilden Ötesi · Kara ve deniz taşıtları</p>
        <h1>Ekspertizli ve emsal fiyatlı taşıt pazarı</h1>
        <p className={styles.subhead}>Aynı model ilanları fiyat, boya-hasar kondisyonu ve donanım doluluğuna göre şeffafça karşılaştır</p>
        <div className={styles.tabs} role="group" aria-label="Taşıt türü">
          {([['', 'Tümü'], ['kara', 'Kara taşıtları'], ['deniz', 'Deniz taşıtları']] as const).map(([k, l]) => (
            <button key={k || 'all'} type="button" aria-pressed={realm === k} onClick={() => setRealm(k)}>{l}</button>
          ))}
        </div>
        {form}
        <datalist id="arama-ornekleri">
          {examples.map((t) => <option key={t} value={t} />)}
        </datalist>
        <div className={styles.shortcuts}>
          <button type="button" onClick={() => openAiCarFinder(v.trim(), 'search')}>
            <AiEmblem size={24} liveDot={false} /> Yapay zekaya sor — bütçe ve kriter söyle, senin yerine bulsun
          </button>
          <Link href={realm ? `/ilanlar/${realm}` : '/ilanlar'}>
            Bütün ilanlar <Icon n="right" />
          </Link>
        </div>
      </div>
    </section>
  );
}

const countText = (n: number | undefined) => (n === undefined ? 'İlanları gör' : n ? `${nf.format(n)} ilan` : 'İlan ver');
export function CategoryGrid({ realm, counts }: { realm: Realm; counts: Record<string, number> }) {
  return (
    <nav className="cats" aria-label={REALM_NAMES[realm]}>
      {CATEGORIES.filter((c) => c.realm === realm).map((c) => (
        <Link key={c.slug} href={counts[c.slug] === 0 ? '/ilan-ver' : `/ilanlar/${c.slug}`} className="cat">
          <Shot art={c.art as Art} />
          <div className="cat-meta"><b>{c.short}</b><small className="num">{countText(counts[c.slug])}</small></div>
        </Link>
      ))}
    </nav>
  );
}

export type HomeData = {
  latest: Listing[];
  urgent?: Listing[];
  sea: Listing[];
  drops: Listing[];
  showcase?: Listing[];
  counts: Record<string, number>;
  google?: boolean;
};

function FeaturedCategories({ counts }: Pick<HomeData, 'counts'>) {
  return (
    <section className={styles.categories} aria-labelledby="kategori-baslik">
      <div className="head">
        <h2 id="kategori-baslik">Kategoriler</h2>
        <Link className="more" href="/kategoriler">Tüm kategoriler<Icon n="right" /></Link>
      </div>
      <nav className={styles.tiles} aria-label="Öne çıkan kategoriler">
        {FRONT.map(([slug, color, view]) => {
          const c = getCategory(slug)!;
          return (
            <Link key={slug} href={`/ilanlar/${slug}`}>
              <Shot art={c.art as Art} color={color} view={view} />
              {counts[slug] ? <small className="num">{nf.format(counts[slug])}</small> : null}
              <b>{c.short}</b>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

const SHOWCASE_FILTERS: readonly ['tumu' | MeritKey, string, string][] = [
  ['tumu', 'Tümü', 'Veriye dayalı öne çıkan tüm taşıtlar'],
  ['en-uygun-fiyat', 'En uygun fiyat', 'Aynı seri ve model yılındaki en düşük fiyatlı ilanlar'],
  ['sinifinin-en-temizi', 'Sınıfının en temizi', 'Boyasız, değişensiz, hasar kayıtsız ve düşük kullanımlı taşıtlar'],
  ['sinifinin-en-dolusu', 'Sınıfının en dolusu', 'Donanım listesi en zengin veya üst paket taşıtlar'],
];

/** Ücretsiz Ana Vitrin: Paralı doping değil; gerçek fiyat, temizlik ve donanım verisiyle öne çıkan taşıtlar */
function MeritShowcase({ items }: { items: Listing[] }) {
  const [tab, setTab] = useState<'tumu' | MeritKey>('tumu');
  if (!items.length) return null;

  const filtered = tab === 'tumu' ? items : items.filter((l) => l.merits?.some((m) => m.key === tab));
  const activeDesc = SHOWCASE_FILTERS.find(([k]) => k === tab)?.[2] ?? '';

  return (
    <section className="showcase-sec" aria-labelledby="ana-vitrin-baslik">
      <div className="showcase-head">
        <div>
          <p className="showcase-kicker">Ana vitrin · Ücretsiz veri karşılaştırması</p>
          <h2 id="ana-vitrin-baslik">Sınıfının öne çıkan taşıtları</h2>
          <p className="soft small">{activeDesc}</p>
        </div>
        <div className="showcase-tabs" role="tablist" aria-label="Vitrin ölçütü">
          {SHOWCASE_FILTERS.map(([key, label]) => {
            const count = key === 'tumu' ? items.length : items.filter((l) => l.merits?.some((m) => m.key === key)).length;
            if (key !== 'tumu' && count === 0) return null;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`showcase-tab${tab === key ? ' on' : ''}`}
                onClick={() => setTab(key)}
              >
                <span>{label}</span>
                <small className="num">{count}</small>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mosaic">
        {(filtered.length ? filtered : items).slice(0, 8).map((l, i) => (
          <Card key={l.id} l={l} eager={i < 4} />
        ))}
      </div>
    </section>
  );
}

function Opportunities({ urgent }: { urgent: Listing[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className={styles.opportunities} aria-label="Acil satılık ve fiyat bildirimleri">
      <div className={styles.offers}>
        <div className={styles.urgent}>
          <div className={styles.offerMeta}>
            <span className={styles.offerDot} data-kind="urgent" aria-hidden="true" />
            <span>Hızlı satış listesi</span>
          </div>
          <h2>Acil satılık ilanlar</h2>
          <p>{urgent.length ? 'Satıcıların hızlı devir için işaretlediği güncel taşıt ilanları.' : 'İlan oluştururken ücretsiz Acil satılık etiketini seçerek bu listede yer alabilirsin.'}</p>
          <Link href={urgent.length ? '/acil-satilik' : '/ilan-ver'}>
            {urgent.length ? 'Acil ilanları incele' : 'İlan oluştur'} <Icon n="right" />
          </Link>
        </div>
        <div className={styles.radar}>
          <div className={styles.offerMeta}>
            <span className={styles.offerDot} data-kind="radar" aria-hidden="true" />
            <span>Anlık fiyat takibi</span>
          </div>
          <h2>Fırsat radarı</h2>
          <p>Belirlediğin bütçede emsal ortalamasının altında bir taşıt yayına girdiğinde bildirim al.</p>
          <button type="button" aria-expanded={expanded} aria-controls="radar-ayarlari" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Ayarları gizle' : 'Radarı yapılandır'} <Icon n="down" />
          </button>
        </div>
      </div>
      <div id="radar-ayarlari" hidden={!expanded} className={styles.settings}>
        <OpportunityRadarCard />
      </div>
      {urgent.length ? (
        <div className="rail">{urgent.map((l) => <Card key={l.id} l={l} />)}</div>
      ) : null}
    </section>
  );
}

const ACTIONS = [
  { href: '/ilan-ver', art: 'orta-talep', icon: 'camera', title: 'İlan ver', sub: 'Fotoğraf yükle, alanlar otomatik dolsun' },
  { href: '/talep', art: 'sayfa-oneri', icon: 'compass', title: 'Talep bırak', sub: 'Aradığın taşıt gelince haber verelim' },
  { href: '/galeri-basvurusu', art: 'orta-galeri', icon: 'garage', title: 'Galeri vitrini', sub: 'Yetki belgeli galeriler için mağaza sayfası' },
] as const;

export function HomeView({ latest, urgent = [], sea, drops, showcase = [], counts }: HomeData) {
  return (
    <div className={styles.home}>
      <div className="wrap">
        <Ask showRealms />
        <FeaturedCategories counts={counts} />
        <MeritShowcase items={showcase} />
        <Opportunities urgent={urgent} />
      </div>

      {latest.length ? (
        <section className="sec wrap">
          <div className="head">
            <h2>Yeni eklenen ilanlar</h2>
            <Link className="more" href="/ilanlar">Bütün ilanlar<Icon n="right" /></Link>
          </div>
          <div className="mosaic">{latest.slice(0, 8).map((l, i) => <Card key={l.id} l={l} eager={i < 4} />)}</div>
        </section>
      ) : (
        <section className="sec wrap" aria-label="Başlangıç adımları">
          <div className={styles.actions}>
            {ACTIONS.map(({ href, art, icon, title, sub }) => (
              <Link key={href} href={href}>
                <img src={asset(`/gorsel/${art}.webp`)} alt="" width={1280} height={720} loading="lazy" />
                <Icon n={icon} className={styles.actionIcon} />
                <div><h2>{title}</h2><p>{sub}</p></div>
                <Icon n="right" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <RecentRail />

      <section className={`band ${styles.sea}`}>
        <img src={asset('/gorsel/deniz.webp')} alt="" width={1760} height={1000} loading="lazy" />
        <div className="wrap">
          <div>
            <h2>Deniz taşıtları</h2>
            <p>Yelkenli, motoryat, sürat teknesi ve gulet ilanlarında boy, motor saati ve donanım karşılaştırması.</p>
            {sea.length ? (
              <ul>
                {sea.slice(0, 3).map((l) => (
                  <li key={l.id}>
                    <Link href={`/ilan/${l.id}`}>
                      {l.photos[0] ? <img src={l.photos[0].thumb} alt="" width={800} height={600} loading="lazy" /> : null}
                      <span>
                        <b>{l.brandName} {l.seriesName}</b>
                        <small className="num">{facts(l).slice(0, 2).join(' · ')}</small>
                        <strong className="num">{formatPrice(l.price)}</strong>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {([['yelkenli', 'sailboat', 'Yelkenli ve katamaran'], ['motoryat', 'yacht', 'Motoryat'], ['surat-teknesi', 'speedboat', 'Sürat teknesi']] as const).map(([slug, art, t]) => (
                  <li key={slug}>
                    <Link href={`/ilanlar/${slug}`}>
                      <Shot art={art} />
                      <b>{t}</b><Icon n="right" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="row">
              <Link className="btn line" href="/ilanlar/deniz">Deniz ilanları<Icon n="right" /></Link>
              <Link className="btn main" href="/ilan-ver">Deniz ilanı ver</Link>
            </div>
          </div>
        </div>
      </section>

      {drops.length ? (
        <section className="sec wrap">
          <div className="head">
            <h2>Fiyatı düşenler</h2>
            <Link className="more" href="/ilanlar?fiyat-dusen=1">Tümünü gör<Icon n="right" /></Link>
          </div>
          <div className="rail">{drops.map((l) => <Card key={l.id} l={l} />)}</div>
        </section>
      ) : null}

      <section className="sec wrap" aria-label="Şeffaflık ilkeleri">
        <div className={styles.trust}>
          <div className={styles.trustLead}>
            <Icon n="gauge" />
            <div>
              <h3>Otomatik sınıf ve emsal karşılaştırması</h3>
              <p>Her taşıt aynı marka ve serideki güncel ilanlarla karşılaştırılır; en uygun fiyat, boyasız temiz kondisyon ve yüksek donanım doluluğu ücretsiz olarak işaretlenir.</p>
            </div>
          </div>
          <div>
            <Icon n="calendar" />
            <div>
              <h3>Kayıtlı fiyat ve km geçmişi</h3>
              <p>Yayındaki fiyat ve kullanım değişiklikleri tarih sırasıyla herkesin görebileceği biçimde tutulur.</p>
            </div>
          </div>
          <div>
            <Icon n="shield" />
            <div>
              <h3>Kapora ve IBAN koruması</h3>
              <p>Mesajlaşmada şüpheli ön ödeme veya dış bağlantı talepleri otomatik uyarıyla işaretlenir.</p>
            </div>
          </div>
        </div>
      </section>

      <BannerCarousel />

      <section className="sec wrap">
        <div className="sellband">
          <div className="sellband-inner">
            <div>
              <h2>Taşıtını ücretsiz vitrine çıkar</h2>
              <p>Fotoğrafını ekle, otomatik sınıf karşılaştırması ve 9 sosyal ağ paylaşım kartıyla ilanını yayınla.</p>
            </div>
            <div className="row">
              <Link href="/ilan-ver" className="btn main">İlan ver</Link>
              <Link href="/talep" className="btn line">Talep bırak</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
