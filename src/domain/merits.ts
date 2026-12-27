/**
 * Ücretsiz Ana Vitrin Sınıf Rozetleri:
 * Tüm kara ve deniz taşıtlarında aynı (kategori, marka, seri) içindeki gerçek ilan verilerini
 * karşılaştırarak otomatik ve ücretsiz olarak üç unvan üretir:
 *  1) En uygun fiyat      — Aynı seri/yıl bandında en düşük fiyat veya emsal ortasının belirgin altı
 *  2) Sınıfının en temizi — Boyasız, değişensiz, hasar kayıtsız ve yaşına göre düşük kullanımlı
 *  3) Sınıfının en dolusu — Kategorisinin donanım listesinde yüksek doluluk veya serisinin en donanımlısı
 */
import { attrsFor, type Attrs, type PanelMap } from './attributes';
import { getCategory } from './categories';
import { valuate, type PriceRow } from './price';
import { fold } from './text';
import type { Listing, MeritBadge, MeritKey } from './types';

export type MeritPeer = {
  id: number;
  category: string;
  brand: string;
  series: string;
  brandName?: string;
  seriesName?: string;
  modelName?: string | null;
  title: string;
  price: number;
  year: number;
  usage: number | null;
  city: number;
  attrs: Attrs;
  panels: PanelMap;
};

export const MERIT_META: Record<MeritKey, { label: string; short: string }> = {
  'en-uygun-fiyat': { label: 'En uygun fiyat', short: 'En uygun fiyat' },
  'sinifinin-en-temizi': { label: 'Sınıfının en temizi', short: 'Sınıfının en temizi' },
  'sinifinin-en-dolusu': { label: 'Sınıfının en dolusu', short: 'Sınıfının en dolusu' },
};

const FULL_TRIM_WORDS = [
  'full',
  'en dolu',
  'cam tavan',
  'panoramik',
  'signature',
  'prestige',
  'exclusive',
  'executive',
  'highline',
  'titanium',
  'platinum',
  'ultimate',
  'excellence',
  'shine bold',
  'amg',
  'm sport',
  's line',
  's-line',
  'icon',
];

export function equipmentStats(category: string, attrs: Attrs): { count: number; capacity: number } {
  const multiAttrs = attrsFor(category).filter((a) => a.type === 'multi');
  let count = 0;
  let capacity = 0;
  for (const a of multiAttrs) {
    const cap = a.options?.length ?? 0;
    capacity += cap;
    const val = attrs[a.key];
    if (Array.isArray(val)) {
      const allowed = new Set((a.options ?? []).map(([k]) => k));
      count += val.filter((v) => allowed.has(v)).length;
    }
  }
  return { count, capacity };
}

function hasTopTrimHint(title: string, modelName?: string | null): boolean {
  const hay = fold(`${title} ${modelName ?? ''}`);
  return FULL_TRIM_WORDS.some((w) => hay.includes(fold(w)));
}

export function evaluateCleanliness(
  p: Pick<MeritPeer, 'category' | 'year' | 'usage' | 'attrs' | 'panels'>,
  nowYear = new Date().getUTCFullYear(),
): { eligible: boolean; score: number; detail: string } {
  const { attrs, panels } = p;
  if (attrs.hasar_kaydi === 'agir' || attrs.hasar_kaydi === 'var') {
    return { eligible: false, score: 0, detail: '' };
  }
  if (typeof attrs.hasar_tutari === 'number' && attrs.hasar_tutari > 0) {
    return { eligible: false, score: 0, detail: '' };
  }

  const cat = getCategory(p.category);
  const age = Math.max(1, nowYear - p.year);
  const usageMode = cat?.usage ?? null;
  if (usageMode === 'km' && p.usage !== null) {
    const maxCleanKm = Math.max(28_000, age * 17_500);
    if (p.usage > maxCleanKm) return { eligible: false, score: 0, detail: '' };
  } else if (usageMode === 'saat' && p.usage !== null) {
    const maxCleanHours = Math.max(280, age * 240);
    if (p.usage > maxCleanHours) return { eligible: false, score: 0, detail: '' };
  }

  if (cat?.panels) {
    const states = Object.values(panels ?? {});
    if (states.some((s) => s === 'degisen' || s === 'boyali' || s === 'lokal')) {
      return { eligible: false, score: 0, detail: '' };
    }
    const origCount = states.filter((s) => s === 'orijinal').length;
    const verifiedClean =
      attrs.hasar_kaydi === 'yok' &&
      (origCount >= 5 || (origCount >= 1 && (attrs.ekspertiz === 'var-guncel' || attrs.servis_bakimli === true)));
    if (!verifiedClean) return { eligible: false, score: 0, detail: '' };

    const usageBonus =
      p.usage !== null && usageMode === 'km'
        ? Math.max(0, 25 - Math.round(p.usage / Math.max(1, age * 1000)))
        : 10;
    const score =
      origCount * 4 +
      (attrs.ekspertiz === 'var-guncel' ? 14 : 0) +
      (attrs.servis_bakimli === true ? 10 : 0) +
      (attrs.garanti === true ? 8 : 0) +
      usageBonus;
    return {
      eligible: true,
      score,
      detail: 'Boyasız, değişensiz, hasar kayıtsız',
    };
  }

  // Motosiklet, ticari, karavan ve deniz taşıtları (boya şeması olmayan kategoriler)
  const damageFree = attrs.hasar_kaydi === 'yok' || (!attrs.hasar_kaydi && attrs.serh === 'yok');
  const wellKept = attrs.servis_bakimli === true || attrs.garanti === true || attrs.ekspertiz === 'var-guncel';
  if (!damageFree || !wellKept) return { eligible: false, score: 0, detail: '' };

  const usageBonus =
    p.usage !== null
      ? Math.max(0, 24 - Math.round(p.usage / Math.max(1, age * (usageMode === 'saat' ? 18 : 900))))
      : 8;
  const score =
    24 +
    (attrs.servis_bakimli === true ? 12 : 0) +
    (attrs.garanti === true ? 10 : 0) +
    (attrs.yedek_anahtar === true ? 4 : 0) +
    usageBonus;
  return {
    eligible: true,
    score,
    detail: cat?.realm === 'deniz' ? 'Şerhsiz, bakımlı kondisyon' : 'Hasar kayıtsız, servis bakımlı',
  };
}

export function listingToMeritPeer(l: Pick<Listing, 'id' | 'category' | 'brand' | 'series' | 'brandName' | 'seriesName' | 'modelName' | 'title' | 'price' | 'year' | 'usage' | 'city' | 'attrs' | 'panels'>): MeritPeer {
  return {
    id: l.id,
    category: l.category,
    brand: l.brand,
    series: l.series,
    brandName: l.brandName,
    seriesName: l.seriesName,
    modelName: l.modelName,
    title: l.title,
    price: l.price,
    year: l.year,
    usage: l.usage,
    city: l.city,
    attrs: l.attrs,
    panels: l.panels,
  };
}

/** Tek bir ilanın kendi serisindeki akranlarına (peers) göre hak ettiği sınıf rozetlerini hesaplar. */
export function computeListingMerits(
  subject: MeritPeer,
  seriesPeers: MeritPeer[],
  nowYear = new Date().getUTCFullYear(),
): MeritBadge[] {
  const out: MeritBadge[] = [];
  if (subject.price <= 0) return out;

  const sameSeries = seriesPeers.filter(
    (p) =>
      p.category === subject.category &&
      p.brand === subject.brand &&
      p.series === subject.series &&
      p.price > 0,
  );
  const pool = sameSeries.some((p) => p.id === subject.id) ? sameSeries : [subject, ...sameSeries];

  // 1. EN UYGUN FİYAT (Ağır hasarlı araçlar emsal fiyat yarışına sokulmaz)
  if (subject.attrs.hasar_kaydi !== 'agir' && subject.category !== 'klasik') {
    const cleanPricePeers = pool.filter((p) => p.attrs.hasar_kaydi !== 'agir');
    let band = cleanPricePeers.filter((p) => Math.abs(p.year - subject.year) <= 2);
    if (band.length < 2) band = cleanPricePeers.filter((p) => Math.abs(p.year - subject.year) <= 4);

    const priceRows: PriceRow[] = cleanPricePeers.map((p) => ({
      id: p.id,
      title: p.title,
      price: p.price,
      year: p.year,
      usage: p.usage,
      city: p.city,
      attrs: p.attrs,
    }));
    const val = valuate(subject, priceRows);
    const diff = val ? subject.price / val.mid - 1 : null;

    if (band.length >= 2) {
      const minPrice = Math.min(...band.map((p) => p.price));
      if (subject.price <= minPrice) {
        const pctText =
          diff !== null && diff <= -0.05
            ? `Emsal ortasının %${Math.round(Math.abs(diff) * 100)} altında`
            : `${band.length} benzer ilan içinde en düşük fiyat`;
        out.push({
          key: 'en-uygun-fiyat',
          label: MERIT_META['en-uygun-fiyat'].label,
          detail: pctText,
        });
      } else if (diff !== null && diff <= -0.10) {
        out.push({
          key: 'en-uygun-fiyat',
          label: MERIT_META['en-uygun-fiyat'].label,
          detail: `Emsal ortasının %${Math.round(Math.abs(diff) * 100)} altında`,
        });
      }
    }
  }

  // 2. SINIFININ EN TEMİZİ
  const selfClean = evaluateCleanliness(subject, nowYear);
  if (selfClean.eligible) {
    const peerCleanScores = pool
      .map((p) => ({ id: p.id, ...evaluateCleanliness(p, nowYear) }))
      .filter((x) => x.eligible)
      .sort((a, b) => b.score - a.score);

    const topScore = peerCleanScores[0]?.score ?? selfClean.score;
    // Serideki en yüksek temizlik puanına sahipse (veya ilk %35 temiz dilimdeyse) unvanı alır
    const rankIdx = peerCleanScores.findIndex((x) => x.id === subject.id);
    const topAllowance = Math.max(1, Math.ceil(peerCleanScores.length * 0.35));
    if (selfClean.score >= topScore - 4 || (rankIdx !== -1 && rankIdx < topAllowance)) {
      out.push({
        key: 'sinifinin-en-temizi',
        label: MERIT_META['sinifinin-en-temizi'].label,
        detail: selfClean.detail,
      });
    }
  }

  // 3. SINIFININ EN DOLUSU
  const eq = equipmentStats(subject.category, subject.attrs);
  const trimCue = hasTopTrimHint(subject.title, subject.modelName);
  const extraCount =
    (subject.attrs.garanti === true ? 1 : 0) +
    (subject.attrs.servis_bakimli === true ? 1 : 0) +
    (subject.attrs.yedek_anahtar === true ? 1 : 0);

  if (eq.capacity > 0) {
    const richThreshold = Math.max(4, Math.ceil(eq.capacity * 0.42));
    const peerEqCounts = pool.map((p) => equipmentStats(p.category, p.attrs).count);
    const maxEqInSeries = Math.max(...peerEqCounts);
    const isTopInSeries = pool.length >= 2 && eq.count >= 4 && eq.count >= maxEqInSeries;
    const isRichAbsolute = eq.count >= richThreshold || (eq.count >= Math.max(3, Math.ceil(eq.capacity * 0.3)) && trimCue);

    if (isRichAbsolute || isTopInSeries) {
      out.push({
        key: 'sinifinin-en-dolusu',
        label: MERIT_META['sinifinin-en-dolusu'].label,
        detail: `${eq.count} donanım özelliği seçili`,
      });
    }
  } else if (trimCue && extraCount >= 2) {
    out.push({
      key: 'sinifinin-en-dolusu',
      label: MERIT_META['sinifinin-en-dolusu'].label,
      detail: 'Üst paket donanım',
    });
  }

  return out;
}
