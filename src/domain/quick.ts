/**
 * Hızlı ilan: kullanıcının serbest metninden taşıt bilgisi çıkarır ve
 * fotoğraf analizindeki marka/model adlarını katalog kayıtlarıyla eşler.
 * Dış servis kullanmaz; emin olunamayan alan boş kalır, sonuç uydurmaz.
 */
import { understand } from './nl';
import { catalogCategories, catalogFor, OTHER } from './catalog/index';
import { PROVINCES, PROVINCES_AZ } from './geo';
import { fold } from './text';
import { fuzzyWordEqual } from './fuzzy';

export type Facts = {
  year?: number;
  km?: number;
  price?: number;
  fuel?: string;
  gear?: string;
  body?: string;
  color?: string;
  city?: number;
  district?: string;
  category?: string;
  brand?: string;
  series?: string;
  brandName?: string;
  seriesName?: string;
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const AMBIGUOUS = new Set(['Merkez', 'Yenişehir', 'Kemer', 'Gölbaşı', 'Güney', 'Pazar', 'Çiftlik', 'Bahçe', 'Ortaköy', 'Kale', 'Saray']);

/** Açıklama metninden kesin bilgileri ayıklar. "185 bin km üstü" gibi aralık ifadeleri kesin değer sayılmaz. */
export function parseFacts(text: string): Facts {
  const f: Facts = {};
  const raw = (text ?? '').trim();
  if (!raw) return f;
  const { query: q } = understand(raw);
  const yr = q.ranges.yil;
  if (yr && yr[0] !== null && yr[0] === yr[1]) f.year = yr[0];
  const km = q.ranges.km;
  if (km && km[0] === null && km[1] !== null) f.km = km[1];
  const fi = q.ranges.fiyat;
  if (fi && fi[0] === null && fi[1] !== null) f.price = fi[1];
  if (q.enums.yakit?.length) f.fuel = q.enums.yakit[0]!;
  if (q.enums.vites?.length) f.gear = q.enums.vites[0]!;
  if (q.enums.kasa?.length) f.body = q.enums.kasa[0]!;
  if (q.enums.renk?.length) f.color = q.enums.renk[0]!;
  const b = q.brands[0];
  if (b) { f.brand = b; f.brandName = brandDisplayName(q.category, b) ?? undefined; }
  const s = q.series[0];
  if (s) { f.series = s; f.seriesName = seriesDisplayName(q.category, b ?? '', s) ?? undefined; }
  if (q.category) f.category = q.category;

  // Katalog eşleşmesi yazım hatasında da denensin; uydurma marka/model üretilmez.
  if (!f.brand || !f.series) {
    const words = fold(raw).split(/[^\p{L}\d]+/u).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const m = matchCatalog(words[i]!, words[i + 1], q.category);
      if (!m || (f.category && m.category !== f.category)) continue;
      if (!f.category && m.category) f.category = m.category;
      f.brand ??= m.brand; f.brandName ??= m.brandName;
      if (!f.series && m.series) { f.series = m.series; f.seriesName = m.seriesName ?? undefined; }
      break;
    }
  }

  // Konum: önce ilçe, sonra il. Belirsiz kısa adlar atlanır.
  const t = ` ${fold(raw).replace(/['’]/g, ' ').replace(/[^\p{L}\d]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  let city = 0;
  outer: for (const p of PROVINCES) for (const d of p.districts) {
    if (d.length < 4 || AMBIGUOUS.has(d)) continue;
    if (new RegExp(`(?<=\\s)${esc(fold(d))}(?=\\s)`).test(t)) { city = p.code; f.district = d; break outer; }
  }
  if (!city) for (const p of PROVINCES_AZ) if (new RegExp(`(?<=\\s)${esc(fold(p.name))}(?=\\s)`).test(t)) { city = p.code; break; }
  if (city) {
    f.city = city;
    if (!f.district) {
      const p = PROVINCES.find((x) => x.code === city);
      const d = p?.districts.find((x) => x.length >= 4 && !AMBIGUOUS.has(x) && new RegExp(`(?<=\\s)${esc(fold(x))}(?=\\s)`).test(t));
      if (d) f.district = d;
    }
  }
  return f;
}

export type FactField = keyof Facts;
export type FactConflict = {
  field: FactField;
  titleValue: string;
  descriptionValue: string;
  message: string;
};
export type ListingTextFacts = { facts: Facts; conflicts: FactConflict[] };

const FACT_FIELDS = ['category', 'brand', 'series', 'year', 'km', 'price', 'fuel', 'gear', 'body', 'color', 'city', 'district'] as const satisfies readonly FactField[];
const FACT_LABELS: Partial<Record<FactField, string>> = {
  category: 'taşıt türü', brand: 'marka', series: 'model/seri', year: 'model yılı', km: 'kilometre/çalışma saati',
  price: 'fiyat', fuel: 'yakıt', gear: 'vites', body: 'kasa', color: 'renk', city: 'il', district: 'ilçe',
};

function sameFact(field: FactField, a: unknown, b: unknown): boolean {
  if (typeof a === 'string' && typeof b === 'string') return fold(a) === fold(b);
  return a === b;
}

function factText(field: FactField, value: unknown): string {
  if ((field === 'price' || field === 'km') && typeof value === 'number') {
    return `${value.toLocaleString('tr-TR')}${field === 'price' ? ' TL' : ' km/saat'}`;
  }
  if (field === 'city' && typeof value === 'number') return PROVINCES_AZ.find((p) => p.code === value)?.name ?? String(value);
  return String(value);
}

/**
 * Başlık ve açıklamayı ayrı okur. Aynı alanın iki farklı kesin değeri varsa
 * birini seçmez; kullanıcıya sorulacak çelişki üretir. Eksik alan uydurulmaz.
 */
export function parseListingFacts(title: string, description: string): ListingTextFacts {
  const a = parseFacts(title); const b = parseFacts(description);
  const facts: Facts = { ...a }; const conflicts: FactConflict[] = [];
  const clearRelated = (field: FactField) => {
    if (field === 'category') {
      delete facts.category; delete facts.brand; delete facts.brandName; delete facts.series; delete facts.seriesName;
    } else if (field === 'brand') {
      delete facts.brand; delete facts.brandName; delete facts.series; delete facts.seriesName;
    } else if (field === 'series') {
      delete facts.series; delete facts.seriesName;
    } else delete facts[field];
  };
  for (const field of FACT_FIELDS) {
    const av = a[field]; const bv = b[field];
    if (bv === undefined) continue;
    if (av === undefined) { Object.assign(facts, { [field]: bv }); continue; }
    if (sameFact(field, av, bv)) continue;
    const label = FACT_LABELS[field] ?? field;
    const titleValue = factText(field, av); const descriptionValue = factText(field, bv);
    conflicts.push({ field, titleValue, descriptionValue, message: `Başlıkta ${label} “${titleValue}”, açıklamada “${descriptionValue}”. Hangisi doğru?` });
    clearRelated(field);
  }
  if (conflicts.some((c) => c.field === 'category' || c.field === 'brand')) {
    delete facts.category; delete facts.brand; delete facts.brandName; delete facts.series; delete facts.seriesName;
  } else if (conflicts.some((c) => c.field === 'series')) {
    delete facts.series; delete facts.seriesName;
  }
  if (facts.brand && !facts.brandName) facts.brandName = brandDisplayName(facts.category, facts.brand);
  if (facts.series && facts.brand && !facts.seriesName) facts.seriesName = seriesDisplayName(facts.category, facts.brand, facts.series);
  return { facts, conflicts };
}

function brandDisplayName(category: string | null | undefined, slug: string): string | undefined {
  for (const c of category ? [category] : catalogCategories) { const b = catalogFor(c).find((x) => x.slug === slug); if (b) return b.name; }
  return undefined;
}
function seriesDisplayName(category: string | null | undefined, brandSlug: string, slug: string): string | undefined {
  for (const c of category ? [category] : catalogCategories) {
    const b = catalogFor(c).find((x) => x.slug === brandSlug);
    const s = b?.children.find((x) => x.slug === slug);
    if (s && s.name !== OTHER) return s.name;
  }
  return undefined;
}

export type CatalogMatch = { category: string | null; brand: string; series: string | null; brandName: string; seriesName: string | null };

/** Yaygın marka kısaltmaları için olası adlar. */
const ALIASES: Record<string, string> = { vw: 'volkswagen', mercedes: 'mercedes-benz', 'mercedes benz': 'mercedes-benz', chevy: 'chevrolet' };

/** "Fiat" + "Egea" gibi serbest adları katalogdaki gerçek kayıtlara eşler. Bulamazsa null döner. */
export function matchCatalog(brandText: string, seriesText?: string | null, categoryHint?: string | null): CatalogMatch | null {
  const raw = fold(brandText ?? '').trim();
  if (!raw || raw === fold(OTHER)) return null;
  const b = ALIASES[raw] ?? raw;
  const candidates: { category: string; brand: string; name: string }[] = [];
  for (const c of catalogCategories) for (const x of catalogFor(c)) if (x.name !== OTHER) candidates.push({ category: c, brand: x.slug, name: x.name });
  const exact = candidates.filter((x) => fold(x.name) === b || x.brand === b);
  const loose = candidates.filter((x) => { const n = fold(x.name); return b.length >= 4 && n.length >= 4 && (n.startsWith(b) || b.startsWith(n)); });
  const fuzzy = candidates.filter((x) => fuzzyWordEqual(x.name, b) || fuzzyWordEqual(x.brand.replace(/-/g, ''), b.replace(/-/g, '')));
  const pool = exact.length ? exact : loose.length ? loose : fuzzy;
  const hinted = categoryHint ? pool.filter((x) => x.category === categoryHint) : [];
  if (categoryHint && !hinted.length) return null;
  const choicePool = categoryHint ? hinted : pool;
  const choiceBrands = new Set(choicePool.map((x) => x.brand));
  // Birden fazla marka aday varsa seçim yapılmaz; aynı marka çok kategorideyse kategori uydurulmaz.
  if (choiceBrands.size !== 1) return null;
  const pick = choicePool[0];
  if (!pick) return null;
  const categories = new Set(choicePool.map((x) => x.category));
  const category = categoryHint ?? (categories.size === 1 ? [...categories][0]! : null);
  const brandName = pick.name;
  let series: CatalogMatch['series'] = null; let seriesName: CatalogMatch['seriesName'] = null;
  const sv = fold(seriesText ?? '').trim();
  if (sv && sv !== fold(OTHER)) {
    const list = catalogFor(pick.category).find((x) => x.slug === pick.brand)?.children.filter((s) => s.name !== OTHER) ?? [];
    const seExact = list.find((x) => fold(x.name) === sv);
    const seLoose = list.find((x) => { const n = fold(x.name).replace(/\s+/g, ''); const w = sv.replace(/\s+/g, ''); return w.length >= 3 && n.length >= 3 && (n === w || n.startsWith(w) || w.startsWith(n)); });
    const seFuzzy = list.filter((x) => fuzzyWordEqual(x.name, sv) || fuzzyWordEqual(fold(x.name).replace(/\s+/g, ''), sv.replace(/\s+/g, '')));
    const se = seExact ?? seLoose ?? (seFuzzy.length === 1 ? seFuzzy[0] : undefined);
    if (se) { series = se.slug; seriesName = se.name; }
  }
  return { category, brand: pick.brand, series, brandName, seriesName };
}

/** Fotoğraf ile metin farklı taşıt gösteriyorsa kullanıcıya sorulacak kısa soru. */
export function factConflict(textFacts: Facts, vision: { brandName?: string; seriesName?: string | null }): string | null {
  if (!textFacts.brand || !vision.brandName) return null;
  const sameBrand = !!textFacts.brandName && fold(textFacts.brandName) === fold(vision.brandName);
  const seen = `${vision.brandName}${vision.seriesName ? ` ${vision.seriesName}` : ''}`;
  const written = `${textFacts.brandName ?? ''}${textFacts.seriesName ? ` ${textFacts.seriesName}` : ''}`.trim();
  if (!sameBrand) return `Fotoğraftaki taşıt ${seen} gibi görünüyor, açıklamada ${written} yazıyor. Hangisi doğru?`;
  const ts = textFacts.seriesName ? fold(textFacts.seriesName) : '';
  const vs = vision.seriesName ? fold(vision.seriesName) : '';
  if (ts && vs && ts !== vs) return `Fotoğraftaki taşıt ${seen} gibi görünüyor, açıklamada ${written} yazıyor. Hangisi doğru?`;
  return null;
}

/** Onaylanan bilgilerden başlık önerisi. Yıl yoksa yıl uydurmaz. */
export function suggestTitle(f: { brandName?: string; seriesName?: string; year?: number | null }): string {
  const what = [f.brandName, f.seriesName].filter(Boolean).join(' ').trim();
  if (!what) return '';
  return `${f.year ? `${f.year} ` : ''}${what} satılık`;
}
