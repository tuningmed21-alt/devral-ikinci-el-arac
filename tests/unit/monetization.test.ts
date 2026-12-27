import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_MONETIZATION, validateMonetizationReady } from '../../src/domain/monetization';
import { LEGAL } from '../../src/domain/legal';

test('varsayılan gelir modu kapalıdır (%100 ücretsiz lansman modu)', () => {
  assert.equal(DEFAULT_MONETIZATION.monetizationEnabled, false);
  assert.equal(DEFAULT_MONETIZATION.partnerLeadsEnabled, false);
  assert.equal(validateMonetizationReady(DEFAULT_MONETIZATION), null);
});

test('ileride gelir modu açıldığında sıfır veya tutarsız paket fiyatlarına izin verilmez', () => {
  assert.equal(
    validateMonetizationReady({ ...DEFAULT_MONETIZATION, monetizationEnabled: true }),
    null,
  );
  assert.ok(
    validateMonetizationReady({
      ...DEFAULT_MONETIZATION,
      monetizationEnabled: true,
      featuredListingTry: 0,
    }),
  );
  assert.ok(
    validateMonetizationReady({
      ...DEFAULT_MONETIZATION,
      monetizationEnabled: true,
      dealerProMonthlyTry: 2000,
      dealerEnterpriseMonthlyTry: 1500,
    }),
  );
});

test('üyelik sözleşmesi mevcut ücretsiz kullanımı ve gelecekteki isteğe bağlı paketleri çelişkisiz açıklar', () => {
  const terms = LEGAL.find((d) => d.slug === 'uyelik-sozlesmesi')!;
  assert.ok(terms.body.includes('şu anda ücretsiz'));
  assert.ok(terms.body.includes('ileride isteğe bağlı ücretli'));
});
