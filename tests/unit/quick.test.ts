import assert from 'node:assert/strict';
import { test } from 'node:test';
import { factConflict, matchCatalog, parseFacts, parseListingFacts, suggestTitle } from '../../src/domain/quick';

test('metinden yıl, kilometre, fiyat, yakıt ve konum ayrılır', () => {
  const f = parseFacts('2012 Fiat Linea, dizel, manuel, 185 bin km.\nAnkara Keçiören. Fiyat 480 bin TL. Bakımları yapıldı.');
  assert.equal(f.year, 2012);
  assert.equal(f.km, 185000);
  assert.equal(f.price, 480000);
  assert.equal(f.fuel, 'dizel');
  assert.equal(f.gear, 'manuel');
  assert.ok(f.city);
  assert.ok(f.district);
});

test('"185 bin km üstü" gibi aralık ifadeleri kesin kilometre sayılmaz', () => {
  const f = parseFacts('Fiat Linea, 185 bin km üstü, Ankara');
  assert.equal(f.km, undefined);
});

test('yılsız metinde yıl uydurulmaz', () => {
  const f = parseFacts('Fiat Linea dizel manuel, Ankara, 400 bin TL');
  assert.equal(f.year, undefined);
  assert.equal(f.brand, 'fiat');
});

test('marka ve seri adları katalog kayıtlarıyla eşleşir', () => {
  const m = matchCatalog('Fiat', 'Egea', 'otomobil');
  assert.ok(m);
  assert.equal(m!.brandName, 'Fiat');
  assert.ok(m!.seriesName && m!.seriesName.includes('Egea'));
});

test('yaygın marka kısaltmaları eşleşir ve bilinmeyen marka null döner', () => {
  assert.ok(matchCatalog('vw', 'passat'));
  assert.ok(matchCatalog('mercedes'));
  assert.equal(matchCatalog('Xqz Garanti Motors'), null);
});

test('fotoğraf ile metin farklı marka gösteriyorsa kısa çelişki sorusu üretilir', () => {
  const t = parseFacts('Fiat Linea 2012 dizel');
  const q = factConflict(t, { brandName: 'Fiat', seriesName: 'Egea' });
  assert.ok(q && q.includes('Hangisi doğru?'));
});

test('marka aynıysa seri çelişkisi yoksa soru üretilmez', () => {
  const t = parseFacts('Fiat Egea 2017');
  assert.equal(factConflict(t, { brandName: 'Fiat', seriesName: 'Egea' }), null);
});

test('metinde veya fotoğrafta marka yoksa çelişki sorulmaz', () => {
  assert.equal(factConflict(parseFacts('Ankara, 400 bin TL'), { brandName: 'Fiat' }), null);
  assert.equal(factConflict(parseFacts('Fiat Linea'), {}), null);
});

test('başlık önerisi yılı bilmiyorsa yıl uydurmaz', () => {
  assert.equal(suggestTitle({ brandName: 'Fiat', seriesName: 'Egea Sedan', year: 2017 }), '2017 Fiat Egea Sedan satılık');
  assert.equal(suggestTitle({ brandName: 'Fiat', seriesName: 'Egea' }), 'Fiat Egea satılık');
  assert.equal(suggestTitle({}), '');
});

test('başlık ve açıklama birlikte yapısal alanlara ayrılır', () => {
  const r = parseListingFacts('2012 Fiat Linea', 'Dizel, manuel, 185 bin km. Ankara Keçiören. Fiyat 480 bin TL. Bakımları yapıldı.');
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.facts.year, 2012);
  assert.equal(r.facts.brand, 'fiat');
  assert.equal(r.facts.series, 'linea');
  assert.equal(r.facts.km, 185000);
  assert.equal(r.facts.price, 480000);
  assert.equal(r.facts.fuel, 'dizel');
  assert.equal(r.facts.gear, 'manuel');
  assert.ok(r.facts.city);
  assert.equal(r.facts.district, 'Keçiören');
});

test('başlık ve açıklama farklı kesin yıl veriyorsa değer seçilmez', () => {
  const r = parseListingFacts('2012 Fiat Linea', '2013 Fiat Linea, dizel');
  assert.equal(r.facts.year, undefined);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0]!.field, 'year');
  assert.match(r.conflicts[0]!.message, /2012.*2013.*Hangisi doğru/);
});

test('yazılmayan yıl fiyat kilometre ve hasar bilgisi uydurulmaz', () => {
  const r = parseListingFacts('Fiat Linea', 'Dizel ve manuel. Ankara.');
  assert.equal(r.facts.year, undefined);
  assert.equal(r.facts.price, undefined);
  assert.equal(r.facts.km, undefined);
  assert.equal('hasar_kaydi' in r.facts, false);
  assert.deepEqual(r.conflicts, []);
});
