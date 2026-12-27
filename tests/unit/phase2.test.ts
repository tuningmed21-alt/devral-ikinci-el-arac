import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMonthlyCost, costModeFor } from '../../src/domain/cost';
import {
  budgetStretchSteps,
  buildAnonymousDemandSummary,
  evaluateDemandMatch,
  garageLocationLabel,
  type DemandRequestRow,
  type VehicleSpec,
} from '../../src/domain/demand-match';

test('06: aylık yakıt ve bakım hesabı (1.000 km, 6 L/100 km, 50 TL/L + 12.000 TL bakım = 4.000 TL)', () => {
  const res = calculateMonthlyCost({
    mode: 'fuel',
    monthlyUsage: 1000,
    consumptionPer100: 6,
    unitPrice: 50,
    annualTax: null,
    annualTrafficInsurance: null,
    annualKasko: 0, // bilinen sıfır, eksik sayılmaz!
    annualMaintenance: 12_000,
    annualTires: null,
    annualDepreciation: 60_000, // nakit giderden ayrı tutulur
  });
  assert.equal(res.monthlyEnergy, 3000);
  assert.equal(res.monthlyMaintenance, 1000);
  assert.equal(res.monthlyKasko, 0);
  assert.equal(res.knownMonthlyCash, 4000);
  assert.equal(res.monthlyDepreciation, 5000);
  assert.equal(res.totalWithDepreciation, 9000);
  assert.ok(!res.missingItems.includes('Kasko'));
  assert.ok(res.missingItems.includes('Yıllık MTV / vergi'));
});

test('06: elektrikli taşıt kWh/100 km ve uygun olmayan kategoriler gerekçesiyle gizlenir', () => {
  const evInfo = costModeFor('elektrikli', 'elektrik');
  assert.equal(evInfo.supported, true);
  assert.equal(evInfo.mode, 'electric');
  assert.equal(evInfo.consumptionUnit, 'kWh/100 km');

  const evCost = calculateMonthlyCost({
    mode: 'electric',
    monthlyUsage: 1000,
    consumptionPer100: 16,
    unitPrice: 8,
    annualTax: null,
    annualTrafficInsurance: null,
    annualKasko: null,
    annualMaintenance: null,
    annualTires: null,
    annualDepreciation: null,
  });
  assert.equal(evCost.monthlyEnergy, 1280);
  assert.equal(evCost.knownMonthlyCash, 1280);

  const bikeInfo = costModeFor('bisiklet');
  assert.equal(bikeInfo.supported, false);
  assert.ok(bikeInfo.reason && bikeInfo.reason.length > 10);
});

test('03: izin verilmemiş veya izni geri çekilmiş talepler eşleşmez; aynı alıcının tekrarlı talebi sayıyı şişirmez', () => {
  const vehicle: VehicleSpec = {
    category: 'otomobil',
    brand: 'fiat',
    series: 'egea',
    year: 2020,
    usage: 90_000,
    price: 850_000,
    city: 34,
    fuel: 'dizel',
    gear: 'otomatik',
  };
  const baseReq = (over: Partial<DemandRequestRow>): DemandRequestRow => ({
    id: 1,
    userId: 'buyer-1',
    buyerKey: 'u:buyer-1',
    category: 'otomobil',
    brand: 'fiat',
    series: 'egea',
    brandName: 'Fiat',
    seriesName: 'Egea',
    budgetMax: 900_000,
    yearMin: 2019,
    yearMax: 2023,
    kmMax: 120_000,
    fuel: 'dizel',
    gear: 'otomatik',
    city: 34,
    allowSellerMatch: true,
    consentRevokedAt: null,
    createdAt: '2026-12-20T10:00:00Z',
    ...over,
  });

  // İzinsiz ve iptal edilmiş talepler elenir
  assert.equal(evaluateDemandMatch(vehicle, baseReq({ allowSellerMatch: false })), null);
  assert.equal(evaluateDemandMatch(vehicle, baseReq({ consentRevokedAt: '2026-12-21T10:00:00Z' })), null);

  // Aynı alıcı 2 kez talep açsa bile tekil sayı 1 kalır; PII alanı dışarı çıkmaz
  const summary = buildAnonymousDemandSummary(
    vehicle,
    'seller-1',
    [
      baseReq({ id: 10, userId: 'buyer-1', buyerKey: 'u:buyer-1', city: 6 }), // yakın (şehir farklı)
      baseReq({ id: 11, userId: 'buyer-1', buyerKey: 'u:buyer-1', city: 34 }), // tam
      baseReq({ id: 12, userId: 'buyer-blocked', buyerKey: 'u:buyer-blocked' }), // engelli
      baseReq({ id: 13, userId: null, buyerKey: 'g:anon1' }), // üyeliksiz
    ],
    new Map(),
    new Set(['buyer-blocked']),
  );
  assert.equal(summary.uniqueBuyerCount, 2);
  assert.equal(summary.exact.length, 2);
  assert.equal(summary.close.length, 0);
  const anon = summary.exact.find((x) => x.requestId === 13);
  assert.equal(anon?.canPropose, false); // Üyeliksiz talebe doğrudan öneri kapalı
});

test('11: dar grupta garaj konumu bölgeye toplulaştırılır', () => {
  assert.equal(garageLocationLabel(21, 1), 'Güneydoğu Anadolu bölgesi');
  assert.equal(garageLocationLabel(21, 5), 'Diyarbakır');
});

test('13: bütçe esnetme basamakları mevcut bütçeye göre uyarlanır', () => {
  const low = budgetStretchSteps(250_000);
  assert.equal(low[0]?.delta, 25_000);
  const high = budgetStretchSteps(2_000_000);
  assert.equal(high[0]?.delta, 50_000);
  assert.ok(high.some((x) => x.delta === 250_000));
});
