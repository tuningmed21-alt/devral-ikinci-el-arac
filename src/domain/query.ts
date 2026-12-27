/** Arama ölçütleri: URL ile birebir eşleşir; sunucuda SQL'e, demoda bellek içi süzgece çevrilir. */
import { ATTRS, attrsFor, getAttr } from './attributes';
import { getCategory, type Realm } from './categories';
import type { Facets, Listing, SearchResult } from './types';
import { fold } from './text';
import { textHasWord } from './fuzzy';

export const SORTS = [
  ['yeni', 'En yeni'], ['fiyat-artan', 'Fiyat: düşükten yükseğe'], ['fiyat-azalan', 'Fiyat: yüksekten düşüğe'],
  ['km-artan', 'Kullanım: azdan çoğa'], ['yil-azalan', 'Model yılı: yeniden eskiye'], ['yil-artan', 'Model yılı: eskiden yeniye'], ['ilgi', 'Aramaya uygunluk'],
] as const;
export type Sort = (typeof SORTS)[number][0];
export const PAGE_SIZE = 24;

export type Range = [number | null, number | null];
export type Query = {
  realm: Realm | null; category: string | null; brands: string[]; series: string[]; model: string | null; q: string;
  ranges: Record<string, Range>; enums: Record<string, string[]>; flags: string[];
  cities: number[]; districts: string[]; sellers: string[]; days: number | null; sort: Sort; page: number;
};
export const CORE_RANGES = ['fiyat', 'yil', 'km'] as const;
/** Kategoriden bağımsız evet/hayır süzgeçleri */
export const FLAGS = [
  ['acil', 'Acil satılık'], ['dogrulanmis', 'İlan yetkisi doğrulanmış'], ['foto', 'Fotoğraflı'], ['fiyat-dusen', 'Fiyatı düşenler'], ['boyasiz', 'Boyasız ve değişensiz'],
] as const;

export const emptyQuery = (): Query => ({ realm: null, category: null, brands: [], series: [], model: null, q: '', ranges: {}, enums: {}, flags: [], cities: [], districts: [], sellers: [], days: null, sort: 'yeni', page: 1 });

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40) : []);
const num = (v: string | null) => { if (!v) return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : null; };

export function parseQuery(sp: URLSearchParams, path: string[] = []): Query {
  const q = emptyQuery();
  const cat = path[0] ?? sp.get('kategori');
  if (cat === 'kara' || cat === 'deniz') q.realm = cat;
  else if (getCategory(cat)) q.category = cat!;
  const alan = sp.get('alan');
  if (!q.category && (alan === 'kara' || alan === 'deniz')) q.realm = alan;
  q.brands = path[1] ? [path[1]] : list(sp.get('marka'));
  q.series = path[2] ? [path[2]] : list(sp.get('seri'));
  q.model = path[3] ?? sp.get('model');
  q.q = (sp.get('q') ?? '').trim().slice(0, 120);
  const readRange = (k: string) => { const r: Range = [num(sp.get(`${k}_min`)), num(sp.get(`${k}_max`))]; if (r[0] !== null || r[1] !== null) q.ranges[k] = r; };
  CORE_RANGES.forEach(readRange);
  for (const a of q.category ? attrsFor(q.category) : ATTRS) {
    if (!a.filter) continue;
    if (a.type === 'enum' || a.type === 'multi') {
      const v = list(sp.get(a.key)).filter((x) => a.options!.some(([o]) => o === x));
      if (v.length) q.enums[a.key] = v;
    } else if (a.type === 'bool') { if (sp.get(a.key) === '1') q.flags.push(a.key); }
    else if (a.type === 'int' || a.type === 'dec') readRange(a.key);
  }
  for (const [f] of FLAGS) if (sp.get(f) === '1') q.flags.push(f);
  q.cities = list(sp.get('il')).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 81);
  q.districts = list(sp.get('ilce'));
  q.sellers = list(sp.get('kimden')).filter((s) => ['bireysel', 'galeri', 'yetkili'].includes(s));
  const d = num(sp.get('gun')); q.days = d && d <= 90 ? d : null;
  const s = sp.get('sirala') as Sort | null; q.sort = SORTS.some(([x]) => x === s) ? s! : q.q ? 'ilgi' : 'yeni';
  q.page = Math.min(500, Math.max(1, Math.floor(num(sp.get('sayfa')) ?? 1)));
  return q;
}

export function queryToParams(q: Query): URLSearchParams {
  const p = new URLSearchParams();
  const set = (k: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== '') p.set(k, String(v)); };
  if (!q.category && q.realm) set('alan', q.realm);
  set('q', q.q);
  if (q.brands.length) set('marka', q.brands.join(','));
  if (q.series.length) set('seri', q.series.join(','));
  set('model', q.model);
  for (const [k, [a, b]] of Object.entries(q.ranges)) { set(`${k}_min`, a); set(`${k}_max`, b); }
  for (const [k, v] of Object.entries(q.enums)) if (v.length) set(k, v.join(','));
  for (const f of q.flags) set(f, 1);
  if (q.cities.length) set('il', q.cities.join(','));
  if (q.districts.length) set('ilce', q.districts.join(','));
  if (q.sellers.length) set('kimden', q.sellers.join(','));
  set('gun', q.days);
  if (q.sort !== (q.q ? 'ilgi' : 'yeni')) set('sirala', q.sort);
  if (q.page > 1) set('sayfa', q.page);
  return p;
}
export function queryHref(q: Query): string {
  let path = '/ilanlar'; const c = { ...q };
  if (!q.category && q.realm) { path += `/${q.realm}`; c.realm = null; }
  if (q.category) {
    path += `/${q.category}`;
    if (q.brands.length === 1) { path += `/${q.brands[0]}`; c.brands = []; if (q.series.length === 1) { path += `/${q.series[0]}`; c.series = []; } }
  }
  const s = queryToParams(c).toString().replace(/%2C/g, ',');
  return s ? `${path}?${s}` : path;
}

export const isClean = (l: Listing) => { const v = Object.values(l.panels); return v.length > 0 && v.every((x) => x === 'orijinal'); };
export const priceDropped = (l: Listing) => { const c = l.changes.filter((x) => x.field === 'price'); const z = c[c.length - 1]; return !!z && z.to < z.from; };
/** Seri ve model adları boşluksuz da eklenir: "c180" araması "C 180"i bulur. */
export const searchText = (l: Pick<Listing, 'title' | 'brandName' | 'seriesName' | 'modelName' | 'description' | 'id'>) => { const n = `${l.brandName} ${l.seriesName} ${l.modelName ?? ''}`; return fold(`${l.title} ${n} ${n.replace(/\s+/g, '')} ${l.id} ${l.description}`); };
const inRange = (v: unknown, [a, b]: Range) => typeof v === 'number' && (a === null || v >= a) && (b === null || v <= b);

/** skip: sayaç hesaplanırken kendi süzgecini dışarıda bırakmak için. */
export function matches(l: Listing, q: Query, skip?: string, now = Date.now()): boolean {
  if (q.category ? l.category !== q.category : q.realm && getCategory(l.category)?.realm !== q.realm) return false;
  if (skip !== 'marka' && q.brands.length && !q.brands.includes(l.brand)) return false;
  if (skip !== 'marka' && skip !== 'seri' && q.series.length && !q.series.includes(l.series)) return false;
  if (skip !== 'marka' && skip !== 'seri' && q.model && l.model !== q.model) return false;
  if (q.q) { const t = searchText(l); if (!fold(q.q).split(/\s+/).filter(Boolean).every((w) => textHasWord(t, w))) return false; }
  for (const [k, r] of Object.entries(q.ranges)) {
    const v = k === 'fiyat' ? l.price : k === 'yil' ? l.year : k === 'km' ? l.usage : l.attrs[k];
    const unknown = (k === 'fiyat' && (typeof v !== 'number' || v <= 0)) || (k === 'yil' && (typeof v !== 'number' || v < 1900)) || (k === 'km' && v === null);
    if (unknown || !inRange(v, r)) return false;
  }
  for (const [k, vals] of Object.entries(q.enums)) {
    if (skip === k) continue;
    const v = l.attrs[k];
    if (getAttr(k)?.type === 'multi') { if (!Array.isArray(v) || !vals.every((x) => v.includes(x))) return false; }
    else if (!vals.includes(String(v))) return false;
  }
  for (const f of q.flags) {
    if (f === 'acil') { if (!l.isUrgent) return false; }
    else if (f === 'dogrulanmis') { if (l.verification !== 'dogrulandi') return false; }
    else if (f === 'foto') { if (!l.photos.length) return false; }
    else if (f === 'fiyat-dusen') { if (!priceDropped(l)) return false; }
    else if (f === 'boyasiz') { if (!isClean(l)) return false; }
    else if (l.attrs[f] !== true) return false;
  }
  if (skip !== 'il' && q.cities.length && !q.cities.includes(l.city)) return false;
  if (skip !== 'il' && q.districts.length && !q.districts.includes(l.district)) return false;
  if (skip !== 'kimden' && q.sellers.length && !q.sellers.includes(l.seller.type)) return false;
  if (q.days && (!l.publishedAt || now - Date.parse(l.publishedAt) > q.days * 86400_000)) return false;
  return true;
}

export const facetKeys = (q: Query) => ['marka', ...(q.brands.length ? ['seri'] : []), 'il', 'kimden', 'kategori', ...(q.category ? attrsFor(q.category).filter((a) => a.filter && a.type === 'enum').map((a) => a.key) : [])];
/** Kategori sayaçları, kategoriye özgü süzgeçler dışında kalan ölçütlerle hesaplanır. */
export const categoryBase = (q: Query): Query => ({ ...q, category: null, realm: q.category ? null : q.realm, brands: [], series: [], model: null, enums: {}, ranges: Object.fromEntries(Object.entries(q.ranges).filter(([k]) => (CORE_RANGES as readonly string[]).includes(k))) });

export function searchMemory(all: Listing[], q: Query, now = Date.now(), size = PAGE_SIZE): SearchResult {
  const live = all.filter((l) => l.status === 'yayinda');
  const hits = live.filter((l) => matches(l, q, undefined, now));
  const t = (l: Listing) => Date.parse(l.publishedAt ?? l.createdAt);
  const inTitle = (l: Listing) => { const s = fold(`${l.brandName} ${l.seriesName} ${l.title}`); return fold(q.q).split(/\s+/).filter((w) => s.includes(w)).length; };
  const cmp: Record<Sort, (a: Listing, b: Listing) => number> = {
    yeni: (a, b) => t(b) - t(a), 'fiyat-artan': (a, b) => a.price - b.price, 'fiyat-azalan': (a, b) => b.price - a.price,
    'km-artan': (a, b) => (a.usage ?? 1e12) - (b.usage ?? 1e12), 'yil-azalan': (a, b) => b.year - a.year, 'yil-artan': (a, b) => a.year - b.year,
    ilgi: (a, b) => inTitle(b) - inTitle(a) || t(b) - t(a),
  };
  hits.sort((a, b) => cmp[q.sort](a, b) || b.id - a.id);
  const facets: Facets = {};
  for (const key of facetKeys(q)) {
    const f: Record<string, number> = (facets[key] = {});
    const base = key === 'kategori' ? live.filter((l) => matches(l, categoryBase(q), undefined, now)) : live.filter((l) => matches(l, q, key, now));
    for (const l of base) {
      const v = key === 'marka' ? l.brand : key === 'seri' ? l.series : key === 'il' ? l.city : key === 'kimden' ? l.seller.type : key === 'kategori' ? l.category : l.attrs[key];
      if (v !== undefined && v !== null) f[String(v)] = (f[String(v)] ?? 0) + 1;
    }
  }
  return { items: hits.slice((q.page - 1) * size, q.page * size), total: hits.length, page: q.page, pages: Math.max(1, Math.ceil(hits.length / size)), facets };
}
