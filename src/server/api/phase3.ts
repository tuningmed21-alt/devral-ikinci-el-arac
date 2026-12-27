import 'server-only';
/**
 * Faz 3 sunucu uçları:
 * - 02: Karşılıklı ve üçlü takas (GET/PUT /me/listings/:id/trade, POST /me/trades/propose, POST /me/trades/:id/decide)
 * - 04: Gizli pazarlık (GET /threads/:id/bargain, POST .../start|submit|withdraw|approve)
 * - 19: Satılmazsa sıradaki benim (POST /me/listings/:id/deal-stage, GET/POST /listings/:id/waitlist/*, POST /me/listings/:id/waitlist/advance)
 */
import { bargainStepSize, evaluateSecretBargain } from '@/domain/bargain';
import {
  canonicalCycleKey,
  findTradeMatches,
  type TradeListingNode,
  type TradePreference,
} from '@/domain/trade';
import { formatPrice } from '@/domain/text';
import { effectiveListingStatus } from '@/domain/types';
import { sql } from '../db';
import { audit, bad, currentUser, HttpError, limit, notFound, requireUser } from '../http';
import { publicDealerVisible } from '../listings';
import { notice, noticeMany } from '../notify';
import { pushToTargets } from '../push';
import { decrypt, encrypt } from '../security';
import { t, z, type Routes } from './kit';

const WAITLIST_RESPOND_HOURS = 12;

/** İlan güncellendiğinde, fiyatı değiştiğinde veya yayından kalktığında Faz 3 süreçlerini tutarlı biçimde kapatır/geçersiz kılar. */
export async function invalidatePhase3OnListingChange(
  listingId: number,
  opts: { priceChanged?: boolean; closed?: boolean; contentChanged?: boolean },
) {
  try {
    if (opts.closed) {
      // Kapanan/satılan ilanın açık takaslarını iptal et
      const closedProps = await sql`
        UPDATE trade_proposals p
        SET status = 'iptal', updated_at = now()
        WHERE p.status = 'beklemede'
          AND EXISTS (SELECT 1 FROM trade_legs tl WHERE tl.proposal_id = p.id AND (tl.give_listing_id = ${listingId} OR tl.receive_listing_id = ${listingId}))
        RETURNING p.id
      `;
      if (closedProps.length) {
        const ids = closedProps.map((x) => Number(x.id));
        const owners = await sql`SELECT DISTINCT owner_id FROM trade_legs WHERE proposal_id = ANY(${ids}::bigint[])`;
        await noticeMany(owners.map((o) => ({
          userId: String(o.owner_id),
          title: 'Takas teklifi kapatıldı',
          body: 'Takastaki taşıtlardan biri satıldığı veya yayından kalktığı için açık teklif iptal edildi.',
          href: '/hesabim',
        })));
      }
      // Açık gizli pazarlık turlarını sonlandır
      await sql`
        UPDATE secret_bargains
        SET status = 'iptal', updated_at = now()
        WHERE listing_id = ${listingId} AND status IN ('acik', 'eslesti')
      `;
      // Bekleme sırasını sonlandır (kapanmış ilana gecikmiş bildirim gitmez)
      const wl = await sql`
        UPDATE listing_waitlist
        SET status = 'kapandi', updated_at = now()
        WHERE listing_id = ${listingId} AND status IN ('sirada', 'cagrildi', 'ilgileniyor')
        RETURNING user_id
      `;
      if (wl.length) {
        const [l] = await sql`SELECT title FROM listings WHERE id = ${listingId}`;
        await noticeMany(wl.map((w) => ({
          userId: String(w.user_id),
          title: 'Bekleme sırası kapandı',
          body: `${l?.title ?? 'İlan'}: İlan kapandığı veya satıldığı için bekleme sırası sonlandırıldı.`,
          href: `/ilan/${listingId}`,
        })));
      }
      return;
    }

    if (opts.priceChanged) {
      await sql`
        UPDATE secret_bargains
        SET status = 'iptal', updated_at = now()
        WHERE listing_id = ${listingId} AND status IN ('acik', 'eslesti')
      `;
    }

    if (opts.priceChanged || opts.contentChanged) {
      // İlan değiştiyse eski takas onayları geçersiz olur
      const inv = await sql`
        UPDATE trade_proposals p
        SET status = 'gecersiz', updated_at = now()
        WHERE p.status = 'beklemede'
          AND EXISTS (SELECT 1 FROM trade_legs tl WHERE tl.proposal_id = p.id AND tl.give_listing_id = ${listingId})
        RETURNING p.id
      `;
      if (inv.length) {
        const ids = inv.map((x) => Number(x.id));
        const owners = await sql`SELECT DISTINCT owner_id FROM trade_legs WHERE proposal_id = ANY(${ids}::bigint[])`;
        await noticeMany(owners.map((o) => ({
          userId: String(o.owner_id),
          title: 'Takas teklifi güncellendiği için geçersiz oldu',
          body: 'Takastaki ilanlardan birinin bilgisi veya fiyatı değişti; istersen güncel koşullarla yeniden teklif oluştur.',
          href: '/hesabim',
        })));
      }
    }
  } catch (e) {
    console.error('Faz 3 geçersizleştirme uyarısı', e);
  }
}

/** 19: Sıradaki tek alıcıyı atomik kilit altında çağırır (cron ve anlık istekler ortak kullanır). */
export async function processWaitlistTransition(
  listingId: number,
  opts: { callNext: boolean },
): Promise<{ calledUserId: string | null; listingTitle: string; respondUntil: string | null; expiredCount: number }> {
  const result = await sql.begin(async (tx) => {
    const [l] = await tx`
      SELECT id, user_id, title, status, expires_at
      FROM listings WHERE id = ${listingId} FOR UPDATE
    `;
    if (!l) return { calledUserId: null, listingTitle: '', respondUntil: null, expiredCount: 0 };

    const eff = effectiveListingStatus(l.status, l.expires_at);
    if (eff !== 'yayinda') {
      await tx`
        UPDATE listing_waitlist
        SET status = 'kapandi', updated_at = now()
        WHERE listing_id = ${listingId} AND status IN ('sirada', 'cagrildi', 'ilgileniyor')
      `;
      return { calledUserId: null, listingTitle: String(l.title), respondUntil: null, expiredCount: 0 };
    }

    // Süresi dolmuş çağrıları kapat
    const expired = await tx`
      UPDATE listing_waitlist
      SET status = 'suresi_doldu', updated_at = now()
      WHERE listing_id = ${listingId} AND status = 'cagrildi' AND respond_until <= now()
      RETURNING id
    `;

    const shouldCallNext = opts.callNext || expired.length > 0;
    if (!shouldCallNext) {
      return { calledUserId: null, listingTitle: String(l.title), respondUntil: null, expiredCount: expired.length };
    }

    const [activeCall] = await tx`
      SELECT id FROM listing_waitlist WHERE listing_id = ${listingId} AND status = 'cagrildi' LIMIT 1
    `;
    if (activeCall) {
      return { calledUserId: null, listingTitle: String(l.title), respondUntil: null, expiredCount: expired.length };
    }

    // Engelli olmayan sıradaki ilk tek alıcıyı seç
    const [next] = await tx`
      SELECT w.id, w.user_id
      FROM listing_waitlist w
      JOIN users u ON u.id = w.user_id AND u.status = 'active'
      WHERE w.listing_id = ${listingId}
        AND w.status = 'sirada'
        AND w.user_id <> ${l.user_id}
        AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.user_id = ${l.user_id} AND b.blocked_id = w.user_id)
             OR (b.user_id = w.user_id AND b.blocked_id = ${l.user_id})
        )
      ORDER BY w.id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (!next) {
      return { calledUserId: null, listingTitle: String(l.title), respondUntil: null, expiredCount: expired.length };
    }

    const until = new Date(Date.now() + WAITLIST_RESPOND_HOURS * 3600_000);
    await tx`
      UPDATE listing_waitlist
      SET status = 'cagrildi', called_at = now(), respond_until = ${until}, updated_at = now()
      WHERE id = ${next.id}
    `;
    return {
      calledUserId: String(next.user_id),
      listingTitle: String(l.title),
      respondUntil: until.toISOString(),
      expiredCount: expired.length,
    };
  });

  // Bildirim & Web Push uzun DB işleminin dışında gönderilir!
  if (result.calledUserId) {
    const href = `/ilan/${listingId}`;
    const body = `${result.listingTitle}: Önceki görüşme sonuçlanmadı, sıra sende! ${WAITLIST_RESPOND_HOURS} saat içinde “İlgileniyorum” veya “Vazgeçtim” yanıtını ver.`;
    await notice(result.calledUserId, 'Sıra sende! Taşıt için görüşebilirsin', body, href, true);
    await pushToTargets({
      userIds: [result.calledUserId],
      payload: { title: 'Sıra sende! Taşıt yeniden uygun', body, url: href },
    }).catch(() => {});
  }
  return result;
}

/** Zamanlı iş (jobs.ts) tarafından süresi dolan bekleme sırası çağrılarını ilerletir. */
export async function sweepExpiredWaitlists(): Promise<number> {
  const rows = await sql`
    SELECT DISTINCT listing_id
    FROM listing_waitlist
    WHERE status = 'cagrildi' AND respond_until <= now()
    LIMIT 100
  `;
  let n = 0;
  for (const r of rows) {
    const out = await processWaitlistTransition(Number(r.listing_id), { callNext: false });
    n += out.expiredCount;
  }
  return n;
}

async function loadTradeGraphData() {
  const [listingRows, prefRows, blockRows] = await Promise.all([
    sql`
      SELECT l.id, l.user_id, l.category, l.brand, l.brand_name, l.series, l.series_name,
             l.title, l.year, l.usage, l.price, l.city, l.status, l.updated_at,
             (SELECT thumb FROM photos p WHERE p.listing_id = l.id ORDER BY sort LIMIT 1) AS thumb
      FROM listings l
      JOIN trade_preferences tp ON tp.listing_id = l.id AND tp.enabled = true
      WHERE l.status = 'yayinda' AND l.price > 0 AND ${publicDealerVisible()}
      LIMIT 400
    `,
    sql`SELECT * FROM trade_preferences WHERE enabled = true LIMIT 500`,
    sql`SELECT user_id, blocked_id FROM blocks LIMIT 5000`,
  ]);
  const nodes: TradeListingNode[] = listingRows.map((r) => ({
    id: Number(r.id),
    userId: String(r.user_id),
    category: String(r.category),
    brand: String(r.brand),
    brandName: String(r.brand_name),
    series: String(r.series),
    seriesName: String(r.series_name),
    title: String(r.title),
    year: Number(r.year),
    usage: r.usage !== null ? Number(r.usage) : null,
    price: Number(r.price),
    city: Number(r.city),
    status: String(r.status),
    updatedAt: new Date(r.updated_at).toISOString(),
    thumb: (r.thumb as string | null) ?? '',
  }));
  const prefs = new Map<number, TradePreference>();
  for (const p of prefRows) {
    prefs.set(Number(p.listing_id), {
      listingId: Number(p.listing_id),
      enabled: Boolean(p.enabled),
      acceptedCategories: (p.accepted_categories ?? []) as string[],
      acceptedBrands: (p.accepted_brands ?? []) as string[],
      acceptedSeries: (p.accepted_series ?? []) as string[],
      yearMin: p.year_min !== null ? Number(p.year_min) : null,
      kmMax: p.km_max !== null ? Number(p.km_max) : null,
      cities: ((p.cities ?? []) as number[]).map(Number),
      maxCashPay: Number(p.max_cash_pay ?? 0),
      minCashReceive: Number(p.min_cash_receive ?? 0),
    });
  }
  const blocked = new Set(blockRows.map((b) => `${b.user_id}|${b.blocked_id}`));
  return { nodes, prefs, blocked };
}

async function threadParty(threadId: string, userId: string) {
  const [th] = await sql`
    SELECT th.*, l.title, l.price AS live_price, l.status AS listing_status, l.expires_at AS listing_expires_at
    FROM threads th JOIN listings l ON l.id = th.listing_id
    WHERE th.id::text = ${threadId}
  `;
  if (!th || (th.buyer_id !== userId && th.seller_id !== userId)) return notFound('Görüşme bulunamadı.');
  const isBuyer = th.buyer_id === userId;
  const otherId = isBuyer ? String(th.seller_id) : String(th.buyer_id);
  const [bl] = await sql`SELECT 1 FROM blocks WHERE (user_id = ${userId} AND blocked_id = ${otherId}) OR (user_id = ${otherId} AND blocked_id = ${userId})`;
  return { th, isBuyer, otherId, blocked: Boolean(bl) };
}

function sanitizeBargain(b: Record<string, any> | undefined, isBuyer: boolean, livePrice: number, attempts24h: number) {
  const stepSize = bargainStepSize(livePrice || Number(b?.listing_price_snapshot ?? 1_000_000));
  if (!b) {
    return {
      bargain: null,
      stepSize,
      attemptsLeft: Math.max(0, 3 - attempts24h),
      disclosure: 'Ortak fiyat yalnız ilan fiyatına bağlı sabit adımlardan seçilir; karşı tarafın gizli sınırı asla gösterilmez. Eşleşme oluşması yalnızca aralığın bu adımı kapsadığını gösterir.',
    };
  }
  return {
    bargain: {
      id: String(b.id),
      status: String(b.status),
      roundNo: Number(b.round_no),
      listingPriceSnapshot: Number(b.listing_price_snapshot),
      iSubmitted: isBuyer ? Boolean(b.buyer_submitted_at) : Boolean(b.seller_submitted_at),
      otherSubmitted: isBuyer ? Boolean(b.seller_submitted_at) : Boolean(b.buyer_submitted_at),
      proposedPrice: b.proposed_price !== null ? Number(b.proposed_price) : null,
      iApproved: isBuyer ? Boolean(b.buyer_approved) : Boolean(b.seller_approved),
      otherApproved: isBuyer ? Boolean(b.seller_approved) : Boolean(b.buyer_approved),
      expiresAt: new Date(b.expires_at).toISOString(),
    },
    stepSize,
    attemptsLeft: Math.max(0, 3 - attempts24h),
    disclosure: 'Ortak fiyat yalnız ilan fiyatına bağlı sabit adımlardan seçilir; karşı tarafın gizli sınırı asla gösterilmez. Eşleşme oluşması yalnızca aralığın bu adımı kapsadığını gösterir.',
  };
}

export const phase3Routes: Routes = {
  // ——— 02: Takas tercihleri ve ikili/üçlü eşleşmeler
  'GET /me/listings/:id/trade': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id, user_id, title, price, status FROM listings WHERE id = ${id} AND user_id = ${u.id}`;
    if (!l) return notFound('İlan bulunamadı.');

    const [prefRow] = await sql`SELECT * FROM trade_preferences WHERE listing_id = ${id}`;
    const preference: TradePreference = prefRow
      ? {
          listingId: id,
          enabled: Boolean(prefRow.enabled),
          acceptedCategories: (prefRow.accepted_categories ?? []) as string[],
          acceptedBrands: (prefRow.accepted_brands ?? []) as string[],
          acceptedSeries: (prefRow.accepted_series ?? []) as string[],
          yearMin: prefRow.year_min !== null ? Number(prefRow.year_min) : null,
          kmMax: prefRow.km_max !== null ? Number(prefRow.km_max) : null,
          cities: ((prefRow.cities ?? []) as number[]).map(Number),
          maxCashPay: Number(prefRow.max_cash_pay ?? 0),
          minCashReceive: Number(prefRow.min_cash_receive ?? 0),
        }
      : {
          listingId: id,
          enabled: false,
          acceptedCategories: [],
          acceptedBrands: [],
          acceptedSeries: [],
          yearMin: null,
          kmMax: null,
          cities: [],
          maxCashPay: 0,
          minCashReceive: 0,
        };

    const { nodes, prefs, blocked } = await loadTradeGraphData();
    const matches = preference.enabled && l.status === 'yayinda' ? findTradeMatches(id, nodes, prefs, blocked) : [];

    const propRows = await sql`
      SELECT tp.id, tp.kind, tp.cycle_key, tp.status, tp.created_at,
             jsonb_agg(jsonb_build_object(
               'ownerId', tl.owner_id,
               'mine', tl.owner_id = ${u.id},
               'giveListingId', tl.give_listing_id,
               'giveTitle', lg.title,
               'givePrice', lg.price,
               'receiveListingId', tl.receive_listing_id,
               'receiveTitle', lr.title,
               'receivePrice', lr.price,
               'cashDelta', tl.cash_delta,
               'decision', tl.decision
             ) ORDER BY tl.id) AS legs
      FROM trade_proposals tp
      JOIN trade_legs tl ON tl.proposal_id = tp.id
      JOIN listings lg ON lg.id = tl.give_listing_id
      JOIN listings lr ON lr.id = tl.receive_listing_id
      WHERE EXISTS (SELECT 1 FROM trade_legs x WHERE x.proposal_id = tp.id AND (x.give_listing_id = ${id} OR x.owner_id = ${u.id}))
      GROUP BY tp.id
      ORDER BY tp.created_at DESC LIMIT 20
    `;

    return {
      preference,
      matches,
      proposals: propRows.map((r) => ({
        id: Number(r.id),
        kind: r.kind as 'ikili' | 'uclu',
        cycleKey: String(r.cycle_key),
        status: String(r.status),
        createdAt: new Date(r.created_at).toISOString(),
        legs: r.legs,
      })),
      disclaimer: 'Takas eşleşmesi bilgilendirme ve ön mutabakat amaçlıdır; uygulama para transferi veya noter/mülkiyet devri yapmaz.',
    };
  },

  'PUT /me/listings/:id/trade': async ({ p, body }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id FROM listings WHERE id = ${id} AND user_id = ${u.id}`;
    if (!l) return notFound('İlan bulunamadı.');
    const b = await body(z.object({
      enabled: z.boolean(),
      acceptedCategories: z.array(z.string().max(40)).max(25).default([]),
      acceptedBrands: z.array(z.string().max(80)).max(40).default([]),
      acceptedSeries: z.array(z.string().max(80)).max(40).default([]),
      yearMin: z.number().int().min(1900).max(2100).nullable().optional(),
      kmMax: z.number().int().min(0).max(5_000_000).nullable().optional(),
      cities: z.array(z.number().int().min(1).max(81)).max(81).default([]),
      maxCashPay: z.number().int().min(0).max(100_000_000_000).default(0),
      minCashReceive: z.number().int().min(0).max(100_000_000_000).default(0),
    }));
    await sql`
      INSERT INTO trade_preferences (listing_id, enabled, accepted_categories, accepted_brands, accepted_series, year_min, km_max, cities, max_cash_pay, min_cash_receive, updated_at)
      VALUES (${id}, ${b.enabled}, ${b.acceptedCategories}, ${b.acceptedBrands}, ${b.acceptedSeries}, ${b.yearMin ?? null}, ${b.kmMax ?? null}, ${b.cities}, ${b.maxCashPay}, ${b.minCashReceive}, now())
      ON CONFLICT (listing_id) DO UPDATE SET
        enabled = excluded.enabled,
        accepted_categories = excluded.accepted_categories,
        accepted_brands = excluded.accepted_brands,
        accepted_series = excluded.accepted_series,
        year_min = excluded.year_min,
        km_max = excluded.km_max,
        cities = excluded.cities,
        max_cash_pay = excluded.max_cash_pay,
        min_cash_receive = excluded.min_cash_receive,
        updated_at = now()
    `;
    await invalidatePhase3OnListingChange(id, { contentChanged: true });
    return { ok: true };
  },

  'POST /me/trades/propose': async ({ body }) => {
    const u = await requireUser();
    await limit('takas-teklif', u.id, 15, 86400);
    const b = await body(z.object({
      kind: z.enum(['ikili', 'uclu']),
      listingIds: z.array(t.id).min(2).max(3),
    }));
    if ((b.kind === 'ikili' && b.listingIds.length !== 2) || (b.kind === 'uclu' && b.listingIds.length !== 3)) {
      bad('Takas türü ile araç sayısı uyuşmuyor.');
    }
    const { nodes, prefs, blocked } = await loadTradeGraphData();
    const myListingId = b.listingIds[0]!;
    const mine = nodes.find((n) => n.id === myListingId && n.userId === u.id);
    if (!mine) bad('İlk araç senin yayındaki ve takasa açık ilanın olmalı.');

    const matches = findTradeMatches(myListingId, nodes, prefs, blocked);
    const key = canonicalCycleKey(b.kind, b.listingIds);
    const match = matches.find((m) => m.cycleKey === key);
    if (!match) return bad('Bu takas döngüsü tüm tarafların güncel koşullarını sağlamıyor.');

    const propId = await sql.begin<number>(async (tx) => {
      const [dup] = await tx`SELECT id FROM trade_proposals WHERE cycle_key = ${key} AND status IN ('beklemede', 'onaylandi')`;
      if (dup) throw new HttpError(409, 'Bu takas döngüsü için zaten aktif bir teklif var.');
      const [pr] = await tx`
        INSERT INTO trade_proposals (kind, cycle_key, created_by)
        VALUES (${b.kind}, ${key}, ${u.id})
        RETURNING id
      `;
      for (const leg of match.legs) {
        const isMe = leg.ownerId === u.id;
        await tx`
          INSERT INTO trade_legs (proposal_id, owner_id, give_listing_id, receive_listing_id, cash_delta, give_version, decision, decided_at)
          VALUES (${pr!.id}, ${leg.ownerId}, ${leg.give.id}, ${leg.receive.id}, ${leg.cashDelta}, ${leg.give.updatedAt}, ${isMe ? 'kabul' : 'beklemede'}, ${isMe ? new Date() : null})
        `;
      }
      return Number(pr!.id);
    });

    const others = match.legs.filter((l) => l.ownerId !== u.id);
    await noticeMany(others.map((l) => ({
      userId: l.ownerId,
      title: b.kind === 'uclu' ? 'Üçlü takas teklifi geldi' : 'Karşılıklı takas teklifi geldi',
      body: `${l.give.title} karşılığında ${l.receive.title} (${l.cashDelta === 0 ? 'farksız' : l.cashDelta > 0 ? `+${formatPrice(l.cashDelta)} ödeme` : `${formatPrice(Math.abs(l.cashDelta))} alım`}). Onaylamak veya reddetmek için İlanlarım sayfasını aç.`,
      href: '/hesabim',
    })));
    await audit(u.id, 'takas-teklifi', 'trade_proposal', propId, { kind: b.kind, cycleKey: key });
    return { id: propId, status: 'beklemede' as const };
  },

  'POST /me/trades/:id/decide': async ({ p, body }) => {
    const u = await requireUser();
    const pid = Number(p.id) || 0;
    const b = await body(z.object({ decision: z.enum(['kabul', 'red']) }));

    const outcome = await sql.begin(async (tx) => {
      const [pr] = await tx`SELECT * FROM trade_proposals WHERE id = ${pid} FOR UPDATE`;
      if (!pr) throw new HttpError(404, 'Takas teklifi bulunamadı.');
      if (pr.status !== 'beklemede') throw new HttpError(409, 'Bu takas teklifi artık beklemede değil.');

      const legs = await tx`
        SELECT tl.*, l.status AS live_status, l.updated_at AS live_updated_at, l.expires_at AS live_expires_at
        FROM trade_legs tl JOIN listings l ON l.id = tl.give_listing_id
        WHERE tl.proposal_id = ${pid}
      `;
      const myLeg = legs.find((x) => x.owner_id === u.id);
      if (!myLeg) throw new HttpError(403, 'Bu takas teklifinin tarafı değilsin.');

      // Herhangi bir araç satıldı, kapandı veya değiştiyse teklif geçersiz sayılır
      const invalid = legs.some(
        (x) =>
          effectiveListingStatus(x.live_status, x.live_expires_at) !== 'yayinda' ||
          new Date(x.live_updated_at).getTime() !== new Date(x.give_version).getTime(),
      );
      if (invalid) {
        await tx`UPDATE trade_proposals SET status = 'gecersiz', updated_at = now() WHERE id = ${pid}`;
        return { status: 'gecersiz' as const, owners: legs.map((x) => String(x.owner_id)) };
      }

      await tx`UPDATE trade_legs SET decision = ${b.decision}, decided_at = now() WHERE id = ${myLeg.id}`;
      if (b.decision === 'red') {
        await tx`UPDATE trade_proposals SET status = 'reddedildi', updated_at = now() WHERE id = ${pid}`;
        return { status: 'reddedildi' as const, owners: legs.map((x) => String(x.owner_id)) };
      }

      const allAccepted = legs.every((x) => (x.id === myLeg.id ? true : x.decision === 'kabul'));
      if (allAccepted) {
        await tx`UPDATE trade_proposals SET status = 'onaylandi', updated_at = now() WHERE id = ${pid}`;
        return { status: 'onaylandi' as const, owners: legs.map((x) => String(x.owner_id)) };
      }
      return { status: 'beklemede' as const, owners: [] as string[] };
    });

    if (outcome.status === 'onaylandi') {
      await noticeMany(outcome.owners.map((oid) => ({
        userId: oid,
        title: 'Takas teklifi tüm taraflarca onaylandı',
        body: 'Tüm taraflar ön mutabakat verdi. Noter ve ekspertiz aşamasını yüz yüze tamamlayabilirsiniz (uygulama ödeme/devir yapmaz).',
        href: '/hesabim',
      })));
    } else if (outcome.status === 'reddedildi' || outcome.status === 'gecersiz') {
      await noticeMany(outcome.owners.filter((o) => o !== u.id).map((oid) => ({
        userId: oid,
        title: outcome.status === 'reddedildi' ? 'Takas teklifi reddedildi' : 'Takas teklifi geçersiz oldu',
        body: outcome.status === 'reddedildi' ? 'Taraflardan biri takası kabul etmediği için teklif kapatıldı.' : 'İlanlardan biri değiştiği veya kapandığı için takas geçersiz oldu.',
        href: '/hesabim',
      })));
    }
    return { ok: true, status: outcome.status };
  },

  // ——— 04: Gizli Pazarlık
  'GET /threads/:id/bargain': async ({ p }) => {
    const u = await requireUser();
    const { th, isBuyer } = await threadParty(p.id!, u.id);

    // Süresi dolmuş veya ilan fiyatı değişmiş açık turu otomatik kapat
    await sql`
      UPDATE secret_bargains
      SET status = CASE
        WHEN expires_at <= now() THEN 'suresi_doldu'
        WHEN listing_price_snapshot <> ${Number(th.live_price)} THEN 'iptal'
        ELSE status
      END, updated_at = now()
      WHERE thread_id = ${th.id}
        AND status IN ('acik', 'eslesti')
        AND (expires_at <= now() OR listing_price_snapshot <> ${Number(th.live_price)})
    `;

    const [latest] = await sql`
      SELECT id, status, round_no, listing_price_snapshot, buyer_submitted_at, seller_submitted_at,
             proposed_price, buyer_approved, seller_approved, expires_at
      FROM secret_bargains
      WHERE thread_id = ${th.id}
      ORDER BY created_at DESC LIMIT 1
    `;
    const [cnt] = await sql`
      SELECT count(*)::int AS n FROM secret_bargains
      WHERE thread_id = ${th.id} AND created_at >= now() - interval '24 hours'
    `;
    return sanitizeBargain(latest, isBuyer, Number(th.live_price), Number(cnt?.n ?? 0));
  },

  'POST /threads/:id/bargain/start': async ({ p }) => {
    const u = await requireUser();
    const { th, isBuyer, otherId, blocked } = await threadParty(p.id!, u.id);
    if (blocked) bad('Bu kişiyle pazarlık başlatılamaz.');
    if (effectiveListingStatus(th.listing_status, th.listing_expires_at) !== 'yayinda') bad('İlan yayında değil.');
    const livePrice = Number(th.live_price);
    if (!Number.isSafeInteger(livePrice) || livePrice <= 0) bad('Fiyatsız ilanda gizli pazarlık başlatılamaz.');

    const [cnt] = await sql`
      SELECT count(*)::int AS n FROM secret_bargains
      WHERE thread_id = ${th.id} AND created_at >= now() - interval '24 hours'
    `;
    if (Number(cnt?.n ?? 0) >= 3) bad('Aynı görüşmede 24 saat içinde en fazla 3 gizli pazarlık turu açılabilir. Doğrudan mesajla görüşebilirsin.');

    const created = await sql.begin(async (tx) => {
      const [active] = await tx`SELECT id FROM secret_bargains WHERE thread_id = ${th.id} AND status IN ('acik', 'eslesti') FOR UPDATE`;
      if (active) return active;
      const [maxR] = await tx`SELECT coalesce(max(round_no), 0)::int AS r FROM secret_bargains WHERE thread_id = ${th.id}`;
      const [row] = await tx`
        INSERT INTO secret_bargains (listing_id, thread_id, buyer_id, seller_id, round_no, listing_price_snapshot, expires_at)
        VALUES (${th.listing_id}, ${th.id}, ${th.buyer_id}, ${th.seller_id}, ${Number(maxR?.r ?? 0) + 1}, ${livePrice}, now() + interval '24 hours')
        RETURNING *
      `;
      return row!;
    });

    await notice(otherId, 'Gizli pazarlık başlatıldı', `${th.title}: Karşı taraf gizli fiyat eşleştirme turu başlattı. Tutarın karşı tarafa asla gösterilmez.`, `/mesajlar?g=${th.id}`);
    return sanitizeBargain(created, isBuyer, livePrice, Number(cnt?.n ?? 0) + 1);
  },

  'POST /threads/:id/bargain/submit': async ({ p, body }) => {
    const u = await requireUser();
    await limit('gizli-pazarlik', u.id, 15, 3600);
    const { th, isBuyer, otherId, blocked } = await threadParty(p.id!, u.id);
    if (blocked) bad('Bu kişiyle pazarlık kapalı.');
    const b = await body(z.object({ amount: z.number().int('Tam sayı TL yaz.').min(1000).max(100_000_000_000) }));

    const result = await sql.begin(async (tx) => {
      const [row] = await tx`
        SELECT * FROM secret_bargains
        WHERE thread_id = ${th.id} AND status = 'acik'
        FOR UPDATE
      `;
      if (!row) throw new HttpError(404, 'Aktif bir gizli pazarlık turu yok. Önce yeni tur başlat.');
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await tx`UPDATE secret_bargains SET status = 'suresi_doldu', updated_at = now() WHERE id = ${row.id}`;
        throw new HttpError(409, 'Bu pazarlık turunun süresi doldu.');
      }
      if (Number(row.listing_price_snapshot) !== Number(th.live_price)) {
        await tx`UPDATE secret_bargains SET status = 'iptal', updated_at = now() WHERE id = ${row.id}`;
        throw new HttpError(409, 'İlan fiyatı değiştiği için bu pazarlık turu sonlandı.');
      }

      const enc = encrypt(String(b.amount));
      const [updated] = isBuyer
        ? await tx`UPDATE secret_bargains SET buyer_max_enc = ${enc}, buyer_submitted_at = now(), updated_at = now() WHERE id = ${row.id} RETURNING *`
        : await tx`UPDATE secret_bargains SET seller_min_enc = ${enc}, seller_submitted_at = now(), updated_at = now() WHERE id = ${row.id} RETURNING *`;

      if (updated!.buyer_max_enc && updated!.seller_min_enc) {
        // Şifre yalnız sunucu belleğinde çözülür; log/bildirim/istemciye ASLA çıkmaz!
        const buyerMax = Number(decrypt(updated!.buyer_max_enc));
        const sellerMin = Number(decrypt(updated!.seller_min_enc));
        const evalRes = evaluateSecretBargain({
          listingPrice: Number(updated!.listing_price_snapshot),
          sellerMin,
          buyerMax,
        });
        const [finalRow] = evalRes.matched
          ? await tx`UPDATE secret_bargains SET status = 'eslesti', proposed_price = ${evalRes.proposedPrice}, updated_at = now() WHERE id = ${row.id} RETURNING *`
          : await tx`UPDATE secret_bargains SET status = 'uyusmadi', proposed_price = NULL, updated_at = now() WHERE id = ${row.id} RETURNING *`;
        return { row: finalRow!, evaluated: true as const, matched: evalRes.matched };
      }
      return { row: updated!, evaluated: false as const, matched: false };
    });

    if (result.evaluated) {
      const msgTitle = result.matched ? 'Gizli pazarlıkta ortak fiyat önerisi oluştu' : 'Gizli pazarlık: ortak fiyat bulunamadı';
      const msgBody = result.matched
        ? `${th.title}: İki tarafın aralığına uyan bağlayıcı olmayan bir fiyat adımı bulundu. Onaylamak için görüşmeyi aç.`
        : `${th.title}: Bu turda ortak fiyat adımı oluşmadı. Sınırlar paylaşılmadı; yeni tur açabilir veya mesajla görüşebilirsin.`;
      await notice(otherId, msgTitle, msgBody, `/mesajlar?g=${th.id}`);
    } else {
      await notice(otherId, 'Gizli pazarlık tutarı girildi', `${th.title}: Karşı taraf gizli tutarını girdi, senin girişin bekleniyor.`, `/mesajlar?g=${th.id}`);
    }

    const [cnt] = await sql`SELECT count(*)::int AS n FROM secret_bargains WHERE thread_id = ${th.id} AND created_at >= now() - interval '24 hours'`;
    return sanitizeBargain(result.row, isBuyer, Number(th.live_price), Number(cnt?.n ?? 0));
  },

  'POST /threads/:id/bargain/withdraw': async ({ p }) => {
    const u = await requireUser();
    const { th, isBuyer } = await threadParty(p.id!, u.id);
    const [row] = await sql`
      UPDATE secret_bargains
      SET status = 'iptal', buyer_max_enc = NULL, seller_min_enc = NULL, updated_at = now()
      WHERE thread_id = ${th.id} AND status = 'acik'
      RETURNING *
    `;
    if (!row) bad('Geri çekilebilecek açık pazarlık turu yok.');
    const [cnt] = await sql`SELECT count(*)::int AS n FROM secret_bargains WHERE thread_id = ${th.id} AND created_at >= now() - interval '24 hours'`;
    return sanitizeBargain(row, isBuyer, Number(th.live_price), Number(cnt?.n ?? 0));
  },

  'POST /threads/:id/bargain/approve': async ({ p, body }) => {
    const u = await requireUser();
    const { th, isBuyer, otherId } = await threadParty(p.id!, u.id);
    const b = await body(z.object({ approve: z.boolean() }));

    const out = await sql.begin(async (tx) => {
      const [row] = await tx`SELECT * FROM secret_bargains WHERE thread_id = ${th.id} AND status = 'eslesti' FOR UPDATE`;
      if (!row) throw new HttpError(409, 'Onay bekleyen ortak fiyat önerisi yok.');
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await tx`UPDATE secret_bargains SET status = 'suresi_doldu', updated_at = now() WHERE id = ${row.id}`;
        throw new HttpError(409, 'Pazarlık süresi doldu.');
      }
      if (!b.approve) {
        const [rej] = await tx`UPDATE secret_bargains SET status = 'reddedildi', updated_at = now() WHERE id = ${row.id} RETURNING *`;
        return { row: rej!, bothApprovedNow: false };
      }
      const prevBoth = Boolean(row.buyer_approved && row.seller_approved);
      const [upd] = isBuyer
        ? await tx`UPDATE secret_bargains SET buyer_approved = true, updated_at = now() WHERE id = ${row.id} RETURNING *`
        : await tx`UPDATE secret_bargains SET seller_approved = true, updated_at = now() WHERE id = ${row.id} RETURNING *`;
      const nowBoth = Boolean(upd!.buyer_approved && upd!.seller_approved);
      if (nowBoth && !prevBoth) {
        const [fin] = await tx`UPDATE secret_bargains SET status = 'onaylandi', updated_at = now() WHERE id = ${row.id} RETURNING *`;
        const noteBody = `Gizli pazarlık önerisi (${formatPrice(Number(fin!.proposed_price))}) her iki tarafça onaylandı. (Bağlayıcı olmayan ön mutabakattır; ekspertiz ve noter devrini yüz yüze tamamlayın.)`;
        await tx`INSERT INTO messages (thread_id, sender_id, body) VALUES (${th.id}, ${u.id}, ${noteBody})`;
        await tx`UPDATE threads SET last_at = now(), last_body = ${noteBody.slice(0, 140)} WHERE id = ${th.id}`;
        return { row: fin!, bothApprovedNow: true };
      }
      return { row: upd!, bothApprovedNow: false };
    });

    if (out.bothApprovedNow) {
      await notice(otherId, 'Gizli pazarlık iki tarafça onaylandı', `${th.title}: ${formatPrice(Number(out.row.proposed_price))} ön mutabakatı tamamlandı.`, `/mesajlar?g=${th.id}`);
    }
    const [cnt] = await sql`SELECT count(*)::int AS n FROM secret_bargains WHERE thread_id = ${th.id} AND created_at >= now() - interval '24 hours'`;
    return sanitizeBargain(out.row, isBuyer, Number(th.live_price), Number(cnt?.n ?? 0));
  },

  // ——— 19: "Görüşme sürüyor" ve kaporasız bekleme sırası
  'POST /me/listings/:id/deal-stage': async ({ p, body }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const b = await body(z.object({ dealStage: z.enum(['acik', 'gorusme_suruyor']) }));
    const [l] = await sql`UPDATE listings SET deal_stage = ${b.dealStage}, updated_at = now() WHERE id = ${id} AND user_id = ${u.id} AND status = 'yayinda' RETURNING id, deal_stage`;
    if (!l) return notFound('Yalnız yayındaki kendi ilanının görüşme durumunu değiştirebilirsin.');
    await audit(u.id, 'ilan-gorusme-durumu', 'listing', id, { dealStage: b.dealStage });
    return { ok: true, dealStage: l.deal_stage as 'acik' | 'gorusme_suruyor' };
  },

  'GET /listings/:id/waitlist': async ({ p }) => {
    const u = await currentUser();
    const id = Number(p.id) || 0;
    await processWaitlistTransition(id, { callNext: false });

    const [l] = await sql`SELECT id, user_id, deal_stage, status, expires_at FROM listings WHERE id = ${id}`;
    if (!l) return notFound('İlan bulunamadı.');
    const activeRows = await sql`
      SELECT id, user_id, status, respond_until
      FROM listing_waitlist
      WHERE listing_id = ${id} AND status IN ('sirada', 'cagrildi', 'ilgileniyor')
      ORDER BY id ASC
    `;
    const myIdx = u ? activeRows.findIndex((x) => x.user_id === u.id) : -1;
    const myRow = myIdx >= 0 ? activeRows[myIdx] : null;
    return {
      dealStage: (l.deal_stage ?? 'acik') as 'acik' | 'gorusme_suruyor',
      listingStatus: effectiveListingStatus(l.status, l.expires_at),
      queueCount: activeRows.length,
      isOwner: u?.id === l.user_id,
      myStatus: myRow ? String(myRow.status) : null,
      myPosition: myIdx >= 0 ? myIdx + 1 : null,
      respondUntil: myRow?.respond_until ? new Date(myRow.respond_until).toISOString() : null,
      respondWindowHours: WAITLIST_RESPOND_HOURS,
      disclaimer: 'Sıraya girmek ücretsizdir ve kapora gerektirmez; satıcı için satış garantisi oluşturmaz.',
    };
  },

  'POST /listings/:id/waitlist/join': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id, user_id, status, expires_at FROM listings l WHERE l.id = ${id} AND l.status = 'yayinda' AND ${publicDealerVisible()}`;
    if (!l) return notFound('İlan yayında değil.');
    if (l.user_id === u.id) bad('Kendi ilanın için sıraya giremezsin.');
    const [bl] = await sql`SELECT 1 FROM blocks WHERE (user_id = ${l.user_id} AND blocked_id = ${u.id}) OR (user_id = ${u.id} AND blocked_id = ${l.user_id})`;
    if (bl) bad('Bu ilan için sıraya girilemiyor.');

    await sql`
      INSERT INTO listing_waitlist (listing_id, user_id, status)
      VALUES (${id}, ${u.id}, 'sirada')
      ON CONFLICT (listing_id, user_id) WHERE status IN ('sirada', 'cagrildi', 'ilgileniyor') DO NOTHING
    `;
    const active = await sql`SELECT user_id FROM listing_waitlist WHERE listing_id = ${id} AND status IN ('sirada', 'cagrildi', 'ilgileniyor') ORDER BY id ASC`;
    const pos = active.findIndex((x) => x.user_id === u.id) + 1;
    return { ok: true, position: pos, queueCount: active.length };
  },

  'POST /listings/:id/waitlist/leave': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [left] = await sql`
      UPDATE listing_waitlist
      SET status = 'vazgecti', updated_at = now()
      WHERE listing_id = ${id} AND user_id = ${u.id} AND status IN ('sirada', 'cagrildi', 'ilgileniyor')
      RETURNING status
    `;
    if (left) {
      await processWaitlistTransition(id, { callNext: true });
    }
    return { ok: true };
  },

  'POST /listings/:id/waitlist/respond': async ({ p, body }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const b = await body(z.object({ action: z.enum(['ilgileniyor', 'vazgecti']) }));

    await processWaitlistTransition(id, { callNext: false });

    const [l] = await sql`SELECT id, user_id, title, status, expires_at FROM listings WHERE id = ${id}`;
    if (!l || effectiveListingStatus(l.status, l.expires_at) !== 'yayinda') return bad('İlan artık yayında değil.');

    const [row] = await sql`
      UPDATE listing_waitlist
      SET status = ${b.action}, updated_at = now()
      WHERE listing_id = ${id} AND user_id = ${u.id} AND status = 'cagrildi' AND respond_until > now()
      RETURNING id
    `;
    if (!row) bad('Aktif bir çağrın bulunmuyor veya yanıt süren doldu.');

    if (b.action === 'vazgecti') {
      await processWaitlistTransition(id, { callNext: true });
      return { ok: true, status: 'vazgecti' as const, threadId: null };
    }

    const msg = 'Bekleme sırası çağrısını kabul ettim, araçla ilgileniyorum. Görüşebilir miyiz?';
    const threadId = await sql.begin<string>(async (tx) => {
      const [th] = await tx`
        INSERT INTO threads (listing_id, buyer_id, seller_id, last_body)
        VALUES (${id}, ${u.id}, ${l.user_id}, ${msg.slice(0, 140)})
        ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_at = now(), last_body = excluded.last_body
        RETURNING id
      `;
      await tx`INSERT INTO messages (thread_id, sender_id, body) VALUES (${th!.id}, ${u.id}, ${msg})`;
      return String(th!.id);
    });
    await notice(String(l.user_id), 'Sıradaki alıcı görüşmek istiyor', `${l.title}: Bekleme sırasındaki alıcı çağrıya olumlu döndü.`, `/mesajlar?g=${threadId}`);
    return { ok: true, status: 'ilgileniyor' as const, threadId };
  },

  'POST /me/listings/:id/waitlist/advance': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id FROM listings WHERE id = ${id} AND user_id = ${u.id} AND status = 'yayinda'`;
    if (!l) return notFound('Yayındaki ilanın bulunamadı.');

    // Önceki "cagrildi/ilgileniyor" kişiyi kapattıktan sonra sıradaki tek alıcıyı çağır
    await sql`
      UPDATE listing_waitlist
      SET status = 'vazgecti', updated_at = now()
      WHERE listing_id = ${id} AND status IN ('cagrildi', 'ilgileniyor')
    `;
    const res = await processWaitlistTransition(id, { callNext: true });
    return {
      ok: true,
      called: Boolean(res.calledUserId),
      respondUntil: res.respondUntil,
      message: res.calledUserId
        ? `Sıradaki alıcıya bildirim gönderildi (${WAITLIST_RESPOND_HOURS} saat yanıt süresi).`
        : 'Sırada bekleyen uygun alıcı bulunmuyor.',
    };
  },
};
