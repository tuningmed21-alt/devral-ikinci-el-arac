import { COLORS, getAttr, optLabel } from './attributes';
import { getCategory } from './categories';
import { provinceName } from './geo';
import { fold, formatPrice, nf } from './text';
import type { Listing } from './types';

export type WatchCriteria = {
  id?: number;
  userId?: string | null;
  category: string;
  brand?: string;
  series?: string;
  brandName?: string;
  seriesName?: string;
  color?: string;
  body?: string;
  fuel?: string;
  gear?: string;
  yearMin?: number | null;
  yearMax?: number | null;
  budgetMax?: number | null;
  kmMax?: number | null;
  city?: number | null;
  district?: string;
  notes?: string;
};

/**
 * Yeni yayına alınan bir ilanın, müşterinin bıraktığı yapay zekâ notu / araç talebiyle
 * uyuşup uyuşmadığını denetler. Eksik/sıfır taslak değerleri kesin filtreyle eşleşmiş sayılmaz.
 */
export function matchesBuyerRequest(l: Listing, r: WatchCriteria): boolean {
  if (l.status !== 'yayinda') return false;
  if (r.userId && l.seller.id === r.userId) return false;
  if (r.category && l.category !== r.category) return false;
  if (r.brand && fold(l.brand) !== fold(r.brand)) return false;
  if (r.series && fold(l.series) !== fold(r.series)) return false;

  if (r.yearMin != null && r.yearMin > 0) {
    if (!l.year || l.year < 1900 || l.year < r.yearMin) return false;
  }
  if (r.yearMax != null && r.yearMax > 0) {
    if (!l.year || l.year < 1900 || l.year > r.yearMax) return false;
  }
  if (r.budgetMax != null && r.budgetMax > 0) {
    if (!l.price || l.price <= 0 || l.price > r.budgetMax) return false;
  }
  if (r.kmMax != null && r.kmMax > 0) {
    if (l.usage === null || l.usage > r.kmMax) return false;
  }

  if (r.fuel && fold(String(l.attrs.yakit ?? '')) !== fold(r.fuel)) return false;
  if (r.gear && fold(String(l.attrs.vites ?? '')) !== fold(r.gear)) return false;
  if (r.color && fold(String(l.attrs.renk ?? '')) !== fold(r.color)) return false;
  if (r.body) {
    const kasa = String(l.attrs.kasa ?? l.attrs.suv_tip ?? l.attrs.van_tip ?? '');
    if (fold(kasa) !== fold(r.body)) return false;
  }

  if (r.city != null && r.city > 0 && l.city !== r.city) return false;
  if (r.district && r.district.trim() && fold(l.district) !== fold(r.district.trim())) return false;

  return true;
}

/** Müşteriye gösterilecek okunaklı kriter özetini üretir (örn: "Fiat Egea · Beyaz · 2019+ · 1.200.000 TL'ye kadar · Ankara"). */
export function describeWatchCriteria(r: WatchCriteria): string {
  const cat = getCategory(r.category);
  const vehicle = [r.brandName || r.brand, r.seriesName || r.series].filter(Boolean).join(' ') || cat?.short || 'Taşıt';
  const colorLabel = r.color ? (COLORS.find(([slug]) => slug === r.color)?.[1] ?? r.color) : '';
  const fuelLabel = r.fuel ? optLabel(getAttr('yakit'), r.fuel) : '';
  const gearLabel = r.gear ? optLabel(getAttr('vites'), r.gear) : '';
  const bodyLabel = r.body ? optLabel(getAttr('kasa'), r.body) : '';
  const yearLabel = r.yearMin && r.yearMax
    ? r.yearMin === r.yearMax ? `${r.yearMin} model` : `${r.yearMin}-${r.yearMax}`
    : r.yearMin
      ? `${r.yearMin} ve üzeri`
      : r.yearMax
        ? `${r.yearMax} ve öncesi`
        : '';
  const budgetLabel = r.budgetMax && r.budgetMax > 0 ? `${formatPrice(r.budgetMax)}’ye kadar` : '';
  const kmLabel = r.kmMax && r.kmMax > 0 ? `${nf.format(r.kmMax)} ${cat?.usage || 'km'} altı` : '';
  const cityLabel = r.city && r.city > 0 ? [r.district, provinceName(r.city)].filter(Boolean).join(', ') : '';

  return [vehicle, colorLabel, bodyLabel, fuelLabel, gearLabel, yearLabel, kmLabel, budgetLabel, cityLabel]
    .filter(Boolean)
    .join(' · ');
}
