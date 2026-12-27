import 'server-only';
import type postgres from 'postgres';
/**
 * Faz 1 sunucu uçları:
 * - 01: Fotoğrafını çek, aynısını bul (POST /ai/photo-search, POST /listings/photo-match)
 * - 05: İlan tutarlılık kontrolü (GET/POST /me/listings/:id/consistency-check)
 * - 08: Arabam neden satılmıyor? (GET /me/listings/:id/diagnostics, POST /me/listings/:id/improve-preview, POST /me/listings/:id/improve-apply)
 */
import sharp from 'sharp';
import { COLORS, getAttr, optLabel, panelSummary } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import { provinceName } from '@/domain/geo';
import {
  buildSellerDiagnostics,
  runConsistencyAnalysis,
  type OdometerOcrReading,
} from '@/domain/photo-quality';
import { emptyQuery, queryHref } from '@/domain/query';
import { fold, formatPrice, nf } from '@/domain/text';
import { effectiveListingStatus, type Listing, type User } from '@/domain/types';
import { sql } from '../db';
import { aiConfigured, runEconomicAi } from '../gemini';
import { audit, bad, currentUser, HttpError, limit, notFound, requestInfo, requireUser } from '../http';
import { derived, getListing, listingColumns, listingFrom, publicDealerVisible, rateListing, toListing } from '../listings';
import { issuesFor } from './listings';
import { analyzeVehiclePhoto, readOdometerFromPhoto, visionConfigured } from '../vision';
import { z, type Routes } from './kit';

async function own(id: string, u: User) {
  const [r] = await sql`SELECT * FROM listings WHERE id = ${Number(id) || 0}`;
  if (!r || r.user_id !== u.id) return notFound('Bu ilan sana ait değil veya kaldırılmış.');
  return r;
}

type PhotoSearchCriteria = {
  category: string | null;
  brand: string | null;
  brandName: string | null;
  series: string | null;
  seriesName: string | null;
  body: string | null;
  color: string | null;
  yearMin: number | null;
  yearMax: number | null;
  budgetMax: number | null;
};

function normalizeColorSlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const f = fold(raw);
  const hit = COLORS.find(([slug, lbl]) => slug === f || fold(lbl) === f || fold(lbl).includes(f));
  return hit ? hit[0] : null;
}

function normalizeBodySlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const f = fold(raw);
  const hit = getAttr('kasa')?.options?.find(([slug, lbl]) => slug === f || fold(lbl) === f || fold(lbl).includes(f));
  return hit ? hit[0] : null;
}

function buildDifferences(l: Listing, c: PhotoSearchCriteria): string[] {
  const diffs: string[] = [];
  if (c.brand && l.brand !== c.brand) diffs.push(`Farklı marka: ${l.brandName}`);
  else if (c.series && l.series !== c.series) diffs.push(`Farklı seri: ${l.seriesName}`);
  const lColor = typeof l.attrs.renk === 'string' ? l.attrs.renk : null;
  if (c.color && lColor && lColor !== c.color) diffs.push(`Renk: ${optLabel(getAttr('renk'), lColor)}`);
  else if (c.color && !lColor) diffs.push('Renk belirtilmemiş');
  const lBody = typeof l.attrs.kasa === 'string' ? l.attrs.kasa : null;
  if (c.body && lBody && lBody !== c.body) diffs.push(`Kasa: ${optLabel(getAttr('kasa'), lBody)}`);
  if (c.yearMin && l.year < c.yearMin) diffs.push(`Model yılı: ${l.year}`);
  else if (c.yearMax && l.year > c.yearMax) diffs.push(`Model yılı: ${l.year}`);
  if (c.budgetMax && l.price > c.budgetMax) diffs.push(`Bütçe üstü: ${formatPrice(l.price)}`);
  return diffs.slice(0, 4);
}

async function matchPhotoCriteria(c: PhotoSearchCriteria) {
  const cat = c.category && getCategory(c.category) ? c.category : null;
  const colorSlug = normalizeColorSlug(c.color);
  const bodySlug = normalizeBodySlug(c.body);

  // Yalnız yayındaki ve geçerli satıcılı ilanlar! Taslak / satılmış / kaldırılmış asla gelmez.
  const exactWhere = [sql`l.status = 'yayinda'`, publicDealerVisible()];
  if (cat) exactWhere.push(sql`l.category = ${cat}`);
  if (c.brand) exactWhere.push(sql`l.brand = ${c.brand}`);
  if (c.series) exactWhere.push(sql`l.series = ${c.series}`);
  if (c.budgetMax && c.budgetMax > 0) exactWhere.push(sql`l.price > 0 AND l.price <= ${c.budgetMax}`);
  if (c.yearMin) exactWhere.push(sql`l.year >= ${c.yearMin}`);
  if (c.yearMax) exactWhere.push(sql`l.year <= ${c.yearMax}`);
  if (colorSlug) exactWhere.push(sql`l.attrs->>'renk' = ${colorSlug}`);
  if (bodySlug) exactWhere.push(sql`l.attrs->>'kasa' = ${bodySlug}`);

  const andAll = (parts: postgres.PendingQuery<any>[]) => parts.reduce((a, b) => sql`${a} AND ${b}`);

  const hasSpecific = Boolean(c.brand || c.series || colorSlug || bodySlug || c.budgetMax || c.yearMin || c.yearMax || cat);
  const exactRows = hasSpecific
    ? await sql`SELECT ${listingColumns()} FROM ${listingFrom()} WHERE ${andAll(exactWhere)} ORDER BY l.published_at DESC, l.id DESC LIMIT 12`
    : [];
  const exactMatches = exactRows.map((r) => toListing(r));
  const exactIds = exactMatches.map((x) => x.id);

  // Benzer ilanlar: aynı marka/seri veya aynı kategori (farkları açıkça belirtilir)
  const simWhere = [sql`l.status = 'yayinda'`, publicDealerVisible()];
  if (exactIds.length) simWhere.push(sql`NOT (l.id = ANY(${exactIds}::bigint[]))`);
  if (cat) simWhere.push(sql`l.category = ${cat}`);
  if (c.budgetMax && c.budgetMax > 0) simWhere.push(sql`l.price > 0 AND l.price <= ${Math.round(c.budgetMax * 1.15)}`);
  if (c.brand) {
    simWhere.push(sql`(l.brand = ${c.brand} OR ${bodySlug ? sql`l.attrs->>'kasa' = ${bodySlug}` : sql`TRUE`})`);
  }

  const simRows = hasSpecific
    ? await sql`
        SELECT ${listingColumns()} FROM ${listingFrom()}
        WHERE ${andAll(simWhere)}
        ORDER BY
          ${c.brand ? sql`(l.brand = ${c.brand}) DESC,` : sql``}
          ${c.series ? sql`(l.series = ${c.series}) DESC,` : sql``}
          ${colorSlug ? sql`(l.attrs->>'renk' = ${colorSlug}) DESC,` : sql``}
          l.published_at DESC
        LIMIT 10
      `
    : [];
  const similarMatches = simRows.map((r) => {
    const l = toListing(r);
    return { listing: l, differences: buildDifferences(l, { ...c, color: colorSlug, body: bodySlug }) };
  });

  const q = emptyQuery();
  if (cat) q.category = cat;
  if (c.brand) q.brands = [c.brand];
  if (c.series) q.series = [c.series];
  if (c.budgetMax && c.budgetMax > 0) q.ranges.fiyat = [null, c.budgetMax];
  if (c.yearMin || c.yearMax) q.ranges.yil = [c.yearMin, c.yearMax];
  if (colorSlug) q.enums.renk = [colorSlug];
  if (bodySlug) q.enums.kasa = [bodySlug];
  const searchHref = queryHref(q);

  const summaryParts = [
    c.brandName || c.brand || '',
    c.seriesName || c.series || '',
    colorSlug ? optLabel(getAttr('renk'), colorSlug) : '',
    bodySlug ? optLabel(getAttr('kasa'), bodySlug) : '',
    c.yearMin && c.yearMax ? `${c.yearMin}-${c.yearMax}` : c.yearMin ? `${c.yearMin}+` : '',
    c.budgetMax ? `en çok ${formatPrice(c.budgetMax)}` : '',
  ].filter(Boolean);

  const watchDraft = summaryParts.length
    ? {
        category: cat ?? 'otomobil',
        brand: c.brand ?? '',
        series: c.series ?? '',
        brandName: c.brandName ?? '',
        seriesName: c.seriesName ?? '',
        color: colorSlug ?? '',
        body: bodySlug ?? '',
        fuel: '',
        gear: '',
        yearMin: c.yearMin,
        yearMax: c.yearMax,
        budgetMax: c.budgetMax,
        kmMax: null,
        city: null,
        district: '',
        summary: summaryParts.join(' · '),
        searchHref,
      }
    : null;

  return { exactMatches, similarMatches, searchHref, watchDraft };
}

export const phase1Routes: Routes = {
  // ——— 01: Fotoğrafını Çek, Aynısını Bul (geçici bellek içi işlem; taslak açmaz, depoya yazmaz)
  'POST /ai/photo-search': async ({ req, url }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('foto-ara-ip', ip, 20, 3600);
    if (u) await limit('foto-ara-uye', u.id, 30, 3600);

    const budgetParam = Number(url.searchParams.get('butce') ?? '');
    const budgetMax = Number.isSafeInteger(budgetParam) && budgetParam >= 1000 ? budgetParam : null;

    const raw = Buffer.from(await req.arrayBuffer());
    if (!raw.length || raw.length > 4_500_000) bad('Fotoğraf 4,5 MB’tan küçük olmalı.');

    // Gerçek görsel doğrulama + EXIF/GPS sıyırma (sadece bellekte işlenir, diske/DB'ye yazılmaz)
    let cleanBuf: Buffer;
    try {
      const img = sharp(raw, { limitInputPixels: 60_000_000, failOn: 'error' }).rotate();
      const meta = await img.metadata();
      if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format ?? '')) {
        return bad('Yalnız JPEG, PNG veya WebP fotoğraf yüklenebilir.');
      }
      if ((meta.width ?? 0) < 160 || (meta.height ?? 0) < 120) {
        return bad('Fotoğraf çok küçük; daha net bir kare seç.');
      }
      cleanBuf = await img.resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      return bad('Bu dosya fotoğraf olarak okunamadı. JPEG, PNG veya WebP dene.');
    }

    if (!visionConfigured()) {
      return {
        status: 'manuel' as const,
        lowConfidence: true,
        irrelevant: false,
        message: 'Görsel tanıma servisi şu an kapalı. Taşıt özelliklerini aşağıdan elle seçerek aynı aramayı yapabilirsin.',
        detected: null,
        candidates: [],
        exactMatches: [],
        similarMatches: [],
        searchHref: '/ilanlar',
        watchDraft: null,
      };
    }

    const analysis = await analyzeVehiclePhoto(cleanBuf, 'image/jpeg');
    // Bellek kopyasını hemen serbest bırak
    cleanBuf = Buffer.alloc(0);

    if (analysis.kind !== 'tamam') {
      return {
        status: 'manuel' as const,
        lowConfidence: true,
        irrelevant: false,
        message: analysis.message || 'Fotoğraf analizi şu an tamamlanamadı. Alanları elle seçerek arayabilirsin.',
        detected: null,
        candidates: [],
        exactMatches: [],
        similarMatches: [],
        searchHref: '/ilanlar',
        watchDraft: null,
      };
    }

    if (analysis.irrelevant || !analysis.vehicles.length) {
      return {
        status: 'ilgisiz' as const,
        lowConfidence: true,
        irrelevant: true,
        message: 'Fotoğrafta tanınabilir bir taşıt net seçilemedi. Farklı bir açı deneyebilir veya aşağıdan marka/model seçebilirsin.',
        detected: null,
        candidates: [],
        exactMatches: [],
        similarMatches: [],
        searchHref: '/ilanlar',
        watchDraft: null,
      };
    }

    const top = analysis.vehicles[0]!;
    const lowConfidence = top.confidence < 0.55 || !top.matched;
    const estYear = top.estimatedYear ?? null;
    const criteria: PhotoSearchCriteria = {
      category: top.category ?? 'otomobil',
      brand: lowConfidence && top.confidence < 0.4 ? null : top.brandSlug,
      brandName: lowConfidence && top.confidence < 0.4 ? null : top.brandName,
      series: top.confidence < 0.55 ? null : top.seriesSlug,
      seriesName: top.confidence < 0.55 ? null : top.seriesName,
      body: normalizeBodySlug(top.body),
      color: normalizeColorSlug(top.color),
      yearMin: estYear ? Math.max(1960, estYear - 2) : null,
      yearMax: estYear ? Math.min(new Date().getFullYear() + 1, estYear + 2) : null,
      budgetMax,
    };

    const matched = await matchPhotoCriteria(criteria);
    return {
      status: 'tamam' as const,
      lowConfidence,
      irrelevant: false,
      multiple: analysis.multiple,
      message: lowConfidence
        ? 'Taşıt tam kesinlikle seçilemedi; olası önerileri aşağıda düzenleyebilir veya belirsiz alanları “Bilmiyorum” bırakabilirsin.'
        : 'Fotoğraftaki taşıta göre alanlar önerildi; dilediğini değiştirip yeniden arayabilirsin.',
      detected: {
        ...criteria,
        era: top.era,
        confidence: top.confidence,
        rawBrand: top.brand,
        rawSeries: top.series,
      },
      candidates: analysis.vehicles.slice(0, 4).map((x) => ({
        brand: x.brandSlug,
        brandName: x.brandName,
        series: x.seriesSlug,
        seriesName: x.seriesName,
        category: x.category,
        body: normalizeBodySlug(x.body),
        color: normalizeColorSlug(x.color),
        era: x.era,
        estimatedYear: x.estimatedYear ?? null,
        confidence: x.confidence,
      })),
      ...matched,
    };
  },

  'POST /listings/photo-match': async ({ body }) => {
    const { ip } = await requestInfo();
    await limit('foto-esles', ip, 60, 3600);
    const b = await body(z.object({
      category: z.string().max(40).nullable().optional(),
      brand: z.string().max(80).nullable().optional(),
      brandName: z.string().max(80).nullable().optional(),
      series: z.string().max(80).nullable().optional(),
      seriesName: z.string().max(80).nullable().optional(),
      body: z.string().max(40).nullable().optional(),
      color: z.string().max(40).nullable().optional(),
      yearMin: z.number().int().min(1900).max(2100).nullable().optional(),
      yearMax: z.number().int().min(1900).max(2100).nullable().optional(),
      budgetMax: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
    }));
    const criteria: PhotoSearchCriteria = {
      category: b.category || null,
      brand: b.brand || null,
      brandName: b.brandName || null,
      series: b.series || null,
      seriesName: b.seriesName || null,
      body: b.body || null,
      color: b.color || null,
      yearMin: b.yearMin ?? null,
      yearMax: b.yearMax ?? null,
      budgetMax: b.budgetMax && b.budgetMax > 0 ? b.budgetMax : null,
    };
    return matchPhotoCriteria(criteria);
  },

  // ——— 05: İlan Tutarlılık Kontrolü
  'GET /me/listings/:id/consistency-check': async ({ p }) => {
    const u = await requireUser();
    const r = await own(p.id!, u);
    const id = Number(r.id);
    const [latest] = await sql`
      SELECT id, listing_updated_at, status, warnings, review_note, created_at
      FROM listing_consistency_checks
      WHERE listing_id = ${id}
      ORDER BY created_at DESC LIMIT 1
    `;
    const isFresh = latest && new Date(latest.listing_updated_at).getTime() >= new Date(r.updated_at).getTime();
    if (isFresh) {
      return {
        status: latest.status as 'temiz' | 'uyari' | 'inceleme_istendi',
        warnings: latest.warnings,
        reviewNote: latest.review_note,
        checkedAt: new Date(latest.created_at).toISOString(),
        stale: false,
      };
    }
    // İlan güncellendiyse deterministik kuralları hemen yeniden değerlendir ki çözülen uyarılar kalksın
    const [dup] = await sql`
      SELECT
        (SELECT count(*)::int FROM photos a JOIN photos b ON b.dhash = a.dhash AND b.listing_id <> a.listing_id JOIN listings o ON o.id = b.listing_id AND o.user_id <> ${u.id} AND o.status IN ('yayinda','incelemede') WHERE a.listing_id = ${id}) AS other_dup,
        (SELECT count(*)::int FROM photos a JOIN photos b ON b.dhash = a.dhash AND b.listing_id <> a.listing_id JOIN listings o ON o.id = b.listing_id AND o.user_id = ${u.id} AND o.status IN ('yayinda','incelemede') WHERE a.listing_id = ${id}) AS self_dup
    `;
    const fresh = runConsistencyAnalysis({
      title: r.title,
      description: r.description,
      year: r.year,
      usage: r.usage,
      price: Number(r.price),
      city: r.city,
      brand: r.brand,
      brandName: r.brand_name,
      series: r.series,
      seriesName: r.series_name,
      attrs: r.attrs ?? {},
      panels: r.panels ?? {},
      otherUserDupCount: dup?.other_dup ?? 0,
      sameUserDupCount: dup?.self_dup ?? 0,
    });
    return {
      status: latest?.status === 'inceleme_istendi' && fresh.warnings.length ? 'inceleme_istendi' : fresh.status,
      warnings: fresh.warnings,
      reviewNote: latest?.review_note ?? '',
      checkedAt: new Date().toISOString(),
      stale: false,
    };
  },

  'POST /me/listings/:id/consistency-check': async ({ p, body }) => {
    const u = await requireUser();
    await limit('tutarlilik', u.id, 30, 3600);
    const r = await own(p.id!, u);
    const id = Number(r.id);
    const b = await body(z.object({
      checkOdometer: z.boolean().optional().default(true),
      requestReview: z.boolean().optional().default(false),
      reviewNote: z.string().trim().max(600).optional().default(''),
    }));

    const [dup] = await sql`
      SELECT
        (SELECT count(*)::int FROM photos a JOIN photos b ON b.dhash = a.dhash AND b.listing_id <> a.listing_id JOIN listings o ON o.id = b.listing_id AND o.user_id <> ${u.id} AND o.status IN ('yayinda','incelemede') WHERE a.listing_id = ${id}) AS other_dup,
        (SELECT count(*)::int FROM photos a JOIN photos b ON b.dhash = a.dhash AND b.listing_id <> a.listing_id JOIN listings o ON o.id = b.listing_id AND o.user_id = ${u.id} AND o.status IN ('yayinda','incelemede') WHERE a.listing_id = ${id}) AS self_dup
    `;

    let odometerOcr: OdometerOcrReading | null = null;
    if (b.checkOdometer && aiConfigured() && r.usage !== null) {
      const gaugePhotos = await sql`
        SELECT id, storage_key, url, angle_tag FROM photos
        WHERE listing_id = ${id}
        ORDER BY (angle_tag = 'gosterge') DESC, sort ASC
        LIMIT 2
      `;
      const tagged = gaugePhotos.find((x) => x.angle_tag === 'gosterge');
      if (tagged) {
        const res = await readOdometerFromPhoto(tagged.storage_key, tagged.url);
        if (res.isGauge) {
          odometerOcr = {
            photoId: String(tagged.id),
            km: res.km,
            confidence: res.confidence,
            uncertain: res.km === null || res.confidence < 0.7,
          };
        }
      }
    }

    const analyzed = runConsistencyAnalysis({
      title: r.title,
      description: r.description,
      year: r.year,
      usage: r.usage,
      price: Number(r.price),
      city: r.city,
      brand: r.brand,
      brandName: r.brand_name,
      series: r.series,
      seriesName: r.series_name,
      attrs: r.attrs ?? {},
      panels: r.panels ?? {},
      odometerOcr,
      otherUserDupCount: dup?.other_dup ?? 0,
      sameUserDupCount: dup?.self_dup ?? 0,
    });

    const finalStatus = b.requestReview ? 'inceleme_istendi' : analyzed.status;
    await sql`
      INSERT INTO listing_consistency_checks (listing_id, listing_updated_at, status, warnings, review_note)
      VALUES (${id}, ${r.updated_at}, ${finalStatus}, ${sql.json(analyzed.warnings as never)}, ${b.reviewNote})
    `;

    if (b.requestReview) {
      await sql`
        INSERT INTO cases (kind, listing_id, user_id, name, email, subject, body)
        VALUES ('destek', ${id}, ${u.id}, ${`${u.firstName} ${u.lastName}`}, ${u.email}, 'İlan tutarlılık / galeri inceleme talebi', ${b.reviewNote || 'Satıcı tutarlılık uyarısı için insan incelemesi talep etti.'})
      `;
      await audit(u.id, 'tutarlilik-inceleme-istegi', 'listing', id, { warningCount: analyzed.warnings.length });
    }

    return {
      status: finalStatus,
      warnings: analyzed.warnings,
      reviewNote: b.reviewNote,
      checkedAt: new Date().toISOString(),
    };
  },

  // ——— 08: "Arabam Neden Satılmıyor?" Satıcı Performans Tanısı
  'GET /me/listings/:id/diagnostics': async ({ p }) => {
    const u = await requireUser();
    const r = await own(p.id!, u);
    const id = Number(r.id);
    const l = await getListing(id, u.id);
    if (!l) return notFound('İlan bulunamadı.');

    const [ev7, ev30, thCounts, apptCounts, photoAngles] = await Promise.all([
      sql`
        SELECT event,
          count(*) FILTER (WHERE actor_hash IS NULL)::int + count(DISTINCT actor_hash) FILTER (WHERE actor_hash IS NOT NULL)::int AS uniq,
          count(*)::int AS total
        FROM listing_events
        WHERE listing_id = ${id} AND created_at >= now() - interval '7 days'
        GROUP BY event
      `,
      sql`
        SELECT event,
          count(*) FILTER (WHERE actor_hash IS NULL)::int + count(DISTINCT actor_hash) FILTER (WHERE actor_hash IS NOT NULL)::int AS uniq,
          count(*)::int AS total
        FROM listing_events
        WHERE listing_id = ${id} AND created_at >= now() - interval '30 days'
        GROUP BY event
      `,
      sql`
        SELECT
          count(*) FILTER (WHERE last_at >= now() - interval '7 days')::int AS t7,
          count(*) FILTER (WHERE last_at >= now() - interval '30 days')::int AS t30
        FROM threads WHERE listing_id = ${id}
      `,
      sql`
        SELECT
          count(*) FILTER (WHERE m.created_at >= now() - interval '7 days')::int AS a7,
          count(*) FILTER (WHERE m.created_at >= now() - interval '30 days')::int AS a30
        FROM messages m JOIN threads th ON th.id = m.thread_id
        WHERE th.listing_id = ${id} AND m.visit IS NOT NULL
      `,
      sql`SELECT angle_tag FROM photos WHERE listing_id = ${id} ORDER BY sort`,
    ]);

    const mapWin = (rows: typeof ev7, threads: number, appointments: number) => {
      const by = new Map(rows.map((x) => [x.event as string, { uniq: Number(x.uniq), total: Number(x.total) }]));
      return {
        uniqueViews: by.get('view')?.uniq ?? 0,
        favorites: by.get('favorite')?.uniq ?? 0,
        threads,
        phoneReveals: by.get('phone')?.uniq ?? 0,
        appointments,
      };
    };

    const last7d = mapWin(ev7, Number(thCounts[0]?.t7 ?? 0), Number(apptCounts[0]?.a7 ?? 0));
    const last30d = mapWin(ev30, Number(thCounts[0]?.t30 ?? 0), Number(apptCounts[0]?.a30 ?? 0));
    const rating = await rateListing(l);

    return buildSellerDiagnostics({
      listing: l,
      last7d,
      last30d,
      rating,
      photoAngles: photoAngles.map((x) => (x.angle_tag as string | null) ?? null),
    });
  },

  'POST /me/listings/:id/improve-preview': async ({ p }) => {
    const u = await requireUser();
    await limit('ilan-iyilestir', u.id, 12, 3600);
    const r = await own(p.id!, u);
    const l = await getListing(Number(r.id), u.id);
    if (!l) return notFound();
    if (['satildi', 'kaldirildi'].includes(l.status)) bad('Bu ilan artık düzenlenemez.');

    const pSum = panelSummary(l.panels);
    const fallbackTitle = `${l.year} ${l.brandName} ${l.seriesName}${l.attrs.yakit ? ` ${optLabel(getAttr('yakit'), String(l.attrs.yakit))}` : ''}${l.attrs.vites ? ` ${optLabel(getAttr('vites'), String(l.attrs.vites))}` : ''}`.trim().slice(0, 90);
    const fallbackDesc = [
      `${l.year} model ${l.brandName} ${l.seriesName} aracım satılıktır.`,
      l.usage !== null ? `Güncel kullanım: ${nf.format(l.usage)} ${getCategory(l.category)?.usage ?? 'km'}.` : '',
      pSum ? `Boya ve değişen beyanı: ${pSum}.` : 'Boya ve değişen bilgileri görüşmede paylaşılabilir.',
      `Konum: ${l.district}, ${provinceName(l.city)}.`,
      l.description.trim() ? `\nSatıcı notu: ${l.description.trim()}` : '',
      '\nEkspertize açıktır, ciddi alıcılar NeyeBinsem.com mesajlaşma üzerinden ulaşabilir.',
    ].filter(Boolean).join(' ').slice(0, 4500);

    if (!aiConfigured()) {
      return {
        currentTitle: l.title,
        currentDescription: l.description,
        suggestedTitle: fallbackTitle.length >= 10 ? fallbackTitle : l.title,
        suggestedDescription: fallbackDesc,
        note: 'Yapay zekâ servisi kapalı olduğu için mevcut gerçek alanlarından sade bir metin önizlemesi üretildi. Fiyat kesinlikle değiştirilmez.',
        model: 'yerel',
      };
    }

    const schema = {
      type: 'object',
      properties: {
        baslik: { type: 'string' },
        aciklama: { type: 'string' },
        not: { type: 'string' },
      },
      required: ['baslik', 'aciklama', 'not'],
    } as const;

    try {
      const { text, model } = await runEconomicAi({
        system: [
          'Sen NeyeBinsem.com satıcı ilan editörüsün. Sadece verilen GERÇEK ilan verileriyle daha düzenli, okunaklı ve güven veren Türkçe başlık ve açıklama önizlemesi üret.',
          'KESİN KURALLAR:',
          '- ASLA yeni hasarsızlık, boyasızlık, servis bakımı, tramer veya donanım UYDURMA.',
          '- ASLA fiyat değiştirme veya yeni fiyat önerme; metne telefon/link/IBAN yazma.',
          '- baslik 15-85 karakter arası olsun. aciklama en az 80 karakter olsun. Yalnız geçerli JSON döndür.',
        ].join('\n'),
        prompt: JSON.stringify({
          mevcut_baslik: l.title,
          mevcut_aciklama: l.description,
          marka: l.brandName,
          seri: l.seriesName,
          yil: l.year,
          kullanim: l.usage,
          sehir: `${l.district}, ${provinceName(l.city)}`,
          boya: pSum,
          ozellikler: l.attrs,
        }),
        jsonSchema: schema as unknown as Record<string, unknown>,
        maxTokens: 480,
      });
      const clean = text.replace(/```(?:json)?/gi, '').trim();
      const s = clean.indexOf('{'); const e = clean.lastIndexOf('}');
      if (s >= 0 && e > s) {
        const j = JSON.parse(clean.slice(s, e + 1)) as { baslik?: string; aciklama?: string; not?: string };
        return {
          currentTitle: l.title,
          currentDescription: l.description,
          suggestedTitle: (j.baslik?.trim() || fallbackTitle).slice(0, 90),
          suggestedDescription: (j.aciklama?.trim() || fallbackDesc).slice(0, 4800),
          note: j.not?.trim() || 'Yalnız başlık ve açıklama önerildi; fiyat değiştirilmedi. Onayladığın alanlar kaydedilir.',
          model,
        };
      }
    } catch { /* yerel fallback */ }

    return {
      currentTitle: l.title,
      currentDescription: l.description,
      suggestedTitle: fallbackTitle.length >= 10 ? fallbackTitle : l.title,
      suggestedDescription: fallbackDesc,
      note: 'Yalnız başlık ve açıklama önerildi; fiyat kesinlikle değiştirilmez.',
      model: 'yerel',
    };
  },

  'POST /me/listings/:id/improve-apply': async ({ p, body }) => {
    const u = await requireUser();
    const r = await own(p.id!, u);
    const id = Number(r.id);
    if (['satildi', 'kaldirildi'].includes(r.status)) bad('Bu ilan artık düzenlenemez.');

    // Sadece satıcının açıkça seçtiği title ve/veya description güncellenir; fiyat kabul edilmez!
    const b = await body(z.object({
      title: z.string().trim().min(10, 'Başlık en az 10 karakter olmalı.').max(90, 'Başlık en fazla 90 karakter olabilir.').optional(),
      description: z.string().trim().min(40, 'Açıklama en az 40 karakter olmalı.').max(5000).optional(),
    }).strict().refine((x) => x.title !== undefined || x.description !== undefined, 'En az bir alan seçmelisin.'));

    const nextTitle = b.title ?? (r.title as string);
    const nextDesc = b.description ?? (r.description as string);
    const status = effectiveListingStatus(r.status, r.expires_at);
    const d = derived({
      id,
      title: nextTitle,
      description: nextDesc,
      brandName: r.brand_name,
      seriesName: r.series_name,
      modelName: r.model_name,
      panels: r.panels,
    });

    await sql.begin(async (tx) => {
      const [updated] = await tx`
        UPDATE listings
        SET title = ${nextTitle}, description = ${nextDesc}, search = ${d.search}, clean = ${d.clean}, updated_at = now()
        WHERE id = ${id} AND status = ${r.status}
        RETURNING id
      `;
      if (!updated) throw new HttpError(409, 'İlanın durumu değişti; sayfayı yenile.');
    });

    if (status === 'yayinda' || status === 'incelemede') {
      const stop = (await issuesFor(id, u)).find((i) => i.level === 'engel');
      if (stop) {
        await sql`UPDATE listings SET status = 'reddedildi', reject_reason = ${stop.text} WHERE id = ${id} AND status = ${r.status}`;
      } else if (status === 'yayinda' && process.env.REQUIRE_MANUAL_APPROVAL === '1') {
        await sql`UPDATE listings SET status = 'incelemede' WHERE id = ${id} AND status = ${r.status}`;
      }
    }

    await audit(u.id, 'ilan-metin-iyilestirildi', 'listing', id, {
      titleChanged: b.title !== undefined,
      descriptionChanged: b.description !== undefined,
    });
    return { ok: true, id, title: nextTitle, description: nextDesc };
  },
};
