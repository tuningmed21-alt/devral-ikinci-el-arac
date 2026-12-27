import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eidsPublicationError } from '../../src/domain/rules';

const now = Date.UTC(2026, 11, 26);
const verified = { required: true, production: true, mode: 'canli' as const, verification: 'dogrulandi', authorityUntil: new Date(now + 86400000) };

test('üretimde kapalı veya deneme EİDS ile taşıt ilanı yayımlanamaz', () => {
  for (const mode of ['kapali', 'deneme'] as const) assert.ok(eidsPublicationError({ ...verified, mode }, now));
});
test('canlı EİDS doğrulanmış ve süresi geçmemiş yetki ister', () => {
  assert.equal(eidsPublicationError(verified, now), null);
  assert.ok(eidsPublicationError({ ...verified, verification: 'bekliyor' }, now));
  assert.ok(eidsPublicationError({ ...verified, authorityUntil: new Date(now) }, now));
  assert.ok(eidsPublicationError({ ...verified, authorityUntil: 'gecersiz' }, now));
});
test('kapsam dışı ilanlar ve yerel denemeler korunur', () => {
  assert.equal(eidsPublicationError({ ...verified, required: false, mode: 'kapali' }, now), null);
  assert.equal(eidsPublicationError({ ...verified, production: false, mode: 'deneme', verification: 'bekliyor' }, now), null);
});
