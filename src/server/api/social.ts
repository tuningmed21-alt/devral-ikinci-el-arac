import 'server-only';
import { after } from 'next/server';
import { cleanAttrs } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import { getProvince } from '@/domain/geo';
import { emptyQuery } from '@/domain/query';
import { messageWarning } from '@/domain/rules';
import { initials, normalizePhone, slugify } from '@/domain/text';
import { effectiveListingStatus, REPORT_REASONS } from '@/domain/types';
import { sql } from '../db';
import { env } from '../env';
import { audit, bad, currentUser, limit, notFound, requestInfo, requireUser, toDealer } from '../http';
import { byIds, publicDealerVisible, searchListings, whereFor } from '../listings';
import { notice, send } from '../notify';
import { newToken } from '../security';
import { cleanHref, fromHref } from '../watch';
import { maybeHandleSellerAssistant } from './phase4';
import { t, z, type Routes } from './kit';

const garageInput = z.object({ category: z.string().refine((c) => !!getCategory(c)), brand: z.string().max(80), series: z.string().max(80), model: z.string().max(120).nullable(), brandName: z.string().max(80), seriesName: z.string().max(80), year: z.number().int().min(1900).max(2100), usage: z.number().int().min(0).nullable(), attrs: z.record(z.string(), z.unknown()).default({}), nickname: z.string().trim().max(40).default(''), dates: z.object({ muayene: z.string().optional(), sigorta: z.string().optional(), kasko: z.string().optional(), bakim: z.string().optional() }).default({}) });
const garageClean = (b: z.infer<typeof garageInput>) => ({ ...b, attrs: cleanAttrs(b.category, b.attrs, { partial: true }).attrs, dates: Object.fromEntries(Object.entries(b.dates).filter(([, v]) => v && /^\d{4}-\d{2}-\d{2}$/.test(v))) });

async function party(id: string, userId: string) {
  const [r] = await sql`SELECT th.*, l.title, l.price, l.status FROM threads th JOIN listings l ON l.id = th.listing_id WHERE th.id::text = ${id}`;
  if (!r || (r.buyer_id !== userId && r.seller_id !== userId)) return notFound('Bu görüşme bulunamadı.'); const buyer = r.buyer_id === userId; return { r, buyer, other: (buyer ? r.seller_id : r.buyer_id) as string };
}

async function assertNotBlocked(sender: string, receiver: string) {
  const [bl] = await sql`SELECT 1 FROM blocks WHERE (user_id = ${receiver} AND blocked_id = ${sender}) OR (user_id = ${sender} AND blocked_id = ${receiver})`;
  if (bl) bad('Bu kişiyle mesajlaşma kapalı.');
}

async function post(thread: string, sender: string, receiver: string, body: string, title: string, visit: unknown = null) {
  const [senderUser] = await sql`SELECT email_verified_at FROM users WHERE id = ${sender}`;
  if (!senderUser?.email_verified_at && (env.smtp || env.showCodes)) bad('Mesaj göndermek için e-posta adresini doğrula.');
  await assertNotBlocked(sender, receiver);
  const warn = !!messageWarning(body);
  const msgId = await sql.begin<number>(async (tx) => {
    const [m] = await tx`INSERT INTO messages (thread_id, sender_id, body, warn, visit) VALUES (${thread}, ${sender}, ${body}, ${warn}, ${visit ? tx.json(visit as never) : null}) RETURNING id`;
    // Satıcı bizzat yanıt verdiyse o görüşmede yapay zekâ satış asistanı otomatik durur ve bekleyen taslaklar iptal edilir
    await tx`
      UPDATE threads
      SET last_at = now(),
          last_body = ${body.slice(0, 140)},
          buyer_read_at = CASE WHEN buyer_id = ${sender} THEN now() + interval '1 ms' ELSE buyer_read_at END,
          seller_read_at = CASE WHEN seller_id = ${sender} THEN now() + interval '1 ms' ELSE seller_read_at END,
          ai_paused_at = CASE WHEN seller_id = ${sender} THEN coalesce(ai_paused_at, now()) ELSE ai_paused_at END
      WHERE id = ${thread}
    `;
    await tx`
      UPDATE seller_assistant_drafts d SET status = 'iptal'
      FROM threads th WHERE th.id = d.thread_id AND d.thread_id = ${thread} AND th.seller_id = ${sender} AND d.status = 'taslak'
    `;
    return Number(m!.id);
  });
  after(async () => {
    try { await limit(`posta-${thread}`, receiver, 1, 3600); const [u] = await sql`SELECT email FROM users WHERE id = ${receiver} AND email_verified_at IS NOT NULL AND status = 'active'`; if (u) await send('email', u.email, `Yeni mesaj: ${title}`, 'İlanla ilgili yeni bir mesajın var. Okumak ve yanıtlamak için giriş yap.'); } catch { /* sınır doldu */ }
    if (!visit) {
      await maybeHandleSellerAssistant({ threadId: thread, sourceMessageId: msgId, senderId: sender, body });
    }
  });
}

export const socialRoutes: Routes = {
  // ——— A'dan Z'ye Alıcı Taşıt Talebi (%100 ücretsiz, üye olmadan da bırakılabilir)
  'POST /requests': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('talep', ip, 15, 3600);
    const b = await body(z.object({
      category: z.string().refine((c) => !!getCategory(c), 'Kategori seçilmeli.'),
      brand: z.string().trim().max(80).default(''),
      series: z.string().trim().max(80).default(''),
      brandName: z.string().trim().max(80).default(''),
      seriesName: z.string().trim().max(80).default(''),
      color: z.string().trim().max(40).default(''),
      body: z.string().trim().max(40).default(''),
      yearMin: z.number().int().min(1900).max(2100).nullable().optional(),
      yearMax: z.number().int().min(1900).max(2100).nullable().optional(),
      budgetMax: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
      kmMax: z.number().int().min(0).max(5_000_000).nullable().optional(),
      fuel: z.string().trim().max(40).default(''),
      gear: z.string().trim().max(40).default(''),
      city: z.number().int().nullable().optional(),
      district: z.string().trim().max(60).default(''),
      notes: z.string().trim().max(2000).default(''),
      contactName: t.text(2, 120, 'Ad soyad'),
      contactPhone: z.string().trim().max(25).default(''),
      contactEmail: z.string().trim().max(200).default(''),
      notifyApp: z.boolean().default(true),
      notifyPush: z.boolean().default(true),
      notifyWhatsapp: z.boolean().default(false),
      allowSellerMatch: z.boolean().default(false),
    }));
    const email = (b.contactEmail || u?.email || '').trim().toLowerCase();
    if (email && !t.email.safeParse(email).success) bad('Geçerli bir e-posta adresi yaz.', { contactEmail: 'E-posta adresi geçersiz.' });
    const phone = b.contactPhone.trim() ? normalizePhone(b.contactPhone) : (u?.phone ?? null);
    if (b.contactPhone.trim() && !phone) bad('Geçerli bir telefon numarası yaz.', { contactPhone: '05xx ile başlayan numaranı yaz.' });
    if (!phone && !email && !u) bad('Sana ulaşabilmemiz için telefon veya e-posta yaz.', { contactPhone: 'Telefon ya da e-posta gerekli.' });
    const cat = getCategory(b.category)!;
    const unsubToken = b.allowSellerMatch ? newToken() : null;
    const [r] = await sql`INSERT INTO buyer_requests (user_id, realm, category, brand, series, brand_name, series_name, color, body, year_min, year_max, budget_max, km_max, fuel, gear, city, district, notes, contact_name, contact_phone, contact_email, notify_app, notify_push, notify_whatsapp, allow_seller_match, unsubscribe_token)
      VALUES (${u?.id ?? null}, ${cat.realm}, ${b.category}, ${b.brand}, ${b.series}, ${b.brandName}, ${b.seriesName}, ${b.color}, ${b.body}, ${b.yearMin ?? null}, ${b.yearMax ?? null}, ${b.budgetMax ?? null}, ${b.kmMax ?? null}, ${b.fuel}, ${b.gear}, ${b.city ?? null}, ${b.district}, ${b.notes}, ${b.contactName}, ${phone ?? ''}, ${email}, ${b.notifyApp}, ${b.notifyPush}, ${Boolean(b.notifyWhatsapp && phone)}, ${b.allowSellerMatch}, ${unsubToken}) RETURNING id`;
    await audit(u?.id ?? null, 'alici-talebi', 'buyer_request', Number(r!.id), { category: b.category, brand: b.brandName });
    return { id: Number(r!.id) };
  },

  'POST /advisor-log': async ({ body }) => {
    const { ip } = await requestInfo();
    await limit('oneri-log', ip, 40, 3600);
    const { answers } = await body(z.object({
      answers: z.object({
        yer: z.enum(['sehir', 'yol', 'arazi', 'deniz', 'is']).optional(),
        kisi: z.enum(['1', '2', '4', '7']).optional(),
        butce: z.enum(['150000', '500000', '1000000', '2000000', '5000000', '0']).optional(),
        onem: z.enum(['yakit', 'kolay', 'yeni', 'temiz']).optional(),
      }).strict().refine((x) => Object.keys(x).length > 0, 'Öneri yanıtı bulunamadı.'),
    }));
    await sql`INSERT INTO advisor_logs (answers) VALUES (${sql.json(answers as never)})`;
  },

  'GET /me/favorites': async () => { const u = await requireUser(); const f = await sql`SELECT listing_id, note FROM favorites WHERE user_id = ${u.id} ORDER BY created_at DESC LIMIT 500`; return { items: await byIds(f.map((x) => Number(x.listing_id))), notes: Object.fromEntries(f.map((x) => [x.listing_id, x.note])) }; },
  'PUT /me/favorites/:id': async ({ p, body }) => {
    const u = await requireUser(); const b = await body(z.object({ note: z.string().trim().max(300).optional() })); const id = Number(p.id) || 0;
    const [l] = await sql`SELECT l.category, l.brand, l.city, l.price FROM listings l WHERE l.id = ${id} AND l.status IN ('yayinda','satildi') AND ${publicDealerVisible()}`; if (!l) return notFound();
    await sql`INSERT INTO favorites (user_id, listing_id, note) VALUES (${u.id}, ${id}, ${b.note ?? ''}) ON CONFLICT (user_id, listing_id) DO UPDATE SET note = coalesce(${b.note ?? null}, favorites.note)`;
    await sql`UPDATE listings SET favorites = (SELECT count(*) FROM favorites WHERE listing_id = ${id}) WHERE id = ${id}`;
    after(async () => { try { await sql`INSERT INTO listing_events (listing_id, event, category, brand, city, price) VALUES (${id}, 'favorite', ${l.category}, ${l.brand}, ${l.city}, ${l.price})`; } catch { /* yok */ } });
  },
  'DELETE /me/favorites/:id': async ({ p }) => { const u = await requireUser(); const id = Number(p.id) || 0; await sql`DELETE FROM favorites WHERE user_id = ${u.id} AND listing_id = ${id}`; await sql`UPDATE listings SET favorites = (SELECT count(*) FROM favorites WHERE listing_id = ${id}) WHERE id = ${id}`; },

  'GET /me/searches': async () => { const u = await requireUser(); const rows = await sql`SELECT * FROM saved_searches WHERE user_id = ${u.id} ORDER BY created_at DESC`; return Promise.all(rows.map(async (r) => { const [c] = await sql`SELECT count(*)::int AS n FROM listings l WHERE ${whereFor(fromHref(r.query))} AND l.published_at > ${r.seen_at}`; return { id: r.id, name: r.name, query: r.query, notify: r.notify, createdAt: r.created_at, newCount: c!.n }; })); },
  'POST /me/searches': async ({ body }) => { const u = await requireUser(); const b = await body(z.object({ name: t.text(2, 80, 'Arama adı'), query: z.string().startsWith('/ilanlar').max(1500), notify: z.boolean().default(true) })); const [c] = await sql`SELECT count(*)::int AS n FROM saved_searches WHERE user_id = ${u.id}`; if (c!.n >= 50) bad('En fazla 50 arama kaydedebilirsin.'); const [r] = await sql`INSERT INTO saved_searches (user_id, name, query, notify) VALUES (${u.id}, ${b.name}, ${cleanHref(b.query)}, ${b.notify}) RETURNING id`; return { id: r!.id }; },
  'PATCH /me/searches/:id': async ({ p, body }) => { const u = await requireUser(); const b = await body(z.object({ notify: z.boolean().optional(), seen: z.boolean().optional() })); await sql`UPDATE saved_searches SET notify = coalesce(${b.notify ?? null}, notify), seen_at = CASE WHEN ${b.seen ?? false} THEN now() ELSE seen_at END WHERE id::text = ${p.id!} AND user_id = ${u.id}`; },
  'DELETE /me/searches/:id': async ({ p }) => { const u = await requireUser(); await sql`DELETE FROM saved_searches WHERE id::text = ${p.id!} AND user_id = ${u.id}`; },

  'GET /me/notices': async () => { const u = await requireUser(); return (await sql`SELECT * FROM notices WHERE user_id = ${u.id} ORDER BY created_at DESC LIMIT 100`).map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, at: n.created_at, read: !!n.read_at })); },
  'POST /me/notices/read': async () => { const u = await requireUser(); await sql`UPDATE notices SET read_at = now() WHERE user_id = ${u.id} AND read_at IS NULL`; },

  'GET /me/garage': async () => { const u = await requireUser(); return (await sql`SELECT id, data, open_to_offers, offer_share_fields, city, min_expected_price, qa_opt_in FROM garage WHERE user_id = ${u.id} ORDER BY created_at`).map((g) => ({ id: g.id, ...g.data, openToOffers: Boolean(g.open_to_offers), offerShareFields: g.offer_share_fields ?? { brandSeries: true, year: true, usage: true, region: true }, city: g.city ? Number(g.city) : null, minExpectedPrice: g.min_expected_price ? Number(g.min_expected_price) : null, qaOptIn: Boolean(g.qa_opt_in) })); },
  'POST /me/garage': async ({ body }) => { const u = await requireUser(); const [c] = await sql`SELECT count(*)::int AS n FROM garage WHERE user_id = ${u.id}`; if (c!.n >= 20) bad('Garaja en fazla 20 taşıt eklenebilir.'); const b = garageClean(await body(garageInput)); const [r] = await sql`INSERT INTO garage (user_id, data) VALUES (${u.id}, ${sql.json(b as never)}) RETURNING id`; return { id: r!.id }; },
  'PUT /me/garage/:id': async ({ p, body }) => { const u = await requireUser(); const b = garageClean(await body(garageInput)); await sql`UPDATE garage SET data = ${sql.json(b as never)}, reminded = '{}' WHERE id::text = ${p.id!} AND user_id = ${u.id}`; },
  'DELETE /me/garage/:id': async ({ p }) => { const u = await requireUser(); await sql`DELETE FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`; },

  'GET /me/threads': async () => {
    const u = await requireUser();
    return (await sql`SELECT th.*, l.title, l.price, l.status, l.expires_at AS listing_expires_at, (SELECT thumb FROM photos p WHERE p.listing_id = l.id ORDER BY sort LIMIT 1) AS thumb, o.first_name, o.last_name, o.show_full_name, d.trade_name, EXISTS (SELECT 1 FROM blocks WHERE user_id = ${u.id} AND blocked_id = o.id) AS blocked,
        (SELECT count(*)::int FROM messages m WHERE m.thread_id = th.id AND m.sender_id <> ${u.id} AND m.created_at > CASE WHEN th.buyer_id = ${u.id} THEN th.buyer_read_at ELSE th.seller_read_at END) AS unread
      FROM threads th JOIN listings l ON l.id = th.listing_id JOIN users o ON o.id = CASE WHEN th.buyer_id = ${u.id} THEN th.seller_id ELSE th.buyer_id END LEFT JOIN dealers d ON d.user_id = o.id AND d.status = 'onayli'
      WHERE th.buyer_id = ${u.id} OR th.seller_id = ${u.id} ORDER BY th.last_at DESC LIMIT 200`).map((r) => ({ id: r.id, listing: { id: Number(r.listing_id), title: r.title, price: Number(r.price), status: effectiveListingStatus(r.status, r.listing_expires_at), thumb: r.thumb ?? '' }, other: r.trade_name ?? (r.show_full_name ? `${r.first_name} ${r.last_name}` : initials(r.first_name, r.last_name)), role: r.buyer_id === u.id ? 'alici' : 'satici', last: r.last_body, at: r.last_at, unread: r.unread, blocked: r.blocked }));
  },
  'POST /threads': async ({ body }) => {
    const u = await requireUser();
    if (!u.emailVerified && (env.smtp || env.showCodes)) bad('Mesaj göndermek için e-posta adresini doğrula.');
    await limit('gorusme', u.id, 20, 3600);
    const b = await body(z.object({ listingId: t.id, body: t.text(2, 2000, 'Mesaj') }));
    const [l] = await sql`SELECT l.user_id, l.title, l.category, l.brand, l.city, l.price, l.is_sample FROM listings l WHERE l.id = ${b.listingId} AND l.status = 'yayinda' AND ${publicDealerVisible()}`; if (!l) return notFound('Bu ilan yayında değil.'); if (l.user_id === u.id) bad('Bu senin ilanın.'); if (l.is_sample) bad('Örnek ilanlara mesaj gönderilemez.');
    await assertNotBlocked(u.id, l.user_id);
    const [th] = await sql`INSERT INTO threads (listing_id, buyer_id, seller_id) VALUES (${b.listingId}, ${u.id}, ${l.user_id}) ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_at = threads.last_at RETURNING id`;
    await post(th!.id, u.id, l.user_id, b.body, l.title);
    after(async () => { try { await sql`INSERT INTO listing_events (listing_id, event, category, brand, city, price) VALUES (${b.listingId}, 'message', ${l.category}, ${l.brand}, ${l.city}, ${l.price})`; } catch { /* yok */ } });
    return { id: th!.id };
  },
  'GET /threads/:id': async ({ p }) => {
    const u = await requireUser(); const { r, buyer } = await party(p.id!, u.id); await sql`UPDATE threads SET ${buyer ? sql`buyer_read_at` : sql`seller_read_at`} = now() WHERE id = ${r.id}`;
    return (await sql`SELECT * FROM (SELECT * FROM messages WHERE thread_id = ${r.id} ORDER BY id DESC LIMIT 300) x ORDER BY id`).map((m) => ({ id: String(m.id), mine: m.sender_id === u.id, body: m.body, at: m.created_at, warn: m.warn && m.sender_id !== u.id, visit: m.visit, isAiAssistant: Boolean(m.is_ai_assistant) }));
  },
  'POST /threads/:id': async ({ p, body }) => {
    const u = await requireUser(); await limit('mesaj', u.id, 120, 3600); const { r, other } = await party(p.id!, u.id); const b = await body(z.object({ body: z.string().trim().max(2000).default(''), visit: z.object({ at: z.string().refine((d) => Date.parse(d) > Date.now(), 'İleri bir tarih seç.'), place: t.text(3, 120, 'Buluşma yeri') }).optional() }));
    if (!b.body && !b.visit) bad('Mesaj yaz.'); await post(r.id, u.id, other, b.body || 'Görüşme önerisi', r.title, b.visit ? { ...b.visit, status: 'onerildi' } : null);
    if (b.visit) after(async () => { try { await sql`INSERT INTO listing_events (listing_id, event, category, brand, city, price) SELECT id, 'appointment', category, brand, city, price FROM listings WHERE id = ${r.listing_id}`; } catch { /* yok */ } });
  },
  'POST /threads/:id/visit': async ({ p, body }) => { const u = await requireUser(); const { r, other } = await party(p.id!, u.id); const b = await body(z.object({ message: t.id, status: z.enum(['kabul', 'red']) })); const [m] = await sql`UPDATE messages SET visit = visit || ${sql.json({ status: b.status })} WHERE id = ${b.message} AND thread_id = ${r.id} AND sender_id <> ${u.id} AND visit->>'status' = 'onerildi' RETURNING id`; if (!m) return notFound(); await post(r.id, u.id, other, b.status === 'kabul' ? 'Görüşme önerisini kabul ettim.' : 'Bu saat bana uymuyor.', r.title); },
  'POST /threads/:id/block': async ({ p, body }) => { const u = await requireUser(); const { other } = await party(p.id!, u.id); const b = await body(z.object({ on: z.boolean() })); if (b.on) await sql`INSERT INTO blocks (user_id, blocked_id) VALUES (${u.id}, ${other}) ON CONFLICT DO NOTHING`; else await sql`DELETE FROM blocks WHERE user_id = ${u.id} AND blocked_id = ${other}`; },

  'GET /dealers/:slug': async ({ p, url }) => { const u = await currentUser(); const [d] = await sql`SELECT d.*, EXISTS (SELECT 1 FROM dealer_follows f WHERE f.dealer_id = d.id AND f.user_id = ${u?.id ?? null}) AS followed FROM dealers d WHERE slug = ${p.slug!} AND status = 'onayli'`; if (!d) return notFound('Bu işletme bulunamadı.'); const listings = await searchListings({ ...emptyQuery(), page: Math.max(1, Number(url.searchParams.get('sayfa')) || 1) }, { dealerId: d.id, facets: false }); return { dealer: { ...toDealer(d), followed: d.followed, listingCount: listings.total }, listings }; },
  'PUT /dealers/:slug/follow': async ({ p, body }) => { const u = await requireUser(); const b = await body(z.object({ on: z.boolean() })); if (b.on) await sql`INSERT INTO dealer_follows (user_id, dealer_id) SELECT ${u.id}, id FROM dealers WHERE slug = ${p.slug!} AND status = 'onayli' ON CONFLICT DO NOTHING`; else await sql`DELETE FROM dealer_follows f USING dealers d WHERE d.id = f.dealer_id AND d.slug = ${p.slug!} AND f.user_id = ${u.id}`; },
  'POST /me/dealer': async ({ body }) => {
    const u = await requireUser();
    if (!u.phoneVerified && (env.sms.url || env.showCodes)) bad('Önce telefonunu doğrula.');
    if (u.dealer && u.dealer.status !== 'reddedildi') bad('Bir işletme başvurun zaten var.');
    const b = await body(z.object({ tradeName: t.text(3, 80, 'İşletme adı'), legalName: t.text(3, 160, 'Tescilli unvan'), type: z.enum(['galeri', 'yetkili']), licenseNo: z.string().trim().regex(/^\d{5,12}$/, 'Yetki belgesi numarası yalnız rakamlardan oluşur.'), taxNo: z.string().trim().regex(/^\d{10,11}$/, 'Vergi numarası 10, kimlik numarası 11 haneli olmalı.').refine((v) => v.length === 10, 'Şahıs işletmesiysen de 10 haneli vergi numaranı yaz, kimlik numaranı yazma.'), city: z.number().int(), district: z.string(), address: t.text(10, 240, 'Adres'), phone: z.string(), about: z.string().trim().max(1000).default('') }));
    if (!getProvince(b.city)?.districts.includes(b.district)) bad('İl ve ilçe seçilmeli.', { district: 'İlçe seçilmeli.' }); const phone = normalizePhone(b.phone); if (!phone) return bad('Geçerli bir telefon yaz.', { phone: 'Geçerli bir telefon yaz.' });
    let slug = slugify(b.tradeName).slice(0, 60); const [dup] = await sql`SELECT 1 FROM dealers WHERE slug = ${slug} AND user_id <> ${u.id}`; if (dup) slug += `-${Math.random().toString(36).slice(2, 6)}`;
    const row = { slug, type: b.type, trade_name: b.tradeName, legal_name: b.legalName, license_no: b.licenseNo, tax_no: b.taxNo, city: b.city, district: b.district, address: b.address, phone, about: b.about, status: 'beklemede', note: null };
    await sql`INSERT INTO dealers ${sql({ user_id: u.id, ...row })} ON CONFLICT (user_id) DO UPDATE SET ${sql(row)}`; await audit(u.id, 'isletme-basvurusu', 'dealer', u.id, { yetkiBelgesi: b.licenseNo });
  },

  'POST /cases': async ({ body }) => {
    const u = await currentUser(); const { ip } = await requestInfo(); await limit('basvuru', ip, 10, 3600);
    const b = await body(z.object({ kind: z.enum(['sikayet', 'yasal', 'destek']), listingId: t.id.nullable().optional(), subject: t.text(2, 160, 'Konu'), body: z.string().trim().max(4000).default(''), name: z.string().trim().max(120).default(''), email: z.string().trim().max(200).default(''), phone: z.string().trim().max(20).default(''), url: z.string().trim().max(500).default('') }));
    const mail = u?.email ?? b.email;
    if (mail && !t.email.safeParse(mail).success) bad('Geçerli bir e-posta adresi yaz.', { email: 'E-posta adresi geçersiz.' });
    if (b.kind !== 'sikayet' && !t.email.safeParse(mail).success) bad('Yanıt verebilmemiz için e-posta adresini yaz.', { email: 'E-posta gerekli.' }); if (b.kind !== 'sikayet' && b.body.length < 20) bad('Konuyu en az 20 karakterle anlat.', { body: 'En az 20 karakter yaz.' });
    const subject = b.kind === 'sikayet' ? (REPORT_REASONS.find(([k]) => k === b.subject)?.[1] ?? bad('Bir neden seç.')) : b.subject;
    const [r] = await sql`INSERT INTO cases (kind, listing_id, user_id, name, email, phone, subject, body, url) VALUES (${b.kind}, ${b.listingId ?? null}, ${u?.id ?? null}, ${b.name || (u ? `${u.firstName} ${u.lastName}` : '')}, ${mail}, ${b.phone}, ${subject}, ${b.body}, ${b.url}) RETURNING id`;
    if (b.kind === 'sikayet' && b.listingId) { const [c] = await sql`SELECT count(DISTINCT user_id)::int AS n FROM cases WHERE listing_id = ${b.listingId} AND kind = 'sikayet' AND status = 'acik' AND user_id IS NOT NULL`; if (c!.n >= 5) { const [l] = await sql`UPDATE listings SET status = 'incelemede' WHERE id = ${b.listingId} AND status = 'yayinda' RETURNING id`; if (l) await audit(null, 'sikayetle-incelemeye-alindi', 'listing', b.listingId); } }
    return { number: Number(r!.id) };
  },
};
