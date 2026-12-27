import 'server-only';
import { provinceName } from '@/domain/geo';
import { matches, parseQuery, queryHref } from '@/domain/query';
import { formatPrice } from '@/domain/text';
import { matchesBuyerRequest } from '@/domain/watch-match';
import { sql } from './db';
import { env } from './env';
import { getListing, rateListing } from './listings';
import { noticeMany, send, type NoticeInput } from './notify';
import { pushToTargets } from './push';

/**
 * Yeni yayımlanan ilanı;
 * 1) Kayıtlı aramalar (saved_searches),
 * 2) Yapay zekâya bırakılan araç takip notları ve alıcı talepleri (buyer_requests),
 * 3) Fırsat Radarı (piyasa ortalamasının altında fiyatlı veya acil satılık fırsatlar),
 * 4) Galeri takipçileri (dealer_follows)
 * ile eşleştirir ve Uygulama İçi Bildirim + Web Push + E-posta + WhatsApp/SMS kanallarından haber verir.
 */
export async function watchers(id: number) {
  const l = await getListing(id);
  if (!l || l.status !== 'yayinda') return;

  const href = `/ilan/${id}`;
  const loc = [l.district, provinceName(l.city)].filter(Boolean).join(', ');
  const summaryLine = `${l.title || `${l.year} ${l.brandName} ${l.seriesName}`} · ${formatPrice(l.price)}${loc ? ` (${loc})` : ''}`;
  const alertTitle = 'Evet! İstediğiniz araç şu an ilanlarda';

  const items: NoticeInput[] = [];
  const pushUserIds = new Set<string>();
  const pushRequestIds: number[] = [];

  // 1. Kayıtlı aramalar
  for (const s of await sql`SELECT user_id, name, query FROM saved_searches WHERE notify AND user_id <> ${l.seller.id} LIMIT 5000`) {
    if (matches(l, fromHref(s.query))) {
      items.push({
        userId: s.user_id,
        title: alertTitle,
        body: `“${s.name}” takibine uygun yeni ilan: ${summaryLine}`,
        href,
        mail: true,
      });
      pushUserIds.add(s.user_id as string);
    }
  }

  // 2. Yapay zekâya bırakılan araç notları ve alıcı talepleri (buyer_requests — normal kriter takibi)
  const requests = await sql`
    SELECT id, user_id, category, brand, series, brand_name, series_name,
           color, body, fuel, gear, year_min, year_max, budget_max, km_max,
           city, district, contact_name, contact_phone, contact_email,
           notify_app, notify_push, notify_whatsapp
    FROM buyer_requests
    WHERE status IN ('acik', 'eslesti') AND radar_discount_pct = 0 AND category = ${l.category}
    ORDER BY created_at DESC
    LIMIT 3000
  `;

  for (const r of requests) {
    const matched = matchesBuyerRequest(l, {
      id: Number(r.id),
      userId: (r.user_id as string | null) ?? null,
      category: r.category as string,
      brand: (r.brand as string) || undefined,
      series: (r.series as string) || undefined,
      color: (r.color as string) || undefined,
      body: (r.body as string) || undefined,
      fuel: (r.fuel as string) || undefined,
      gear: (r.gear as string) || undefined,
      yearMin: r.year_min !== null ? Number(r.year_min) : null,
      yearMax: r.year_max !== null ? Number(r.year_max) : null,
      budgetMax: r.budget_max !== null ? Number(r.budget_max) : null,
      kmMax: r.km_max !== null ? Number(r.km_max) : null,
      city: r.city !== null ? Number(r.city) : null,
      district: (r.district as string) || undefined,
    });
    if (!matched) continue;

    // Mükerrer bildirim kilidi
    const [inserted] = await sql`
      INSERT INTO buyer_request_matches (request_id, listing_id)
      VALUES (${r.id}, ${id})
      ON CONFLICT DO NOTHING
      RETURNING request_id
    `;
    if (!inserted) continue;

    await sql`
      UPDATE buyer_requests
      SET status = 'eslesti', matched_listing_id = ${id}, notified_at = now()
      WHERE id = ${r.id}
    `;

    if (r.user_id && r.notify_app !== false) {
      if (!pushUserIds.has(r.user_id as string)) {
        items.push({
          userId: r.user_id as string,
          title: alertTitle,
          body: summaryLine,
          href,
          mail: true,
        });
      }
      if (r.notify_push !== false) pushUserIds.add(r.user_id as string);
    } else if (!r.user_id && r.contact_email && env.smtp) {
      void send(
        'email',
        r.contact_email as string,
        alertTitle,
        `Merhaba ${r.contact_name || ''},\n\nYapay zekâ asistanımıza bıraktığın kriterlere uygun araç az önce ilanlara eklendi:\n${summaryLine}\n\nİlanı incelemek için: ${env.siteUrl}${href}`,
      );
    }

    if (r.notify_push !== false) {
      pushRequestIds.push(Number(r.id));
    }

    const phone = String(r.contact_phone ?? '').trim();
    if (r.notify_whatsapp && phone) {
      const msg = `Evet! NeyeBinsem.com'da istediğiniz kriterlerde araç şu an ilanlarda:\n${summaryLine}\nİncelemek için: ${env.siteUrl}${href}`;
      if (env.whatsapp.enabled) {
        void send('whatsapp', phone, alertTitle, msg);
      } else if (env.sms.url) {
        void send('sms', phone, alertTitle, msg);
      }
    }
  }

  // 3. Galeri takipçileri
  if (l.seller.dealer) {
    for (const f of await sql`SELECT f.user_id FROM dealer_follows f JOIN dealers d ON d.id = f.dealer_id WHERE d.slug = ${l.seller.dealer.slug}`) {
      if (f.user_id !== l.seller.id) {
        items.push({ userId: f.user_id, title: `${l.seller.dealer.name} yeni ilan ekledi`, body: summaryLine, href });
        pushUserIds.add(f.user_id as string);
      }
    }
  }

  await noticeMany(items);

  if (pushUserIds.size > 0 || pushRequestIds.length > 0) {
    await pushToTargets({
      userIds: [...pushUserIds],
      requestIds: pushRequestIds,
      payload: {
        title: alertTitle,
        body: summaryLine,
        url: href,
      },
    }).catch(() => {});
  }

  // 4. Fırsat Radarı: Piyasanın altında veya Acil Satılık yeni fırsat ilanı
  if (l.price > 0) {
    const rating = await rateListing(l);
    const discountPct = rating.level !== 0 && rating.diff < 0 ? Math.round(Math.abs(rating.diff) * 100) : 0;
    if (discountPct >= 8 || l.isUrgent) {
      const radarTitle =
        discountPct >= 8
          ? `Fırsat radarı: Piyasanın %${discountPct} altında yeni ilan`
          : 'Fırsat radarı: Yeni acil satılık ilan';
      await dispatchOpportunityRadar(l, discountPct, radarTitle, summaryLine, href);
    }
  }
}

async function dispatchOpportunityRadar(
  l: NonNullable<Awaited<ReturnType<typeof getListing>>>,
  discountPct: number,
  radarTitle: string,
  summaryLine: string,
  href: string,
) {
  const radars = await sql`
    SELECT id, user_id, category, brand, budget_max, city, radar_discount_pct, notify_app, notify_push
    FROM buyer_requests
    WHERE status IN ('acik', 'eslesti')
      AND radar_discount_pct > 0
      AND (category = '' OR category = ${l.category})
    ORDER BY created_at DESC
    LIMIT 3000
  `;
  const radarNotices: NoticeInput[] = [];
  const radarUserIds = new Set<string>();
  const radarRequestIds: number[] = [];

  for (const r of radars) {
    if (r.user_id && r.user_id === l.seller.id) continue;
    const minPct = Number(r.radar_discount_pct) || 10;
    const qualifies = discountPct >= minPct || (l.isUrgent && (discountPct >= 5 || discountPct === 0));
    if (!qualifies) continue;
    if (r.brand && String(r.brand) !== l.brand) continue;
    if (r.budget_max !== null && Number(r.budget_max) > 0 && l.price > Number(r.budget_max)) continue;
    if (r.city !== null && Number(r.city) > 0 && l.city !== Number(r.city)) continue;

    const [inserted] = await sql`
      INSERT INTO buyer_request_matches (request_id, listing_id)
      VALUES (${r.id}, ${l.id})
      ON CONFLICT DO NOTHING
      RETURNING request_id
    `;
    if (!inserted) continue;

    await sql`
      UPDATE buyer_requests
      SET status = 'eslesti', matched_listing_id = ${l.id}, notified_at = now()
      WHERE id = ${r.id}
    `;

    if (r.user_id && r.notify_app !== false) {
      radarNotices.push({ userId: r.user_id as string, title: radarTitle, body: summaryLine, href });
      if (r.notify_push !== false) radarUserIds.add(r.user_id as string);
    }
    if (r.notify_push !== false) radarRequestIds.push(Number(r.id));
  }

  await noticeMany(radarNotices);
  if (radarUserIds.size > 0 || radarRequestIds.length > 0) {
    await pushToTargets({
      userIds: [...radarUserIds],
      requestIds: radarRequestIds,
      payload: { title: radarTitle, body: summaryLine, url: href },
    }).catch(() => {});
  }
}

/** Mevcut yayındaki ilanda belirgin fiyat indirimi (%5+) olursa Fırsat Radarı abonelerini de uyarır. */
export async function notifyPriceDropRadar(id: number, from: number, to: number) {
  if (from <= 0 || to <= 0 || to >= from) return;
  const dropPct = Math.round(((from - to) / from) * 100);
  if (dropPct < 5) return;
  const l = await getListing(id);
  if (!l || l.status !== 'yayinda') return;
  const loc = [l.district, provinceName(l.city)].filter(Boolean).join(', ');
  const summaryLine = `${l.title} · ${formatPrice(from)} → ${formatPrice(to)}${loc ? ` (${loc})` : ''}`;
  await dispatchOpportunityRadar(l, dropPct, `Fırsat Radarı: Fiyat %${dropPct} düştü!`, summaryLine, `/ilan/${id}`);
}

/** Kayıtlı arama, sitedeki adresiyle saklanır: /ilanlar/otomobil/fiat?yil_min=2018 */
export function fromHref(href: string) { const u = new URL(href, 'http://x'); return parseQuery(u.searchParams, u.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent)); }
export const cleanHref = (href: string) => queryHref({ ...fromHref(href), page: 1 });
