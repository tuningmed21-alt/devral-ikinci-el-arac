import 'server-only';
/**
 * Faz 2 sunucu uçları:
 * - 03: Arabamı Kim Almak İstiyor? (satıcı talep özeti, ilan önerisi, alıcı kabul/red/engel/izin iptali)
 * - 11: Satılık Değil Ama Teklife Açığım (garaj teklif ayarı, anonim eşleşme, özel ilgi kutusu)
 * - 13: Bütçemi Biraz Artırsam Ne Alabilirim? (filtreleri koruyarak üst bütçe bandındaki yeni gerçek ilanlar)
 */
import { getAttr, optLabel } from '@/domain/attributes';
import {
  budgetStretchSteps,
  buildAnonymousDemandSummary,
  evaluateDemandMatch,
  garageLocationLabel,
  type DemandRequestRow,
  type VehicleSpec,
} from '@/domain/demand-match';
import { parseQuery } from '@/domain/query';
import { formatPrice, nf } from '@/domain/text';
import { sql } from '../db';
import { audit, bad, currentUser, limit, notFound, requestInfo, requireUser } from '../http';
import { listingColumns, listingFrom, publicDealerVisible, toListing, whereFor } from '../listings';
import { notice } from '../notify';
import { mac, newToken } from '../security';
import { t, z, type Routes } from './kit';

function toDemandRow(r: Record<string, any>): DemandRequestRow {
  const buyerKey = r.user_id
    ? `u:${r.user_id}`
    : `g:${mac(String(r.contact_email || r.contact_phone || r.id)).slice(0, 16)}`;
  return {
    id: Number(r.id),
    userId: (r.user_id as string | null) ?? null,
    buyerKey,
    category: String(r.category ?? ''),
    brand: String(r.brand ?? ''),
    series: String(r.series ?? ''),
    brandName: String(r.brand_name ?? ''),
    seriesName: String(r.series_name ?? ''),
    budgetMax: r.budget_max !== null ? Number(r.budget_max) : null,
    yearMin: r.year_min !== null ? Number(r.year_min) : null,
    yearMax: r.year_max !== null ? Number(r.year_max) : null,
    kmMax: r.km_max !== null ? Number(r.km_max) : null,
    fuel: String(r.fuel ?? ''),
    gear: String(r.gear ?? ''),
    city: r.city !== null ? Number(r.city) : null,
    allowSellerMatch: Boolean(r.allow_seller_match),
    consentRevokedAt: r.consent_revoked_at ? new Date(r.consent_revoked_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

async function activeConsentedRequests(category: string): Promise<DemandRequestRow[]> {
  const rows = await sql`
    SELECT id, user_id, category, brand, series, brand_name, series_name,
           budget_max, year_min, year_max, km_max, fuel, gear, city,
           contact_email, contact_phone, allow_seller_match, consent_revoked_at, created_at
    FROM buyer_requests
    WHERE status IN ('acik', 'eslesti')
      AND allow_seller_match = true
      AND consent_revoked_at IS NULL
      AND (category = '' OR category = ${category})
    ORDER BY created_at DESC
    LIMIT 2000
  `;
  return rows.map((r) => toDemandRow(r));
}

async function blockedSet(userId: string): Promise<Set<string>> {
  const rows = await sql`
    SELECT CASE WHEN user_id = ${userId} THEN blocked_id ELSE user_id END AS other_id
    FROM blocks WHERE user_id = ${userId} OR blocked_id = ${userId}
  `;
  return new Set(rows.map((x) => String(x.other_id)));
}

export const phase2Routes: Routes = {
  // ——— 03: Satıcı kendi ilanı için izinli anonim alıcı taleplerini görür
  'GET /me/listings/:id/demand': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT * FROM listings WHERE id = ${id} AND user_id = ${u.id}`;
    if (!l) return notFound('Bu ilan sana ait değil veya kaldırılmış.');

    const spec: VehicleSpec = {
      category: l.category,
      brand: l.brand,
      series: l.series,
      year: l.year,
      usage: l.usage,
      price: Number(l.price) || null,
      city: l.city || null,
      fuel: typeof l.attrs?.yakit === 'string' ? l.attrs.yakit : null,
      gear: typeof l.attrs?.vites === 'string' ? l.attrs.vites : null,
    };

    const [reqs, propRows, blocked] = await Promise.all([
      activeConsentedRequests(l.category),
      sql`SELECT request_id, status FROM seller_match_proposals WHERE listing_id = ${id}`,
      blockedSet(u.id),
    ]);
    const propMap = new Map(propRows.map((x) => [Number(x.request_id), x.status as 'beklemede' | 'kabul' | 'red' | 'iptal']));
    return buildAnonymousDemandSummary(spec, u.id, reqs, propMap, blocked);
  },

  // ——— 03: Satıcı yayındaki ilanını izinli alıcı talebine önerir
  'POST /me/listings/:id/propose': async ({ p, body }) => {
    const u = await requireUser();
    await limit('talep-oneri', u.id, 10, 86400);
    const id = Number(p.id) || 0;
    const b = await body(z.object({
      requestId: t.id,
      message: z.string().trim().max(400).default(''),
    }));

    const [l] = await sql`SELECT id, user_id, title, price, status, expires_at FROM listings l WHERE l.id = ${id} AND l.user_id = ${u.id} AND l.status = 'yayinda' AND ${publicDealerVisible()}`;
    if (!l) return bad('Yalnızca yayındaki kendi ilanını önerebilirsin.');

    const [reqRow] = await sql`
      SELECT id, user_id, allow_seller_match, consent_revoked_at, status
      FROM buyer_requests WHERE id = ${b.requestId}
    `;
    if (!reqRow || !['acik', 'eslesti'].includes(reqRow.status)) return notFound('Talep aktif değil.');
    if (!reqRow.allow_seller_match || reqRow.consent_revoked_at) bad('Bu talep sahibi satıcı önerisi izni vermemiş veya iznini kaldırmış.');
    if (!reqRow.user_id) bad('Üyeliksiz taleplere doğrulanmış iletişim akışı olmadan doğrudan öneri gönderilemez.');
    if (reqRow.user_id === u.id) bad('Kendi talebine öneri gönderemezsin.');

    const blocked = await blockedSet(u.id);
    if (blocked.has(String(reqRow.user_id))) bad('Bu kullanıcıyla iletişim kapalı.');

    const [existing] = await sql`SELECT id, status FROM seller_match_proposals WHERE request_id = ${b.requestId} AND listing_id = ${id}`;
    if (existing) bad('Bu ilanı bu talebe zaten önerdin.');

    const [created] = await sql`
      INSERT INTO seller_match_proposals (request_id, listing_id, seller_id, message)
      VALUES (${b.requestId}, ${id}, ${u.id}, ${b.message})
      RETURNING id
    `;
    await notice(
      String(reqRow.user_id),
      'Aradığın taşıta uygun bir ilan önerildi',
      `${l.title} (${formatPrice(Number(l.price))}) — İncelemek ve kabul edersen mesajlaşmayı başlatmak için Hesabım > Taleplerim bölümüne bak.`,
      '/hesabim?bolum=aramalar',
      false,
    );
    await audit(u.id, 'talep-ilan-onerisi', 'seller_match_proposal', Number(created!.id), { listingId: id, requestId: b.requestId });
    return { id: Number(created!.id), status: 'beklemede' as const };
  },

  // ——— 03: Alıcının kendi talepleri ve kendisine gelen satıcı önerileri
  'GET /me/requests': async () => {
    const u = await requireUser();
    const reqs = await sql`
      SELECT id, category, brand, series, brand_name, series_name, budget_max, year_min, year_max, km_max,
             city, status, allow_seller_match, consent_revoked_at, created_at
      FROM buyer_requests
      WHERE user_id = ${u.id} AND radar_discount_pct = 0
      ORDER BY created_at DESC LIMIT 50
    `;
    const props = await sql`
      SELECT p.id, p.request_id, p.listing_id, p.message, p.status, p.thread_id, p.created_at,
             l.title, l.price, l.year, l.usage, l.city, l.district, l.status AS listing_status,
             (SELECT thumb FROM photos ph WHERE ph.listing_id = l.id ORDER BY sort LIMIT 1) AS thumb
      FROM seller_match_proposals p
      JOIN buyer_requests br ON br.id = p.request_id
      JOIN listings l ON l.id = p.listing_id
      WHERE br.user_id = ${u.id} AND p.status IN ('beklemede', 'kabul')
      ORDER BY p.created_at DESC LIMIT 60
    `;
    return {
      requests: reqs.map((r) => ({
        id: Number(r.id),
        category: r.category as string,
        brandName: (r.brand_name || r.brand) as string,
        seriesName: (r.series_name || r.series) as string,
        budgetMax: r.budget_max !== null ? Number(r.budget_max) : null,
        yearMin: r.year_min !== null ? Number(r.year_min) : null,
        yearMax: r.year_max !== null ? Number(r.year_max) : null,
        kmMax: r.km_max !== null ? Number(r.km_max) : null,
        city: r.city !== null ? Number(r.city) : null,
        status: r.status as string,
        allowSellerMatch: Boolean(r.allow_seller_match) && !r.consent_revoked_at,
        createdAt: new Date(r.created_at).toISOString(),
      })),
      proposals: props.map((x) => ({
        id: Number(x.id),
        requestId: Number(x.request_id),
        listingId: Number(x.listing_id),
        title: x.title as string,
        price: Number(x.price),
        year: Number(x.year),
        usage: x.usage !== null ? Number(x.usage) : null,
        city: Number(x.city),
        district: x.district as string,
        listingStatus: x.listing_status as string,
        thumb: (x.thumb as string | null) ?? '',
        message: x.message as string,
        status: x.status as string,
        threadId: (x.thread_id as string | null) ?? null,
        createdAt: new Date(x.created_at).toISOString(),
      })),
    };
  },

  // ——— 03: Alıcı satıcı eşleşme iznini açar veya geri çeker (geri çekilince bekleyen öneriler iptal olur)
  'POST /me/requests/:id/consent': async ({ p, body }) => {
    const u = await requireUser();
    const reqId = Number(p.id) || 0;
    const b = await body(z.object({ allowSellerMatch: z.boolean() }));
    const [row] = await sql`SELECT id FROM buyer_requests WHERE id = ${reqId} AND user_id = ${u.id}`;
    if (!row) return notFound('Talep bulunamadı.');
    if (b.allowSellerMatch) {
      await sql`
        UPDATE buyer_requests
        SET allow_seller_match = true, consent_revoked_at = NULL, unsubscribe_token = coalesce(unsubscribe_token, ${newToken()})
        WHERE id = ${reqId}
      `;
    } else {
      await sql.begin(async (tx) => {
        await tx`UPDATE buyer_requests SET allow_seller_match = false, consent_revoked_at = now() WHERE id = ${reqId}`;
        await tx`UPDATE seller_match_proposals SET status = 'iptal', responded_at = now() WHERE request_id = ${reqId} AND status = 'beklemede'`;
      });
    }
    return { ok: true, allowSellerMatch: b.allowSellerMatch };
  },

  // ——— 03: Alıcı kendisine önerilen ilanı kabul eder (mesajlaşma açılır), reddeder veya satıcıyı engeller
  'POST /me/proposals/:id/respond': async ({ p, body }) => {
    const u = await requireUser();
    const pid = Number(p.id) || 0;
    const b = await body(z.object({ action: z.enum(['kabul', 'red', 'engelle']) }));

    const [pr] = await sql`
      SELECT p.*, br.user_id AS buyer_id, br.allow_seller_match, br.consent_revoked_at,
             l.title, l.status AS listing_status, l.expires_at
      FROM seller_match_proposals p
      JOIN buyer_requests br ON br.id = p.request_id
      JOIN listings l ON l.id = p.listing_id
      WHERE p.id = ${pid} AND br.user_id = ${u.id}
    `;
    if (!pr) return notFound('Öneri bulunamadı.');
    if (pr.status !== 'beklemede') bad('Bu öneri zaten yanıtlanmış.');

    if (b.action === 'red' || b.action === 'engelle') {
      await sql.begin(async (tx) => {
        await tx`UPDATE seller_match_proposals SET status = 'red', responded_at = now() WHERE id = ${pid}`;
        if (b.action === 'engelle') {
          await tx`INSERT INTO blocks (user_id, blocked_id) VALUES (${u.id}, ${pr.seller_id}) ON CONFLICT DO NOTHING`;
        }
      });
      return { ok: true, status: 'red', threadId: null };
    }

    if (!pr.allow_seller_match || pr.consent_revoked_at) bad('Eşleşme izni kapalı olduğu için kabul edilemez.');
    if (pr.listing_status !== 'yayinda') bad('Önerilen ilan artık yayında değil.');
    const blocked = await blockedSet(u.id);
    if (blocked.has(String(pr.seller_id))) bad('Bu satıcıyla iletişim kapalı.');

    const initialText = pr.message
      ? `Talep önerisi kabul edildi. Satıcı notu: ${pr.message}`
      : 'Önerdiğin ilanı inceledim, detayları konuşabiliriz.';

    const threadId = await sql.begin<string>(async (tx) => {
      const [th] = await tx`
        INSERT INTO threads (listing_id, buyer_id, seller_id, last_body)
        VALUES (${pr.listing_id}, ${u.id}, ${pr.seller_id}, ${initialText.slice(0, 140)})
        ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_at = now(), last_body = excluded.last_body
        RETURNING id
      `;
      await tx`INSERT INTO messages (thread_id, sender_id, body) VALUES (${th!.id}, ${u.id}, ${initialText})`;
      await tx`UPDATE seller_match_proposals SET status = 'kabul', thread_id = ${th!.id}, responded_at = now() WHERE id = ${pid}`;
      return String(th!.id);
    });

    await notice(String(pr.seller_id), 'İlan önerin kabul edildi', `${pr.title}: Alıcı seninle mesajlaşmayı başlattı.`, `/mesajlar?g=${threadId}`);
    return { ok: true, status: 'kabul', threadId };
  },

  // ——— 11: Garaj taşıtı için "Satılık Değil Ama Teklife Açığım" ayarı (varsayılan kapalı, ilan oluşturmaz)
  'PATCH /me/garage/:id/offers': async ({ p, body }) => {
    const u = await requireUser();
    const b = await body(z.object({
      openToOffers: z.boolean(),
      city: z.number().int().min(1).max(81).nullable().optional(),
      minExpectedPrice: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
      shareFields: z.object({
        brandSeries: z.boolean().default(true),
        year: z.boolean().default(true),
        usage: z.boolean().default(true),
        region: z.boolean().default(true),
      }).optional(),
    }));
    const [g] = await sql`SELECT id FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');
    await sql`
      UPDATE garage
      SET open_to_offers = ${b.openToOffers},
          city = ${b.city !== undefined ? b.city : sql`city`},
          min_expected_price = ${b.minExpectedPrice !== undefined ? b.minExpectedPrice : sql`min_expected_price`},
          offer_share_fields = ${b.shareFields ? sql.json(b.shareFields as never) : sql`offer_share_fields`}
      WHERE id = ${g.id}
    `;
    await audit(u.id, b.openToOffers ? 'garaj-teklife-acildi' : 'garaj-teklife-kapandi', 'garage', g.id);
    return { ok: true, openToOffers: b.openToOffers };
  },

  // ——— 11: Garaj sahibinin eşleşen anonim alıcı sayısı + özel ilgi/teklif kutusu
  'GET /me/garage/:id/inquiries': async ({ p }) => {
    const u = await requireUser();
    const [g] = await sql`SELECT * FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');

    const spec: VehicleSpec = {
      category: String(g.data?.category ?? ''),
      brand: String(g.data?.brand ?? ''),
      series: String(g.data?.series ?? ''),
      year: Number(g.data?.year ?? 0),
      usage: g.data?.usage ?? null,
      price: g.min_expected_price ? Number(g.min_expected_price) : null,
      city: g.city ? Number(g.city) : null,
      fuel: typeof g.data?.attrs?.yakit === 'string' ? g.data.attrs.yakit : null,
      gear: typeof g.data?.attrs?.vites === 'string' ? g.data.attrs.vites : null,
    };

    const [reqs, blocked, inquiries] = await Promise.all([
      activeConsentedRequests(spec.category),
      blockedSet(u.id),
      sql`
        SELECT i.id, i.offer_price, i.message, i.status, i.created_at, i.request_id,
               u2.first_name, u2.last_name
        FROM garage_offer_inquiries i
        JOIN users u2 ON u2.id = i.buyer_id
        WHERE i.garage_id = ${g.id} AND i.owner_id = ${u.id}
        ORDER BY i.created_at DESC LIMIT 50
      `,
    ]);

    const demand = buildAnonymousDemandSummary(spec, u.id, reqs, new Map(), blocked);
    return {
      openToOffers: Boolean(g.open_to_offers),
      city: g.city ? Number(g.city) : null,
      minExpectedPrice: g.min_expected_price ? Number(g.min_expected_price) : null,
      shareFields: g.offer_share_fields ?? { brandSeries: true, year: true, usage: true, region: true },
      matchedBuyerCount: demand.uniqueBuyerCount,
      inquiries: inquiries.map((x) => ({
        id: Number(x.id),
        offerPrice: x.offer_price !== null ? Number(x.offer_price) : null,
        message: x.message as string,
        status: x.status as string,
        buyerInitials: `${String(x.first_name).charAt(0)}. ${String(x.last_name).charAt(0)}.`,
        createdAt: new Date(x.created_at).toISOString(),
      })),
    };
  },

  // ——— 11: Garaj sahibi özel ilgi teklifini kabul/red/kapat/şikayet eder
  'POST /me/garage/:id/inquiries/:inquiryId/respond': async ({ p, body }) => {
    const u = await requireUser();
    const inqId = Number(p.inquiryId) || 0;
    const b = await body(z.object({
      action: z.enum(['kabul', 'red', 'kapat', 'sikayet']),
      reason: z.string().trim().max(400).optional().default(''),
    }));
    const [inq] = await sql`
      SELECT i.*, g.data FROM garage_offer_inquiries i JOIN garage g ON g.id = i.garage_id
      WHERE i.id = ${inqId} AND i.garage_id::text = ${p.id!} AND i.owner_id = ${u.id}
    `;
    if (!inq) return notFound('Özel teklif bulunamadı.');
    const nextStatus = b.action === 'kapat' ? 'kapandi' : b.action;
    await sql`UPDATE garage_offer_inquiries SET status = ${nextStatus}, updated_at = now() WHERE id = ${inqId}`;
    if (b.action === 'sikayet') {
      await sql`
        INSERT INTO cases (kind, user_id, name, email, subject, body)
        VALUES ('sikayet', ${u.id}, ${`${u.firstName} ${u.lastName}`}, ${u.email}, 'Garaj özel teklif şikâyeti', ${b.reason || 'Uygunsuz garaj teklif bildirimi.'})
      `;
    }
    const vName = `${inq.data?.brandName ?? ''} ${inq.data?.seriesName ?? ''}`.trim() || 'Garaj aracı';
    if (b.action === 'kabul') {
      await notice(String(inq.buyer_id), 'Garaj sahibi teklifine olumlu döndü', `${vName}: Sahibi ilgini onayladı; satışa geçerse normal ilan kontrolleriyle buradan paylaşılacak.`, '/hesabim?bolum=aramalar');
    } else if (b.action === 'red') {
      await notice(String(inq.buyer_id), 'Garaj teklifin kabul edilmedi', `${vName} sahibi şu an bu teklifi değerlendirmiyor.`, '/hesabim?bolum=aramalar');
    }
    return { ok: true, status: nextStatus };
  },

  // ——— 11: Alıcı kendi aktif talebine uyan "Teklife açık" anonim garaj araçlarını görür (PII/plaka/belge sıfır!)
  'GET /me/requests/:id/garage-matches': async ({ p }) => {
    const u = await requireUser();
    const reqId = Number(p.id) || 0;
    const [reqRow] = await sql`SELECT * FROM buyer_requests WHERE id = ${reqId} AND user_id = ${u.id}`;
    if (!reqRow) return notFound('Talep bulunamadı.');
    const demandReq = toDemandRow({ ...reqRow, allow_seller_match: true, consent_revoked_at: null });

    const [rows, blocked, sent] = await Promise.all([
      sql`SELECT id, user_id, data, offer_share_fields, city, min_expected_price FROM garage WHERE open_to_offers = true AND user_id <> ${u.id} LIMIT 300`,
      blockedSet(u.id),
      sql`SELECT garage_id, status FROM garage_offer_inquiries WHERE buyer_id = ${u.id}`,
    ]);
    const sentMap = new Map(sent.map((x) => [String(x.garage_id), x.status as string]));

    const matched = rows.filter((g) => {
      if (blocked.has(String(g.user_id))) return false;
      const spec: VehicleSpec = {
        category: String(g.data?.category ?? ''),
        brand: String(g.data?.brand ?? ''),
        series: String(g.data?.series ?? ''),
        year: Number(g.data?.year ?? 0),
        usage: g.data?.usage ?? null,
        price: g.min_expected_price ? Number(g.min_expected_price) : null,
        city: g.city ? Number(g.city) : null,
        fuel: typeof g.data?.attrs?.yakit === 'string' ? g.data.attrs.yakit : null,
        gear: typeof g.data?.attrs?.vites === 'string' ? g.data.attrs.vites : null,
      };
      return evaluateDemandMatch(spec, demandReq) !== null;
    });

    const poolSize = matched.length;
    return matched.slice(0, 20).map((g) => {
      const sf = (g.offer_share_fields ?? {}) as Record<string, boolean>;
      return {
        garageId: String(g.id),
        category: String(g.data?.category ?? ''),
        brandName: sf.brandSeries !== false ? String(g.data?.brandName ?? '') : 'Gizli',
        seriesName: sf.brandSeries !== false ? String(g.data?.seriesName ?? '') : '',
        year: sf.year !== false ? Number(g.data?.year ?? 0) : null,
        usage: sf.usage !== false ? (g.data?.usage ?? null) : null,
        locationLabel: sf.region !== false ? garageLocationLabel(g.city ? Number(g.city) : null, poolSize) : null,
        myInquiryStatus: sentMap.get(String(g.id)) ?? null,
      };
    });
  },

  // ——— 11: Alıcı "Teklife açık" garaj taşıtına özel ilgi/teklif gönderir (sahte ilan oluşturmaz)
  'POST /garage/:id/inquire': async ({ p, body }) => {
    const u = await requireUser();
    await limit('garaj-teklif', u.id, 10, 86400);
    const b = await body(z.object({
      offerPrice: z.number().int().min(1000).max(100_000_000_000).nullable().optional(),
      message: t.text(5, 600, 'Mesaj'),
      requestId: t.id.nullable().optional(),
    }));
    const [g] = await sql`SELECT id, user_id, open_to_offers, data FROM garage WHERE id::text = ${p.id!}`;
    if (!g || !g.open_to_offers) return bad('Bu garaj taşıtı şu an tekliflere açık değil.');
    if (g.user_id === u.id) bad('Kendi garaj aracına teklif gönderemezsin.');
    const blocked = await blockedSet(u.id);
    if (blocked.has(String(g.user_id))) bad('Bu kullanıcıyla iletişim kapalı.');

    const [dup] = await sql`SELECT id FROM garage_offer_inquiries WHERE garage_id = ${g.id} AND buyer_id = ${u.id} AND status = 'beklemede'`;
    if (dup) bad('Bu araç için bekleyen bir teklifin zaten var.');

    const [created] = await sql`
      INSERT INTO garage_offer_inquiries (garage_id, owner_id, buyer_id, request_id, offer_price, message)
      VALUES (${g.id}, ${g.user_id}, ${u.id}, ${b.requestId ?? null}, ${b.offerPrice ?? null}, ${b.message})
      RETURNING id
    `;
    const vName = `${g.data?.brandName ?? ''} ${g.data?.seriesName ?? ''}`.trim() || 'Garaj aracın';
    await notice(String(g.user_id), 'Garajındaki araca özel teklif geldi', `${vName}${b.offerPrice ? ` için ${formatPrice(b.offerPrice)} teklif` : ''}. İncelemek için Garajım sayfasını aç.`, '/garaj');
    return { id: Number(created!.id), status: 'beklemede' as const };
  },

  // ——— 13: Bütçemi Biraz Artırsam Ne Alabilirim? (mevcut filtreleri birebir korur, yalnız yeni açılan ilanları ayırır)
  'GET /listings/budget-stretch': async ({ url }) => {
    const { ip } = await requestInfo();
    await limit('butce-esnet', ip, 90, 3600);
    const sp = url.searchParams;
    const baseQuery = parseQuery(sp, sp.get('kategori') ? [sp.get('kategori')!] : []);
    const currentMax = baseQuery.ranges.fiyat?.[1] ?? (Number(sp.get('butce')) || 0);
    if (!Number.isSafeInteger(currentMax) || currentMax <= 0) {
      bad('Önce bir üst bütçe belirlemelisin.');
    }

    const steps = budgetStretchSteps(currentMax);
    const rawDelta = Number(sp.get('artis') ?? '');
    const rawPct = Number(sp.get('yuzde') ?? '');
    const delta =
      Number.isFinite(rawDelta) && rawDelta > 0
        ? Math.min(Math.round(rawDelta), 50_000_000)
        : Number.isFinite(rawPct) && rawPct > 0
          ? Math.round((currentMax * Math.min(rawPct, 100)) / 100)
          : steps[1]?.delta ?? steps[0]!.delta;
    const nextMax = currentMax + delta;
    const pct = Math.max(1, Math.round((delta / currentMax) * 100));

    // Mevcut sınırdaki ilanlar (hiçbir filtre düşülmeden)
    const currentWhere = whereFor({ ...baseQuery, ranges: { ...baseQuery.ranges, fiyat: [baseQuery.ranges.fiyat?.[0] ?? null, currentMax] } });
    // Yalnızca yeni açılan aralık: (currentMax, nextMax] — eski sonuçlar asla tekrarlanmaz!
    const stretchBase = whereFor({ ...baseQuery, ranges: { ...baseQuery.ranges, fiyat: [currentMax + 1, nextMax] } });

    const [[curStat], [newCount], newRows] = await Promise.all([
      sql`SELECT count(*)::int AS n, avg(l.year)::float AS avg_year, avg(l.usage)::float AS avg_km FROM listings l WHERE ${currentWhere}`,
      sql`SELECT count(*)::int AS n FROM listings l WHERE ${stretchBase}`,
      sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE ${stretchBase} ORDER BY l.year DESC, l.usage ASC NULLS LAST, l.price ASC LIMIT 8`,
    ]);

    const avgYear = curStat?.avg_year ? Math.round(Number(curStat.avg_year)) : null;
    const avgKm = curStat?.avg_km ? Math.round(Number(curStat.avg_km)) : null;

    // Her fırsat kartı YALNIZCA tek bir gerçek ilanın kendi özelliklerini anlatır (farklı araçların özelliklerini birleştirmez)
    const newItems = newRows.map((r) => {
      const l = toListing(r);
      const gains: string[] = [];
      if (avgYear && l.year > avgYear) gains.push(`${l.year} model (+${l.year - avgYear} yıl daha yeni)`);
      if (avgKm && l.usage !== null && l.usage < avgKm - 10_000) gains.push(`${nf.format(l.usage)} km (mevcut ortalamadan daha düşük)`);
      const equipList = Array.isArray(l.attrs.donanim) ? (l.attrs.donanim as string[]) : [];
      if (equipList.length >= 3) {
        const sample = equipList.slice(0, 2).map((k) => optLabel(getAttr('donanim'), k)).join(', ');
        gains.push(`Donanım: ${sample}`);
      }
      return {
        listing: l,
        extraCost: l.price - currentMax,
        gains,
      };
    });

    return {
      currentMax,
      nextMax,
      delta,
      pct,
      steps,
      totalCurrent: Number(curStat?.n ?? 0),
      totalNew: Number(newCount?.n ?? 0),
      newItems,
    };
  },
};
