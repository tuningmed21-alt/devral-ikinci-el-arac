export type MonetizationSettings = {
  /** Şu anda varsayılan kapalı (false): tüm bireysel ve galeri özellikleri %100 ücretsiz çalışır. */
  monetizationEnabled: boolean;
  /** İlan vitrin / öne çıkarma (7 gün) hedef fiyatı (TL, KDV dahil) */
  featuredListingTry: number;
  /** Galeri PRO aylık kurumsal vitrin hedef fiyatı (TL, KDV dahil) */
  dealerProMonthlyTry: number;
  /** Yetkili Bayi & Kurumsal aylık paket hedef fiyatı (TL, KDV dahil) */
  dealerEnterpriseMonthlyTry: number;
  /** Doğrulanmış alıcı taşıt talebi eşleştirme paketi hedef fiyatı (TL, KDV dahil) */
  buyerLeadPackTry: number;
  /** Ekspertiz, sigorta ve taşıt kredisi iş ortağı yönlendirme alanı açık mı */
  partnerLeadsEnabled: boolean;
};

export const DEFAULT_MONETIZATION: MonetizationSettings = {
  monetizationEnabled: false,
  featuredListingTry: 249,
  dealerProMonthlyTry: 1490,
  dealerEnterpriseMonthlyTry: 3490,
  buyerLeadPackTry: 490,
  partnerLeadsEnabled: false,
};

export function validateMonetizationReady(m: MonetizationSettings): string | null {
  if (
    m.featuredListingTry < 0 ||
    m.dealerProMonthlyTry < 0 ||
    m.dealerEnterpriseMonthlyTry < 0 ||
    m.buyerLeadPackTry < 0
  ) {
    return 'Paket fiyatları negatif olamaz.';
  }
  if (!m.monetizationEnabled) return null;
  if (
    m.featuredListingTry < 10 ||
    m.dealerProMonthlyTry < 10 ||
    m.dealerEnterpriseMonthlyTry < 10 ||
    m.buyerLeadPackTry < 10
  ) {
    return 'Ücretli gelir modu açılırken tüm paket fiyatları en az 10 TL olmalıdır (0 TL sahte paket açılamaz).';
  }
  if (m.dealerEnterpriseMonthlyTry < m.dealerProMonthlyTry) {
    return 'Yetkili bayi kurumsal paketi, Galeri PRO paketinden düşük fiyatlı olamaz.';
  }
  return null;
}
