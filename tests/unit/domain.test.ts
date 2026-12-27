import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attrsFor, cleanAttrs, cleanPanels, panelSummary } from '../../src/domain/attributes';
import { CATEGORIES } from '../../src/domain/categories';
import { catalogFor, findNode } from '../../src/domain/catalog/index';
import { PROVINCES } from '../../src/domain/geo';
import { LEGAL } from '../../src/domain/legal';
import { understand } from '../../src/domain/nl';
import { ratePrice, valuate } from '../../src/domain/price';
import { categoryBase, emptyQuery, parseQuery, queryHref, searchMemory, searchText } from '../../src/domain/query';
import { hrefToParams } from '../../src/client/api';
import { checkDraft, clarity, messageWarning } from '../../src/domain/rules';
import { buildSamples } from '../helpers/samples';
import { normalizePhone, normalizePlate, slugify } from '../../src/domain/text';
import { advise } from '../../src/domain/advise';
import { effectiveListingStatus } from '../../src/domain/types';

const samples = buildSamples(); const parse = (h: string) => { const u = new URL(h, 'http://x'); return parseQuery(u.searchParams, u.pathname.split('/').filter(Boolean).slice(1)); };

test('81 il ve ilçeler', () => { assert.equal(PROVINCES.length, 81); assert.ok(PROVINCES.reduce((a, p) => a + p.districts.length, 0) >= 970); });
test('her kategoride katalog ve zorunlu alan var', () => { for (const c of CATEGORIES) { assert.ok(catalogFor(c.slug).length >= 8, c.slug); assert.ok(attrsFor(c.slug).some((a) => a.required), c.slug); } assert.equal(findNode('otomobil', 'fiat', 'egea')?.name, 'Egea'); });
test('katalogda aynı düzeyde yinelenen kayıt yok', () => { for (const c of CATEGORIES) { const b = catalogFor(c.slug); assert.equal(new Set(b.map((x) => x.slug)).size, b.length, c.slug); for (const x of b) assert.equal(new Set(x.children.map((s) => s.slug)).size, x.children.length, `${c.slug}/${x.slug}`); } });
test('metin yardımcıları', () => { assert.equal(slugify('Şişli Işık ÇĞÜÖ'), 'sisli-isik-cguo'); assert.equal(normalizePhone('0532 123 45 67'), '+905321234567'); assert.equal(normalizePhone('123'), null); assert.equal(normalizePlate('34 abc 123'), '34ABC123'); assert.equal(normalizePlate('99 ABC 123'), null); });
test('arama adresi gidiş dönüşte aynı kalır', () => { for (const h of ['/ilanlar', '/ilanlar/otomobil/fiat/egea?fiyat_max=900000&yil_min=2018', '/ilanlar/deniz?sirala=fiyat-artan', '/ilanlar/motosiklet?moto_tip=scooter%2Cnaked&il=34%2C35&foto=1&sayfa=2', '/ilanlar?q=dizel+egea']) { const q = parse(h); assert.deepEqual(parse(queryHref(q)), q, h); } });
test('cümleyle arama', () => {
  const a = understand('İzmir’de 2018 üstü otomatik Egea').query; assert.deepEqual([a.brands, a.series, a.cities, a.enums.vites, a.ranges.yil], [['fiat'], ['egea'], [35], ['otomatik'], [2018, null]]);
  const b = understand('1 milyona kadar dizel Duster').query; assert.equal(b.ranges.fiyat?.[1], 1_000_000); assert.deepEqual(b.enums.yakit, ['dizel']); assert.deepEqual(b.series, ['duster']);
  const c = understand('12 metre yelkenli Muğla').query; assert.equal(c.category, 'yelkenli'); assert.deepEqual(c.cities, [48]); assert.ok(c.ranges.boy);
  const d = understand('damperli kamyon').query; assert.equal(d.category, 'kamyon-kamyonet'); assert.deepEqual(d.enums.kamyon_tip, ['damperli']);
});
test('örnek ilanlar kurala uygun ve kategorilerin hepsinde var', () => {
  assert.equal(new Set(samples.map((l) => l.category)).size, CATEGORIES.length); assert.equal(new Set(samples.map((l) => l.id)).size, samples.length);
  for (const l of samples) { assert.ok(l.isSample && l.photos.length && l.price > 0, String(l.id)); const { errors } = cleanAttrs(l.category, l.attrs); assert.deepEqual(errors, {}, `${l.id} ${l.title}`); assert.equal(messageWarning(l.description), null); assert.ok(findNode(l.category, l.brand, l.series), `${l.category} ${l.brand} ${l.series}`); assert.ok(PROVINCES.find((p) => p.code === l.city)?.districts.includes(l.district), `${l.city} ${l.district}`); }
});
test('ana sayfadaki örnek aramaların hepsi sonuç verir', async () => { const src = (await import('node:fs')).readFileSync('src/views/home.tsx', 'utf8'); const tries = [.../const TRIES = \[([^\]]+)\]/.exec(src)![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!); assert.ok(tries.length >= 5); for (const t of tries) assert.ok(searchMemory(samples, understand(t).query).total > 0, t); });
test('süzgeçler birbirini daraltır', () => { const all = searchMemory(samples, emptyQuery()).total; assert.equal(all, samples.length); const cheap = searchMemory(samples, parse('/ilanlar?fiyat_max=500000')); assert.ok(cheap.total > 0 && cheap.total < all && cheap.items.every((l) => l.price <= 500000)); });
test('fiyat değerlendirmesi', () => {
  const row = (id: number, price: number, year = 2020, usage = 60000) => ({ id, title: 'x', price, year, usage, city: 34, attrs: {} }); const s = { category: 'otomobil', brand: 'a', series: 'b', year: 2020, usage: 60000, id: 99 };
  assert.equal(valuate(s, [row(1, 100), row(2, 100)]), null); const v = valuate(s, [row(1, 900000), row(2, 1000000), row(3, 1010000), row(4, 1100000), row(5, 50)])!; assert.ok(v.mid > 950000 && v.mid < 1050000); assert.equal(v.count, 4);
  assert.ok(valuate({ ...s, usage: 160000 }, [1, 2, 3, 4].map((i) => row(i, 1000000)))!.mid < 1000000); const base = { ...samples[0]!, ...s, price: 700000, attrs: {} }; const r = ratePrice(base, [1, 2, 3, 4].map((i) => row(i, 1000000))); assert.equal(r.level, 1);
  assert.equal(ratePrice({ ...base, attrs: { hasar_kaydi: 'agir' } }, [1, 2, 3, 4].map((i) => row(i, 1000000))).level, 0);
});
test('ilan kuralları', () => {
  const c = { commercial: false, soldThisYear: 0, now: new Date('2026-12-23'), newVehicleRuleUntil: '2027-01-01' }; const d = { category: 'otomobil', title: '2019 Fiat Egea servis bakımlı', description: 'Tek elden, düzenli bakımlı, masrafsız aile arabası. Ekspertize açığım.', price: 750000, year: 2019, usage: 90000, attrs: {}, panels: { kaput: 'orijinal' }, photoCount: 6 };
  const stop = (x: object, y: object = {}) => checkDraft({ ...d, ...x }, { ...c, ...y }).filter((i) => i.level === 'engel').map((i) => i.field); assert.deepEqual(stop({}), []);
  assert.ok(stop({ description: `${d.description} 0532 123 45 67` }).includes('description')); assert.ok(stop({ description: `${d.description} www.baskasite.com` }).includes('description')); assert.ok(stop({ photoCount: 0 }).includes('photos')); assert.ok(stop({ price: 111111 }).includes('price')); assert.ok(stop({}, { soldThisYear: 3 }).includes('category'));
  const dealer = { commercial: true }; assert.ok(stop({}, dealer).includes('sasi_son6')); assert.ok(stop({ year: 2026, attrs: { sasi_son6: 'A12345', ilk_tescil: '2026-10-01' } }, dealer).includes('ilk_tescil')); assert.deepEqual(stop({ year: 2026, attrs: { sasi_son6: 'A12345', ilk_tescil: '2026-10-01' } }, { ...dealer, now: new Date('2027-02-01') }), []);
});
test('dolandırıcılık uyarısı', () => { for (const m of ['Kapora gönderirsen ayırırım', 'IBAN atayım', 'sana gelen onay kodunu yazar mısın', 'https://odeme-guvenli.xyz']) assert.ok(messageWarning(m), m); for (const m of ['Merhaba, cumartesi görebilir miyim?', 'Takas olur mu?']) assert.equal(messageWarning(m), null, m); });
test('boya şeması ve şeffaflık karnesi', () => { assert.deepEqual(cleanPanels({ kaput: 'boyali', uydurma: 'x', tavan: 'yanlis' }), { kaput: 'boyali' }); assert.equal(panelSummary({ kaput: 'boyali', tavan: 'orijinal' }), '1 boyalı'); for (const l of samples) { const s = clarity(l).score; assert.ok(s >= 0 && s <= 100); } });
test('öneri aracı her yanıt için en az bir seçenek verir', () => { for (const yer of ['sehir', 'yol', 'arazi', 'deniz', 'is']) for (const kisi of ['1', '2', '4', '7']) for (const onem of ['yakit', 'kolay', 'yeni', 'temiz']) { const r = advise({ yer, kisi, butce: '2000000', onem }); assert.ok(r.length >= 1, `${yer} ${kisi} ${onem}`); for (const x of r) assert.deepEqual(parse(queryHref(x.query)), x.query); } });
test('yasal metinlerin hepsi taslak olarak işaretli', () => { assert.ok(LEGAL.length === 6 && LEGAL.every((d) => d.draft && d.body.length > 200)); });

test('hızlı ilan metni başlık ve açıklama kelimeleriyle aranır', () => {
  const base = samples[0]!;
  const l = { ...base, title: '2012 Fiat Linea dizel', description: 'Ankara Keçiören, bakımlı ve manuel vites.', brandName: '', seriesName: '', modelName: null };
  const text = searchText(l);
  assert.ok(text.includes('2012 fiat linea'));
  assert.ok(text.includes('kecioren'));
  assert.equal(searchMemory([l], parseQuery(new URLSearchParams('q=keçiören'))).total, 1);
});

test('bilinmeyen hızlı taslak değerleri kesin fiyat yıl ve km filtresiyle eşleşmez', () => {
  const base = samples[0]!;
  const unknown = { ...base, price: 0, year: 0, usage: null, status: 'yayinda' as const };
  assert.equal(searchMemory([unknown], emptyQuery()).total, 1);
  for (const h of ['fiyat_min=1', 'fiyat_max=1000000', 'yil_min=2000', 'yil_max=2030', 'km_max=100000']) {
    assert.equal(searchMemory([unknown], parseQuery(new URLSearchParams(h))).total, 0, h);
  }
  const known = searchMemory([base], parseQuery(new URLSearchParams(`fiyat_min=${base.price}&yil_min=${base.year}&km_min=${base.usage}`)));
  assert.equal(known.total, 1);
});

test('client arama adresi model ve realm bilgisini korur', () => {
  const car = new URLSearchParams(hrefToParams('/ilanlar/otomobil/fiat/egea/c180?fiyat_max=900000'));
  assert.equal(car.get('kategori'), 'otomobil');
  assert.equal(car.get('marka'), 'fiat');
  assert.equal(car.get('seri'), 'egea');
  assert.equal(car.get('model'), 'c180');
  assert.equal(car.get('fiyat_max'), '900000');
  const sea = new URLSearchParams(hrefToParams('/ilanlar/deniz'));
  assert.equal(sea.get('alan'), 'deniz');
});

test('realm canonical adresi sitemap yoluyla aynıdır', () => {
  const q = { ...emptyQuery(), realm: 'deniz' as const };
  assert.equal(queryHref(q), '/ilanlar/deniz');
  assert.deepEqual(parse(queryHref(q)), q);
});

test('süresi dolmuş canlı ilan etkin durumu suresi-doldu olur', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(effectiveListingStatus('yayinda', '2026-12-26T11:59:59Z', now), 'suresi-doldu');
  assert.equal(effectiveListingStatus('yayinda', '2026-12-26T12:00:01Z', now), 'yayinda');
  assert.equal(effectiveListingStatus('durduruldu', '2026-12-26T11:59:59Z', now), 'durduruldu');
  assert.equal(effectiveListingStatus('suresi-doldu', null, now), 'suresi-doldu');
  assert.equal(effectiveListingStatus('yayinda', 'gecersiz', now), 'yayinda');
});

test('deniz sayfasının kategori sayaçları kara kategorilerine taşmaz', () => {
  const q = parseQuery(new URLSearchParams(), ['deniz']);
  assert.equal(categoryBase(q).realm, 'deniz');
  const result = searchMemory(samples, q);
  assert.ok(Object.keys(result.facets.kategori ?? {}).length > 0);
  assert.ok(Object.keys(result.facets.kategori ?? {}).every((slug) => CATEGORIES.find((c) => c.slug === slug)?.realm === 'deniz'));
});

test('şeffaflık karnesi yalnızca kategoride tanımlı rehin alanını bekler', () => {
  const atv = samples.find((l) => l.category === 'atv-utv')!;
  assert.ok(!clarity(atv).items.some((x) => x.text.includes('Rehin')));
});
