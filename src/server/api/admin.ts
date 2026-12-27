import 'server-only';
import { randomBytes } from 'node:crypto';
import { slugify } from '@/domain/text';
import { getCategory } from '@/domain/categories';
import { DEFAULT_MONETIZATION, validateMonetizationReady } from '@/domain/monetization';
import { isOperatorConfigured, OPERATOR_WARNING } from '@/domain/site';
import { sql } from '../db';
import { env } from '../env';
import { audit, bad, HttpError, limit, notFound, requireStaff, toDealer } from '../http';
import { listingColumns, listingFrom, toListing, valuation } from '../listings';
import { notice, send } from '../notify';
import { getSettings, setSetting, type Settings } from '../settings';
import { publish } from './listings';
import { t, z, type Routes } from './kit';

const like = (s: string) => `%${s.trim().replace(/[\\%_]/g, '\\$&')}%`;
const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  // Spreadsheet formülünü çalıştırabilecek hücreleri metin olarak nötralize et.
  if (/^\s*[=+\-@]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export const adminRoutes: Routes = {
  'GET /admin/summary': async () => {
    await requireStaff();
    const [n] = await sql`SELECT
      (SELECT count(*)::int FROM listings WHERE status = 'incelemede') AS queue,
      (SELECT count(*)::int FROM listings WHERE status = 'yayinda') AS live,
      (SELECT count(*)::int FROM buyer_requests WHERE status = 'acik') AS requests,
      (SELECT count(*)::int FROM users WHERE status = 'active') AS users,
      (SELECT count(*)::int FROM dealers WHERE status = 'beklemede') AS dealers,
      (SELECT count(*)::int FROM cases WHERE kind = 'sikayet' AND status <> 'kapandi') AS reports,
      (SELECT count(*)::int FROM cases WHERE kind = 'yasal' AND status <> 'kapandi') AS legal,
      (SELECT count(*)::int FROM cases WHERE kind = 'destek' AND status <> 'kapandi') AS support,
      (SELECT count(*)::int FROM outbox WHERE sent_at IS NULL) AS outbox`;
    const days = await sql`SELECT to_char(d, 'YYYY-MM-DD') AS day,
      (SELECT count(*)::int FROM listings WHERE (created_at AT TIME ZONE 'Europe/Istanbul')::date = d::date) AS listings,
      (SELECT count(*)::int FROM users WHERE (created_at AT TIME ZONE 'Europe/Istanbul')::date = d::date) AS users,
      (SELECT count(*)::int FROM messages WHERE (created_at AT TIME ZONE 'Europe/Istanbul')::date = d::date) AS messages
      FROM generate_series((now() AT TIME ZONE 'Europe/Istanbul')::date - 13, (now() AT TIME ZONE 'Europe/Istanbul')::date, interval '1 day') d`;
    const warnings = [
      !isOperatorConfigured() && OPERATOR_WARNING,
      !env.google.enabled && 'Google ile giriş için GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET ortam değişkenleri eklenmeli.',
      !env.smtp && 'E-posta bildirimi için SMTP_URL eklenebilir.',
      !env.sms.url && 'SMS doğrulaması için SMS_URL eklenebilir.',
    ].filter(Boolean);
    return { ...n, days, warnings };
  },

  // ——— A'dan Z'ye Veri & Pazar İstihbaratı
  'GET /admin/insights': async () => {
    await requireStaff(true);
    const [[totals], eventRows, topCategories, topBrands, topCities, unmetDemand, topValuations] = await Promise.all([
      sql`SELECT
        (SELECT count(*)::int FROM search_telemetry WHERE created_at > now() - interval '30 days') AS searches30d,
        (SELECT count(*)::int FROM search_telemetry WHERE result_count = 0 AND created_at > now() - interval '30 days') AS zero_searches30d,
        (SELECT count(*)::int FROM buyer_requests WHERE status = 'acik') AS open_requests,
        (SELECT count(*)::int FROM buyer_requests) AS total_requests,
        (SELECT count(*)::int FROM valuation_logs WHERE created_at > now() - interval '30 days') AS valuations30d,
        (SELECT count(*)::int FROM advisor_logs WHERE created_at > now() - interval '30 days') AS advisor30d`,
      sql`SELECT event, count(*)::int AS n FROM listing_events WHERE created_at > now() - interval '30 days' GROUP BY 1`,
      sql`SELECT category AS key, count(*)::int AS n FROM search_telemetry WHERE category <> '' AND created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      sql`SELECT brand AS key, count(*)::int AS n FROM search_telemetry WHERE brand <> '' AND created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      sql`SELECT city, count(*)::int AS n FROM search_telemetry WHERE city IS NOT NULL AND created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      sql`SELECT q, category, brand, count(*)::int AS n FROM search_telemetry WHERE result_count = 0 AND created_at > now() - interval '30 days' GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 15`,
      sql`SELECT category, brand, series, count(*)::int AS n, round(avg(year))::int AS avg_year FROM valuation_logs WHERE created_at > now() - interval '30 days' GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 12`,
    ]);
    return {
      totals: {
        searches30d: totals!.searches30d,
        zeroSearches30d: totals!.zero_searches30d,
        openRequests: totals!.open_requests,
        totalRequests: totals!.total_requests,
        valuations30d: totals!.valuations30d,
        advisor30d: totals!.advisor30d,
        events30d: Object.fromEntries(eventRows.map((r) => [r.event, r.n])),
      },
      topCategories,
      topBrands,
      topCities,
      unmetDemand,
      topValuations: topValuations.map((r) => ({ category: r.category, brand: r.brand, series: r.series, n: r.n, avgYear: r.avg_year })),
    };
  },

  // ——— Satıcı davetleri
  'GET /admin/invites': async () => {
    await requireStaff();
    return (await sql`SELECT i.*, l.title AS listing_title, l.status AS listing_status FROM invites i LEFT JOIN listings l ON l.id = i.listing_id ORDER BY i.created_at DESC LIMIT 300`).map((r) => ({ id: Number(r.id), token: r.token, sourceUrl: r.source_url, contactName: r.contact_name, note: r.note, prefill: r.prefill, status: r.status, listingId: r.listing_id ? Number(r.listing_id) : null, listingTitle: r.listing_title, listingStatus: r.listing_status, createdAt: r.created_at, openedAt: r.opened_at }));
  },
  'POST /admin/invites': async ({ body }) => {
    const a = await requireStaff(); await limit('davet', a.id, 300, 86400);
    const b = await body(z.object({
      sourceUrl: z.string().trim().max(500).refine((v) => !v || /^https?:\/\//i.test(v), 'Yalnız geçerli bir http/https bağlantısı yaz.').default(''), contactName: z.string().trim().max(120).default(''), note: z.string().trim().max(1000).default(''),
      prefill: z.object({ category: z.string().default(''), brand: z.string().default(''), series: z.string().default(''), brandName: z.string().default(''), seriesName: z.string().default(''), year: z.number().int().nullable().default(null), price: z.number().int().nullable().default(null), usage: z.number().int().nullable().default(null), city: z.number().int().default(0), district: z.string().default('') }).partial().default({}),
    }));
    if (b.prefill.category && !getCategory(b.prefill.category)) bad('Kategori geçersiz.');
    const token = randomBytes(18).toString('base64url');
    const [r] = await sql`INSERT INTO invites (token, created_by, source_url, contact_name, note, prefill) VALUES (${token}, ${a.id}, ${b.sourceUrl}, ${b.contactName}, ${b.note}, ${sql.json(b.prefill as never)}) RETURNING id`;
    await audit(a.id, 'davet-olusturuldu', 'invite', Number(r!.id));
    return { id: Number(r!.id), token, url: `${env.siteUrl}/davet/${token}` };
  },
  'DELETE /admin/invites/:id': async ({ p }) => { const a = await requireStaff(); await sql`DELETE FROM invites WHERE id = ${Number(p.id) || 0} AND listing_id IS NULL`; await audit(a.id, 'davet-silindi', 'invite', p.id!); },

  'GET /admin/requests': async ({ url }) => {
    await requireStaff(true);
    const st = url.searchParams.get('durum') ?? '';
    const rows = await sql`SELECT * FROM buyer_requests WHERE ${st && st !== 'hepsi' ? sql`status = ${st}` : sql`true`} ORDER BY (status = 'acik') DESC, created_at DESC LIMIT 200`;
    return rows.map((r) => ({
      id: Number(r.id), realm: r.realm, category: r.category, brand: r.brand, series: r.series, brandName: r.brand_name, seriesName: r.series_name,
      yearMin: r.year_min, yearMax: r.year_max, budgetMax: r.budget_max ? Number(r.budget_max) : null, kmMax: r.km_max,
      fuel: r.fuel, gear: r.gear, city: r.city, district: r.district, notes: r.notes,
      contactName: r.contact_name, contactPhone: r.contact_phone, contactEmail: r.contact_email, status: r.status, createdAt: r.created_at,
    }));
  },

  'POST /admin/requests/:id': async ({ p, body }) => {
    const a = await requireStaff(true);
    const b = await body(z.object({ status: z.enum(['acik', 'eslesti', 'kapandi']) }));
    const [r] = await sql`UPDATE buyer_requests SET status = ${b.status} WHERE id = ${Number(p.id) || 0} RETURNING id`;
    if (!r) return notFound();
    await audit(a.id, `talep-${b.status}`, 'buyer_request', p.id!);
  },

  'GET /admin/export': async ({ url }) => {
    const a = await requireStaff(true);
    await limit('veri-disa-aktar', a.id, 30, 3600);
    const tur = url.searchParams.get('tur') ?? 'hepsi';
    if (!['hepsi', 'ilanlar', 'talepler', 'aramalar'].includes(tur)) bad('Desteklenmeyen dışa aktarma türü.');
    await audit(a.id, 'veri-disa-aktarildi', 'export', tur);

    if (tur === 'talepler') {
      const rows = await sql`SELECT id, created_at, status, realm, category, brand_name, series_name, year_min, year_max, budget_max, km_max, fuel, gear, city, district, contact_name, contact_phone, contact_email, notes FROM buyer_requests ORDER BY id DESC LIMIT 5000`;
      const csv = ['\uFEFFid;tarih;durum;tur;kategori;marka;seri;yil_min;yil_max;butce_max;km_max;yakit;vites;il;ilce;ad_soyad;telefon;eposta;not', ...rows.map((r) => [r.id, new Date(r.created_at).toISOString(), r.status, r.realm, r.category, r.brand_name, r.series_name, r.year_min, r.year_max, r.budget_max, r.km_max, r.fuel, r.gear, r.city, r.district, r.contact_name, r.contact_phone, r.contact_email, r.notes].map(csvCell).join(';'))].join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="alici-talepleri.csv"' } });
    }
    if (tur === 'aramalar') {
      const rows = await sql`SELECT id, created_at, q, realm, category, brand, series, city, price_max, result_count FROM search_telemetry ORDER BY id DESC LIMIT 10000`;
      const csv = ['\uFEFFid;tarih;metin;tur;kategori;marka;seri;il;fiyat_max;sonuc_sayisi', ...rows.map((r) => [r.id, new Date(r.created_at).toISOString(), r.q, r.realm, r.category, r.brand, r.series, r.city, r.price_max, r.result_count].map(csvCell).join(';'))].join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="arama-verileri.csv"' } });
    }
    if (tur === 'ilanlar') {
      const rows = await sql`SELECT id, status, created_at, published_at, category, brand_name, series_name, model_name, year, usage, price, city, district, seller_type, views, favorites, title FROM listings ORDER BY id DESC LIMIT 10000`;
      const csv = ['\uFEFFid;durum;olusturma;yayin;kategori;marka;seri;model;yil;kullanim;fiyat;il;ilce;kimden;goruntuleme;favori;baslik', ...rows.map((r) => [r.id, r.status, new Date(r.created_at).toISOString(), r.published_at ? new Date(r.published_at).toISOString() : '', r.category, r.brand_name, r.series_name, r.model_name, r.year, r.usage, r.price, r.city, r.district, r.seller_type, r.views, r.favorites, r.title].map(csvCell).join(';'))].join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="ilan-verileri.csv"' } });
    }

    const [listings, requests, searches, valuations, advisor, events, users, dealers] = await Promise.all([
      sql`SELECT id, status, category, realm, brand, series, brand_name, series_name, model_name, title, price, year, usage, city, district, seller_type, attrs, panels, views, favorites, created_at, published_at FROM listings ORDER BY id DESC LIMIT 5000`,
      sql`SELECT * FROM buyer_requests ORDER BY id DESC LIMIT 5000`,
      sql`SELECT * FROM search_telemetry ORDER BY id DESC LIMIT 5000`,
      sql`SELECT * FROM valuation_logs ORDER BY id DESC LIMIT 5000`,
      sql`SELECT * FROM advisor_logs ORDER BY id DESC LIMIT 2000`,
      sql`SELECT * FROM listing_events ORDER BY id DESC LIMIT 5000`,
      sql`SELECT id, first_name, last_name, email, phone, role, status, (google_sub IS NOT NULL) AS google_ile, email_verified_at, phone_verified_at, created_at FROM users WHERE status <> 'deleted' ORDER BY created_at DESC LIMIT 5000`,
      sql`SELECT id, slug, type, trade_name, legal_name, license_no, city, district, phone, status, created_at FROM dealers ORDER BY created_at DESC LIMIT 1000`,
    ]);
    return new Response(JSON.stringify({ hazirlandi: new Date().toISOString(), ilanlar: listings, aliciTalepleri: requests, aramalar: searches, degerlemeler: valuations, oneriTercihleri: advisor, ilanEtkilesimleri: events, uyeler: users, galeriler: dealers }, null, 2), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="2el-araba-tum-veriler.json"' },
    });
  },

  'GET /admin/listings': async ({ url }) => {
    await requireStaff(); const s = url.searchParams.get('durum') ?? 'incelemede'; const q = url.searchParams.get('q') ?? ''; const page = Math.max(1, Number(url.searchParams.get('sayfa')) || 1);
    const rows = await sql`SELECT ${listingColumns()}, u.email AS owner_email, u.phone AS owner_phone, (SELECT count(*)::int FROM cases c WHERE c.listing_id = l.id AND c.status <> 'kapandi') AS open_cases FROM ${listingFrom()} WHERE ${s === 'hepsi' ? sql`true` : sql`l.status = ${s}`} AND ${q ? (/^\d+$/.test(q) ? sql`l.id = ${Number(q)}` : sql`(l.title ILIKE ${like(q)} OR u.email ILIKE ${like(q)})`) : sql`true`} ORDER BY l.updated_at ${s === 'incelemede' ? sql`ASC` : sql`DESC`} LIMIT 30 OFFSET ${(page - 1) * 30}`;
    return Promise.all(rows.map(async (r) => { const l = toListing(r, { owner: true }); const v = s === 'incelemede' ? await valuation(l) : null; return { listing: l, email: r.owner_email, phone: r.owner_phone, openCases: r.open_cases, market: v?.mid ?? null }; }));
  },
  'POST /admin/listings/:id/approve': async ({ p }) => { const a = await requireStaff(); await publish(Number(p.id) || 0, a.id); },
  'POST /admin/listings/:id/reject': async ({ p, body }) => { const a = await requireStaff(); const b = await body(z.object({ reason: t.text(5, 500, 'Gerekçe'), remove: z.boolean().default(false) })); const [r] = await sql`UPDATE listings SET status = ${b.remove ? 'kaldirildi' : 'reddedildi'}, reject_reason = ${b.reason}, updated_at = now() WHERE id = ${Number(p.id) || 0} RETURNING user_id, title`; if (!r) return notFound(); await audit(a.id, b.remove ? 'ilan-kaldirildi' : 'ilan-geri-gonderildi', 'listing', p.id!, { gerekce: b.reason }); await notice(r.user_id, b.remove ? 'İlanın kaldırıldı' : 'İlanında düzeltme gerekiyor', `${r.title}\nGerekçe: ${b.reason}`, b.remove ? '/hesabim' : `/ilan-ver?id=${p.id}`, true); },

  'GET /admin/users': async ({ url }) => { await requireStaff(); const q = url.searchParams.get('q') ?? ''; return (await sql`SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.role, u.status, u.created_at, u.email_verified_at, u.phone_verified_at, u.identity_verified_at, (u.google_sub IS NOT NULL) AS has_google, (SELECT count(*)::int FROM listings l WHERE l.user_id = u.id AND l.status = 'yayinda') AS live FROM users u WHERE u.status <> 'deleted' AND ${q ? sql`(u.email ILIKE ${like(q)} OR u.phone ILIKE ${like(q)} OR (u.first_name || ' ' || u.last_name) ILIKE ${like(q)})` : sql`true`} ORDER BY u.created_at DESC LIMIT 100`).map((u) => ({ id: u.id, name: `${u.first_name} ${u.last_name}`, email: u.email, phone: u.phone, role: u.role, status: u.status, createdAt: u.created_at, emailVerified: !!u.email_verified_at, phoneVerified: !!u.phone_verified_at, identityVerified: !!u.identity_verified_at, hasGoogle: !!u.has_google, live: u.live })); },
  'POST /admin/users/:id': async ({ p, body }) => {
    const b = await body(z.object({ action: z.enum(['askiya-al', 'ac', 'moderator', 'uye']), reason: z.string().trim().max(500).default('') })); const a = await requireStaff(b.action === 'moderator' || b.action === 'uye'); if (p.id === a.id) bad('Kendi üyeliğinde bu işlemi yapamazsın.');
    const [u] = await sql`SELECT role FROM users WHERE id::text = ${p.id!}`; if (!u) return notFound(); if (u.role === 'admin') throw new HttpError(403, 'Yönetici üyeliği buradan değiştirilemez.');
    if (b.action === 'askiya-al') { if (b.reason.length < 5) bad('Gerekçe yaz.'); await sql`UPDATE users SET status = 'suspended', suspend_reason = ${b.reason} WHERE id::text = ${p.id!}`; await sql`DELETE FROM sessions WHERE user_id::text = ${p.id!}`; await sql`UPDATE listings SET status = 'durduruldu' WHERE user_id::text = ${p.id!} AND status IN ('yayinda','incelemede')`; }
    else if (b.action === 'ac') await sql`UPDATE users SET status = 'active', suspend_reason = NULL WHERE id::text = ${p.id!} AND status = 'suspended'`; else await sql`UPDATE users SET role = ${b.action === 'moderator' ? 'moderator' : 'user'} WHERE id::text = ${p.id!}`;
    await audit(a.id, `uye-${b.action}`, 'user', p.id!, { gerekce: b.reason });
  },

  'GET /admin/dealers': async () => { await requireStaff(); return (await sql`SELECT d.*, u.email FROM dealers d JOIN users u ON u.id = d.user_id ORDER BY (d.status = 'beklemede') DESC, d.license_checked_at NULLS FIRST LIMIT 200`).map((d) => ({ ...toDealer(d, true), email: d.email })); },
  'POST /admin/dealers/:id': async ({ p, body }) => {
    const a = await requireStaff(); const b = await body(z.object({ action: z.enum(['onayla', 'reddet', 'askiya-al', 'kontrol']), note: z.string().trim().max(500).default('') })); if (['reddet', 'askiya-al'].includes(b.action) && b.note.length < 5) bad('Gerekçe yaz.');
    const st = { onayla: 'onayli', reddet: 'reddedildi', 'askiya-al': 'askida', kontrol: null }[b.action]; const [d] = await sql`UPDATE dealers SET status = coalesce(${st}, status), note = ${b.note || null}, license_checked_at = CASE WHEN ${['onayla', 'kontrol'].includes(b.action)} THEN now() ELSE license_checked_at END WHERE id::text = ${p.id!} RETURNING id, user_id, trade_name, type`; if (!d) return notFound();
    if (['askiya-al', 'reddet'].includes(b.action)) await sql`UPDATE listings SET status = 'durduruldu' WHERE dealer_id = ${d.id} AND status IN ('yayinda','incelemede')`; await audit(a.id, `isletme-${b.action}`, 'dealer', d.id, { not: b.note });
    if (b.action !== 'kontrol') await notice(d.user_id, { onayla: 'İşletme üyeliğin onaylandı', reddet: 'İşletme başvurun geri gönderildi', 'askiya-al': 'İşletme üyeliğin askıya alındı' }[b.action], b.note || d.trade_name, '/hesabim', true);
  },

  'GET /admin/cases': async ({ url }) => { await requireStaff(); return (await sql`SELECT c.*, l.title AS listing_title, l.status AS listing_status FROM cases c LEFT JOIN listings l ON l.id = c.listing_id WHERE c.kind = ${url.searchParams.get('tur') ?? 'sikayet'} ORDER BY (c.status = 'kapandi'), c.created_at LIMIT 200`).map((c) => ({ id: Number(c.id), kind: c.kind, listingId: c.listing_id ? Number(c.listing_id) : null, listingTitle: c.listing_title, listingStatus: c.listing_status, name: c.name, email: c.email, phone: c.phone, subject: c.subject, body: c.body, url: c.url, status: c.status, resolution: c.resolution, at: c.created_at, closedAt: c.closed_at })); },
  'POST /admin/cases/:id': async ({ p, body }) => { const a = await requireStaff(); const b = await body(z.object({ status: z.enum(['islemde', 'kapandi']), resolution: z.string().trim().max(2000).default(''), reply: z.boolean().default(false) })); if (b.status === 'kapandi' && b.resolution.length < 5) bad('Sonucu yaz.'); const [c] = await sql`UPDATE cases SET status = ${b.status}, resolution = ${b.resolution}, handled_by = ${a.id}, closed_at = ${b.status === 'kapandi' ? new Date() : null} WHERE id = ${Number(p.id) || 0} RETURNING id, email, subject`; if (!c) return notFound(); await audit(a.id, `basvuru-${b.status}`, 'case', p.id!, { sonuc: b.resolution }); if (b.reply && c.email) await send('email', c.email, `Başvurun hakkında (no ${c.id}): ${c.subject}`, b.resolution); },

  'GET /admin/catalog': async ({ url }) => { await requireStaff(); const parent = Number(url.searchParams.get('ust')) || null; return (await sql`SELECT c.id, c.name, c.slug, c.active, (SELECT count(*)::int FROM catalog x WHERE x.parent_id = c.id) AS children FROM catalog c WHERE category = ${url.searchParams.get('kategori') ?? 'otomobil'} AND parent_id IS NOT DISTINCT FROM ${parent} ORDER BY name COLLATE "tr-x-icu"`).map((r) => ({ ...r, id: Number(r.id) })); },
  'POST /admin/catalog': async ({ body }) => {
    const a = await requireStaff(); const b = await body(z.object({ category: z.string().refine((c) => !!getCategory(c)), parentId: t.id.nullable(), names: z.string().max(60_000) })); let level = 1; if (b.parentId) { const [r] = await sql`SELECT level FROM catalog WHERE id = ${b.parentId} AND category = ${b.category}`; if (!r || r.level >= 3) return notFound(); level = r.level + 1; }
    const names = [...new Set(b.names.split('\n').map((s) => s.trim()).filter((s) => s && s.length <= 80))]; if (!names.length) bad('En az bir ad yaz.');
    const r = await sql`INSERT INTO catalog ${sql(names.map((name) => ({ category: b.category, parent_id: b.parentId, level, name, slug: slugify(name) })))} ON CONFLICT DO NOTHING RETURNING id`; await audit(a.id, 'katalog-eklendi', 'catalog', b.parentId ?? b.category, { adet: r.length }); return { added: r.length };
  },
  'PATCH /admin/catalog/:id': async ({ p, body }) => { const a = await requireStaff(); const b = await body(z.object({ name: t.text(1, 80, 'Ad').optional(), active: z.boolean().optional() })); await sql`UPDATE catalog SET name = coalesce(${b.name ?? null}, name), active = coalesce(${b.active ?? null}, active) WHERE id = ${Number(p.id) || 0}`; await audit(a.id, 'katalog-degisti', 'catalog', p.id!, b); },

  'GET /admin/settings': async () => { await requireStaff(true); return getSettings(true); },
  'PUT /admin/settings': async ({ body }) => {
    const a = await requireStaff(true);
    const b = await body(z.object({
      newVehicleRuleUntil: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Tarih geçersiz.'),
      listingDays: z.number().int().min(7).max(180),
      announcement: z.string().trim().max(200),
      maxPhotos: z.number().int().min(5).max(50),
      monetizationEnabled: z.boolean().optional(),
      featuredListingTry: z.number().int().min(0).max(500_000).optional(),
      dealerProMonthlyTry: z.number().int().min(0).max(500_000).optional(),
      dealerEnterpriseMonthlyTry: z.number().int().min(0).max(1_000_000).optional(),
      buyerLeadPackTry: z.number().int().min(0).max(500_000).optional(),
      partnerLeadsEnabled: z.boolean().optional(),
    }));
    const current = await getSettings(true);
    const merged = { ...DEFAULT_MONETIZATION, ...current, ...b };
    const monetizationErr = validateMonetizationReady(merged);
    if (monetizationErr) bad(monetizationErr);
    for (const [k, v] of Object.entries(b)) if (v !== undefined) await setSetting(k as keyof Settings, v);
    await audit(a.id, 'ayar-degisti', 'settings', 'site', b);
  },
  'GET /admin/audit': async () => { await requireStaff(true); return (await sql`SELECT a.*, u.email FROM audit a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 200`).map((r) => ({ id: Number(r.id), at: r.at, actor: r.email ?? 'sistem', action: r.action, entity: r.entity, entityId: r.entity_id, meta: r.meta, ip: r.ip })); },
  'GET /admin/access-log': async ({ url }) => { const a = await requireStaff(true); await limit('kayit-indir', a.id, 30, 3600); const day = url.searchParams.get('gun') ?? ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) bad('Gün seç.'); const rows = await sql`SELECT id, at, ip, port, method, path, status, user_id FROM access_log WHERE at >= ${day}::date AND at < ${day}::date + 1 ORDER BY id`; const [seal] = await sql`SELECT hash, previous FROM access_seals WHERE day = ${day}`; await audit(a.id, 'islem-kaydi-indirildi', 'access_log', day, { satir: rows.length }); return new Response([`# ${day} (UTC), ${rows.length} satır, sha256: ${seal?.hash ?? 'henüz mühürlenmedi'}, önceki: ${seal?.previous ?? '-'}`, 'id;zaman;ip;port;yontem;adres;sonuc;uye', ...rows.map((r) => [r.id, new Date(r.at).toISOString(), r.ip, r.port ?? '', r.method, r.path, r.status, r.user_id ?? ''].map(csvCell).join(';'))].join('\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="islem-kaydi-${day}.csv"` } }); },
};
