import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeWatchCriteria, matchesBuyerRequest, type WatchCriteria } from '../../src/domain/watch-match';
import { headline } from '../../src/domain/headline';
import { matches, parseQuery } from '../../src/domain/query';
import { buildSamples } from '../helpers/samples';

const baseListing = {
  ...buildSamples()[0]!,
  id: 501,
  status: 'yayinda' as const,
  category: 'otomobil',
  brand: 'fiat',
  series: 'egea',
  brandName: 'Fiat',
  seriesName: 'Egea',
  year: 2021,
  price: 920_000,
  usage: 68_000,
  city: 6,
  district: 'Çankaya',
  attrs: { yakit: 'dizel', vites: 'otomatik', renk: 'beyaz', kasa: 'sedan' },
  seller: {
    id: 'satici-1',
    name: 'Test Satıcı',
    type: 'bireysel' as const,
    since: '2026-01-01',
    phoneVerified: true,
    identityVerified: true,
  },
};

test('yapay zekâ araç notu tam eşleşen canlı ilanı yakalar', () => {
  const watch: WatchCriteria = {
    userId: 'alici-1',
    category: 'otomobil',
    brand: 'fiat',
    series: 'egea',
    brandName: 'Fiat',
    seriesName: 'Egea',
    color: 'beyaz',
    fuel: 'dizel',
    gear: 'otomatik',
    yearMin: 2020,
    budgetMax: 950_000,
    kmMax: 90_000,
    city: 6,
  };
  assert.equal(matchesBuyerRequest(baseListing, watch), true);
  const summary = describeWatchCriteria(watch);
  assert.ok(summary.includes('Fiat Egea'));
  assert.ok(summary.includes('Beyaz'));
  assert.ok(summary.includes('2020 ve üzeri'));
  assert.ok(summary.includes('Ankara'));
});

test('bütçe, yıl, renk, km veya satıcının kendi ilanı eşleşmeyi engeller', () => {
  assert.equal(matchesBuyerRequest(baseListing, { category: 'otomobil', brand: 'fiat', budgetMax: 850_000 }), false);
  assert.equal(matchesBuyerRequest(baseListing, { category: 'otomobil', brand: 'fiat', yearMin: 2023 }), false);
  assert.equal(matchesBuyerRequest(baseListing, { category: 'otomobil', brand: 'fiat', color: 'siyah' }), false);
  assert.equal(matchesBuyerRequest(baseListing, { category: 'otomobil', brand: 'fiat', kmMax: 50_000 }), false);
  assert.equal(matchesBuyerRequest(baseListing, { category: 'otomobil', brand: 'fiat', userId: 'satici-1' }), false);
  assert.equal(matchesBuyerRequest({ ...baseListing, status: 'incelemede' }, { category: 'otomobil', brand: 'fiat' }), false);
});

test('sıfır fiyatlı veya sıfır yıllı eksik taslaklar bütçe ve yıl alarmlarıyla yanlış eşleşmez', () => {
  const incomplete = { ...baseListing, price: 0, year: 0, usage: null };
  assert.equal(matchesBuyerRequest(incomplete, { category: 'otomobil', budgetMax: 1_000_000 }), false);
  assert.equal(matchesBuyerRequest(incomplete, { category: 'otomobil', yearMin: 2018 }), false);
  assert.equal(matchesBuyerRequest(incomplete, { category: 'otomobil', kmMax: 100_000 }), false);
});

test('acil satılık süzgeci yalnızca acil işaretli ilanları getirir ve başlık üretir', () => {
  const q = parseQuery(new URLSearchParams('acil=1'));
  assert.equal(matches({ ...baseListing, isUrgent: true }, q), true);
  assert.equal(matches({ ...baseListing, isUrgent: false }, q), false);
  assert.equal(headline(q), 'Acil satılık taşıt ilanları');
});
