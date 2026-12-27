import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCESS_SEAL_FORMAT, accessSealHash, accessSealPayload } from '../../src/domain/access-log';
import { isInvitePreviewBot } from '../../src/domain/invites';
import { LEGAL } from '../../src/domain/legal';
import { photoAccessDecision } from '../../src/domain/photo-access';
import { fillSmsTemplate } from '../../src/domain/sms';
import { DOC_VERSIONS } from '../../src/domain/site';
import { effectiveListingStatus } from '../../src/domain/types';

test('SMS şablonu bütün yer tutucuları JSON-güvenli doldurur', () => {
  const message = 'Kod "A"\nC:\\tmp\\yeni';
  for (const template of [
    '{"to":"{to}","message":"{text}"}',
    '{"to":"{phone}","message":"{message}"}',
    '{"to":"{{phone}}","message":"{{message}}"}',
    '{"to":"{{to}}","message":"{{text}}"}',
  ]) {
    const filled = fillSmsTemplate(template, '+905321234567', message);
    assert.deepEqual(JSON.parse(filled), { to: '5321234567', message });
    assert.ok(!/\{(?:phone|to|message|text)\}|\{\{(?:phone|to|message|text)\}\}/.test(filled));
  }
});

test('süresi dolmuş ilan fotoğrafı genel erişime kapanır; sahibi ve personel görür', () => {
  const expiredAt = '2026-12-26T11:59:59Z';
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(effectiveListingStatus('yayinda', expiredAt, now), 'suresi-doldu');
  const guest = photoAccessDecision('yayinda', expiredAt, true, 'owner', null, now);
  assert.equal(guest.isPublic, false); assert.equal(guest.allowed, false);
  const owner = photoAccessDecision('yayinda', expiredAt, true, 'owner', { id: 'owner', role: 'user' }, now);
  assert.equal(owner.isPublic, false); assert.equal(owner.allowed, true);
  const staff = photoAccessDecision('yayinda', expiredAt, true, 'owner', { id: 'staff', role: 'admin' }, now);
  assert.equal(staff.allowed, true);
  const live = photoAccessDecision('yayinda', '2026-12-26T12:00:01Z', true, 'owner', null, now);
  assert.equal(live.isPublic, true); assert.equal(live.allowed, true);
});

test('5651 hash zinciri port alanını bütünlük girdisi yapar', () => {
  const row = { id: 1, at: '2026-12-26T10:00:00Z', ip: '192.0.2.1', port: '443', method: 'GET', path: '/api/me/export', status: 200, user_id: null };
  const withPort = accessSealHash([row]);
  const withoutPort = accessSealHash([{ ...row, port: null }]);
  assert.notEqual(withPort, withoutPort);
  assert.equal(accessSealHash([{ ...row, port: undefined }]), withoutPort);
  assert.ok(accessSealPayload([row]).includes(';443;'));
  assert.equal(ACCESS_SEAL_FORMAT, 'sha256:port:v1');
});

test('altı hukuki belge taslak, sürüm ve ticari ileti kapsamıyla uyumludur', () => {
  const version = '2026-12-taslak-5';
  const keys = { 'uyelik-sozlesmesi': 'sozlesme', 'aydinlatma-metni': 'aydinlatma', 'ticari-ileti-metni': 'ticari', 'ilan-kurallari': 'ilanKurallari', 'cerez-politikasi': 'cerez' } as const;
  assert.equal(LEGAL.length, 6);
  for (const doc of LEGAL) { assert.equal(doc.draft, true, doc.slug); assert.ok(doc.body.includes(`Sürüm: ${version}`), doc.slug); }
  for (const [slug, key] of Object.entries(keys)) {
    assert.ok(LEGAL.some((d) => d.slug === slug), slug);
    assert.equal(DOC_VERSIONS[key], version, key);
  }
  const commercial = LEGAL.find((d) => d.slug === 'ticari-ileti-metni')!;
  assert.ok(commercial.body.includes('6563')); assert.ok(commercial.body.includes('İYS')); assert.ok(commercial.body.includes('hizmet bildirimleri'));
});

test('link önizleme botları daveti açıkladı yapamaz', () => {
  for (const agent of ['facebookexternalhit/1.1', 'Facebot', 'WhatsApp/2.0', 'Twitterbot/1.0', 'TelegramBot', 'Slackbot-LinkExpanding', 'Discordbot/2.0']) assert.equal(isInvitePreviewBot(agent), true, agent);
  assert.equal(isInvitePreviewBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
});
