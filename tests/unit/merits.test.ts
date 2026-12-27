import assert from 'node:assert/strict';
import test from 'node:test';
import { computeListingMerits, type MeritPeer } from '@/domain/merits';

function makeCar(overrides: Partial<MeritPeer> & { id: number; price: number }): MeritPeer {
  return {
    category: 'otomobil',
    brand: 'fiat',
    series: 'egea',
    brandName: 'Fiat',
    seriesName: 'Egea',
    modelName: '1.6 Multijet',
    title: '2022 Fiat Egea 1.6 Multijet Otomatik',
    year: 2022,
    usage: 42_000,
    city: 34,
    attrs: { yakit: 'dizel', vites: 'otomatik', hasar_kaydi: 'var', donanim: ['klima', 'abs'] },
    panels: { kaput: 'boyali', tavan: 'orijinal' },
    ...overrides,
  };
}

test('computeListingMerits: aynı seride en düşük fiyat, boyasız kondisyon ve dolu paketi doğru işaretler', () => {
  const cheapest = makeCar({ id: 1, price: 890_000 });
  const cleanest = makeCar({
    id: 2,
    price: 1_040_000,
    usage: 24_000,
    attrs: { yakit: 'dizel', vites: 'otomatik', hasar_kaydi: 'yok', servis_bakimli: true, donanim: ['klima', 'abs'] },
    panels: {
      'on-tampon': 'orijinal',
      kaput: 'orijinal',
      tavan: 'orijinal',
      bagaj: 'orijinal',
      'sol-on-kapi': 'orijinal',
      'sag-on-kapi': 'orijinal',
    },
  });
  const fullest = makeCar({
    id: 3,
    price: 1_090_000,
    title: '2022 Fiat Egea Lounge Cam Tavan Full Paket',
    attrs: {
      yakit: 'dizel',
      vites: 'otomatik',
      hasar_kaydi: 'var',
      donanim: [
        'klima',
        'dijital-klima',
        'deri',
        'isitmali',
        'cam-tavan',
        'navigasyon',
        'carplay',
        'geri-kamera',
        'acc',
        'serit',
        'kor-nokta',
        'led',
      ],
    },
  });
  const salvagedCheap = makeCar({
    id: 4,
    price: 610_000,
    attrs: { yakit: 'dizel', vites: 'otomatik', hasar_kaydi: 'agir' },
  });

  const pool = [cheapest, cleanest, fullest, salvagedCheap];

  const mCheap = computeListingMerits(cheapest, pool, 2026);
  assert.ok(mCheap.some((m) => m.key === 'en-uygun-fiyat'), 'En düşük fiyatlı sağlam araç En uygun fiyat rozeti almalı');

  const mSalvage = computeListingMerits(salvagedCheap, pool, 2026);
  assert.ok(!mSalvage.some((m) => m.key === 'en-uygun-fiyat'), 'Ağır hasarlı araç En uygun fiyat rozeti almamalı');

  const mClean = computeListingMerits(cleanest, pool, 2026);
  assert.ok(mClean.some((m) => m.key === 'sinifinin-en-temizi'), 'Boyasız ve hasar kayıtsız düşük km araç Sınıfının en temizi almalı');

  const mFull = computeListingMerits(fullest, pool, 2026);
  assert.ok(mFull.some((m) => m.key === 'sinifinin-en-dolusu'), 'Zengin donanımlı araç Sınıfının en dolusu almalı');
});

test('computeListingMerits: deniz taşıtları ve motosiklet gibi şemasız kategorilerde de çalışır', () => {
  const boatA: MeritPeer = {
    id: 10,
    category: 'motoryat',
    brand: 'princess',
    series: 'v40',
    title: '2023 Princess V40 Bakımlı',
    price: 14_500_000,
    year: 2023,
    usage: 140,
    city: 48,
    attrs: {
      serh: 'yok',
      servis_bakimli: true,
      garanti: true,
      deniz_donanim: ['gps', 'radar', 'vhf', 'otopilot', 'jenerator', 'klima', 'bow', 'tik'],
    },
    panels: {},
  };
  const boatB: MeritPeer = {
    id: 11,
    category: 'motoryat',
    brand: 'princess',
    series: 'v40',
    title: '2022 Princess V40',
    price: 16_200_000,
    year: 2022,
    usage: 520,
    city: 48,
    attrs: { serh: 'yok', deniz_donanim: ['gps', 'vhf'] },
    panels: {},
  };

  const merits = computeListingMerits(boatA, [boatA, boatB], 2026);
  assert.deepEqual(
    merits.map((m) => m.key),
    ['en-uygun-fiyat', 'sinifinin-en-temizi', 'sinifinin-en-dolusu'],
  );
});
