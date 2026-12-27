/**
 * 06 — Bu Araç Bana Aylık Kaça Mal Olur?
 * Ortak saf maliyet hesaplayıcısı: İlan detayı, Garajım ve Karşılaştırma aynı motoru kullanır.
 * Kurallar:
 * - Aylık enerji gideri = aylık km × 100 km başına tüketim × birim fiyat / 100 (denizde saat × L/saat × birim fiyat)
 * - Yıllık giderler 12'ye bölünür
 * - Değer kaybı nakit giderlerden ayrı tutulur
 * - 0 (bilinen sıfır) ile null (bilinmiyor / eksik kalem) ayrımı korunur
 */
import { getCategory } from './categories';

export type CostMode = 'fuel' | 'electric' | 'marine' | 'unsupported';

export type CostModeInfo = {
  supported: boolean;
  mode: CostMode;
  reason?: string;
  usageLabel: string;
  usageUnit: string;
  consumptionLabel: string;
  consumptionUnit: string;
  priceLabel: string;
  priceUnit: string;
};

const UNSUPPORTED_CATS = new Set(['bisiklet', 'romork', 'diger-kara']);

export function costModeFor(category: string, fuelAttr?: unknown): CostModeInfo {
  const cat = getCategory(category);
  if (!cat || UNSUPPORTED_CATS.has(cat.slug)) {
    return {
      supported: false,
      mode: 'unsupported',
      reason: 'Bu taşıt türünde motor yakıtı ve standart taşıt vergisi kalemleri bulunmadığı için aylık yakıt/maliyet hesaplayıcısı gizlenmiştir.',
      usageLabel: '',
      usageUnit: '',
      consumptionLabel: '',
      consumptionUnit: '',
      priceLabel: '',
      priceUnit: '',
    };
  }
  if (cat.realm === 'deniz') {
    return {
      supported: true,
      mode: 'marine',
      usageLabel: 'Aylık seyir süresi',
      usageUnit: 'saat/ay',
      consumptionLabel: 'Ortalama tüketim',
      consumptionUnit: 'L/saat',
      priceLabel: 'Yakıt birim fiyatı',
      priceUnit: 'TL/L',
    };
  }
  const fuel = typeof fuelAttr === 'string' ? fuelAttr.toLowerCase() : '';
  if (cat.slug === 'elektrikli' || fuel === 'elektrik') {
    return {
      supported: true,
      mode: 'electric',
      usageLabel: 'Aylık kullanım',
      usageUnit: 'km/ay',
      consumptionLabel: 'Ortalama enerji tüketimi',
      consumptionUnit: 'kWh/100 km',
      priceLabel: 'Elektrik birim fiyatı',
      priceUnit: 'TL/kWh',
    };
  }
  return {
    supported: true,
    mode: 'fuel',
    usageLabel: 'Aylık kullanım',
    usageUnit: 'km/ay',
    consumptionLabel: 'Ortalama tüketim',
    consumptionUnit: 'L/100 km',
    priceLabel: fuel === 'lpg' ? 'LPG birim fiyatı' : fuel === 'dizel' ? 'Motorin birim fiyatı' : 'Yakıt birim fiyatı',
    priceUnit: 'TL/L',
  };
}

export type UsageStyle = 'sehir' | 'karma' | 'uzun-yol';

export type CostInput = {
  mode: CostMode;
  monthlyUsage: number | null;
  usageStyle?: UsageStyle;
  consumptionPer100: number | null;
  unitPrice: number | null;
  annualTax: number | null;
  annualTrafficInsurance: number | null;
  annualKasko: number | null;
  annualMaintenance: number | null;
  annualTires: number | null;
  annualDepreciation: number | null;
  assumptionsDate?: string;
};

export type CostBreakdown = {
  monthlyEnergy: number | null;
  monthlyTax: number | null;
  monthlyTrafficInsurance: number | null;
  monthlyKasko: number | null;
  monthlyMaintenance: number | null;
  monthlyTires: number | null;
  knownMonthlyCash: number;
  monthlyDepreciation: number | null;
  totalWithDepreciation: number;
  knownCount: number;
  missingItems: string[];
};

const nonNeg = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

export function calculateMonthlyCost(input: CostInput): CostBreakdown {
  const usage = nonNeg(input.monthlyUsage);
  const cons = nonNeg(input.consumptionPer100);
  const price = nonNeg(input.unitPrice);

  let monthlyEnergy: number | null = null;
  if (usage !== null && cons !== null && price !== null) {
    monthlyEnergy = input.mode === 'marine'
      ? Math.round(usage * cons * price)
      : Math.round((usage * cons * price) / 100);
  }

  const div12 = (v: number | null) => (v === null ? null : Math.round(v / 12));
  const monthlyTax = div12(nonNeg(input.annualTax));
  const monthlyTrafficInsurance = div12(nonNeg(input.annualTrafficInsurance));
  const monthlyKasko = div12(nonNeg(input.annualKasko));
  const monthlyMaintenance = div12(nonNeg(input.annualMaintenance));
  const monthlyTires = div12(nonNeg(input.annualTires));
  const monthlyDepreciation = div12(nonNeg(input.annualDepreciation));

  const missingItems: string[] = [];
  const entries: [string, number | null][] = [
    [input.mode === 'electric' ? 'Aylık elektrik gideri' : 'Aylık yakıt gideri', monthlyEnergy],
    ['Yıllık MTV / vergi', monthlyTax],
    ['Trafik sigortası', monthlyTrafficInsurance],
    ['Kasko', monthlyKasko],
    ['Yıllık bakım', monthlyMaintenance],
    ['Lastik / sarf', monthlyTires],
  ];

  let knownMonthlyCash = 0;
  let knownCount = 0;
  for (const [label, val] of entries) {
    if (val === null) missingItems.push(label);
    else {
      knownMonthlyCash += val;
      knownCount++;
    }
  }

  return {
    monthlyEnergy,
    monthlyTax,
    monthlyTrafficInsurance,
    monthlyKasko,
    monthlyMaintenance,
    monthlyTires,
    knownMonthlyCash,
    monthlyDepreciation,
    totalWithDepreciation: knownMonthlyCash + (monthlyDepreciation ?? 0),
    knownCount,
    missingItems,
  };
}
