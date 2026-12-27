/**
 * Cümleyle arama: "izmirde 2018 üstü dizel otomatik egea 900 bine kadar" gibi bir yazıyı süzgeçlere çevirir.
 * Dış servis kullanmaz; anlamadığı sözcükleri serbest metin olarak bırakır.
 */
import { ATTRS } from './attributes';
import { CATEGORIES } from './categories';
import { catalogCategories, catalogFor, OTHER } from './catalog/index';
import { PROVINCES, PROVINCES_AZ } from './geo';
import { emptyQuery, type Query, type Range } from './query';
import { fold } from './text';

/** [kalıp, kategori, sözcük metinden silinsin mi] */
const CATEGORY_WORDS: [RegExp, string][] = [
  [/\b(cekici|tir)\b/, 'cekici'], [/\b(dorse|romork|lowbed)\b/, 'dorse-romork'], [/\b(kamyonet|kamyon)\b/, 'kamyon-kamyonet'], [/\b(otobus|midibus|minibus|dolmus)\b/, 'otobus-minibus'],
  [/\b(motosikleti?|motorsiklet)\b/, 'motosiklet'], [/\b(bisikleti?|elektrikli scooter)\b/, 'bisiklet-scooter'], [/\b(atv|utv)\b/, 'atv-utv'], [/\bkaravan\b/, 'karavan'],
  [/\b(traktor|bicerdover)\b/, 'traktor'], [/\b(ekskavator|forklift|loder|kepce|dozer|greyder|is makinesi|vinc)\b/, 'is-makinesi'],
  [/\bjet ?ski\b/, 'jet-ski'], [/\b(yelkenli|katamaran)\b/, 'yelkenli'], [/\b(gulet|tirhandil)\b/, 'gulet-tirhandil'], [/\bsurat (teknesi|motoru)\b/, 'surat-teknesi'],
  [/\b(balikci|gezi teknesi|sandal|piyade)\b/, 'balikci-gezi'], [/\b(sisme bot|rib|bot)\b/, 'sisme-bot'], [/\b(motoryat|motor yat|yat)\b/, 'motoryat'],
  [/\b(panelvan|minivan|hafif ticari|camli van)\b/, 'minivan-panelvan'], [/\b(suv|arazi araci|pick ?up|pikap|jip)\b/, 'suv-arazi-pickup'], [/\belektrikli (araba|arac|otomobil)\b/, 'elektrikli'],
  [/\bklasik (araba|arac|otomobil)\b/, 'klasik'], [/\b(otomobil|araba)\b/, 'otomobil'],
];
const ATTR_WORDS: [RegExp, string, string][] = [
  [/\bdizel\b/, 'yakit', 'dizel'], [/\bbenzinli?\b/, 'yakit', 'benzin'], [/\b(lpg|lpgli|tuplu)\b/, 'yakit', 'lpg'], [/\b(hibrit|hybrid)\b/, 'yakit', 'hibrit'],
  [/\byari otomatik\b/, 'vites', 'yari-otomatik'], [/\botomatik\b/, 'vites', 'otomatik'], [/\b(manuel|duz vites)\b/, 'vites', 'manuel'],
  [/\bsedan\b/, 'kasa', 'sedan'], [/\b(hatchback|hb)\b/, 'kasa', 'hatchback'], [/\b(station wagon|station|sw)\b/, 'kasa', 'station'], [/\bcabrio\b/, 'kasa', 'cabrio'], [/\bcoupe\b/, 'kasa', 'coupe'],
  [/\bdag\b/, 'bisiklet_tip', 'dag'], [/\bkatlanir\b/, 'bisiklet_tip', 'katlanir'], [/\bgravel\b/, 'bisiklet_tip', 'gravel'], [/\belektrikli\b/, 'bisiklet_tip', 'elektrikli'], [/\bcocuk\b/, 'bisiklet_tip', 'cocuk'],
  [/\bscooter\b/, 'moto_tip', 'scooter'], [/\bnaked\b/, 'moto_tip', 'naked'], [/\bchopper\b/, 'moto_tip', 'chopper'], [/\benduro\b/, 'moto_tip', 'enduro'], [/\btouring\b/, 'moto_tip', 'touring'],
  [/\b(4x4|4 ceker|dort ceker)\b/, 'cekis', '4x4'], [/\bkatamaran\b/, 'yelken_tip', 'katamaran'], [/\bfrigorifik\b/, 'kamyon_tip', 'frigorifik'], [/\bdamperli\b/, 'kamyon_tip', 'damperli'],
  [/\bforklift\b/, 'makine_tip', 'forklift'], [/\bekskavator\b/, 'makine_tip', 'ekskavator'], [/\b(hasarsiz|hasar kaydi yok|tramersiz)\b/, 'hasar_kaydi', 'yok'],
];
const COLORS = ATTRS.find((a) => a.key === 'renk')!.options!.map(([v, l]) => [new RegExp(`\\b${fold(l)}\\b`), v, l] as const);
const SUFFIX = "(?:'?(?:daki|deki|taki|teki|da|de|ta|te|dan|den|tan|ten))?";
const AMBIGUOUS = new Set(['Merkez', 'Yenişehir', 'Kemer', 'Gölbaşı', 'Güney', 'Pazar', 'Çiftlik', 'Bahçe', 'Ortaköy', 'Kale', 'Saray']);

type Index = { word: string; category: string; brand: string; series?: string };
let brandIndex: Index[] = []; let seriesIndex: Index[] = [];
function build() {
  if (brandIndex.length) return;
  for (const c of catalogCategories) for (const b of catalogFor(c)) {
    if (b.name === OTHER) continue;
    brandIndex.push({ word: fold(b.name), category: c, brand: b.slug });
    for (const s of b.children) {
      const w = fold(s.name);
      if (s.name !== OTHER && (w.length >= 4 || (/[a-z]/.test(w) && /\d/.test(w))) && !/^[\d\s.]+$/.test(w)) seriesIndex.push({ word: w, category: c, brand: b.slug, series: s.slug });
    }
  }
  for (const [w, slug] of [['vw', 'volkswagen'], ['mercedes', 'mercedes-benz'], ['mercedes benz', 'mercedes-benz']] as const)
    for (const c of catalogCategories) if (catalogFor(c).some((b) => b.slug === slug)) brandIndex.push({ word: w, category: c, brand: slug });
  brandIndex.sort((a, b) => b.word.length - a.word.length); seriesIndex.sort((a, b) => b.word.length - a.word.length);
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whole = (w: string) => new RegExp(`(?<=\\s)${esc(w)}(?=\\s)`);

function money(n: string, unit?: string): number {
  const v = Number(n.replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.'));
  return Math.round(v * (unit?.startsWith('milyon') ? 1e6 : unit?.startsWith('bin') ? 1e3 : 1));
}
const N = '(\\d{1,3}(?:\\.\\d{3})+|\\d+(?:[.,]\\d+)?)';
const YEAR = '((?:19|20)\\d{2})';
const UP = '(?:ustu|ustunde|uzeri|uzerinde|sonrasi|ve uzeri|ve ustu|ve sonrasi|yukari|fazla)';
const DOWN = '(?:alti|altinda|kadar|oncesi|ve alti|ve oncesi|dusuk|az)';
const CASE = "(?:'?(?:nin|den|dan|ten|tan|yi|ye|ya|un|in|e|a))?";

export type Understood = { query: Query; labels: string[] };

export function understand(text: string, base: Query = emptyQuery()): Understood {
  build();
  const q: Query = { ...base, q: '', enums: { ...base.enums }, ranges: { ...base.ranges }, cities: [...base.cities], districts: [...base.districts], flags: [...base.flags], sellers: [...base.sellers], page: 1 };
  const labels: string[] = [];
  let t = ` ${fold(text).replace(/[’‘`]/g, "'").replace(/["“”!?;()]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const eat = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => { const m = re.exec(t); if (m && fn(m) !== false) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' '); };
  const range = (k: string, a: number | null, b: number | null) => { const r: Range = q.ranges[k] ?? [null, null]; q.ranges[k] = [a ?? r[0], b ?? r[1]]; };
  const fmt = (n: number) => n.toLocaleString('tr-TR');

  eat(new RegExp(`\\b${N} ?(bin)? ?(?:km|kilometre)${CASE} ?(${UP}|${DOWN})?\\b`), (m) => { const v = money(m[1]!, m[2]); const up = !!m[3] && new RegExp(`^${UP}$`).test(m[3]); range('km', up ? v : null, up ? null : v); labels.push(`${fmt(v)} km ${up ? 'üstü' : 'altı'}`); });
  eat(new RegExp(`\\b${N} ?(bin|milyon)?(?: ?tl)? ?(?:-|ile|ila) ?${N} ?(bin|milyon)(?: ?(?:tl|lira))?(?: arasi(?:nda)?)?\\b`), (m) => { const b = money(m[3]!, m[4]); const a = money(m[1]!, m[2] ?? m[4]); range('fiyat', a, b); labels.push(`${fmt(a)}-${fmt(b)} TL`); });
  eat(new RegExp(`\\b(?:en fazla |max |maksimum )?${N} ?(bin|milyon)${CASE}(?: ?(?:tl|lira)${CASE})? ?(${UP}|${DOWN}|civari)?\\b`), (m) => {
    const v = money(m[1]!, m[2]);
    if (m[3] === 'civari') { range('fiyat', Math.round(v * 0.9), Math.round(v * 1.1)); labels.push(`${fmt(v)} TL civarı`); }
    else if (m[3] && new RegExp(`^${UP}$`).test(m[3])) { range('fiyat', v, null); labels.push(`${fmt(v)} TL üstü`); }
    else { range('fiyat', null, v); labels.push(`${fmt(v)} TL altı`); }
  });
  eat(new RegExp(`\\b(\\d{6,9}|\\d{1,3}(?:\\.\\d{3}){1,3}) ?(?:tl|lira)?${CASE} ?(${DOWN})?\\b`), (m) => { const v = money(m[1]!); if (v < 10000) return false; range('fiyat', null, v); labels.push(`${fmt(v)} TL altı`); });
  eat(new RegExp(`\\b${YEAR} ?(?:-|ile|ila) ?${YEAR}(?: arasi)?(?: model)?\\b`), (m) => { range('yil', +m[1]!, +m[2]!); labels.push(`${m[1]}-${m[2]} model`); });
  eat(new RegExp(`\\b${YEAR}${CASE}(?: model)? ?(${UP})\\b`), (m) => { range('yil', +m[1]!, null); labels.push(`${m[1]} ve sonrası`); });
  eat(new RegExp(`\\b${YEAR}${CASE}(?: model)? ?(${DOWN})\\b`), (m) => { range('yil', null, +m[1]!); labels.push(`${m[1]} ve öncesi`); });
  eat(new RegExp(`\\b${YEAR}(?: model)?\\b`), (m) => { if (+m[1]! > new Date().getFullYear() + 1) return false; range('yil', +m[1]!, +m[1]!); labels.push(`${m[1]} model`); });
  eat(/\b(\d{1,2}(?:[.,]\d+)?) ?(?:metrelik|metre|mt|m)\b ?(ustu|uzeri|alti)?/, (m) => {
    const v = Number(m[1]!.replace(',', '.'));
    range('boy', m[2] === 'alti' ? null : m[2] ? v : v - 0.7, m[2] && m[2] !== 'alti' ? null : m[2] ? v : v + 0.7);
    labels.push(`${m[1]} m${m[2] ? (m[2] === 'alti' ? ' altı' : ' üstü') : ' civarı'}`); if (!q.category) q.realm = 'deniz';
  });
  if (!q.category) for (const [re, slug] of CATEGORY_WORDS) {
    const m = re.exec(t); if (!m) continue;
    q.category = slug; labels.push(CATEGORIES.find((c) => c.slug === slug)!.short);
    if (!ATTR_WORDS.some(([r]) => r.test(m[0]))) eat(re, () => {});
    break;
  }
  const brand = brandIndex.find((b) => (!q.category || b.category === q.category) && whole(b.word).test(t));
  if (brand) eat(whole(brand.word), () => { q.brands = [brand.brand]; });
  const serie = seriesIndex.find((s) => (!q.category || s.category === q.category) && (!brand || s.brand === brand.brand) && whole(s.word).test(t));
  if (serie) { eat(whole(serie.word), () => {}); q.brands = [serie.brand]; q.series = [serie.series!]; q.category ??= serie.category; }
  else if (brand && !q.category && new Set(brandIndex.filter((b) => b.brand === brand.brand).map((c) => c.category)).size === 1) q.category = brand.category;
  if (q.brands.length && (brand || serie)) { const c = serie?.category ?? brand!.category; const b = catalogFor(c).find((x) => x.slug === q.brands[0]); labels.push([b?.name, serie && b?.children.find((s) => s.slug === serie.series)?.name].filter(Boolean).join(' ')); }
  for (const p of PROVINCES_AZ) eat(new RegExp(`(?<=\\s)${esc(fold(p.name))}${SUFFIX}(?=\\s)`), () => { q.cities.push(p.code); labels.push(p.name); });
  if (!q.cities.length) outer: for (const p of PROVINCES) for (const d of p.districts) {
    if (d.length < 4 || AMBIGUOUS.has(d)) continue;
    const re = new RegExp(`(?<=\\s)${esc(fold(d))}${SUFFIX}(?=\\s)`);
    if (re.test(t)) { eat(re, () => { q.cities.push(p.code); q.districts.push(d); labels.push(`${d}, ${p.name}`); }); break outer; }
  }
  for (const [re, k, v] of ATTR_WORDS) {
    const a = ATTRS.find((x) => x.key === k)!;
    if (q.category && !a.cats.includes(q.category)) continue;
    eat(re, () => { if (k === 'moto_tip' && !q.category) q.category = 'motosiklet'; q.enums[k] = [...(q.enums[k] ?? []), v]; labels.push(a.options!.find(([x]) => x === v)![1]); });
  }
  for (const [re, v, l] of COLORS) eat(re, () => { q.enums.renk = [...(q.enums.renk ?? []), v]; labels.push(l); });
  eat(/\bsahibinden\b/, () => { q.sellers = ['bireysel']; labels.push('Sahibinden'); });
  eat(/\bgaleriden\b/, () => { q.sellers = ['galeri']; labels.push('Galeriden'); });
  eat(/\b(boyasiz degisensiz|boyasiz ve degisensiz|boyasiz|degisensiz)\b/, () => { q.flags.push('boyasiz'); labels.push('Boyasız ve değişensiz'); });
  eat(/\b(takasa acik|takasli|takas)\b/, () => { q.flags.push('takas'); labels.push('Takasa açık'); });
  eat(/\bgarantili\b/, () => { q.flags.push('garanti'); labels.push('Garantili'); });
  const rest = t.replace(/[,'.-]+(?=\s)/g, ' ').replace(/(?<=\s)(ve|ile|icin|olan|bir|ikinci|2|2el|el|satilik|ariyorum|istiyorum|lazim|temiz|kadar|alti|ustu|model|arac|araba|araclar|ilan|ilanlari|vites|renk|renkli|tl|lira|en|cok|az|tekne)(?=\s)/g, ' ').replace(/\s+/g, ' ').trim();
  q.q = rest; q.sort = rest ? 'ilgi' : base.sort === 'ilgi' ? 'yeni' : base.sort;
  if (rest) labels.push(`“${rest}”`);
  return { query: q, labels };
}
