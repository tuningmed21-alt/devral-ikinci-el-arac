/**
 * 02 — Karşılıklı (ikili) ve Üçlü Araç Takası saf eşleştirme motoru.
 * Kurallar:
 * - İsteğe bağlı kategori/marka/seri/şehir boş bırakıldığında "tümü kabul" olarak yorumlanır.
 * - Tek yönlü istek asla eşleşme sayılmaz; kapalı döngüde tüm tarafların koşulları sağlanmalıdır.
 * - Aynı sahip, kapalı ilan, engelli hesap ve aynı üçlünün dönmüş kopyaları elenir.
 * - Ödenen (+) ve alınan (-) nakit farklarının toplamı döngü boyunca daima 0 (dengeli) olur.
 */
import { fold } from './text';

export type TradeListingNode = {
  id: number;
  userId: string;
  category: string;
  brand: string;
  brandName: string;
  series: string;
  seriesName: string;
  title: string;
  year: number;
  usage: number | null;
  price: number;
  city: number;
  status: string;
  updatedAt: string;
  thumb?: string;
};

export type TradePreference = {
  listingId: number;
  enabled: boolean;
  acceptedCategories: string[];
  acceptedBrands: string[];
  acceptedSeries: string[];
  yearMin: number | null;
  kmMax: number | null;
  cities: number[];
  /** Alacağı araç daha pahalıysa üstüne ödeyebileceği azami nakit fark (TL) */
  maxCashPay: number;
  /** Vereceği araç daha pahalıysa en az almak istediği nakit fark (TL) */
  minCashReceive: number;
};

export type TradeLegPreview = {
  ownerId: string;
  give: TradeListingNode;
  receive: TradeListingNode;
  /** Pozitif: nakit öder; negatif: nakit alır */
  cashDelta: number;
};

export type TradeCycleMatch = {
  kind: 'ikili' | 'uclu';
  cycleKey: string;
  legs: TradeLegPreview[];
  balancedSum: number;
};

function isBlocked(a: string, b: string, blockedPairs: Set<string>): boolean {
  return blockedPairs.has(`${a}|${b}`) || blockedPairs.has(`${b}|${a}`);
}

/** ownerListing sahibi candidateListing aracını kabul ediyor mu? */
export function acceptsTradeCandidate(
  ownerListing: TradeListingNode,
  pref: TradePreference | undefined,
  candidate: TradeListingNode,
  blockedPairs: Set<string>,
): boolean {
  if (!pref || !pref.enabled) return false;
  if (ownerListing.status !== 'yayinda' || candidate.status !== 'yayinda') return false;
  if (ownerListing.id === candidate.id || ownerListing.userId === candidate.userId) return false;
  if (isBlocked(ownerListing.userId, candidate.userId, blockedPairs)) return false;
  if (ownerListing.price <= 0 || candidate.price <= 0) return false;

  const cats = pref.acceptedCategories.filter(Boolean);
  if (cats.length && !cats.includes(candidate.category)) return false;

  const brands = pref.acceptedBrands.map((x) => fold(x)).filter(Boolean);
  if (brands.length && !brands.includes(fold(candidate.brand))) return false;

  const series = pref.acceptedSeries.map((x) => fold(x)).filter(Boolean);
  if (series.length && !series.includes(fold(candidate.series))) return false;

  if (pref.yearMin !== null && candidate.year < pref.yearMin) return false;
  if (pref.kmMax !== null && candidate.usage !== null && candidate.usage > pref.kmMax) return false;
  if (pref.cities.length && !pref.cities.includes(candidate.city)) return false;

  const cashDelta = candidate.price - ownerListing.price;
  if (cashDelta > 0 && cashDelta > pref.maxCashPay) return false;
  if (cashDelta < 0 && Math.abs(cashDelta) < pref.minCashReceive) return false;

  return true;
}

/** Aynı üçlü döngüyü en küçük ilan ID'sinden başlayacak şekilde kanonik anahtara dönüştürür. */
export function canonicalCycleKey(kind: 'ikili' | 'uclu', ids: number[]): string {
  if (kind === 'ikili') {
    const [a, b] = [...ids].sort((x, y) => x - y);
    return `2:${a}-${b}`;
  }
  const minVal = Math.min(...ids);
  const idx = ids.indexOf(minVal);
  const rotated = [...ids.slice(idx), ...ids.slice(0, idx)];
  return `3:${rotated.join('->')}`;
}

export function findTradeMatches(
  focusListingId: number,
  allNodes: TradeListingNode[],
  prefs: Map<number, TradePreference>,
  blockedPairs: Set<string> = new Set(),
): TradeCycleMatch[] {
  const byId = new Map<number, TradeListingNode>();
  const live = allNodes.filter((n) => n.status === 'yayinda' && n.price > 0 && prefs.get(n.id)?.enabled);
  for (const n of live) byId.set(n.id, n);

  const focus = byId.get(focusListingId);
  if (!focus) return [];

  // Yönlü kenarlar: u -> v (u sahibi v aracını istiyor)
  const edges = new Map<number, Set<number>>();
  for (const a of live) {
    const out = new Set<number>();
    const pa = prefs.get(a.id);
    for (const b of live) {
      if (acceptsTradeCandidate(a, pa, b, blockedPairs)) out.add(b.id);
    }
    edges.set(a.id, out);
  }

  const seen = new Set<string>();
  const results: TradeCycleMatch[] = [];

  const focusOut = edges.get(focus.id) ?? new Set<number>();

  // 1. İkili karşılıklı takaslar: focus <-> b
  for (const bId of focusOut) {
    if (!(edges.get(bId)?.has(focus.id))) continue;
    const b = byId.get(bId)!;
    const key = canonicalCycleKey('ikili', [focus.id, b.id]);
    if (seen.has(key)) continue;
    seen.add(key);
    const legs: TradeLegPreview[] = [
      { ownerId: focus.userId, give: focus, receive: b, cashDelta: b.price - focus.price },
      { ownerId: b.userId, give: b, receive: focus, cashDelta: focus.price - b.price },
    ];
    results.push({
      kind: 'ikili',
      cycleKey: key,
      legs,
      balancedSum: legs.reduce((s, x) => s + x.cashDelta, 0),
    });
  }

  // 2. Üçlü kapalı döngüler: focus -> b -> c -> focus (3 farklı sahip, tüm çiftler engelsiz)
  for (const bId of focusOut) {
    const b = byId.get(bId)!;
    const bOut = edges.get(bId) ?? new Set<number>();
    for (const cId of bOut) {
      if (cId === focus.id || cId === bId) continue;
      if (!(edges.get(cId)?.has(focus.id))) continue;
      const c = byId.get(cId)!;
      if (c.userId === focus.userId || c.userId === b.userId) continue;
      if (isBlocked(focus.userId, c.userId, blockedPairs) || isBlocked(b.userId, c.userId, blockedPairs)) continue;

      const key = canonicalCycleKey('uclu', [focus.id, b.id, c.id]);
      if (seen.has(key)) continue;
      seen.add(key);

      const legs: TradeLegPreview[] = [
        { ownerId: focus.userId, give: focus, receive: b, cashDelta: b.price - focus.price },
        { ownerId: b.userId, give: b, receive: c, cashDelta: c.price - b.price },
        { ownerId: c.userId, give: c, receive: focus, cashDelta: focus.price - c.price },
      ];
      results.push({
        kind: 'uclu',
        cycleKey: key,
        legs,
        balancedSum: legs.reduce((s, x) => s + x.cashDelta, 0),
      });
    }
  }

  return results.slice(0, 30);
}
