/**
 * 04 — Gizli Pazarlık saf fiyat adımı seçici.
 * Güvenlik ve gizlilik kuralı:
 * - Asla doğrudan (sellerMin + buyerMax) / 2 aritmetik ortalaması dönmez!
 *   Çünkü aritmetik ortalama, bir tarafın kendi gizli tutarından karşı tarafın tam gizli tutarını
 *   tersine hesaplamasına izin verir.
 * - Bunun yerine YALNIZCA ilan fiyatından üretilmiş önceden belirlenmiş sabit fiyat adımları
 *   (grid) kullanılır; aralıkla kesişen bir adım varsa iki tarafa da o adım önerilir.
 * - Kesişim yoksa veya aralıkta ortak adım yoksa hiçbir tutar sızdırılmadan “Ortak fiyat bulunamadı” döner.
 */

export function bargainStepSize(listingPrice: number): number {
  if (listingPrice < 200_000) return 5_000;
  if (listingPrice <= 2_000_000) return 20_000;
  if (listingPrice <= 5_000_000) return 50_000;
  return 100_000;
}

/** Yalnızca ilan fiyatından bağımsız ve sabit ortak fiyat ızgarası üretir. */
export function buildBargainGrid(listingPrice: number): number[] {
  if (!Number.isSafeInteger(listingPrice) || listingPrice <= 0) return [];
  const step = bargainStepSize(listingPrice);
  const low = Math.max(step, Math.floor((listingPrice * 0.5) / step) * step);
  const high = Math.ceil((listingPrice * 1.05) / step) * step;
  const grid: number[] = [];
  for (let p = low; p <= high; p += step) {
    grid.push(p);
  }
  return grid;
}

export type BargainMatchResult =
  | { matched: true; proposedPrice: number; stepSize: number }
  | { matched: false; proposedPrice: null; stepSize: number };

export function evaluateSecretBargain(input: {
  listingPrice: number;
  sellerMin: number;
  buyerMax: number;
}): BargainMatchResult {
  const { listingPrice, sellerMin, buyerMax } = input;
  if (
    !Number.isSafeInteger(listingPrice) ||
    !Number.isSafeInteger(sellerMin) ||
    !Number.isSafeInteger(buyerMax) ||
    listingPrice <= 0 ||
    sellerMin <= 0 ||
    buyerMax <= 0
  ) {
    throw new Error('Pazarlık tutarları pozitif tam sayı TL olmalı.');
  }

  const stepSize = bargainStepSize(listingPrice);
  if (buyerMax < sellerMin) {
    return { matched: false, proposedPrice: null, stepSize };
  }

  const grid = buildBargainGrid(listingPrice);
  const inRange = grid.filter((p) => p >= sellerMin && p <= buyerMax);
  if (!inRange.length) {
    // Kesişim olsa dahi sabit ortak ızgara adımı yoksa ortalama hesaplamaz; sınırları sızdırmadan yeni tur önerir.
    return { matched: false, proposedPrice: null, stepSize };
  }

  // Yalnızca kesişen sabit ızgara noktalarının ortancasını seçer (gizli uç değerleri doğrudan açığa çıkarmaz).
  const idx = Math.floor((inRange.length - 1) / 2);
  return { matched: true, proposedPrice: inRange[idx]!, stepSize };
}
