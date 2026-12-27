import test from 'node:test';
import assert from 'node:assert/strict';
import { bargainStepSize, evaluateSecretBargain } from '../../src/domain/bargain';
import {
  acceptsTradeCandidate,
  canonicalCycleKey,
  findTradeMatches,
  type TradeListingNode,
  type TradePreference,
} from '../../src/domain/trade';

test('04: gizli pazarlık 950.000 / 970.000 aralığında sabit adımdan 960.000 önerir', () => {
  const res = evaluateSecretBargain({
    listingPrice: 1_000_000,
    sellerMin: 950_000,
    buyerMax: 970_000,
  });
  assert.equal(bargainStepSize(1_000_000), 20_000);
  assert.equal(res.matched, true);
  assert.equal(res.proposedPrice, 960_000);
});

test('04: alıcı tavanı satıcı tabanından düşükse veya aralıkta sabit adım yoksa rakam sızdırmadan uyuşmaz', () => {
  const noOverlap = evaluateSecretBargain({
    listingPrice: 1_000_000,
    sellerMin: 950_000,
    buyerMax: 920_000,
  });
  assert.equal(noOverlap.matched, false);
  assert.equal(noOverlap.proposedPrice, null);

  // [961.000, 969.000] aralığı 20.000'lik sabit adımlardan (960k, 980k) hiçbirini içermez -> ortalama uydurmaz!
  const betweenSteps = evaluateSecretBargain({
    listingPrice: 1_000_000,
    sellerMin: 961_000,
    buyerMax: 969_000,
  });
  assert.equal(betweenSteps.matched, false);
  assert.equal(betweenSteps.proposedPrice, null);
});

const node = (id: number, userId: string, brand: string, price: number, over: Partial<TradeListingNode> = {}): TradeListingNode => ({
  id,
  userId,
  category: 'otomobil',
  brand,
  brandName: brand,
  series: 's1',
  seriesName: 'S1',
  title: `${brand} ${id}`,
  year: 2021,
  usage: 60_000,
  price,
  city: 34,
  status: 'yayinda',
  updatedAt: '2026-12-20T10:00:00Z',
  ...over,
});

const pref = (listingId: number, over: Partial<TradePreference> = {}): TradePreference => ({
  listingId,
  enabled: true,
  acceptedCategories: [],
  acceptedBrands: [],
  acceptedSeries: [],
  yearMin: null,
  kmMax: null,
  cities: [],
  maxCashPay: 500_000,
  minCashReceive: 0,
  ...over,
});

test('02: tek yönlü istek takas eşleşmesi sayılmaz; karşılıklı ikili takas dengeli bulunur', () => {
  const a = node(1, 'u1', 'fiat', 800_000);
  const b = node(2, 'u2', 'renault', 900_000);
  const prefs = new Map<number, TradePreference>([
    [1, pref(1, { acceptedBrands: ['renault'], maxCashPay: 150_000 })],
    [2, pref(2, { acceptedBrands: ['bmw'] })], // B, Fiat istemiyor -> tek yönlü!
  ]);
  assert.equal(findTradeMatches(1, [a, b], prefs).length, 0);

  prefs.set(2, pref(2, { acceptedBrands: ['fiat'], minCashReceive: 50_000 }));
  const matches = findTradeMatches(1, [a, b], prefs);
  assert.equal(matches.length, 1);
  assert.equal(matches[0]!.kind, 'ikili');
  assert.equal(matches[0]!.balancedSum, 0);
});

test('02: üçlü kapalı döngü A->B->C->A tekil kanonik anahtarla dengeli bulunur; aynı sahip ve engelli hesap elenir', () => {
  const a = node(10, 'u1', 'fiat', 700_000);
  const b = node(20, 'u2', 'renault', 850_000);
  const c = node(30, 'u3', 'volkswagen', 950_000);
  const prefs = new Map<number, TradePreference>([
    [10, pref(10, { acceptedBrands: ['renault'], maxCashPay: 200_000 })], // A -> B (+150k)
    [20, pref(20, { acceptedBrands: ['volkswagen'], maxCashPay: 150_000 })], // B -> C (+100k)
    [30, pref(30, { acceptedBrands: ['fiat'], minCashReceive: 200_000 })], // C -> A (-250k)
  ]);

  const mA = findTradeMatches(10, [a, b, c], prefs);
  const mB = findTradeMatches(20, [a, b, c], prefs);
  assert.equal(mA.length, 1);
  assert.equal(mA[0]!.kind, 'uclu');
  assert.equal(mA[0]!.balancedSum, 0); // +150k + 100k - 250k === 0
  assert.equal(mA[0]!.cycleKey, mB[0]!.cycleKey); // Dönmüş kopya aynı kanonik anahtarı üretir
  assert.equal(canonicalCycleKey('uclu', [20, 30, 10]), '3:10->20->30');

  // Engelli hesapta eşleşme kesilir
  const blocked = findTradeMatches(10, [a, b, c], prefs, new Set(['u1|u3']));
  assert.equal(blocked.length, 0);

  // Aynı sahip kendini eşleştiremez
  assert.equal(acceptsTradeCandidate(a, prefs.get(10), node(99, 'u1', 'renault', 750_000), new Set()), false);
});
