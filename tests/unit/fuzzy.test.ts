import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fuzzyWordEqual, textHasWord } from '../../src/domain/fuzzy';
import { parseFacts } from '../../src/domain/quick';
import { parseQuery, searchMemory } from '../../src/domain/query';
import { buildSamples } from '../helpers/samples';

test('Türkçe karakter ve sınırlı yazım toleransı metin aramasında çalışır', () => {
  assert.ok(textHasWord('2012 Fiat Linea, Ankara Keçiören', 'keçiören'));
  assert.ok(textHasWord('2012 Fiat Linea', 'lineo'));
  assert.equal(textHasWord('2012 Fiat Linea', 'arac'), false);
  assert.equal(fuzzyWordEqual('arac', 'araba'), false);
});

test('yaygın marka ve seri yazım farklılıkları katalogla eşleşir', () => {
  const brand = parseFacts('volksvagen 2018 dizel Ankara');
  assert.equal(brand.brand, 'volkswagen');
  assert.equal(brand.category, undefined);
  const series = parseFacts('fiat lineo 2012 dizel Ankara');
  assert.equal(series.brand, 'fiat');
  assert.equal(series.series, 'linea');
});

test('yazım toleransı bilinmeyen kısa sözcüğü marka yapmaz', () => {
  const f = parseFacts('arac 2012 dizel Ankara');
  assert.equal(f.brand, undefined);
});

test('hızlı ilan metninde yazım farklılığıyla arama bulunur', () => {
  const base = buildSamples()[0]!;
  const listing = { ...base, title: '2012 Fiat Linea dizel', description: 'Ankara Keçiören, bakımlı ve manuel vites.', brandName: 'Fiat', seriesName: 'Linea', modelName: null, status: 'yayinda' as const };
  assert.equal(searchMemory([listing], parseQuery(new URLSearchParams('q=lineo'))).total, 1);
  assert.equal(searchMemory([listing], parseQuery(new URLSearchParams('q=keçiören'))).total, 1);
});
