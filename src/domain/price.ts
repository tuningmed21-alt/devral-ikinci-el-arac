/** Fiyat değerlendirmesi: emsal ilanlardan şeffaf bir hesap. Emsaller kullanıcıya da gösterilir. */
import type { Comparable, Listing, PriceRating, Valuation } from './types';
import { getCategory } from './categories';

export const MIN_COMPARABLES = 4;
type Subject = Pick<Listing, 'category' | 'brand' | 'series' | 'year' | 'usage'> & { id?: number; attrs?: Listing['attrs'] };
export type PriceRow = Pick<Listing, 'id' | 'title' | 'price' | 'year' | 'usage' | 'city' | 'attrs'>;

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const quant = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo); };

/** Emsalin fiyatını, değerlenen taşıtın yılı ve kullanımına getirir. Yıl başına %6, tipik yıllık kullanım başına %2,5. */
function adjusted(c: PriceRow, s: Subject): number {
  const perYear = getCategory(s.category)?.usage === 'saat' ? 300 : 15000;
  const y = 1.06 ** (s.year - c.year);
  const u = c.usage !== null && s.usage !== null ? 1 - Math.max(-0.3, Math.min(0.3, ((s.usage - c.usage) / perYear) * 0.025)) : 1;
  return c.price * y * u;
}
const heavyDamage = (a?: Listing['attrs']) => a?.hasar_kaydi === 'agir';

export function valuate(s: Subject, rows: PriceRow[]): Valuation | null {
  const pool = rows.filter((r) => r.id !== s.id && !heavyDamage(r.attrs));
  let near = pool.filter((r) => Math.abs(r.year - s.year) <= 2);
  if (near.length < MIN_COMPARABLES) near = pool.filter((r) => Math.abs(r.year - s.year) <= 4);
  if (near.length < MIN_COMPARABLES) return null;
  let scored = near.map((r) => ({ r, v: adjusted(r, s) }));
  const m = median(scored.map((x) => x.v));
  scored = scored.filter((x) => x.v > m * 0.5 && x.v < m * 2);
  if (scored.length < MIN_COMPARABLES) return null;
  const v = scored.map((x) => x.v);
  const round = (n: number) => { const k = n > 1e6 ? 10000 : n > 1e5 ? 1000 : 100; return Math.round(n / k) * k; };
  const mid = median(v);
  const comparables: Comparable[] = scored.sort((a, b) => Math.abs(a.r.year - s.year) - Math.abs(b.r.year - s.year) || Math.abs((a.r.usage ?? 0) - (s.usage ?? 0)) - Math.abs((b.r.usage ?? 0) - (s.usage ?? 0))).slice(0, 6)
    .map(({ r }) => ({ id: r.id, title: r.title, price: r.price, year: r.year, usage: r.usage, city: r.city }));
  return { low: round(Math.min(quant(v, 0.25), mid * 0.96)), mid: round(mid), high: round(Math.max(quant(v, 0.75), mid * 1.04)), count: scored.length, comparables };
}

export const RATING_LABELS = ['', 'Piyasanın çok altında', 'İyi fiyat', 'Piyasa fiyatında', 'Piyasanın biraz üstünde', 'Piyasanın üstünde'] as const;

export function ratePrice(l: Listing, rows: PriceRow[]): PriceRating {
  if (l.category === 'klasik') return { level: 0, reason: 'Klasik taşıtlarda değer taşıtın kendine özgü durumuna bağlı olduğu için değerlendirme yapılmıyor.' };
  if (heavyDamage(l.attrs)) return { level: 0, reason: 'Ağır hasar kayıtlı taşıtlar emsallerle karşılaştırılmıyor.' };
  const v = valuate(l, rows);
  if (!v) return { level: 0, reason: `Bu seriden en az ${MIN_COMPARABLES} benzer ilan olmadığı için değerlendirme yapılmıyor.` };
  const diff = l.price / v.mid - 1;
  const level = diff <= -0.18 ? 1 : diff <= -0.05 ? 2 : diff < 0.05 ? 3 : diff < 0.15 ? 4 : 5;
  return { level, label: RATING_LABELS[level], diff, valuation: v };
}
