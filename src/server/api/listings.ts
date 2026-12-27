import 'server-only';
import { after } from 'next/server';
import { cleanAttrs, cleanPanels } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import { getProvince } from '@/domain/geo';
import { parseQuery } from '@/domain/query';
import { checkDraft, eidsPublicationError, type Issue } from '@/domain/rules';
import { normalizePlate, formatPhone } from '@/domain/text';
import { effectiveListingStatus, type ListingStatus, type User } from '@/domain/types';
import { sql } from '../db';
import { loginUrl, resolveUser, vehicleAuthority } from '../eids';
import { enforceEidsPublication } from '../env';
import { audit, bad, currentTokenHash, currentUser, HttpError, limit, notFound, requestInfo, requireUser, toUser, userColumns } from '../http';
import { byIds, derived, getListing, listingColumns, listingFrom, publicDealerVisible, rateListing, realmOf, searchListings, similar, toListing, valuation } from '../listings';
import { notice, noticeMany } from '../notify';
import { decrypt, encrypt, mac, safeEqual } from '../security';
import { getSettings } from '../settings';
import { lockUserStorage, queueStorageDeletions, removeStored, storePhoto } from '../storage';
import { recognizeStoredPhoto, visionConfigured } from '../vision';
import { env, t, z, type Routes } from './kit';
import { watchers, notifyPriceDropRadar } from '../watch';
import { pushToTargets } from '../push';
import { VALID_ANGLE_SLUGS } from '@/domain/photo-quality';
import { isInvitePreviewBot } from '@/domain/invites';
import { invalidatePhase3OnListingChange } from './phase3';

const input = z.object({
  category: z.string().refine((c) => !!getCategory(c), 'Kategori seçilmeli.'), brand: t.text(1, 80, 'Marka'), series: t.text(1, 80, 'Seri'), model: z.string().max(120).nullable().default(null),
  title: z.string().trim().max(120).default(''), description: z.string().trim().max(5000, 'Açıklama en fazla 5.000 karakter olabilir.').default(''), price: z.number().int().min(0).max(100_000_000_000).default(0),
  year: z.number().int().min(1900).max(2100), usage: z.number().int().min(0).max(5_000_000).nullable().default(null), city: z.number().int(), district: z.string().max(60),
  attrs: z.record(z.string(), z.unknown()).default({}), panels: z.record(z.string(), z.string()).default({}), plate: z.string().max(15).nullable().optional(), isUrgent: z.boolean().optional().default(false),
});
const activeDealer = (u: User) => (u.dealer?.status === 'onayli' ? u.dealer : null);

async function resolveCatalog(category: string, brand: string, series: string, model: string | null) {
  const [r] = await sql`SELECT b.name AS b, s.name AS s, m.name AS m FROM catalog b JOIN catalog s ON s.parent_id = b.id AND s.slug = ${series} LEFT JOIN catalog m ON m.parent_id = s.id AND m.slug = ${model ?? ''} WHERE b.category = ${category} AND b.level = 1 AND b.slug = ${brand}`;
  if (!r) return bad('Marka ve seri listeden seçilmeli.'); return { brandName: r.b as string, seriesName: r.s as string, modelName: (r.m as string) ?? null, model: r.m ? model : null };
}
async function own(id: string, u: User) { const [r] = await sql`SELECT * FROM listings WHERE id = ${Number(id) || 0}`; if (!r || r.user_id !== u.id) return notFound('Bu ilan sana ait değil veya kaldırılmış.'); return r; }

async function save(u: User, b: z.infer<typeof input>, existing: Record<string, any> | null) {
  const province = getProvince(b.city); if (!province?.districts.includes(b.district)) bad('İl ve ilçe seçilmeli.', { district: 'İlçe seçilmeli.' });
  const cat = await resolveCatalog(b.category, b.brand, b.series, b.model); const { attrs, errors } = cleanAttrs(b.category, b.attrs, { partial: true }); if (Object.keys(errors).length) bad(Object.values(errors)[0]!, errors);
  const c = getCategory(b.category)!; const panels = c.panels ? cleanPanels(b.panels) : {}; const usage = c.usage ? b.usage : null; const dealer = activeDealer(u);
  const existingDealerId = existing?.dealer_id ?? null;
  // Askıya alınmış/reddedilmiş galeri ilanı sessizce bireysel ilana dönüştürülemez.
  if (existingDealerId && (!dealer || dealer.id !== existingDealerId)) bad('Galeri üyeliğin askıya alındığı veya başkasının galerisi olduğu için bu ilanı düzenleyemezsin.');
  if (existing && existing.seller_type !== 'bireysel' && !existingDealerId && !dealer) bad('Galeri üyeliğin aktif olmadığı için bu ilan yayımlanamaz.');
  const dealerId = existingDealerId ?? dealer?.id ?? null;
  const sellerType = dealerId ? (dealer?.type ?? existing?.seller_type ?? 'galeri') : 'bireysel';
  const plate = b.plate ? normalizePlate(b.plate) : null; if (b.plate && !plate) bad('Plaka geçerli görünmüyor.', { plate: 'Örnek: 34 ABC 123' });
  const oldPlate = existing ? decrypt(existing.plate_enc) : null;
  // Eksik alan eski plakayı korur; null/boş açık gönderim plakayı siler.
  const clearPlate = b.plate === null || b.plate === '';
  const plateChanged = b.plate !== undefined && plate !== oldPlate;
  const eidsActive = c.eids && env.eids.mode !== 'kapali';
  let verification = existing?.verification ?? (eidsActive ? 'beklemede' : 'gerekmez');
  if (!eidsActive && verification === 'beklemede') verification = 'gerekmez';
  if (existing?.verification === 'dogrulandi' && (existing.category !== b.category || existing.brand !== b.brand || existing.series !== b.series || existing.year !== b.year || plateChanged)) bad('Yetkisi doğrulanmış ilanda taşıtın markası, serisi, model yılı ve plakası değiştirilemez. Başka bir taşıt için yeni ilan ver.');
  if (existing && existing.category !== b.category) verification = eidsActive ? 'beklemede' : 'gerekmez';
  const row = { user_id: u.id, dealer_id: dealerId, seller_type: sellerType, category: b.category, realm: realmOf(b.category), brand: b.brand, series: b.series, model: cat.model, brand_name: cat.brandName, series_name: cat.seriesName, model_name: cat.modelName, title: b.title, description: b.description, price: b.price, year: b.year, usage, city: b.city, district: b.district, attrs: sql.json(attrs as never), panels: sql.json(panels), plate_enc: plate ? encrypt(plate) : clearPlate ? null : (existing?.plate_enc ?? null), verification, is_urgent: Boolean(b.isUrgent) };
  if (!existing) {
    const [r] = await sql`INSERT INTO listings ${sql(row)} RETURNING id`; const id = Number(r!.id); await sql`UPDATE listings SET ${sql(derived({ id, title: b.title, description: b.description, panels, ...cat }))} WHERE id = ${id}`; return id;
  }
  const id = Number(existing.id);
  await sql.begin(async (tx) => {
    const [updated] = await tx`UPDATE listings SET ${tx({ ...row, ...derived({ id, title: b.title, description: b.description, panels, ...cat }) })}, updated_at = now() WHERE id = ${id} AND status = ${existing.status} RETURNING id`;
    if (!updated) throw new HttpError(409, 'İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
    if (existing.published_at) {
      if (Number(existing.price) !== b.price && b.price > 0) { await tx`INSERT INTO changes (listing_id, field, old_value, new_value) VALUES (${id}, 'price', ${existing.price}, ${b.price})`; await tx`UPDATE listings SET price_dropped = ${b.price < Number(existing.price)} WHERE id = ${id}`; }
      if (usage !== null && existing.usage !== null && existing.usage !== usage) await tx`INSERT INTO changes (listing_id, field, old_value, new_value) VALUES (${id}, 'usage', ${existing.usage}, ${usage})`;
    }
  });
  return id;
}

export async function issuesFor(id: number, u: User): Promise<Issue[]> {
  const l = await getListing(id, u.id); if (!l) return notFound(); const s = await getSettings();
  const [c] = await sql`SELECT (SELECT count(*)::int FROM photos WHERE listing_id = ${id}) AS photos, (SELECT count(*)::int FROM listings WHERE user_id = ${u.id} AND status = 'satildi' AND category = ANY(${EIDS_CATS}) AND sold_at >= (date_trunc('year', now() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')) AS sold,
    (SELECT count(*)::int FROM photos a JOIN photos b ON b.dhash = a.dhash AND b.listing_id <> a.listing_id JOIN listings o ON o.id = b.listing_id AND o.user_id <> ${u.id} AND o.status IN ('yayinda','incelemede') WHERE a.listing_id = ${id}) AS dup`;
  const cat = getCategory(l.category); const dealer = activeDealer(u); const v = cat ? await valuation(l) : null;
  const issues = checkDraft({ ...l, photoCount: c!.photos }, { commercial: !!dealer, soldThisYear: c!.sold, now: new Date(), newVehicleRuleUntil: s.newVehicleRuleUntil || null, marketMid: v?.mid });
  // Teknik/donanım ayrıntıları taslakta eksik kalabilir; yalnız sağlanan değerler doğrulanır.
  // Kategori, yıl, fiyat, kullanım, konum, fotoğraf ve özel yayın kuralları ayrıca engellenir.
  const { errors } = cleanAttrs(l.category, l.attrs, { partial: true }); for (const [field, text] of Object.entries(errors)) issues.push({ level: 'engel', field, text });
  if (c!.dup) issues.push({ level: 'engel', field: 'photos', text: 'Fotoğraflardan biri başka bir üyenin ilanında kullanılıyor. Taşıtının kendi fotoğraflarını yükle.' });
  if (!u.emailVerified) issues.push({ level: env.smtp || env.showCodes ? 'engel' : 'uyari', field: 'email', text: env.smtp || env.showCodes ? 'E-posta adresini doğrulamalısın.' : 'E-posta doğrulaması veya Google ile giriş güven skorunu yükseltir.' });
  const phoneRequired = !!(env.sms.url || env.showCodes || (cat?.eids && enforceEidsPublication));
  if (!u.phoneVerified && phoneRequired) issues.push({ level: 'engel', field: 'phone', text: 'İlan yayımlanmadan önce telefon numaranı doğrulamalısın.' });
  else if (!u.phone) issues.push({ level: 'uyari', field: 'phone', text: 'Bilgilerim bölümünden iletişim numaranı eklersen alıcılar seni doğrudan arayabilir.' });
  else if (!u.phoneVerified) issues.push({ level: 'uyari', field: 'phone', text: 'Telefon numaran kayıtlı ama doğrulanmadı. Doğrularsan alıcılar daha güvenle iletişim kurabilir.' });
  if (cat?.eids && enforceEidsPublication && !u.identityVerified) issues.push({ level: 'engel', field: 'identity', text: 'E-Devlet kimlik doğrulamanın süresi doldu veya doğrulanmadı. İlanı yayımlamadan önce yenile.' });
  if (env.eids.mode !== 'kapali' || enforceEidsPublication) {
    if (cat?.eids && !l.plate) issues.push({ level: 'engel', field: 'plate', text: 'İlan yetkisini sorgulamak için plaka yazılmalı.' });
    if (cat?.eids && l.verification !== 'dogrulandi') issues.push({ level: 'engel', field: 'eids', text: 'İlan yetkini e-Devlet üzerinden doğrulamalısın.' });
  }
  return issues;
}

/** Her yayına alma yolunda aynı içerik, doğrulama ve galeri kontrolleri çalışsın. */
async function assertPublishable(id: number, u: User) {
  const issues = await issuesFor(id, u); const stop = issues.filter((i) => i.level === 'engel');
  if (stop.length) throw new HttpError(422, stop[0]!.text, Object.fromEntries(stop.map((i) => [i.field, i.text])));
  const [r] = await sql`SELECT category, verification, authority_until, dealer_id, seller_type FROM listings WHERE id = ${id}`;
  if (!r) return notFound();
  const eidsError = eidsPublicationError({ required: !!getCategory(r.category)?.eids, production: enforceEidsPublication, mode: env.eids.mode, verification: r.verification, authorityUntil: r.authority_until });
  if (eidsError) throw new HttpError(422, eidsError);
  if (r.dealer_id && (!u.dealer || u.dealer.status !== 'onayli' || u.dealer.id !== r.dealer_id)) {
    throw new HttpError(422, 'Galeri üyeliği onaylanmadığı veya askıya alındığı için ilan yayımlanamaz.');
  }
  if (!r.dealer_id && r.seller_type !== 'bireysel') {
    throw new HttpError(422, 'Galeri üyeliği kaydı eksik olduğu için ilan yayımlanamaz.');
  }
  return r;
}
const EIDS_CATS = ['otomobil', 'suv-arazi-pickup', 'elektrikli', 'klasik', 'minivan-panelvan', 'kamyon-kamyonet', 'cekici', 'otobus-minibus', 'motosiklet', 'karavan', 'traktor'];

const NEXT: Record<string, { from: ListingStatus[]; to: ListingStatus }> = {
  durdur: { from: ['yayinda'], to: 'durduruldu' }, surdur: { from: ['durduruldu', 'suresi-doldu'], to: 'yayinda' }, satildi: { from: ['yayinda', 'durduruldu', 'suresi-doldu'], to: 'satildi' }, sil: { from: ['taslak', 'reddedildi', 'yayinda', 'durduruldu', 'satildi', 'suresi-doldu', 'incelemede'], to: 'kaldirildi' },
};

export const listingRoutes: Routes = {
  'GET /listings': async ({ url }) => {
    const q = parseQuery(url.searchParams, url.searchParams.get('kategori') ? [url.searchParams.get('kategori')!] : []);
    const res = await searchListings(q);
    if (q.q || q.category || q.brands.length || q.cities.length) {
      after(async () => {
        try {
          await sql`INSERT INTO search_telemetry (q, realm, category, brand, series, city, price_max, result_count) VALUES (${q.q.slice(0, 120)}, ${q.realm ?? ''}, ${q.category ?? ''}, ${q.brands[0] ?? ''}, ${q.series[0] ?? ''}, ${q.cities[0] ?? null}, ${q.ranges.fiyat?.[1] ?? null}, ${res.total})`;
        } catch { /* telemetri akışı etkilemez */ }
      });
    }
    return res;
  },
  'GET /listings/ids': async ({ url }) => byIds((url.searchParams.get('ids') ?? '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 60)),
  'GET /listings/:id': async ({ p }) => {
    const u = await currentUser(); const l = await getListing(Number(p.id), u?.id, u?.role !== 'user' && !!u);
    // Eksik kategori içeren hızlı taslaklar genel detay ekranına açılamaz; sahibi /ilan-ver?id= ile tamamlar.
    if (!l || !getCategory(l.category)) return notFound('Bu ilan yayında değil veya henüz tamamlanmamış.');
    const [rating, more] = await Promise.all([rateListing(l), similar(l)]);
    return { listing: l, rating, similar: more, isOwner: l.seller.id === u?.id };
  },
  'POST /listings/:id/view': async ({ p }) => {
    const u = await currentUser();
    const { ip } = await requestInfo(); const id = Number(p.id) || 0;
    const actor = mac(u ? `u:${u.id}` : `ip:${ip}`).slice(0, 24);
    const [r] = await sql`INSERT INTO rate_limits (key, count, reset_at) VALUES (${`bakis:${id}:${actor.slice(0, 16)}`}, 1, now() + interval '12 hours') ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END, reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END RETURNING count`;
    if (r!.count === 1) {
      // Satıcının kendi görüntülemesi istatistikleri şişirmez
      const [l] = await sql`UPDATE listings l SET views = views + 1 WHERE l.id = ${id} AND l.status = 'yayinda' AND (${u?.id ?? null}::uuid IS NULL OR l.user_id <> ${u?.id ?? null}::uuid) AND ${publicDealerVisible()} RETURNING l.category, l.brand, l.city, l.price`;
      if (l) after(async () => { try { await sql`INSERT INTO listing_events (listing_id, event, category, brand, city, price, actor_hash) VALUES (${id}, 'view', ${l.category}, ${l.brand}, ${l.city}, ${l.price}, ${actor})`; } catch { /* yok */ } });
    }
  },
  'POST /listings/:id/phone': async ({ p }) => {
    const u = await currentUser(); const session = await currentTokenHash(); const { ip } = await requestInfo();
    await limit('numara-ip', ip, 25, 3600); await limit('numara-oturum', session ?? ip, 25, 3600); if (u) await limit('numara-uye', u.id, 25, 3600);
    const id = Number(p.id) || 0;
    const [r] = await sql`SELECT u.phone AS user_phone, u.phone_verified_at, d.phone AS dealer_phone, d.status AS dealer_status, l.category, l.brand, l.city, l.price, l.seller_type, l.dealer_id, l.status, l.expires_at FROM listings l JOIN users u ON u.id = l.user_id LEFT JOIN dealers d ON d.id = l.dealer_id WHERE l.id = ${id} AND l.status = 'yayinda' AND ${publicDealerVisible()}`;
    if (!r || effectiveListingStatus(r.status, r.expires_at) !== 'yayinda') return notFound();
    const phone = r.dealer_id && r.dealer_status === 'onayli' ? r.dealer_phone : r.seller_type === 'bireysel' && r.phone_verified_at ? r.user_phone : null;
    if (!phone) return { phone: null, note: 'Satıcı numarasını paylaşmamış veya doğrulamamış, mesaj gönderebilirsin.' };
    await audit(u?.id ?? null, 'numara-goruldu', 'listing', p.id!);
    const actor = mac(u ? `u:${u.id}` : `ip:${ip}`).slice(0, 24);
    after(async () => { try { await sql`INSERT INTO listing_events (listing_id, event, category, brand, city, price, actor_hash) VALUES (${id}, 'phone', ${r.category}, ${r.brand}, ${r.city}, ${r.price}, ${actor})`; } catch { /* yok */ } });
    return { phone: formatPhone(phone), tel: phone };
  },
  'GET /valuation': async ({ url }) => {
    const s = url.searchParams; const { ip } = await requestInfo(); await limit('deger', ip, 60, 3600);
    const spec = { category: s.get('kategori') ?? '', brand: s.get('marka') ?? '', series: s.get('seri') ?? '', year: Number(s.get('yil')) || 0, usage: s.get('kullanim') ? Number(s.get('kullanim')) : null };
    const v = await valuation(spec);
    if (spec.category && spec.brand && spec.series && spec.year) {
      after(async () => { try { await sql`INSERT INTO valuation_logs (category, brand, series, year, usage, estimated_mid, comparables) VALUES (${spec.category}, ${spec.brand}, ${spec.series}, ${spec.year}, ${spec.usage}, ${v?.mid ?? null}, ${v?.count ?? 0})`; } catch { /* yok */ } });
    }
    return { valuation: v };
  },
  'GET /catalog': async ({ url }) => { const s = url.searchParams; const parent = Number(s.get('ust')) || null; return (await sql`SELECT id, name, slug FROM catalog WHERE category = ${s.get('kategori') ?? ''} AND active AND parent_id IS NOT DISTINCT FROM ${parent} ORDER BY (name = 'Diğer'), name COLLATE "tr-x-icu"`).map((r) => ({ id: Number(r.id), name: r.name, slug: r.slug })); },

  'GET /me/listings': async () => { const u = await requireUser(); return (await sql`SELECT ${listingColumns()}, (SELECT count(*)::int FROM threads th WHERE th.listing_id = l.id) AS thread_count FROM ${listingFrom()} WHERE l.user_id = ${u.id} AND l.status <> 'kaldirildi' ORDER BY l.updated_at DESC`).map((r) => ({ ...toListing(r, { owner: true }), threadCount: r.thread_count })); },
  'GET /me/listings/:id': async ({ p }) => { const u = await requireUser(); await own(p.id!, u); return { listing: await getListing(Number(p.id), u.id), issues: await issuesFor(Number(p.id), u), eids: env.eids.mode }; },
  'POST /me/listings': async ({ body, url }) => {
    const u = await requireUser(); await limit('ilan', u.id, u.dealer ? 200 : 50, 86400);
    const davet = url.searchParams.get('davet');
    if (davet) {
      if (!/^[\w-]{16,64}$/.test(davet)) bad('Davet bağlantısı geçersiz veya süresi dolmuş.');
      const [inv] = await sql`SELECT id FROM invites WHERE token = ${davet} AND listing_id IS NULL AND expires_at > now()`;
      if (!inv) return bad('Davet bağlantısı geçersiz veya süresi dolmuş.');
    }
    const id = await save(u, await body(input), null);
    if (davet) {
      const [inv] = await sql`UPDATE invites SET listing_id = ${id}, used_at = now() WHERE token = ${davet} AND listing_id IS NULL AND expires_at > now() RETURNING id`;
      if (!inv) return bad('Davet bağlantısı geçersiz veya süresi dolmuş.');
      await sql`UPDATE listings SET invite_id = ${inv.id} WHERE id = ${id}`; await audit(u.id, 'davetle-ilan', 'listing', id, { davet: inv.id });
    }
    return { id };
  },
  // ——— Rızaya dayalı satıcı daveti (herkese açık okuma, yalnız ön doldurma bilgisi)
  'GET /invites/:token': async ({ p }) => {
    const bot = isInvitePreviewBot((await requestInfo()).agent);
    const [r] = bot
      ? await sql`SELECT contact_name, prefill, status FROM invites WHERE token = ${p.token!} AND expires_at > now()`
      : await sql`UPDATE invites SET opened_at = coalesce(opened_at, now()), status = CASE WHEN status = 'gonderildi' THEN 'acildi' ELSE status END WHERE token = ${p.token!} AND expires_at > now() RETURNING contact_name, prefill, status`;
    if (!r) return notFound('Davet bağlantısı geçersiz veya süresi dolmuş.');
    return { contactName: r.contact_name, prefill: r.prefill, status: r.status };
  },
  'POST /invites/:token/decline': async ({ p }) => {
    await sql`UPDATE invites SET status = 'reddetti' WHERE token = ${p.token!} AND status <> 'yayinlandi' AND expires_at > now()`;
  },
  'PUT /me/listings/:id': async ({ p, body }) => {
    const u = await requireUser(); const r = await own(p.id!, u); if (['kaldirildi', 'satildi'].includes(r.status)) bad('Bu ilan artık düzenlenemez.'); const status = effectiveListingStatus(r.status, r.expires_at); const b = await body(input); const id = await save(u, b, r);
    if (status === 'yayinda' || status === 'incelemede') {
      const stop = (await issuesFor(id, u)).find((i) => i.level === 'engel');
      const text = r.title !== b.title || r.description !== b.description;
      if (stop) {
        const [changed] = await sql`UPDATE listings SET status = 'reddedildi', reject_reason = ${stop.text} WHERE id = ${id} AND status = ${r.status} RETURNING id`;
        if (!changed) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
      } else if (text && status === 'yayinda' && process.env.REQUIRE_MANUAL_APPROVAL === '1') {
        const [changed] = await sql`UPDATE listings SET status = 'incelemede' WHERE id = ${id} AND status = ${r.status} RETURNING id`;
        if (!changed) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
      }
      if (status === 'yayinda' && b.price < Number(r.price)) after(() => priceDropNotice(id, Number(r.price), b.price));
      if (b.price !== Number(r.price) || text) after(() => invalidatePhase3OnListingChange(id, { priceChanged: b.price !== Number(r.price), contentChanged: text }));
    }
    return { id };
  },
  'POST /me/listings/:id/submit': async ({ p }) => {
    const u = await requireUser(); const r = await own(p.id!, u); const status = effectiveListingStatus(r.status, r.expires_at); if (!['taslak', 'reddedildi', 'suresi-doldu', 'durduruldu'].includes(status)) bad('Bu ilan zaten gönderilmiş.');
    const publication = await assertPublishable(Number(p.id), u);
    if (process.env.REQUIRE_MANUAL_APPROVAL === '1') {
      const [changed] = await sql`UPDATE listings SET status = 'incelemede', reject_reason = NULL, updated_at = now() WHERE id = ${r.id} AND status = ${r.status} RETURNING id`;
      if (!changed) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
      await audit(u.id, 'ilan-gonderildi', 'listing', Number(r.id));
      return { status: 'incelemede' as const, id: Number(r.id) };
    }
    const s = await getSettings();
    const until = new Date(Math.min(Date.now() + s.listingDays * 86400_000, publication.authority_until ? new Date(publication.authority_until).getTime() : Infinity));
    const [was] = await sql`UPDATE listings l SET status = 'yayinda', reject_reason = NULL, published_at = coalesce(l.published_at, now()), expires_at = ${until}, updated_at = now() FROM (SELECT published_at FROM listings WHERE id = ${r.id}) o WHERE l.id = ${r.id} AND l.status = ${r.status} RETURNING o.published_at AS before`;
    if (!was) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
    await audit(u.id, 'ilan-yayinlandi', 'listing', Number(r.id));
    await sql`UPDATE invites SET status = 'yayinlandi' WHERE listing_id = ${r.id}`;
    if (!was?.before) after(() => watchers(Number(r.id)));
    return { status: 'yayinda' as const, id: Number(r.id) };
  },
  // ——— Hızlı ilan: başlık/açıklama taslağı; kategori ve diğer alanlar paylaşım anında tamamlanır
  'POST /me/listings/quick': async ({ body }) => {
    const u = await requireUser(); await limit('ilan', u.id, u.dealer ? 200 : 50, 86400);
    const b = await body(z.object({ title: z.string().trim().max(90).default(''), description: z.string().trim().max(5000).default('') }));
    const [r] = await sql`INSERT INTO listings (user_id, category, realm, brand, series, brand_name, series_name, title, description, price, year, city, district, verification, status) VALUES (${u.id}, '', 'kara', '', '', '', '', ${b.title}, ${b.description}, 0, 0, 0, '', 'gerekmez', 'taslak') RETURNING id`;
    await audit(u.id, 'hizli-taslak', 'listing', Number(r!.id));
    return { id: Number(r!.id) };
  },
  // Hızlı taslak metni, paylaşım/doğrulama sırasında kaybolmasın diye güncellenebilir.
  'PATCH /me/listings/:id/quick': async ({ p, body }) => {
    const u = await requireUser(); const r = await own(p.id!, u);
    const status = effectiveListingStatus(r.status, r.expires_at);
    if (!['taslak', 'reddedildi', 'suresi-doldu'].includes(status)) bad('Yayındaki ilanın metni bu akışta değiştirilemez.');
    const b = await body(z.object({ title: z.string().trim().max(90).default(''), description: z.string().trim().max(5000).default('') }));
    const d = derived({ id: Number(r.id), title: b.title, description: b.description, brandName: r.brand_name, seriesName: r.series_name, modelName: r.model_name, panels: r.panels });
    const [updated] = await sql`UPDATE listings SET title = ${b.title}, description = ${b.description}, search = ${d.search}, clean = ${d.clean}, updated_at = now() WHERE id = ${r.id} AND status = ${r.status} RETURNING id`;
    if (!updated) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
    return { id: Number(r.id) };
  },
  // ——— Fotoğraftan taşıt tanıma: ilk birkaç fotoğrafı analiz eder. Sonuç öneridir; sahiplik, yetki, EİDS veya ekspertiz yerine geçmez.
  'POST /me/listings/:id/recognize': async ({ p }) => {
    const u = await requireUser(); const r = await own(p.id!, u);
    await limit('tani', u.id, 40, 3600);
    if (!visionConfigured()) return { status: 'hizmet-yok' as const, results: [] as unknown[], message: 'Fotoğraftan taşıt tanıma bu sitede henüz açık değil.' };
    const ph = (await sql`SELECT id, storage_key, url, analysis FROM photos WHERE listing_id = ${r.id} ORDER BY sort LIMIT 3`) as { id: string; storage_key: string | null; url: string; analysis: Record<string, unknown> | null }[];
    if (!ph.length) return { status: 'bos' as const, results: [] as unknown[], message: 'Önce bir fotoğraf ekle.' };
    type Res = { id: string; multiple: boolean; irrelevant: boolean; message?: string; vehicles?: unknown[] };
    const results: Res[] = [];
    let ok = false;
    for (const x of ph) {
      if (x.analysis) { results.push({ id: String(x.id), ...(x.analysis as object) as Omit<Res, 'id'> }); if ((x.analysis as { vehicles?: unknown[] }).vehicles?.length || (x.analysis as { irrelevant?: boolean }).irrelevant) ok = true; continue; }
      const a = await recognizeStoredPhoto(x.storage_key, x.url);
      if (a.kind === 'tamam') await sql`UPDATE photos SET analysis = ${sql.json(a as never)} WHERE id = ${x.id}`;
      if (a.vehicles.length || a.irrelevant || a.multiple) ok = true;
      results.push({ id: String(x.id), multiple: a.multiple, irrelevant: a.irrelevant, message: a.message, vehicles: a.vehicles });
      if (a.kind === 'hata') break;
    }
    return { status: ok ? ('tamam' as const) : ('hata' as const), results };
  },
  'POST /me/listings/:id/:action': async ({ p }) => {
    const u = await requireUser(); const r = await own(p.id!, u); const n = NEXT[p.action!]; if (!n) return notFound();
    const status = effectiveListingStatus(r.status, r.expires_at);
    if (!n.from.includes(status)) bad('Bu işlem ilanın şu anki durumunda yapılamaz.');
    let nextExpires = r.expires_at;
    if (n.to === 'yayinda') {
      const expired = status === 'suresi-doldu' || !!(r.expires_at && new Date(r.expires_at) < new Date());
      await assertPublishable(Number(r.id), u);
      // Yeniden gönderimde hem submit hem surdur aynı tam ilan süresini verir.
      if (expired || !r.expires_at || p.action === 'surdur') {
        const s = await getSettings();
        nextExpires = new Date(Math.min(Date.now() + s.listingDays * 86400_000, r.authority_until ? new Date(r.authority_until).getTime() : Infinity));
      }
      if (process.env.REQUIRE_MANUAL_APPROVAL === '1') {
        const [changed] = await sql`UPDATE listings SET status = 'incelemede', reject_reason = NULL, updated_at = now() WHERE id = ${r.id} AND status = ${r.status} RETURNING id`;
        if (!changed) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
        await audit(u.id, 'ilan-yeniden-gonderildi', 'listing', Number(r.id));
        return { status: 'incelemede' as const, id: Number(r.id) };
      }
    }
    const [changed] = await sql`UPDATE listings SET status = ${n.to}, expires_at = ${n.to === 'yayinda' ? nextExpires : r.expires_at}, updated_at = now(), sold_at = ${n.to === 'satildi' ? new Date() : r.sold_at} WHERE id = ${r.id} AND status = ${r.status} RETURNING id`;
    if (!changed) return bad('İlanın durumu değişti. Yeniden kontrol etmek için sayfayı yenile.');
    await audit(u.id, `ilan-${p.action}`, 'listing', Number(r.id));
    if (n.to === 'kaldirildi') {
      const ph = await sql.begin(async (tx) => {
        const rows = await tx`DELETE FROM photos WHERE listing_id = ${r.id} RETURNING storage_key, thumb_key`;
        await queueStorageDeletions(rows.flatMap((x) => [x.storage_key, x.thumb_key]), tx);
        return rows;
      });
      await removeStored(ph.flatMap((x) => [x.storage_key, x.thumb_key]));
    }
    if (n.to === 'satildi') after(async () => {
      const fs = await sql`SELECT user_id FROM favorites WHERE listing_id = ${r.id}`;
      await noticeMany(fs.map((f) => ({ userId: f.user_id, title: 'Favorindeki taşıt satıldı', body: r.title, href: `/ilan/${r.id}` })));
    });
    if (['durduruldu', 'satildi', 'kaldirildi'].includes(n.to)) {
      after(() => invalidatePhase3OnListingChange(Number(r.id), { closed: true }));
    }
    return { status: n.to, id: Number(r.id) };
  },
  'POST /me/listings/:id/photos': async ({ p, req, url }) => {
    const u = await requireUser(); const r = await own(p.id!, u);
    if (['satildi', 'kaldirildi'].includes(r.status)) bad('Bu ilanda fotoğraf değiştirilemez.');
    await limit('foto', u.id, 200, 3600); const s = await getSettings(); const [c] = await sql`SELECT count(*)::int AS n, coalesce(max(sort), -1)::int AS m FROM photos WHERE listing_id = ${r.id}`; if (c!.n >= s.maxPhotos) bad(`Bir ilana en fazla ${s.maxPhotos} fotoğraf eklenebilir.`);
    const rawAngle = url.searchParams.get('angle')?.trim() || null;
    const angleTag = rawAngle && VALID_ANGLE_SLUGS.has(rawAngle) ? rawAngle : null;
    const masked = url.searchParams.get('masked') === '1';
    const buf = Buffer.from(await req.arrayBuffer()); if (!buf.length || buf.length > 4_400_000) bad('Fotoğraf 4 MB’tan küçük olmalı.');
    const f = await storePhoto(buf);
    let ph: { id: string; status: ListingStatus; rawStatus: ListingStatus };
    try {
      ph = await sql.begin<{ id: string; status: ListingStatus; rawStatus: ListingStatus }>(async (tx) => {
        await lockUserStorage(tx, u.id);
        const [current] = await tx`SELECT user_id, status, expires_at FROM listings WHERE id = ${r.id} FOR UPDATE` as { user_id: string; status: ListingStatus; expires_at: string | null }[];
        if (!current || current.user_id !== u.id) throw new HttpError(404, 'Bu ilan sana ait değil.');
        if (['satildi', 'kaldirildi'].includes(current.status)) throw new HttpError(409, 'Bu ilanda fotoğraf değiştirilemez.');
        const currentStatus = effectiveListingStatus(current.status, current.expires_at);
        const [count] = await tx`SELECT count(*)::int AS n, coalesce(max(sort), -1)::int AS m FROM photos WHERE listing_id = ${r.id}`;
        if (count!.n >= s.maxPhotos) throw new HttpError(409, `Bir ilana en fazla ${s.maxPhotos} fotoğraf eklenebilir.`);
        const [row] = await tx`INSERT INTO photos (listing_id, sort, url, thumb, storage_key, thumb_key, dhash, angle_tag, masked) VALUES (${r.id}, ${count!.m + 1}, ${f.url}, ${f.thumb}, ${f.key}, ${f.thumbKey}, ${f.dhash}, ${angleTag}, ${masked}) RETURNING id` as { id: string }[];
        if (!row) throw new Error('Fotoğraf kaydı oluşturulamadı.');
        return { id: String(row.id), status: currentStatus, rawStatus: current.status };
      });
    } catch (e) { await removeStored([f.key, f.thumbKey]); throw e; }
    if (['yayinda', 'durduruldu'].includes(ph.status) && process.env.REQUIRE_MANUAL_APPROVAL === '1') await sql`UPDATE listings SET status = 'incelemede', updated_at = now() WHERE id = ${r.id} AND status = ${ph.rawStatus}`;
    return { id: ph.id, url: f.url, thumb: f.thumb, alt: `${r.brand_name} ${r.series_name}`, angleTag, masked, version: 1 };
  },
  'PUT /me/listings/:id/photos': async ({ p, body }) => {
    const u = await requireUser(); const r = await own(p.id!, u); if (['satildi', 'kaldirildi'].includes(r.status)) bad('Bu ilanda fotoğraf değiştirilemez.');
    const status = effectiveListingStatus(r.status, r.expires_at);
    const { order } = await body(z.object({ order: z.array(z.uuid()).max(60) }));
    for (const [i, id] of order.entries()) await sql`UPDATE photos SET sort = ${i} WHERE id = ${id} AND listing_id = ${r.id}`;
    if (['yayinda', 'durduruldu'].includes(status) && process.env.REQUIRE_MANUAL_APPROVAL === '1') await sql`UPDATE listings SET status = 'incelemede', updated_at = now() WHERE id = ${r.id} AND status = ${r.status}`;
  },
  'DELETE /me/listings/:id/photos/:photo': async ({ p }) => {
    const u = await requireUser(); const r = await own(p.id!, u); if (['satildi', 'kaldirildi'].includes(r.status)) bad('Bu ilanda fotoğraf değiştirilemez.');
    const status = effectiveListingStatus(r.status, r.expires_at);
    const [c] = await sql`SELECT count(*)::int AS n FROM photos WHERE listing_id = ${r.id}`;
    if (['yayinda', 'durduruldu', 'incelemede'].includes(status) && c!.n <= 1) bad('Yayın veya inceleme devam ederken ilanda en az bir fotoğraf kalmalı. Önce yeni fotoğraf ekle.');
    const d = await sql.begin(async (tx) => {
      const rows = await tx`DELETE FROM photos WHERE id::text = ${p.photo!} AND listing_id = ${r.id} RETURNING storage_key, thumb_key`;
      await queueStorageDeletions(rows.flatMap((x) => [x.storage_key, x.thumb_key]), tx);
      return rows;
    });
    if (!d.length) return notFound('Fotoğraf bulunamadı.');
    if (['yayinda', 'durduruldu'].includes(status) && process.env.REQUIRE_MANUAL_APPROVAL === '1') await sql`UPDATE listings SET status = 'incelemede', updated_at = now() WHERE id = ${r.id} AND status = ${r.status}`;
    await removeStored(d.flatMap((x) => [x.storage_key, x.thumb_key]));
  },

  'POST /me/listings/:id/eids': async ({ p }) => {
    const u = await requireUser(); const r = await own(p.id!, u); if (!getCategory(r.category)!.eids) bad('Bu taşıt türünde yetki doğrulaması gerekmiyor.'); if (env.eids.mode === 'kapali') throw new HttpError(503, 'EİDS bağlantısı henüz açılmadı. İlanını doğrudan incelemeye gönderebilirsin.');
    if (!u.phoneVerified) bad('Önce telefonunu doğrula.'); if (!r.plate_enc) bad('Önce plakayı yaz.'); await limit('eids', u.id, 20, 3600);
    const state = `${r.id}.${Date.now()}`; const cookie = `eids=${state}.${mac(`eids:${u.id}:${state}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=1200${env.siteUrl.startsWith('https') ? '; Secure' : ''}`;
    return new Response(JSON.stringify({ url: env.eids.mode === 'deneme' ? '/api/eids/donus?yetkiKodu=DENEMEDENEMEDENEME00&durum=1' : loginUrl() }), { headers: { 'content-type': 'application/json', 'set-cookie': cookie } });
  },
  'GET /eids/donus': async ({ url, req }) => {
    const u = await requireUser(); const raw = /(?:^|;\s*)eids=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? ''; const [id, at, sig] = raw.split('.');
    const back = (m: string, ok = false) => new Response(null, { status: 303, headers: { location: `/ilan-ver?id=${Number(id) || ''}&eids=${ok ? 'tamam' : 'sorun'}&mesaj=${encodeURIComponent(m)}`, 'set-cookie': 'eids=; Path=/; Max-Age=0' } });
    if (!sig || !safeEqual(sig, mac(`eids:${u.id}:${id}.${at}`)) || Date.now() - Number(at) > 1200_000) return back('Doğrulama oturumu geçersiz. Yeniden başlat.');
    try {
      const r = await own(id!, u); const code = url.searchParams.get('yetkiKodu') ?? ''; if (!/^\w{10,40}$/.test(code)) return back('e-Devlet doğrulaması tamamlanmadı.');
      const who = await resolveUser(code, u.phone!, activeDealer(u)?.taxNo); await sql`UPDATE users SET eids_user_code = ${who.code}, identity_verified_at = now(), identity_checked_at = now(), first_name = ${who.first ?? u.firstName}, last_name = ${who.last ?? u.lastName} WHERE id = ${u.id}`;
      const a = await vehicleAuthority({ userCode: who.code, plate: decrypt(r.plate_enc)!, listingId: Number(r.id), taxNo: activeDealer(u)?.taxNo });
      if (!a) return back('Bu plaka için ilan yetkin görünmüyor. Taşıt sahibi e-Devlet’teki “Taşıt İlan Yetkilendirme” ekranından yetki vermeli.');
      if (a.year && a.year !== r.year) await sql`UPDATE listings SET year = ${a.year} WHERE id = ${r.id}`;
      await sql`UPDATE listings SET verification = 'dogrulandi', authority_until = ${a.until} WHERE id = ${r.id}`; await audit(u.id, 'eids-dogrulandi', 'listing', Number(r.id), { marka: a.brand, ticariAd: a.tradeName, yil: a.year, bitis: a.until });
      return back('İlan yetkin doğrulandı.', true);
    } catch (e) { return back(e instanceof HttpError ? e.message : 'Doğrulama tamamlanamadı.'); }
  },
};

async function priceDropNotice(id: number, from: number, to: number) {
  const l = await getListing(id); if (!l) return;
  const fs = await sql`SELECT user_id FROM favorites WHERE listing_id = ${id}`;
  const body = `${l.title}: ${from.toLocaleString('tr-TR')} TL yerine ${to.toLocaleString('tr-TR')} TL`;
  const href = `/ilan/${id}`;
  await noticeMany(fs.map((f) => ({ userId: f.user_id, title: 'Favorindeki ilanın fiyatı düştü', body, href, mail: true })));
  if (fs.length) {
    await pushToTargets({
      userIds: fs.map((f) => String(f.user_id)),
      payload: { title: 'Favorindeki aracın fiyatı düştü!', body, url: href },
    }).catch(() => {});
  }
  await notifyPriceDropRadar(id, from, to).catch(() => {});
}

export async function publish(id: number, staffId: string) {
  const [r] = await sql`SELECT user_id, title, authority_until FROM listings WHERE id = ${id} AND status = 'incelemede'`;
  if (!r) return bad('Bu ilan incelemede değil.');
  const [ownerRow] = await sql`SELECT ${userColumns()} FROM users u WHERE u.id = ${r.user_id} AND u.status = 'active'`;
  if (!ownerRow) return bad('İlan sahibinin aktif üyeliği bulunmuyor.');
  await assertPublishable(id, toUser(ownerRow));
  const s = await getSettings();
  const until = new Date(Math.min(Date.now() + s.listingDays * 86400_000, r.authority_until ? new Date(r.authority_until).getTime() : Infinity));
  const [was] = await sql`UPDATE listings l SET status = 'yayinda', published_at = coalesce(l.published_at, now()), expires_at = ${until}, updated_at = now() FROM (SELECT published_at FROM listings WHERE id = ${id}) o WHERE l.id = ${id} AND l.status = 'incelemede' RETURNING o.published_at AS before`;
  if (!was) return bad('İlanın durumu değişti. Yeniden inceleme kuyruğunu kontrol et.');
  await audit(staffId, 'ilan-onaylandi', 'listing', id); await notice(r.user_id, 'İlanın yayında', r.title, `/ilan/${id}`, true); if (!was.before) after(() => watchers(id));
}
