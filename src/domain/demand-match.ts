/**
 * Faz 2 ortak eşleştirme ve bütçe esnetme kuralları:
 * - 03: Arabamı Kim Almak İstiyor? (izinli alıcı talepleriyle tam/yakın eşleştirme, mükerrer alıcı eleme, sıfır PII sızıntısı)
 * - 11: Satılık Değil Ama Teklife Açığım (garaj taşıtı anonim eşleşme & dar grupta bölge toplulaştırma)
 * - 13: Bütçemi Biraz Artırsam Ne Alabilirim? (uyarlanabilir artış basamakları ve gerçek araç fark özetleri)
 */
import { provinceName } from './geo';
import { fold } from './text';

export type VehicleSpec = {
  category: string;
  brand: string;
  series: string;
  year: number;
  usage: number | null;
  price: number | null;
  city: number | null;
  fuel?: string | null;
  gear?: string | null;
};

export type DemandRequestRow = {
  id: number;
  userId: string | null;
  buyerKey: string;
  category: string;
  brand: string;
  series: string;
  brandName: string;
  seriesName: string;
  budgetMax: number | null;
  yearMin: number | null;
  yearMax: number | null;
  kmMax: number | null;
  fuel: string;
  gear: string;
  city: number | null;
  allowSellerMatch: boolean;
  consentRevokedAt: string | null;
  createdAt: string;
};

export type DemandMatchKind = 'tam' | 'yakin';

/** İsteğe bağlı kriterleri zorunlu saymadan tam/yakın eşleşme değerlendirir. */
export function evaluateDemandMatch(v: VehicleSpec, r: DemandRequestRow): DemandMatchKind | null {
  if (!r.allowSellerMatch || r.consentRevokedAt) return null;
  if (r.category && r.category !== v.category) return null;
  if (r.brand && fold(r.brand) !== fold(v.brand)) return null;
  if (r.series && fold(r.series) !== fold(v.series)) return null;

  let nearReasons = 0;

  if (r.budgetMax !== null && r.budgetMax > 0 && v.price !== null && v.price > 0) {
    if (v.price > Math.round(r.budgetMax * 1.1)) return null;
    if (v.price > r.budgetMax) nearReasons++;
  }
  if (r.yearMin !== null && v.year > 0) {
    if (v.year < r.yearMin - 1) return null;
    if (v.year < r.yearMin) nearReasons++;
  }
  if (r.yearMax !== null && v.year > 0) {
    if (v.year > r.yearMax + 1) return null;
    if (v.year > r.yearMax) nearReasons++;
  }
  if (r.kmMax !== null && r.kmMax > 0 && v.usage !== null) {
    if (v.usage > Math.round(r.kmMax * 1.15)) return null;
    if (v.usage > r.kmMax) nearReasons++;
  }
  if (r.fuel && v.fuel && fold(r.fuel) !== fold(v.fuel)) return null;
  if (r.gear && v.gear && fold(r.gear) !== fold(v.gear)) return null;
  if (r.city !== null && r.city > 0 && v.city !== null && v.city > 0 && r.city !== v.city) {
    nearReasons++;
  }

  if (nearReasons === 0) return 'tam';
  if (nearReasons <= 2) return 'yakin';
  return null;
}

export type AnonymousDemandItem = {
  requestId: number;
  matchKind: DemandMatchKind;
  brandLabel: string;
  budgetMax: number | null;
  yearMin: number | null;
  yearMax: number | null;
  kmMax: number | null;
  fuel: string;
  gear: string;
  cityLabel: string | null;
  createdAt: string;
  canPropose: boolean;
  proposalStatus: 'beklemede' | 'kabul' | 'red' | 'iptal' | null;
};

/**
 * Aynı alıcının tekrarlı taleplerini tekilleştirir (sayıyı şişirmez) ve kişisel bilgi içermeyen özet üretir.
 * Üyeliksiz (userId=null) taleplerde doğrulanmış güvenli iletişim akışı olmadan öneri gönderilemez (canPropose=false).
 */
export function buildAnonymousDemandSummary(
  vehicle: VehicleSpec,
  sellerUserId: string,
  requests: DemandRequestRow[],
  existingProposals: Map<number, 'beklemede' | 'kabul' | 'red' | 'iptal'>,
  blockedBuyerIds: Set<string>,
): { exact: AnonymousDemandItem[]; close: AnonymousDemandItem[]; uniqueBuyerCount: number } {
  const bestByBuyer = new Map<string, { kind: DemandMatchKind; req: DemandRequestRow }>();

  for (const r of requests) {
    if (r.userId && r.userId === sellerUserId) continue;
    if (r.userId && blockedBuyerIds.has(r.userId)) continue;
    const kind = evaluateDemandMatch(vehicle, r);
    if (!kind) continue;

    const prev = bestByBuyer.get(r.buyerKey);
    if (!prev || (prev.kind === 'yakin' && kind === 'tam')) {
      bestByBuyer.set(r.buyerKey, { kind, req: r });
    }
  }

  const exact: AnonymousDemandItem[] = [];
  const close: AnonymousDemandItem[] = [];
  for (const { kind, req } of bestByBuyer.values()) {
    const item: AnonymousDemandItem = {
      requestId: req.id,
      matchKind: kind,
      brandLabel: [req.brandName || req.brand, req.seriesName || req.series].filter(Boolean).join(' ') || 'Kategori geneli',
      budgetMax: req.budgetMax,
      yearMin: req.yearMin,
      yearMax: req.yearMax,
      kmMax: req.kmMax,
      fuel: req.fuel,
      gear: req.gear,
      cityLabel: req.city ? provinceName(req.city) : null,
      createdAt: req.createdAt,
      canPropose: Boolean(req.userId),
      proposalStatus: existingProposals.get(req.id) ?? null,
    };
    if (kind === 'tam') exact.push(item);
    else close.push(item);
  }

  return { exact, close, uniqueBuyerCount: exact.length + close.length };
}

/** 11: Kimlik tahmini yapılabilen dar gruplarda ili bölgesel genel adla toplulaştırır. */
const REGION_BY_PLATE = new Map<number, string>([
  [34, 'Marmara'], [16, 'Marmara'], [41, 'Marmara'], [59, 'Marmara'], [10, 'Marmara'], [17, 'Marmara'], [22, 'Marmara'], [39, 'Marmara'], [54, 'Marmara'], [77, 'Marmara'], [11, 'Marmara'],
  [35, 'Ege'], [9, 'Ege'], [20, 'Ege'], [45, 'Ege'], [48, 'Ege'], [3, 'Ege'], [43, 'Ege'], [64, 'Ege'],
  [6, 'İç Anadolu'], [26, 'İç Anadolu'], [38, 'İç Anadolu'], [42, 'İç Anadolu'], [58, 'İç Anadolu'], [18, 'İç Anadolu'], [40, 'İç Anadolu'], [50, 'İç Anadolu'], [51, 'İç Anadolu'], [66, 'İç Anadolu'], [68, 'İç Anadolu'], [70, 'İç Anadolu'], [71, 'İç Anadolu'],
  [7, 'Akdeniz'], [1, 'Akdeniz'], [33, 'Akdeniz'], [31, 'Akdeniz'], [15, 'Akdeniz'], [32, 'Akdeniz'], [46, 'Akdeniz'], [80, 'Akdeniz'],
  [55, 'Karadeniz'], [61, 'Karadeniz'], [52, 'Karadeniz'], [53, 'Karadeniz'], [67, 'Karadeniz'], [5, 'Karadeniz'], [8, 'Karadeniz'], [14, 'Karadeniz'], [19, 'Karadeniz'], [28, 'Karadeniz'], [29, 'Karadeniz'], [37, 'Karadeniz'], [57, 'Karadeniz'], [60, 'Karadeniz'], [69, 'Karadeniz'], [74, 'Karadeniz'], [78, 'Karadeniz'], [81, 'Karadeniz'],
  [21, 'Güneydoğu Anadolu'], [27, 'Güneydoğu Anadolu'], [63, 'Güneydoğu Anadolu'], [47, 'Güneydoğu Anadolu'], [2, 'Güneydoğu Anadolu'], [56, 'Güneydoğu Anadolu'], [72, 'Güneydoğu Anadolu'], [73, 'Güneydoğu Anadolu'], [79, 'Güneydoğu Anadolu'],
]);

export function garageLocationLabel(cityCode: number | null, matchedPoolSize: number): string | null {
  if (!cityCode) return null;
  if (matchedPoolSize < 3) return `${REGION_BY_PLATE.get(cityCode) ?? 'Doğu Anadolu'} bölgesi`;
  return provinceName(cityCode);
}

/** 13: Mevcut bütçeye göre uyarlanabilir artış basamakları */
export function budgetStretchSteps(budgetMax: number): { delta: number; label: string; pct: number }[] {
  const rawDeltas =
    budgetMax <= 300_000
      ? [25_000, 50_000, 100_000]
      : budgetMax <= 1_500_000
        ? [25_000, 50_000, 100_000, 150_000]
        : [50_000, 100_000, 250_000, 500_000];
  return rawDeltas.map((delta) => ({
    delta,
    label: `+${delta.toLocaleString('tr-TR')} TL`,
    pct: Math.max(1, Math.round((delta / Math.max(1, budgetMax)) * 100)),
  }));
}
