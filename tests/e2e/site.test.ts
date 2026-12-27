/** Çalışan bir kuruluma karşı uçtan uca deneme. Yalnız deneme veritabanında çalıştır: üye ve ilan oluşturur.
 *  BASE_URL=http://localhost:3200 DATABASE_URL=... CRON_SECRET=... npm run test:e2e   (SHOW_CODES=1, ALLOW_TEST_MODE=1, EIDS_MODE=deneme gerekir) */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import postgres from 'postgres';
import sharp from 'sharp';
import { parseQuery, searchMemory } from '../../src/domain/query';
import { buildSamples } from '../helpers/samples';
import type { Listing } from '../../src/domain/types';

const B = process.env.BASE_URL ?? 'http://localhost:3200'; const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false }); after(() => sql.end());
class Client {
  jar = new Map<string, string>();
  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const bin = body instanceof Uint8Array; const r = await fetch(B + path, { method, redirect: 'manual', headers: { origin: B, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body !== undefined ? { 'content-type': bin ? 'image/jpeg' : 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: bin ? Buffer.from(body as Uint8Array) : JSON.stringify(body) } : {}) });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0]!.split('=') as [string, string]; if (v) this.jar.set(k, v); else this.jar.delete(k); } return r;
  }
  async call(method: string, path: string, body?: unknown, expect = 200) { const r = await this.raw(method, `/api${path}`, body); const d = await r.json().catch(() => null) as any; assert.equal(r.status, expect, `${method} ${path}: ${JSON.stringify(d)}`); return d; }
}
const run = Date.now().toString(36); const password = 'cok-gizli-bir-sifre'; const phoneOf = () => `05${30 + Math.floor(Math.random() * 25)}${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
async function member(name: string) { const c = new Client(); const email = `${name.toLowerCase()}-${run}@ornek.test`; const r = await c.call('POST', '/auth/register', { firstName: name, lastName: 'Deneme', email, password, terms: true, marketing: false }); assert.match(r.testCode, /^\d{6}$/); await c.call('POST', '/auth/email/verify', { code: r.testCode }); return Object.assign(c, { email }); }
async function withPhone(c: Client) { const r = await c.call('POST', '/auth/phone/send', { phone: phoneOf() }); await c.call('POST', '/auth/phone/verify', { code: r.testCode }); }
const photo = async (n: number) => sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: (n * 47) % 255, g: 120, b: 90 } } }).composite([{ input: Buffer.from(`<svg width="1200" height="900"><rect x="${n * 90}" y="${n * 60}" width="400" height="${200 + n * 40}" fill="#${(n * 1234567 % 0xffffff).toString(16).padStart(6, '0')}"/></svg>`) }]).jpeg().withExif({ IFD0: { Copyright: 'gizli-konum' } }).toBuffer();
const car = { category: 'otomobil', brand: 'fiat', series: 'egea', model: null, title: '2020 Fiat Egea servis bakımlı, tek elden', description: 'Bütün bakımları yetkili serviste yapıldı. Lastikler geçen yıl değişti, ekspertize açığım, pazarlık taşıt başında.', price: 940000, year: 2020, usage: 82000, city: 34, district: 'Kadıköy', attrs: { yakit: 'benzin', vites: 'manuel', kasa: 'sedan', renk: 'beyaz', hasar_kaydi: 'yok', serh: 'yok' }, panels: { kaput: 'orijinal', tavan: 'boyali' }, plate: '34 ABC 123' };
const guest = new Client();

test('girişsiz ziyaretçi listeyi ve yayındaki bütün ilanları açar', async () => {
  const list: Listing[] = []; for (let p = 1; ; p++) { const r = await guest.call('GET', `/listings?sayfa=${p}`); list.push(...r.items); if (p >= r.pages) break; }
  const [n] = await sql`SELECT count(*)::int AS n FROM listings WHERE status = 'yayinda'`; assert.equal(list.length, n!.n); assert.ok(list.length >= 140);
  const html = await (await guest.raw('GET', '/ilanlar')).text(); assert.ok(html.includes(`/ilan/${list[0]!.id}`));
  for (let i = 0; i < list.length; i += 12) await Promise.all(list.slice(i, i + 12).map(async (l) => { const r = await guest.raw('GET', `/ilan/${l.id}`); const t = await r.text(); assert.equal(r.status, 200, String(l.id)); assert.ok(t.includes('Fiyat değerlendirmesi') && t.includes(l.district), String(l.id)); assert.ok(!t.includes('Önce giriş yap')); }));
  const img = await guest.raw('GET', list[0]!.photos[0]!.url); assert.equal(img.status, 200); assert.match(img.headers.get('content-type')!, /svg|webp/); console.log(`# girişsiz açılan ilan: ${list.length}`);
});
test('veritabanı araması ile bellek içi arama aynı sonucu verir', async () => {
  const samples = buildSamples(); const [own] = await sql`SELECT count(*)::int AS n FROM listings WHERE status = 'yayinda' AND NOT is_sample`; if (own!.n) return;
  for (const h of ['', 'kategori=otomobil', 'kategori=deniz', 'kategori=otomobil&marka=fiat', 'fiyat_max=800000', 'yil_min=2018&yil_max=2021', 'kategori=otomobil&yakit=dizel,hibrit', 'kategori=motosiklet&moto_tip=scooter', 'il=34,35', 'il=6&fiyat_min=300000', 'kategori=yelkenli&boy_min=12', 'boyasiz=1', 'fiyat-dusen=1', 'kategori=otomobil&donanim=klima,abs', 'q=egea', 'q=dizel%20duster', 'kimden=galeri', 'takas=1&kategori=otomobil', 'km_max=50000', 'q=istanbul']) {
    const sp = new URLSearchParams(h); const m = searchMemory(samples, parseQuery(sp, sp.get('kategori') ? [sp.get('kategori')!] : [])); const r = await guest.call('GET', `/listings?${h}`);
    assert.equal(r.total, m.total, h); for (const k of Object.keys(m.facets)) for (const [v, n] of Object.entries(m.facets[k]!)) assert.equal(r.facets[k]?.[v] ?? 0, n, `${h} ${k}=${v}`);
  }
});
test('girişsiz yazma, başka siteden istek ve yönetim kapalı', async () => {
  await guest.call('GET', '/me/listings', undefined, 401); await guest.call('POST', '/me/listings', car, 401); await guest.call('GET', '/admin/summary', undefined, 401);
  assert.equal((await fetch(`${B}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://baskasite.example' } })).status, 403); assert.equal((await guest.raw('GET', '/api/cron')).status, 401); assert.equal((await guest.raw('GET', '/api/cron', undefined, { authorization: 'Bearer yanlis' })).status, 401);
});

let id = 0; let seller: Awaited<ReturnType<typeof member>>, buyer: typeof seller, admin: typeof seller;
test('üyelik, doğrulama ve giriş', async () => {
  seller = await member('Satan'); buyer = await member('Alan'); admin = await member('Yonetici'); await sql`UPDATE users SET role = 'admin' WHERE email = ${admin.email}`;
  const c = new Client(); await c.call('POST', '/auth/login', { email: seller.email, password: 'yanlis-sifre' }, 401); await c.call('POST', '/auth/login', { email: seller.email, password }); assert.equal((await c.call('GET', '/session')).user.email, seller.email);
  await new Client().call('POST', '/auth/register', { firstName: 'Bir', lastName: 'Kişi', email: seller.email, password, terms: true, marketing: false }, 422); await new Client().call('POST', '/auth/register', { firstName: 'Bir', lastName: 'Kişi', email: `x-${run}@ornek.test`, password, terms: false, marketing: false }, 422);
  const [s] = await sql`SELECT password_hash FROM users WHERE email = ${seller.email}`; assert.ok(s!.password_hash.startsWith('scrypt') && !s!.password_hash.includes(password));
});
test('ilan verme: eksikler, fotoğraf, EİDS, inceleme, yayın', async () => {
  id = (await seller.call('POST', '/me/listings', car)).id; await guest.call('GET', `/listings/${id}`, undefined, 404); assert.equal((await guest.raw('GET', `/ilan/${id}`)).status, 404); await buyer.call('GET', `/me/listings/${id}`, undefined, 404);
  let f = (await seller.call('GET', `/me/listings/${id}`)).issues.filter((i: any) => i.level === 'engel').map((i: any) => i.field).sort(); assert.deepEqual(f, ['eids', 'phone', 'photos']); await seller.call('POST', `/me/listings/${id}/submit`, {}, 422);
  await withPhone(seller); for (let i = 1; i <= 5; i++) { const r = await seller.raw('POST', `/api/me/listings/${id}/photos`, await photo(i)); assert.equal(r.status, 200, await r.clone().text()); }
  const bad = await seller.raw('POST', `/api/me/listings/${id}/photos`, new TextEncoder().encode('<svg onload=alert(1)>')); assert.equal(bad.status, 422); await buyer.raw('POST', `/api/me/listings/${id}/photos`, await photo(9)).then((r) => assert.equal(r.status, 404));
  const l = (await seller.call('GET', `/me/listings/${id}`)).listing; const order = l.photos.map((p: any) => p.id).reverse(); await seller.call('PUT', `/me/listings/${id}/photos`, { order }); const draftPhoto = await seller.raw('GET', l.photos[0].url); assert.equal(draftPhoto.status, 200); const buf = Buffer.from(await draftPhoto.arrayBuffer()); const meta = await sharp(buf).metadata(); assert.equal(meta.format, 'webp'); assert.equal(meta.exif, undefined); assert.equal((await guest.raw('GET', l.photos[0].url)).status, 404);
  const [row] = await sql`SELECT plate_enc FROM listings WHERE id = ${id}`; assert.ok(!String(row!.plate_enc).includes('34ABC123'));
  const { url } = await seller.call('POST', `/me/listings/${id}/eids`); const back = await seller.raw('GET', url); assert.equal(back.status, 303); assert.match(back.headers.get('location')!, /eids=tamam/);
  f = (await seller.call('GET', `/me/listings/${id}`)).issues.filter((i: any) => i.level === 'engel'); assert.deepEqual(f, []); await seller.call('POST', `/me/listings/${id}/submit`); await guest.call('GET', `/listings/${id}`, undefined, 404);
  await seller.call('POST', `/admin/listings/${id}/approve`, {}, 403); const q = await admin.call('GET', '/admin/listings?durum=incelemede'); assert.ok(q.some((x: any) => x.listing.id === id)); await admin.call('POST', `/admin/listings/${id}/approve`);
  const pub = await guest.call('GET', `/listings/${id}`); assert.equal(pub.listing.status, 'yayinda'); assert.equal(pub.listing.plate ?? null, null); assert.ok(!JSON.stringify(pub).includes(seller.email)); assert.equal(pub.listing.photos.length, 5); assert.equal(pub.listing.photos[0].id, order[0]); assert.equal((await guest.raw('GET', `/ilan/${id}`)).status, 200); assert.equal((await guest.raw('GET', pub.listing.photos[0].url)).status, 200);
  await seller.call('PUT', `/me/listings/${id}`, { ...car, year: 2021 }, 422);
});
test('favori, fiyat düşüşü bildirimi ve değişiklik geçmişi', async () => {
  await buyer.call('PUT', `/me/favorites/${id}`, { note: 'İlk bakılacak' }); await buyer.call('POST', '/me/searches', { name: 'Egea', query: '/ilanlar/otomobil/fiat/egea', notify: true }); await seller.call('PUT', `/me/listings/${id}`, { ...car, price: 899000 });
  const l = (await guest.call('GET', `/listings/${id}`)).listing; assert.equal(l.price, 899000); assert.deepEqual(l.changes.map((c: any) => [c.field, c.from, c.to]), [['price', 940000, 899000]]); await new Promise((r) => setTimeout(r, 422));
  const n = await buyer.call('GET', '/me/notices'); assert.ok(n.some((x: any) => x.title.includes('fiyatı düştü'))); assert.equal((await buyer.call('GET', '/me/favorites')).notes[id], 'İlk bakılacak'); const dropped = await guest.call('GET', '/listings?fiyat-dusen=1'); assert.ok(dropped.total >= 1);
  await seller.call('PUT', `/me/listings/${id}`, { ...car, price: 899000, description: `${car.description} Ara beni: 0532 123 45 67` }); assert.equal((await seller.call('GET', `/me/listings/${id}`)).listing.status, 'reddedildi'); await seller.call('PUT', `/me/listings/${id}`, { ...car, price: 899000 }); await seller.call('POST', `/me/listings/${id}/submit`); await admin.call('POST', `/admin/listings/${id}/approve`);
});
test('telefon numarası yalnız istenince verilir', async () => { const h = await (await guest.raw('GET', `/ilan/${id}`)).text(); const p = await guest.call('POST', `/listings/${id}/phone`); assert.match(p.phone, /^05/); assert.ok(!h.includes(p.phone) && !h.includes(p.tel)); });
test('mesajlaşma, uyarı, görüşme önerisi ve engelleme', async () => {
  const other = await member('Meraklı'.replace('ı', 'i')); const { id: t } = await buyer.call('POST', '/threads', { listingId: id, body: 'Merhaba, satılık mı?' }); await buyer.call('POST', '/threads', { listingId: buildSamples()[0]!.id, body: 'Merhaba' }, 422); await other.call('GET', `/threads/${t}`, undefined, 404); await other.call('POST', `/threads/${t}`, { body: 'selam' }, 404);
  assert.equal((await seller.call('GET', '/session')).unread, 1); await seller.call('POST', `/threads/${t}`, { body: 'Kapora gönderirsen ayırırım, IBAN atayım' }); const m = await buyer.call('GET', `/threads/${t}`); assert.equal(m.length, 2); assert.ok(m[1].warn && !m[1].mine);
  await buyer.call('POST', `/threads/${t}`, { visit: { at: new Date(Date.now() + 86400_000).toISOString(), place: 'Ekspertiz merkezi' } }); const v = (await seller.call('GET', `/threads/${t}`)).find((x: any) => x.visit); await buyer.call('POST', `/threads/${t}/visit`, { message: v.id, status: 'kabul' }, 404); await seller.call('POST', `/threads/${t}/visit`, { message: v.id, status: 'kabul' }); assert.equal((await buyer.call('GET', `/threads/${t}`)).find((x: any) => x.visit).visit.status, 'kabul');
  await buyer.call('POST', `/threads/${t}/block`, { on: true }); await seller.call('POST', `/threads/${t}`, { body: 'Orada mısın?' }, 422); assert.equal((await buyer.call('GET', '/me/threads'))[0].blocked, true);
});
test('garaj, değer, katalog', async () => {
  await buyer.call('POST', '/me/garage', { category: 'otomobil', brand: 'fiat', series: 'egea', model: null, brandName: 'Fiat', seriesName: 'Egea', year: 2020, usage: 80000, attrs: {}, nickname: 'Beyaz', dates: { muayene: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10) } }); assert.equal((await buyer.call('GET', '/me/garage')).length, 1); assert.equal((await seller.call('GET', '/me/garage')).length, 0);
  const v = await guest.call('GET', '/valuation?kategori=otomobil&marka=fiat&seri=egea&yil=2020&kullanim=80000'); assert.ok(v.valuation.mid > 500000 && v.valuation.comparables.length); const c = await guest.call('GET', '/catalog?kategori=otomobil'); assert.ok(c.length > 60);
});
test('galeri başvurusu ve vitrin', async () => {
  const d = await member('Galerici'); await withPhone(d); const b = { tradeName: `Deneme Oto ${run}`, legalName: 'Deneme Otomotiv Ltd. Şti.', type: 'galeri', licenseNo: '3412345', taxNo: '1234567890', city: 34, district: 'Kadıköy', address: 'Örnek Mah. Deneme Cad. No 1', phone: '0216 555 00 00', about: '' }; await d.call('POST', '/me/dealer', { ...b, licenseNo: 'abc' }, 422); await d.call('POST', '/me/dealer', b);
  const s = (await d.call('GET', '/session')).user.dealer; assert.equal(s.status, 'beklemede'); assert.equal((await guest.raw('GET', `/galeri/${s.slug}`)).status, 404); await admin.call('POST', `/admin/dealers/${s.id}`, { action: 'onayla', note: '' }); assert.equal((await guest.raw('GET', `/galeri/${s.slug}`)).status, 200); await buyer.call('PUT', `/dealers/${s.slug}/follow`, { on: true }); const g = await guest.call('GET', `/dealers/${s.slug}`); assert.equal(JSON.stringify(g).includes('1234567890'), false);
});
test('şikâyet, yasal başvuru ve yönetim', async () => {
  await guest.call('POST', '/cases', { kind: 'sikayet', listingId: id, subject: 'yanlis', body: '' }); await guest.call('POST', '/cases', { kind: 'yasal', subject: 'Telif veya marka ihlali', body: 'kısa' }, 422); const c = await guest.call('POST', '/cases', { kind: 'yasal', subject: 'Telif veya marka ihlali', body: 'Bu ilandaki fotoğraf bana ait, iznim olmadan kullanılmış.', email: 'basvuran@ornek.test', name: 'Başvuran' }); await admin.call('POST', `/admin/cases/${c.number}`, { status: 'kapandi', resolution: 'İlan kaldırıldı.', reply: true });
  const s = await admin.call('GET', '/admin/summary'); assert.equal(s.days.length, 14); assert.ok(s.reports >= 1); for (const p of ['/admin/users?q=Alan', '/admin/dealers', '/admin/cases?tur=sikayet', '/admin/catalog?kategori=otomobil', '/admin/settings', '/admin/audit']) assert.ok(await admin.call('GET', p), p);
  const r = await admin.call('POST', '/admin/catalog', { category: 'otomobil', parentId: null, names: `Deneme Marka ${run}` }); assert.equal(r.added, 1); const day = new Date().toISOString().slice(0, 10); const log = await admin.raw('GET', `/api/admin/access-log?gun=${day}`); assert.equal(log.status, 200); await buyer.call('GET', '/admin/users', undefined, 403);
});
test('zamanlı işler', async () => { const r = await guest.raw('GET', '/api/cron', undefined, { authorization: `Bearer ${process.env.CRON_SECRET}` }); assert.equal(r.status, 200); const d = await r.json() as Record<string, unknown>; for (const [k, v] of Object.entries(d)) assert.ok(typeof v === 'number', `${k}: ${v}`); assert.ok((await buyer.call('GET', '/me/notices')).some((n: any) => /muayene/i.test(n.title + n.body))); });
test('satıldı, veri kopyası, şifre yenileme ve üyelik silme', async () => {
  await seller.call('POST', `/me/listings/${id}/satildi`); const x = await buyer.raw('GET', '/api/me/export'); assert.equal(x.status, 200); assert.ok((await x.text()).includes(buyer.email));
  const c = new Client(); const f = await c.call('POST', '/auth/forgot', { email: buyer.email }); await c.call('POST', '/auth/reset', { email: buyer.email, code: '000000' === f.testCode ? '111111' : '000000', password: 'yepyeni-bir-sifre' }, 422); await c.call('POST', '/auth/reset', { email: buyer.email, code: f.testCode, password: 'yepyeni-bir-sifre' }); assert.equal((await buyer.call('GET', '/session')).user, null); assert.deepEqual(await new Client().call('POST', '/auth/forgot', { email: 'yok@ornek.test' }), {});
  await c.call('POST', '/me/delete', { password: 'yanlis' }, 422); await c.call('POST', '/me/delete', { password: 'yepyeni-bir-sifre' }); assert.equal((await c.call('GET', '/session')).user, null); await new Client().call('POST', '/auth/login', { email: buyer.email, password: 'yepyeni-bir-sifre' }, 401);
});
test('çok sayıda yanlış giriş engellenir', async () => { const c = new Client(); let last = 0; for (let i = 0; i < 10; i++) last = (await c.raw('POST', '/api/auth/login', { email: `hedef-${run}@ornek.test`, password: 'yanlis-sifre' })).status; assert.equal(last, 429); });
