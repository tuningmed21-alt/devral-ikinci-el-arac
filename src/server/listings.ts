import 'server-only';
import type postgres from 'postgres';
import { attrsFor, getAttr } from '@/domain/attributes';
import { CATEGORIES, getCategory } from '@/domain/categories';
import { computeListingMerits, listingToMeritPeer, type MeritPeer } from '@/domain/merits';
import { ratePrice, valuate, type PriceRow } from '@/domain/price';
import { categoryBase, facetKeys, isClean, PAGE_SIZE, searchText, type Query } from '@/domain/query';
import { fold, initials } from '@/domain/text';
import { SEARCH_FUZZY_SIMILARITY } from '@/domain/fuzzy';
import { effectiveListingStatus, type Facets, type Listing, type PriceRating, type SearchResult, type Valuation } from '@/domain/types';
import { sql } from './db';
import { decrypt } from './security';

type Row = Record<string, any>;
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/** İlanı tek sorguda satıcı, fotoğraf ve değişiklik geçmişiyle getirir. */
export const listingColumns = () => sql`l.*, u.first_name, u.last_name, u.show_full_name, u.phone_verified_at, u.identity_verified_at, u.created_at AS user_since,
  d.slug AS d_slug, d.status AS d_status, d.trade_name AS d_name, d.license_no AS d_license, d.created_at AS d_since,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'url', p.url, 'thumb', p.thumb, 'angleTag', p.angle_tag, 'masked', p.masked, 'version', p.version) ORDER BY p.sort, p.created_at) FROM photos p WHERE p.listing_id = l.id), '[]') AS photos,
  coalesce((SELECT jsonb_agg(jsonb_build_object('at', c.at, 'field', c.field, 'from', c.old_value, 'to', c.new_value) ORDER BY c.at) FROM changes c WHERE c.listing_id = l.id), '[]') AS changes`;
export const listingFrom = () => sql`listings l JOIN users u ON u.id = l.user_id LEFT JOIN dealers d ON d.id = l.dealer_id`;

/** Halk açık sorgularda askıya alınmış galeri ve süresi dolmuş yayındaki ilanları dışarıda bırakır. */
export const publicDealerVisible = () => sql`(
  (
    (l.dealer_id IS NOT NULL AND EXISTS (SELECT 1 FROM dealers ad WHERE ad.id = l.dealer_id AND ad.status = 'onayli'))
    OR (l.dealer_id IS NULL AND l.seller_type = 'bireysel')
  )
  AND (l.status <> 'yayinda' OR l.expires_at IS NULL OR l.expires_at > now())
)`;

export function toListing(r: Row, viewer: { owner?: boolean } = {}): Listing {
  const dealer = r.dealer_id && r.d_slug;
  return {
    id: Number(r.id), category: r.category, brand: r.brand, series: r.series, model: r.model, brandName: r.brand_name, seriesName: r.series_name, modelName: r.model_name,
    title: r.title, description: r.description, price: Number(r.price), year: r.year, usage: r.usage, city: r.city, district: r.district, attrs: r.attrs, panels: r.panels,
    photos: r.photos.map((p: Row, i: number) => ({ id: p.id, url: p.url, thumb: p.thumb, alt: `${r.brand_name} ${r.series_name}, fotoğraf ${i + 1}${r.is_sample ? ' (temsili çizim)' : ''}`, angleTag: p.angleTag ?? null, masked: Boolean(p.masked), version: Number(p.version ?? 1) })),
    seller: { id: r.user_id, name: dealer ? r.d_name : r.show_full_name ? `${r.first_name} ${r.last_name}` : initials(r.first_name, r.last_name), type: r.seller_type, since: iso(dealer ? r.d_since : r.user_since)!, phoneVerified: !!r.phone_verified_at, identityVerified: !!r.identity_verified_at || !!dealer, ...(dealer ? { dealer: { slug: r.d_slug, name: r.d_name, licenseNo: r.d_license } } : {}) },
    verification: r.verification, status: effectiveListingStatus(r.status, r.expires_at),
    // Plaka yalnız sahip/yönetici görünümünde çözülür; public API yanıtına girmez.
    plate: viewer.owner ? decrypt(r.plate_enc) : null,
    createdAt: iso(r.created_at)!, publishedAt: iso(r.published_at), expiresAt: iso(r.expires_at),
    changes: r.changes.map((c: Row) => ({ ...c, at: iso(c.at)! })), views: r.views, favorites: r.favorites, isSample: r.is_sample, isUrgent: Boolean(r.is_urgent), dealStage: (r.deal_stage ?? 'acik') as 'acik' | 'gorusme_suruyor', rejectReason: viewer.owner ? r.reject_reason : null,
  };
}

const and = (parts: postgres.PendingQuery<any>[]) => parts.reduce((a, b) => sql`${a} AND ${b}`);
const like = (w: string) => `%${w.replace(/[\\%_]/g, '\\$&')}%`;

/** domain/query.ts içindeki matches() ile aynı kuralların SQL karşılığı; ikisi testte karşılaştırılır. */
export function whereFor(q: Query, skip?: string) {
  const w: postgres.PendingQuery<any>[] = [sql`l.status = 'yayinda'`, publicDealerVisible()];
  if (q.category) w.push(sql`l.category = ${q.category}`); else if (q.realm) w.push(sql`l.realm = ${q.realm}`);
  if (skip !== 'marka') {
    if (q.brands.length) w.push(sql`l.brand = ANY(${q.brands})`);
    if (skip !== 'seri') { if (q.series.length) w.push(sql`l.series = ANY(${q.series})`); if (q.model) w.push(sql`l.model = ${q.model}`); }
  }
  if (q.q) for (const word of fold(q.q).split(/\s+/).filter(Boolean).slice(0, 8)) {
    const exact = sql`l.search LIKE ${like(word)}`;
    // Kısa sözcüklerde yalnızca birebir eşleşme; uzun sözcüklerde sınırlı trigram toleransı.
    w.push(word.length >= 5 ? sql`(${exact} OR word_similarity(${word}, l.search) >= ${SEARCH_FUZZY_SIMILARITY})` : exact);
  }
  for (const [k, [a, b]] of Object.entries(q.ranges)) {
    const col = k === 'fiyat' ? sql`l.price` : k === 'yil' ? sql`l.year` : k === 'km' ? sql`l.usage` : sql`(l.attrs->>${k})::numeric`;
    // Hızlı taslaklardaki 0/boş değerler bilinmeyen bilgidir; kesin filtreye uymuş sayılmaz.
    if (k === 'fiyat') w.push(sql`l.price > 0`);
    if (k === 'yil') w.push(sql`l.year >= 1900`);
    if (k === 'km') w.push(sql`l.usage IS NOT NULL`);
    if (a !== null) w.push(sql`${col} >= ${a}::numeric`); if (b !== null) w.push(sql`${col} <= ${b}::numeric`);
  }
  for (const [k, v] of Object.entries(q.enums)) { if (skip === k) continue; w.push(getAttr(k)?.type === 'multi' ? sql`l.attrs @> ${sql.json({ [k]: v })}` : sql`l.attrs->>${k} = ANY(${v})`); }
  for (const f of q.flags) w.push(f === 'acil' ? sql`l.is_urgent` : f === 'dogrulanmis' ? sql`l.verification = 'dogrulandi'` : f === 'foto' ? sql`EXISTS (SELECT 1 FROM photos p WHERE p.listing_id = l.id)` : f === 'fiyat-dusen' ? sql`l.price_dropped` : f === 'boyasiz' ? sql`l.clean` : sql`l.attrs @> ${sql.json({ [f]: true })}`);
  if (skip !== 'il') { if (q.cities.length) w.push(sql`l.city = ANY(${q.cities})`); if (q.districts.length) w.push(sql`l.district = ANY(${q.districts})`); }
  if (skip !== 'kimden' && q.sellers.length) w.push(sql`l.seller_type = ANY(${q.sellers})`);
  if (q.days) w.push(sql`l.published_at > now() - ${q.days} * interval '1 day'`);
  return and(w);
}

/** Verilen yayındaki ilanlar için aynı (kategori, marka, seri) akranlarını tek sorguda çekip sınıf rozetlerini hesaplar. */
export async function attachMerits(items: Listing[]): Promise<Listing[]> {
  const liveItems = items.filter((l) => l.status === 'yayinda' && l.price > 0);
  if (!liveItems.length) return items;

  const cats = [...new Set(liveItems.map((l) => l.category))];
  const brands = [...new Set(liveItems.map((l) => l.brand))];
  const series = [...new Set(liveItems.map((l) => l.series))];

  const peerRows = await sql`
    SELECT l.id, l.category, l.brand, l.series, l.brand_name, l.series_name, l.model_name,
           l.title, l.price, l.year, l.usage, l.city, l.attrs, l.panels
    FROM listings l
    WHERE l.status = 'yayinda'
      AND l.price > 0
      AND l.category = ANY(${cats})
      AND l.brand = ANY(${brands})
      AND l.series = ANY(${series})
      AND ${publicDealerVisible()}
    LIMIT 1200
  `;

  const byKey = new Map<string, MeritPeer[]>();
  for (const r of peerRows) {
    const key = `${r.category}::${r.brand}::${r.series}`;
    let arr = byKey.get(key);
    if (!arr) byKey.set(key, (arr = []));
    arr.push({
      id: Number(r.id),
      category: r.category,
      brand: r.brand,
      series: r.series,
      brandName: r.brand_name,
      seriesName: r.series_name,
      modelName: r.model_name,
      title: r.title,
      price: Number(r.price),
      year: Number(r.year),
      usage: r.usage === null || r.usage === undefined ? null : Number(r.usage),
      city: Number(r.city),
      attrs: r.attrs ?? {},
      panels: r.panels ?? {},
    });
  }

  return items.map((l) => {
    if (l.status !== 'yayinda' || l.price <= 0) return l;
    const peers = byKey.get(`${l.category}::${l.brand}::${l.series}`) ?? [];
    const merits = computeListingMerits(listingToMeritPeer(l), peers);
    return merits.length ? { ...l, merits } : l;
  });
}

/** Ana sayfa ücretsiz ana vitrini: tüm taşıt kategorilerinde sınıf rozeti kazanan ilanları seçer. */
export async function featuredShowcaseListings(limit = 8): Promise<Listing[]> {
  const rows = await sql`
    SELECT ${listingColumns()}
    FROM ${listingFrom()}
    WHERE l.status = 'yayinda'
      AND l.price > 0
      AND EXISTS (SELECT 1 FROM photos p WHERE p.listing_id = l.id)
      AND ${publicDealerVisible()}
    ORDER BY l.published_at DESC NULLS LAST, l.id DESC
    LIMIT 72
  `;
  const enriched = await attachMerits(rows.map((r) => toListing(r)));
  const candidates = enriched.filter((l) => (l.merits?.length ?? 0) > 0);
  if (!candidates.length) return [];

  // Her üç unvandan ("En uygun fiyat", "Sınıfının en temizi", "Sınıfının en dolusu") dengeli vitrin seçimi
  const picked: Listing[] = [];
  const seen = new Set<number>();
  const buckets = ['en-uygun-fiyat', 'sinifinin-en-temizi', 'sinifinin-en-dolusu'] as const;
  for (let round = 0; round < limit && picked.length < limit; round++) {
    for (const key of buckets) {
      const hit = candidates.find((l) => !seen.has(l.id) && l.merits?.some((m) => m.key === key));
      if (hit) {
        seen.add(hit.id);
        picked.push(hit);
        if (picked.length >= limit) break;
      }
    }
  }
  for (const l of candidates) {
    if (picked.length >= limit) break;
    if (!seen.has(l.id)) {
      seen.add(l.id);
      picked.push(l);
    }
  }
  return picked;
}

export async function searchListings(q: Query, opts: { facets?: boolean; size?: number; dealerId?: string } = {}): Promise<SearchResult> {
  const size = opts.size ?? PAGE_SIZE; const extra = opts.dealerId ? sql`AND l.dealer_id = ${opts.dealerId}` : sql``; const where = sql`${whereFor(q)} ${extra}`;
  const order = { yeni: sql`l.published_at DESC`, 'fiyat-artan': sql`l.price ASC`, 'fiyat-azalan': sql`l.price DESC`, 'km-artan': sql`l.usage ASC NULLS LAST`, 'yil-azalan': sql`l.year DESC`, 'yil-artan': sql`l.year ASC`, ilgi: q.q ? sql`word_similarity(${fold(q.q)}, l.search) DESC, l.published_at DESC` : sql`l.published_at DESC` }[q.sort];
  const facetQuery = (key: string) => {
    if (key === 'kategori') return sql`SELECT ${key} AS k, l.category AS v, count(*)::int AS n FROM listings l WHERE ${whereFor(categoryBase(q))} ${extra} GROUP BY 2`;
    const col = key === 'marka' ? sql`l.brand` : key === 'seri' ? sql`l.series` : key === 'il' ? sql`l.city::text` : key === 'kimden' ? sql`l.seller_type` : sql`l.attrs->>${key}::text`;
    return sql`SELECT ${key} AS k, x.v, count(*)::int AS n FROM (SELECT ${col} AS v FROM listings l WHERE ${whereFor(q, key)} ${extra}) x WHERE x.v IS NOT NULL GROUP BY 2`;
  };
  const keys = opts.facets === false ? [] : facetKeys(q);
  const [rows, [count], facetRows] = await Promise.all([
    sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE ${where} ORDER BY ${order}, l.id DESC LIMIT ${size} OFFSET ${(q.page - 1) * size}`,
    sql`SELECT count(*)::int AS n FROM listings l WHERE ${where}`,
    keys.length ? keys.map(facetQuery).reduce((a, b) => sql`${a} UNION ALL ${b}`) : Promise.resolve([] as Row[]),
  ]);
  const facets: Facets = {}; for (const k of keys) facets[k] = {};
  for (const f of facetRows as Row[]) facets[f.k]![f.v] = f.n;
  const items = await attachMerits(rows.map((r) => toListing(r)));
  return { items, total: count!.n, page: q.page, pages: Math.max(1, Math.ceil(count!.n / size)), facets };
}

export async function getListing(id: number, viewerId: string | null = null, staff = false): Promise<Listing | null> {
  if (!Number.isSafeInteger(id)) return null;
  const [r] = await sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE l.id = ${id}`;
  if (!r) return null; const owner = r.user_id === viewerId;
  if (r.status === 'yayinda' && r.expires_at && new Date(r.expires_at).getTime() <= Date.now() && !owner && !staff) return null;
  if (!['yayinda', 'satildi'].includes(r.status) && !owner && !staff) return null;
  const invalidDealer = (!!r.dealer_id && r.d_status !== 'onayli') || (!r.dealer_id && r.seller_type !== 'bireysel');
  if (invalidDealer && !owner && !staff) return null;
  const [enriched] = await attachMerits([toListing(r, { owner: owner || staff })]);
  return enriched ?? null;
}
export async function priceRows(category: string, brand: string, series: string): Promise<PriceRow[]> {
  const rows = await sql`SELECT id, title, price, year, usage, city, attrs FROM listings l WHERE category = ${category} AND brand = ${brand} AND series = ${series} AND (status = 'yayinda' OR (status = 'satildi' AND sold_at > now() - interval '180 days')) AND ${publicDealerVisible()} ORDER BY published_at DESC LIMIT 300`;
  return rows.map((r) => ({ id: Number(r.id), title: r.title, price: Number(r.price), year: r.year, usage: r.usage, city: r.city, attrs: r.attrs }));
}
export const rateListing = async (l: Listing): Promise<PriceRating> => ratePrice(l, await priceRows(l.category, l.brand, l.series));
export const valuation = async (s: { category: string; brand: string; series: string; year: number; usage: number | null }): Promise<Valuation | null> => valuate(s, await priceRows(s.category, s.brand, s.series));

export async function similar(l: Listing, n = 8): Promise<Listing[]> {
  const rows = await sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE l.status = 'yayinda' AND l.category = ${l.category} AND l.id <> ${l.id} AND ${publicDealerVisible()}
    ORDER BY (l.brand = ${l.brand} AND l.series = ${l.series}) DESC, (l.brand = ${l.brand}) DESC, abs(l.price - ${l.price}) ASC LIMIT ${n}`;
  return attachMerits(rows.map((r) => toListing(r)));
}
export async function byIds(ids: number[]): Promise<Listing[]> {
  if (!ids.length) return [];
  const rows = await sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE l.id = ANY(${ids}::bigint[]) AND l.status IN ('yayinda','satildi') AND ${publicDealerVisible()}`;
  const enriched = await attachMerits(rows.map((r) => toListing(r)));
  const m = new Map(enriched.map((x) => [x.id, x])); return ids.map((i) => m.get(i)).filter((x): x is Listing => !!x);
}
export async function categoryCounts(): Promise<Record<string, number>> {
  const rows = await sql`SELECT category, count(*)::int AS n FROM listings l WHERE status = 'yayinda' AND ${publicDealerVisible()} GROUP BY 1`;
  const counts: Record<string, number> = Object.fromEntries(CATEGORIES.map((c) => [c.slug, 0]));
  for (const r of rows) counts[r.category] = r.n;
  return counts;
}

/** Aranabilir metin ve türetilmiş alanları günceller. */
export const derived = (l: Pick<Listing, 'title' | 'description' | 'brandName' | 'seriesName' | 'modelName' | 'id' | 'panels'>) => ({ search: searchText(l), clean: isClean(l as Listing) });
export const realmOf = (category: string) => getCategory(category)!.realm;
export const filterable = (category: string) => attrsFor(category).filter((a) => a.filter);
