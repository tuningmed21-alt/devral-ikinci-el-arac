import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSellerDiagnostics,
  evaluateImageMetrics,
  photoAnglesFor,
  runConsistencyAnalysis,
} from '../../src/domain/photo-quality';
import type { Listing } from '../../src/domain/types';

const sampleListing = (over: Partial<Listing> = {}): Listing => ({
  id: 100300010,
  category: 'otomobil',
  brand: 'fiat',
  series: 'egea',
  model: null,
  brandName: 'Fiat',
  seriesName: 'Egea',
  modelName: null,
  title: '2020 Fiat Egea 1.4 Fire Easy',
  description: '2020 model temiz aile aracı, bakımları düzenli yapıldı, masrafsızdır.',
  price: 820_000,
  year: 2020,
  usage: 85_000,
  city: 34,
  district: 'Kadıköy',
  attrs: { yakit: 'benzin', vites: 'duz' },
  panels: {},
  photos: [
    { id: 'p1', url: '/foto/ilan/1.webp', thumb: '/foto/ilan/1-k.webp', alt: '1', angleTag: 'capraz' },
    { id: 'p2', url: '/foto/ilan/2.webp', thumb: '/foto/ilan/2-k.webp', alt: '2', angleTag: 'kabin' },
  ],
  seller: { id: 'u1', name: 'A. B.', type: 'bireysel', since: '2025-01-01T00:00:00Z', phoneVerified: true, identityVerified: true },
  verification: 'dogrulandi',
  status: 'yayinda',
  createdAt: new Date(Date.now() - 10 * 86400_000).toISOString(),
  publishedAt: new Date(Date.now() - 10 * 86400_000).toISOString(),
  expiresAt: new Date(Date.now() + 50 * 86400_000).toISOString(),
  changes: [],
  views: 42,
  favorites: 4,
  isSample: false,
  ...over,
});

test('15: rehberli fotoğraf açıları kategoriye göre (otomobil, motosiklet, deniz) uyumlanır', () => {
  const car = photoAnglesFor('otomobil');
  const moto = photoAnglesFor('motosiklet');
  const boat = photoAnglesFor('yelkenli');
  assert.ok(car.some((x) => x.slug === 'bagaj'));
  assert.ok(car.some((x) => x.slug === 'gosterge'));
  assert.ok(!moto.some((x) => x.slug === 'bagaj'));
  assert.ok(boat.some((x) => x.slug === 'guverte'));
});

test('15: bulanık, karanlık, düşük çözünürlüklü ve benzer kareler cihaz kontrolünde yakalanır', () => {
  const bad = evaluateImageMetrics({ width: 480, height: 300, meanLuma: 28, sharpness: 8, similarFound: true });
  assert.equal(bad.ok, false);
  const codes = new Set(bad.issues.map((i) => i.code));
  assert.ok(codes.has('low_res'));
  assert.ok(codes.has('dark'));
  assert.ok(codes.has('blur'));
  assert.ok(codes.has('similar'));

  const good = evaluateImageMetrics({ width: 1600, height: 1200, meanLuma: 130, sharpness: 38, similarFound: false });
  assert.equal(good.ok, true);
  assert.equal(good.issues.length, 0);
});

test('05: tutarlılık kontrolü gösterge km farkını ve boyasız/boyalı çelişkisini suçlamadan uyarır', () => {
  const res = runConsistencyAnalysis({
    title: '2020 Fiat Egea boyasız hatasız',
    description: '85 bin km aracım satılıktır, kesinlikle boyasızdır.',
    year: 2020,
    usage: 85_000,
    price: 820_000,
    city: 34,
    brand: 'fiat',
    brandName: 'Fiat',
    series: 'egea',
    seriesName: 'Egea',
    attrs: { yakit: 'benzin', vites: 'duz' },
    panels: { kaput: 'boyali' },
    odometerOcr: { photoId: 'p1', km: 105_000, confidence: 0.91 },
    otherUserDupCount: 1,
  });
  assert.equal(res.status, 'uyari');
  assert.ok(res.warnings.some((w) => w.id === 'odometer-mismatch' && w.message.includes('105.000') && w.message.includes('okunuyor olabilir')));
  assert.ok(res.warnings.some((w) => w.id === 'panel-paint-conflict'));
  assert.ok(res.warnings.some((w) => w.id === 'photo-dup-other' && w.allowReview));
  // Suçlayıcı dil kullanılmaz
  for (const w of res.warnings) {
    assert.ok(!/dolandırıcı|sahtekâr/i.test(w.message));
  }
});

test('05: belirsiz gösterge OCR değeri kesin kilometre çelişkisine çevrilmez', () => {
  const res = runConsistencyAnalysis({
    title: '2020 Fiat Egea 1.4 Fire',
    description: 'Bakımlı aile aracıdır.',
    year: 2020,
    usage: 85_000,
    price: 820_000,
    city: 34,
    brand: 'fiat',
    brandName: 'Fiat',
    series: 'egea',
    seriesName: 'Egea',
    attrs: {},
    panels: {},
    odometerOcr: { photoId: 'p1', km: 120_000, confidence: 0.42, uncertain: true },
  });
  assert.ok(!res.warnings.some((w) => w.id === 'odometer-mismatch'));
  assert.ok(res.warnings.some((w) => w.id === 'odometer-unclear'));
});

test('08: satıcı tanısı en fazla 3 öneri üretir, düşük örneklemde uyarır ve telefon gösterimini arama saymaz', () => {
  const fresh = sampleListing({ publishedAt: new Date(Date.now() - 12 * 3600_000).toISOString() });
  const diag = buildSellerDiagnostics({
    listing: fresh,
    last7d: { uniqueViews: 4, favorites: 0, threads: 0, phoneReveals: 1, appointments: 0 },
    last30d: { uniqueViews: 4, favorites: 0, threads: 0, phoneReveals: 1, appointments: 0 },
    rating: { level: 5, label: 'Emsallerinin üstünde', diff: 0.18, valuation: { low: 650_000, mid: 700_000, high: 760_000, count: 6, comparables: [] } },
    photoAngles: ['capraz', 'kabin'],
  });
  assert.equal(diag.lowSample, true);
  assert.ok(diag.lowSampleNote);
  assert.ok(diag.phoneRevealNote.includes('telefon araması teyidi değildir'));
  assert.ok(diag.suggestions.length >= 1 && diag.suggestions.length <= 3);
  assert.equal(diag.last30d.uniqueViews, 4);
});
