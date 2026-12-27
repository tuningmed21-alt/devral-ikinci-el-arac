import test from 'node:test';
import assert from 'node:assert/strict';
import { generateQrMatrix } from '../../src/domain/qr';
import {
  parseIceServers,
  sanitizePassportTitle,
  videoVersionFingerprint,
} from '../../src/domain/passport';

test('12: saf QR üretici gerçek ilan URL si için tutarlı, geçerli boyutlu ve bulucu desenli matris üretir', () => {
  const url = 'https://neyebinsem.com/ilan/100300001';
  const qr = generateQrMatrix(url);
  assert.ok(qr.size >= 25 && qr.size <= 41);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0]!.length, qr.size);
  // Sol üst 7x7 bulucu deseni köşesi siyah, içi desenli olmalı
  assert.equal(qr.modules[0]![0], true);
  assert.equal(qr.modules[0]![6], true);
  assert.equal(qr.modules[6]![0], true);
  assert.equal(qr.modules[3]![3], true);
  // Sağ üst ve sol alt bulucu köşeleri
  assert.equal(qr.modules[0]![qr.size - 1], true);
  assert.equal(qr.modules[qr.size - 1]![0], true);
  // Aynı girdi deterministik aynı çıktıyı verir
  assert.deepEqual(generateQrMatrix(url), qr);
});

test('12: fiyat veya fotoğraf listesi değiştiğinde tanıtım videosu sürüm parmak izi güncellenir', () => {
  const v1 = videoVersionFingerprint({ listingId: 100300001, price: 850_000, photoIds: ['a', 'b'] });
  const v2 = videoVersionFingerprint({ listingId: 100300001, price: 820_000, photoIds: ['a', 'b'] });
  const v3 = videoVersionFingerprint({ listingId: 100300001, price: 850_000, photoIds: ['b', 'a'] });
  assert.notEqual(v1, v2);
  assert.notEqual(v1, v3);
});

test('18: pasaport özeti plaka, şasi (VIN), telefon, e-posta, IBAN ve kimlik/vergi numarasını temizler', () => {
  const dirty = '34 ABC 123 bakım WVWZZZ1KZBW123456 tel 0532 111 22 33 fatura@servis.com TCKN 12345678901';
  const clean = sanitizePassportTitle(dirty);
  assert.ok(!clean.includes('34 ABC 123'));
  assert.ok(!clean.includes('WVWZZZ1KZBW123456'));
  assert.ok(!clean.includes('0532'));
  assert.ok(!clean.includes('fatura@servis.com'));
  assert.ok(!clean.includes('12345678901'));
});

test('07: ICE/STUN/TURN ortam ayrıştırıcı yapılandırma durumunu dürüstçe raporlar', () => {
  const empty = parseIceServers('');
  assert.equal(empty.stunConfigured, false);
  assert.equal(empty.turnConfigured, false);

  const stunOnly = parseIceServers('[{"urls":"stun:stun.l.google.com:19302"}]');
  assert.equal(stunOnly.stunConfigured, true);
  assert.equal(stunOnly.turnConfigured, false);

  const withTurn = parseIceServers('[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turns:turn.example.com:5349","username":"u","credential":"p"}]');
  assert.equal(withTurn.stunConfigured, true);
  assert.equal(withTurn.turnConfigured, true);
  assert.equal(withTurn.iceServers.length, 2);

  // Geçersiz/tehlikeli URL şemaları reddedilir
  const bad = parseIceServers('[{"urls":"http://evil.invalid"}]');
  assert.equal(bad.iceServers.length, 0);
});
