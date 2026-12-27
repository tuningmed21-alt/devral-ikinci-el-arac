import 'server-only';
/**
 * Faz 5 sunucu uçları:
 * - 18: Dijital Araç Pasaportu (zaman çizelgesi, özel erişimli belgeler, tek kullanımlık devir)
 * - 12: Fotoğraflardan Otomatik Tanıtım Videosu (sürüm/iş kaydı, QR hedefi, güncellik denetimi)
 * - 07: Uzaktan Canlı Araç İnceleme (süreli 2 kişilik oda, sunucusuz WebRTC sinyalleşme)
 */
import {
  parseIceServers,
  PASSPORT_KINDS,
  sanitizePassportTitle,
  videoVersionFingerprint,
  type PassportKind,
} from '@/domain/passport';
import { effectiveListingStatus } from '@/domain/types';
import { sql } from '../db';
import { env } from '../env';
import { aiConfigured, runEconomicAi } from '../gemini';
import { audit, bad, HttpError, limit, notFound, requireUser } from '../http';
import { notice } from '../notify';
import { newToken } from '../security';
import { readPrivateMedia, removeStored, storePrivateMedia } from '../storage';
import { t, z, type Routes } from './kit';

const VALID_KINDS = new Set<string>(PASSPORT_KINDS.map(([k]) => k));

async function liveRoomAuth(roomId: string, userId: string, requireActive = false) {
  const [room] = await sql`
    SELECT r.*, l.status AS listing_status, l.expires_at AS listing_expires_at, l.title AS listing_title
    FROM live_inspection_rooms r JOIN listings l ON l.id = r.listing_id
    WHERE r.id::text = ${roomId}
  `;
  if (!room || (room.seller_id !== userId && room.buyer_id !== userId)) {
    return notFound('Canlı inceleme odası bulunamadı veya erişim yetkin yok.');
  }
  const otherId = room.seller_id === userId ? String(room.buyer_id) : String(room.seller_id);
  const [bl] = await sql`SELECT 1 FROM blocks WHERE (user_id = ${userId} AND blocked_id = ${otherId}) OR (user_id = ${otherId} AND blocked_id = ${userId})`;
  if (bl) throw new HttpError(403, 'Engellenmiş kullanıcı nedeniyle canlı görüşme kapalı.');

  if (requireActive) {
    if (effectiveListingStatus(room.listing_status, room.listing_expires_at) !== 'yayinda') {
      throw new HttpError(410, 'İlan artık yayında olmadığı için canlı oda kapandı.');
    }
    if (room.status !== 'onaylandi') {
      throw new HttpError(409, 'Canlı inceleme odası henüz onaylanmadı veya kapandı.');
    }
    if (new Date(room.expires_at).getTime() <= Date.now()) {
      await sql`UPDATE live_inspection_rooms SET status = 'tamamlandi', updated_at = now() WHERE id = ${room.id}`;
      throw new HttpError(410, 'Bu canlı inceleme odasının süresi doldu.');
    }
  }
  return { room, isSeller: room.seller_id === userId, otherId };
}

export const phase5Routes: Routes = {
  // ——— 18: Dijital Araç Pasaportu
  'GET /me/garage/:id/passport': async ({ p }) => {
    const u = await requireUser();
    const [g] = await sql`SELECT id, data FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');

    const [entries, transfers, myListings] = await Promise.all([
      sql`
        SELECT id, kind, event_date, km, title, notes, doc_file_key, doc_mime, verification_level, share_on_listing_id, created_at
        FROM vehicle_passport_entries
        WHERE garage_id = ${g.id} AND user_id = ${u.id}
        ORDER BY event_date DESC, id DESC LIMIT 200
      `,
      sql`
        SELECT id, token, entry_ids, status, expires_at, created_at
        FROM vehicle_passport_transfers
        WHERE garage_id = ${g.id} AND from_user_id = ${u.id}
        ORDER BY created_at DESC LIMIT 20
      `,
      sql`
        SELECT id, title, status FROM listings
        WHERE user_id = ${u.id} AND status IN ('taslak', 'incelemede', 'yayinda')
        ORDER BY updated_at DESC LIMIT 30
      `,
    ]);

    return {
      entries: entries.map((e) => ({
        id: Number(e.id),
        kind: e.kind as PassportKind,
        eventDate: new Date(e.event_date).toISOString().slice(0, 10),
        km: e.km !== null ? Number(e.km) : null,
        title: String(e.title),
        notes: String(e.notes ?? ''),
        hasDoc: Boolean(e.doc_file_key),
        docUrl: e.doc_file_key ? `/api/me/garage/${g.id}/passport/${e.id}/doc` : null,
        docMime: (e.doc_mime as string | null) ?? null,
        verificationLevel: e.verification_level as 'elle' | 'belgeli' | 'dogrulandi',
        shareOnListingId: e.share_on_listing_id !== null ? Number(e.share_on_listing_id) : null,
        createdAt: new Date(e.created_at).toISOString(),
      })),
      transfers: transfers.map((tr) => ({
        id: String(tr.id),
        url: `/pasaport-devir/${tr.token}`,
        entryCount: (tr.entry_ids as number[]).length,
        status: tr.status === 'beklemede' && new Date(tr.expires_at).getTime() <= Date.now() ? 'suresi_doldu' : String(tr.status),
        expiresAt: new Date(tr.expires_at).toISOString(),
      })),
      myListings: myListings.map((l) => ({ id: Number(l.id), title: String(l.title || `Taslak #${l.id}`), status: String(l.status) })),
      disclaimer: 'Dijital araç pasaportu sahibinin bakım ve belge arşividir; resmî sicil veya noter mülkiyet devri yerine geçmez.',
    };
  },

  'POST /me/garage/:id/passport': async ({ p, body }) => {
    const u = await requireUser();
    const [g] = await sql`SELECT id, data FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');
    const b = await body(z.object({
      kind: z.string().refine((k) => VALID_KINDS.has(k), 'Kayıt türü seçilmeli.'),
      eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Geçerli bir tarih seç.'),
      km: z.number().int().min(0).max(5_000_000).nullable().optional(),
      title: t.text(3, 140, 'Başlık'),
      notes: z.string().trim().max(1000).default(''),
      shareOnListingId: t.id.nullable().optional(),
    }));

    let shareId: number | null = null;
    if (b.shareOnListingId) {
      const [ownL] = await sql`SELECT id FROM listings WHERE id = ${b.shareOnListingId} AND user_id = ${u.id}`;
      if (!ownL) bad('Özet yalnızca kendi ilanında paylaşılabilir.');
      shareId = Number(ownL!.id);
    }

    const [row] = await sql`
      INSERT INTO vehicle_passport_entries (garage_id, user_id, kind, event_date, km, title, notes, verification_level, share_on_listing_id)
      VALUES (${g.id}, ${u.id}, ${b.kind}, ${b.eventDate}, ${b.km ?? null}, ${b.title}, ${b.notes}, 'elle', ${shareId})
      RETURNING id
    `;
    return { id: Number(row!.id) };
  },

  'POST /me/garage/:id/passport/extract-doc': async ({ p, req }) => {
    const u = await requireUser();
    await limit('pasaport-ocr', u.id, 15, 3600);
    const [g] = await sql`SELECT id FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');
    if (!aiConfigured()) {
      return { ok: false, message: 'Belgeden tarih/km önerisi servisi kapalı; bilgileri elle girebilirsin.', suggestedDate: null, suggestedKm: null, suggestedTitle: null };
    }
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length || buf.length > 4_500_000) bad('Görsel 4,5 MB’tan küçük olmalı.');

    const schema = {
      type: 'object',
      properties: {
        tarih: { type: ['string', 'null'] },
        km: { type: ['integer', 'null'] },
        ozet_baslik: { type: ['string', 'null'] },
      },
      required: ['tarih', 'km', 'ozet_baslik'],
    } as const;
    try {
      const { text } = await runEconomicAi({
        system: [
          'Araç bakım/servis/ekspertiz/muayene belgesinden YALNIZCA tarih (YYYY-MM-DD), kilometre (tam sayı) ve kısa başlık (kişi adı, plaka, şasi, telefon, TC olmadan!) öner.',
          'Emin olmadığın alanı null bırak. Yalnız geçerli JSON döndür.',
        ].join('\n'),
        prompt: 'Bu belgeden tarih, km ve kişisel veri içermeyen kısa işlem başlığı öner.',
        image: { base64: buf.toString('base64'), mime: req.headers.get('content-type') || 'image/jpeg' },
        jsonSchema: schema as unknown as Record<string, unknown>,
        maxTokens: 160,
      });
      const clean = text.replace(/```(?:json)?/gi, '').trim();
      const s = clean.indexOf('{'); const e = clean.lastIndexOf('}');
      if (s < 0 || e <= s) throw new Error('JSON yok');
      const j = JSON.parse(clean.slice(s, e + 1)) as { tarih?: string | null; km?: number | null; ozet_baslik?: string | null };
      return {
        ok: true,
        suggestedDate: j.tarih && /^\d{4}-\d{2}-\d{2}$/.test(j.tarih) ? j.tarih : null,
        suggestedKm: typeof j.km === 'number' && Number.isInteger(j.km) && j.km >= 0 && j.km <= 5_000_000 ? j.km : null,
        suggestedTitle: j.ozet_baslik ? sanitizePassportTitle(j.ozet_baslik) : null,
        message: 'Önerilen alanları kontrol edip onayladıktan sonra kaydet.',
      };
    } catch {
      return { ok: false, message: 'Belge okunamadı; bilgileri elle girebilirsin.', suggestedDate: null, suggestedKm: null, suggestedTitle: null };
    }
  },

  'POST /me/garage/:id/passport/:entryId/doc': async ({ p, req }) => {
    const u = await requireUser();
    await limit('pasaport-belge', u.id, 30, 3600);
    const eid = Number(p.entryId) || 0;
    const [entry] = await sql`
      SELECT id, doc_file_key FROM vehicle_passport_entries
      WHERE id = ${eid} AND garage_id::text = ${p.id!} AND user_id = ${u.id}
    `;
    if (!entry) return notFound('Pasaport kaydı bulunamadı.');
    const buf = Buffer.from(await req.arrayBuffer());
    const stored = await storePrivateMedia('pasaport', buf, req.headers.get('content-type') ?? '');
    if (entry.doc_file_key) await removeStored([String(entry.doc_file_key)]);
    await sql`
      UPDATE vehicle_passport_entries
      SET doc_file_key = ${stored.key}, doc_mime = ${stored.mime}, verification_level = 'belgeli'
      WHERE id = ${eid}
    `;
    return { ok: true, docUrl: `/api/me/garage/${p.id}/passport/${eid}/doc`, mime: stored.mime, verificationLevel: 'belgeli' as const };
  },

  'GET /me/garage/:id/passport/:entryId/doc': async ({ p }) => {
    const u = await requireUser();
    const eid = Number(p.entryId) || 0;
    // STRICT owner-only check: başka hesap belge URL'sine ASLA erişemez!
    const [entry] = await sql`
      SELECT doc_file_key FROM vehicle_passport_entries
      WHERE id = ${eid} AND garage_id::text = ${p.id!} AND user_id = ${u.id}
    `;
    if (!entry?.doc_file_key) return notFound('Belge bulunamadı.');
    const file = await readPrivateMedia(String(entry.doc_file_key));
    if (!file) return notFound('Belge dosyası bulunamadı.');
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        'content-type': file.mime,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-disposition': file.mime === 'application/pdf' ? 'inline; filename="belge.pdf"' : 'inline',
      },
    });
  },

  'DELETE /me/garage/:id/passport/:entryId': async ({ p }) => {
    const u = await requireUser();
    const eid = Number(p.entryId) || 0;
    const [deleted] = await sql`
      DELETE FROM vehicle_passport_entries
      WHERE id = ${eid} AND garage_id::text = ${p.id!} AND user_id = ${u.id}
      RETURNING doc_file_key
    `;
    if (!deleted) return notFound('Kayıt bulunamadı.');
    if (deleted.doc_file_key) await removeStored([String(deleted.doc_file_key)]);
    return { ok: true };
  },

  'GET /listings/:id/passport-summary': async ({ p }) => {
    const id = Number(p.id) || 0;
    const rows = await sql`
      SELECT e.id, e.kind, e.event_date, e.km, e.title, e.verification_level
      FROM vehicle_passport_entries e
      JOIN listings l ON l.id = e.share_on_listing_id AND l.user_id = e.user_id
      WHERE e.share_on_listing_id = ${id} AND l.status = 'yayinda'
      ORDER BY e.event_date DESC LIMIT 30
    `;
    return rows.map((e) => ({
      id: Number(e.id),
      kind: e.kind as PassportKind,
      eventDate: new Date(e.event_date).toISOString().slice(0, 10),
      km: e.km !== null ? Number(e.km) : null,
      title: sanitizePassportTitle(String(e.title)),
      verificationLevel: e.verification_level as 'elle' | 'belgeli' | 'dogrulandi',
    }));
  },

  'POST /me/garage/:id/passport/transfer': async ({ p, body }) => {
    const u = await requireUser();
    await limit('pasaport-devir', u.id, 10, 86400);
    const [g] = await sql`SELECT id, data FROM garage WHERE id::text = ${p.id!} AND user_id = ${u.id}`;
    if (!g) return notFound('Garaj kaydı bulunamadı.');
    const b = await body(z.object({
      entryIds: z.array(t.id).max(100).default([]),
      daysValid: z.number().int().min(1).max(7).default(3),
    }));
    const validEntries = b.entryIds.length
      ? await sql`SELECT id, kind, event_date, km, title FROM vehicle_passport_entries WHERE garage_id = ${g.id} AND user_id = ${u.id} AND id = ANY(${b.entryIds}::bigint[])`
      : [];
    const token = newToken();
    const expiresAt = new Date(Date.now() + b.daysValid * 86400_000);
    const [tr] = await sql`
      INSERT INTO vehicle_passport_transfers (garage_id, from_user_id, token, entry_ids, expires_at)
      VALUES (${g.id}, ${u.id}, ${token}, ${validEntries.map((x) => Number(x.id))}, ${expiresAt})
      RETURNING id
    `;
    await audit(u.id, 'pasaport-devir-daveti', 'vehicle_passport_transfer', String(tr!.id), { entries: validEntries.length });
    return {
      id: String(tr!.id),
      token,
      url: `/pasaport-devir/${token}`,
      expiresAt: expiresAt.toISOString(),
      previewEntries: validEntries.map((e) => ({
        kind: e.kind as PassportKind,
        eventDate: new Date(e.event_date).toISOString().slice(0, 10),
        km: e.km !== null ? Number(e.km) : null,
        title: sanitizePassportTitle(String(e.title)),
      })),
    };
  },

  'POST /me/garage/:id/passport/transfer/:transferId/cancel': async ({ p }) => {
    const u = await requireUser();
    const [row] = await sql`
      UPDATE vehicle_passport_transfers
      SET status = 'iptal', decided_at = now()
      WHERE id::text = ${p.transferId!} AND garage_id::text = ${p.id!} AND from_user_id = ${u.id} AND status = 'beklemede'
      RETURNING id
    `;
    if (!row) return notFound('Bekleyen devir daveti bulunamadı.');
    return { ok: true };
  },

  'GET /passport-transfers/:token': async ({ p }) => {
    const u = await requireUser();
    const [tr] = await sql`
      SELECT tr.*, g.data AS vehicle_data
      FROM vehicle_passport_transfers tr JOIN garage g ON g.id = tr.garage_id
      WHERE tr.token = ${p.token!}
    `;
    if (!tr || tr.status !== 'beklemede' || new Date(tr.expires_at).getTime() <= Date.now()) {
      return notFound('Bu pasaport devir daveti geçersiz, kullanılmış veya süresi dolmuş.');
    }
    const entryIds = (tr.entry_ids as number[]).map(Number);
    const entries = entryIds.length
      ? await sql`SELECT kind, event_date, km, title FROM vehicle_passport_entries WHERE id = ANY(${entryIds}::bigint[]) AND garage_id = ${tr.garage_id}`
      : [];
    // Eski sahibin kişisel bilgisi, faturası, plakası, gizli notları ASLA gösterilmez
    return {
      isSender: tr.from_user_id === u.id,
      expiresAt: new Date(tr.expires_at).toISOString(),
      vehicle: {
        category: String(tr.vehicle_data?.category ?? ''),
        brandName: String(tr.vehicle_data?.brandName ?? ''),
        seriesName: String(tr.vehicle_data?.seriesName ?? ''),
        year: Number(tr.vehicle_data?.year ?? 0),
        usage: tr.vehicle_data?.usage ?? null,
      },
      entries: entries.map((e) => ({
        kind: e.kind as PassportKind,
        eventDate: new Date(e.event_date).toISOString().slice(0, 10),
        km: e.km !== null ? Number(e.km) : null,
        title: sanitizePassportTitle(String(e.title)),
      })),
      disclaimer: 'Yalnızca önceki sahibin seçtiği ve kişisel verilerden arındırılmış bakım özeti aktarılır. Faturalar, plaka, şasi ve özel notlar aktarılmaz. Bu işlem resmî sicil veya noter mülkiyet devri değildir.',
    };
  },

  'POST /passport-transfers/:token/respond': async ({ p, body }) => {
    const u = await requireUser();
    const b = await body(z.object({ action: z.enum(['kabul', 'red']) }));

    const res = await sql.begin(async (tx) => {
      const [tr] = await tx`
        SELECT tr.*, g.data AS vehicle_data
        FROM vehicle_passport_transfers tr JOIN garage g ON g.id = tr.garage_id
        WHERE tr.token = ${p.token!}
        FOR UPDATE
      `;
      if (!tr || tr.status !== 'beklemede') throw new HttpError(404, 'Bu devir daveti daha önce kullanılmış veya kapatılmış.');
      if (new Date(tr.expires_at).getTime() <= Date.now()) {
        await tx`UPDATE vehicle_passport_transfers SET status = 'suresi_doldu', decided_at = now() WHERE id = ${tr.id}`;
        throw new HttpError(410, 'Devir davetinin süresi dolmuş.');
      }
      if (tr.from_user_id === u.id) throw new HttpError(400, 'Kendi davetini kabul edemezsin.');

      if (b.action === 'red') {
        await tx`UPDATE vehicle_passport_transfers SET status = 'red', decided_at = now() WHERE id = ${tr.id}`;
        return { status: 'red' as const, newGarageId: null as string | null, fromUserId: String(tr.from_user_id) };
      }

      // Yeni sahibin garajına yalnız temiz araç iskeleti ve kişisel verisiz özet kayıtları aktarılır
      const cleanVehicle = {
        category: String(tr.vehicle_data?.category ?? 'otomobil'),
        brand: String(tr.vehicle_data?.brand ?? ''),
        series: String(tr.vehicle_data?.series ?? ''),
        model: tr.vehicle_data?.model ?? null,
        brandName: String(tr.vehicle_data?.brandName ?? ''),
        seriesName: String(tr.vehicle_data?.seriesName ?? ''),
        year: Number(tr.vehicle_data?.year ?? 2020),
        usage: tr.vehicle_data?.usage ?? null,
        attrs: {},
        nickname: '',
        dates: {},
      };
      const [newG] = await tx`INSERT INTO garage (user_id, data) VALUES (${u.id}, ${tx.json(cleanVehicle as never)}) RETURNING id`;
      const entryIds = (tr.entry_ids as number[]).map(Number);
      if (entryIds.length) {
        const srcEntries = await tx`
          SELECT kind, event_date, km, title FROM vehicle_passport_entries
          WHERE id = ANY(${entryIds}::bigint[]) AND garage_id = ${tr.garage_id}
        `;
        for (const e of srcEntries) {
          await tx`
            INSERT INTO vehicle_passport_entries (garage_id, user_id, kind, event_date, km, title, notes, doc_file_key, verification_level)
            VALUES (${newG!.id}, ${u.id}, ${e.kind}, ${e.event_date}, ${e.km}, ${sanitizePassportTitle(String(e.title))}, '', NULL, 'elle')
          `;
        }
      }
      await tx`
        UPDATE vehicle_passport_transfers
        SET status = 'kabul', accepted_by = ${u.id}, new_garage_id = ${newG!.id}, decided_at = now()
        WHERE id = ${tr.id}
      `;
      return { status: 'kabul' as const, newGarageId: String(newG!.id), fromUserId: String(tr.from_user_id) };
    });

    await audit(u.id, `pasaport-devir-${res.status}`, 'vehicle_passport_transfer', p.token!, { newGarageId: res.newGarageId });
    await notice(res.fromUserId, res.status === 'kabul' ? 'Dijital araç pasaportu özeti devralındı' : 'Dijital araç pasaportu daveti reddedildi', 'İşlem tamamlandı.', '/garaj');
    return { ok: true, status: res.status, newGarageId: res.newGarageId };
  },

  // ——— 12: Fotoğraflardan Otomatik Tanıtım Videosu
  'GET /me/listings/:id/video-config': async ({ p }) => {
    const u = await requireUser();
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id, user_id, title, brand_name, series_name, year, usage, price, city, district, status FROM listings WHERE id = ${id} AND user_id = ${u.id}`;
    if (!l) return notFound('İlan bulunamadı.');
    const photos = await sql`SELECT id, url, thumb, masked FROM photos WHERE listing_id = ${id} ORDER BY sort, created_at`;
    const photoIds = photos.map((x) => String(x.id));
    const currentHash = videoVersionFingerprint({ listingId: id, price: Number(l.price), photoIds });

    // Eski sürüm işleri güncelliğini kaybetmiş olarak işaretle
    await sql`
      UPDATE listing_video_jobs SET status = 'gecersiz'
      WHERE listing_id = ${id} AND status = 'hazir' AND version_hash <> ${currentHash}
    `;
    const jobs = await sql`
      SELECT id, duration_sec, aspect, version_hash, status, created_at
      FROM listing_video_jobs WHERE listing_id = ${id}
      ORDER BY created_at DESC LIMIT 10
    `;
    return {
      listingId: id,
      status: String(l.status),
      publicUrl: `${env.siteUrl}/ilan/${id}`,
      versionHash: currentHash,
      ttsConfigured: false,
      photos: photos.map((ph) => ({ id: String(ph.id), url: String(ph.url), thumb: String(ph.thumb), masked: Boolean(ph.masked) })),
      jobs: jobs.map((j) => ({
        id: String(j.id),
        durationSec: Number(j.duration_sec),
        aspect: String(j.aspect),
        status: String(j.status),
        isCurrent: j.version_hash === currentHash && j.status === 'hazir',
        createdAt: new Date(j.created_at).toISOString(),
      })),
    };
  },

  'POST /me/listings/:id/video-jobs': async ({ p, body }) => {
    const u = await requireUser();
    await limit('video-uret', u.id, 20, 86400);
    const id = Number(p.id) || 0;
    const [l] = await sql`SELECT id, price, status FROM listings WHERE id = ${id} AND user_id = ${u.id}`;
    if (!l) return notFound('İlan bulunamadı.');
    if (l.status !== 'yayinda') bad('Tanıtım videosu yalnızca yayındaki ilanlar için oluşturulabilir.');
    const b = await body(z.object({
      photoIds: z.array(z.uuid()).min(1).max(20),
      durationSec: z.union([z.literal(15), z.literal(30)]),
      aspect: z.enum(['9:16', '1:1']),
      status: z.enum(['hazir', 'iptal']).default('hazir'),
    }));
    const versionHash = videoVersionFingerprint({ listingId: id, price: Number(l.price), photoIds: b.photoIds });
    const [job] = await sql`
      INSERT INTO listing_video_jobs (listing_id, user_id, photo_ids, duration_sec, aspect, version_hash, status)
      VALUES (${id}, ${u.id}, ${b.photoIds}, ${b.durationSec}, ${b.aspect}, ${versionHash}, ${b.status})
      RETURNING id
    `;
    return { id: String(job!.id), versionHash, status: b.status };
  },

  // ——— 07: Uzaktan Canlı Araç İnceleme
  'GET /threads/:id/live-rooms': async ({ p }) => {
    const u = await requireUser();
    const [th] = await sql`SELECT id, buyer_id, seller_id FROM threads WHERE id::text = ${p.id!}`;
    if (!th || (th.buyer_id !== u.id && th.seller_id !== u.id)) return notFound('Görüşme bulunamadı.');

    // Süresi dolmuş onaylı odaları kapat
    await sql`
      UPDATE live_inspection_rooms
      SET status = 'tamamlandi', updated_at = now()
      WHERE thread_id = ${th.id} AND status = 'onaylandi' AND expires_at <= now()
    `;

    const rooms = await sql`
      SELECT id, scheduled_at, checklist, status, expires_at, requested_by, created_at
      FROM live_inspection_rooms
      WHERE thread_id = ${th.id}
      ORDER BY created_at DESC LIMIT 10
    `;
    const ice = parseIceServers(process.env.ICE_SERVERS_JSON);
    return {
      rooms: rooms.map((r) => ({
        id: String(r.id),
        scheduledAt: new Date(r.scheduled_at).toISOString(),
        checklist: (r.checklist ?? []) as string[],
        status: String(r.status),
        expiresAt: new Date(r.expires_at).toISOString(),
        requestedByMe: r.requested_by === u.id,
        createdAt: new Date(r.created_at).toISOString(),
      })),
      iceServers: ice.iceServers,
      stunConfigured: ice.stunConfigured,
      turnConfigured: ice.turnConfigured,
    };
  },

  'POST /threads/:id/live-rooms': async ({ p, body }) => {
    const u = await requireUser();
    await limit('canli-oda', u.id, 10, 86400);
    const [th] = await sql`
      SELECT th.*, l.status AS listing_status, l.expires_at AS listing_expires_at, l.title
      FROM threads th JOIN listings l ON l.id = th.listing_id
      WHERE th.id::text = ${p.id!}
    `;
    if (!th || (th.buyer_id !== u.id && th.seller_id !== u.id)) return notFound('Görüşme bulunamadı.');
    if (effectiveListingStatus(th.listing_status, th.listing_expires_at) !== 'yayinda') bad('İlan yayında değil.');
    const otherId = th.buyer_id === u.id ? String(th.seller_id) : String(th.buyer_id);
    const [bl] = await sql`SELECT 1 FROM blocks WHERE (user_id = ${u.id} AND blocked_id = ${otherId}) OR (user_id = ${otherId} AND blocked_id = ${u.id})`;
    if (bl) bad('Bu kişiyle canlı görüşme başlatılamaz.');

    const b = await body(z.object({
      scheduledAt: z.string().refine((d) => Number.isFinite(Date.parse(d)) && Date.parse(d) > Date.now() - 300_000, 'Geçerli bir görüşme zamanı seç.'),
      checklist: z.array(z.string().trim().max(120)).max(10).default([]),
    }));
    const sched = new Date(b.scheduledAt);
    const expiresAt = new Date(Math.max(Date.now(), sched.getTime()) + 2 * 3600_000);

    const [room] = await sql`
      INSERT INTO live_inspection_rooms (thread_id, listing_id, seller_id, buyer_id, requested_by, scheduled_at, checklist, expires_at)
      VALUES (${th.id}, ${th.listing_id}, ${th.seller_id}, ${th.buyer_id}, ${u.id}, ${sched}, ${b.checklist}, ${expiresAt})
      RETURNING id
    `;
    await notice(otherId, 'Canlı görüntülü araç inceleme isteği', `${th.title}: ${sched.toLocaleString('tr-TR')} için görüntülü inceleme istendi.`, `/mesajlar?g=${th.id}`);
    return { id: String(room!.id), status: 'istendi' as const };
  },

  'POST /live-rooms/:id/manage': async ({ p, body }) => {
    const u = await requireUser();
    const { room, otherId } = await liveRoomAuth(p.id!, u.id, false);
    const b = await body(z.object({
      action: z.enum(['onayla', 'reddet', 'iptal', 'tamamla', 'yeniden_planla']),
      scheduledAt: z.string().optional(),
    }));
    if (b.action === 'yeniden_planla') {
      if (!b.scheduledAt || !Number.isFinite(Date.parse(b.scheduledAt))) return bad('Yeni zaman seç.');
      const sched = new Date(b.scheduledAt);
      const exp = new Date(Math.max(Date.now(), sched.getTime()) + 2 * 3600_000);
      await sql`UPDATE live_inspection_rooms SET scheduled_at = ${sched}, expires_at = ${exp}, status = 'istendi', requested_by = ${u.id}, updated_at = now() WHERE id = ${room.id}`;
      await notice(otherId, 'Canlı inceleme yeniden planlandı', `${room.listing_title}: Yeni zaman ${sched.toLocaleString('tr-TR')}.`, `/mesajlar?g=${room.thread_id}`);
      return { ok: true, status: 'istendi' };
    }
    const nextMap = { onayla: 'onaylandi', reddet: 'reddedildi', iptal: 'iptal', tamamla: 'tamamlandi' } as const;
    const next = nextMap[b.action];
    const exp = b.action === 'onayla' ? new Date(Math.max(Date.now() + 2 * 3600_000, new Date(room.expires_at).getTime())) : room.expires_at;
    await sql`UPDATE live_inspection_rooms SET status = ${next}, expires_at = ${exp}, updated_at = now() WHERE id = ${room.id}`;
    await notice(otherId, `Canlı inceleme durumu: ${next}`, String(room.listing_title), `/mesajlar?g=${room.thread_id}`);
    return { ok: true, status: next };
  },

  'POST /live-rooms/:id/signal': async ({ p, body }) => {
    const u = await requireUser();
    await limit('webrtc-sinyal', u.id, 300, 3600);
    const { room } = await liveRoomAuth(p.id!, u.id, true);
    const b = await body(z.object({
      kind: z.enum(['offer', 'answer', 'ice', 'bye', 'ready']),
      payload: z.record(z.string(), z.unknown()).default({}),
    }));
    const [row] = await sql`
      INSERT INTO live_inspection_signals (room_id, sender_id, kind, payload)
      VALUES (${room.id}, ${u.id}, ${b.kind}, ${sql.json(b.payload as never)})
      RETURNING id
    `;
    return { id: Number(row!.id) };
  },

  'GET /live-rooms/:id/signals': async ({ p, url }) => {
    const u = await requireUser();
    const { room } = await liveRoomAuth(p.id!, u.id, true);
    const afterId = Number(url.searchParams.get('after')) || 0;
    const rows = await sql`
      SELECT id, kind, payload, created_at
      FROM live_inspection_signals
      WHERE room_id = ${room.id} AND sender_id <> ${u.id} AND id > ${afterId}
      ORDER BY id ASC LIMIT 50
    `;
    return {
      signals: rows.map((r) => ({ id: Number(r.id), kind: String(r.kind), payload: r.payload as Record<string, unknown> })),
    };
  },
};
