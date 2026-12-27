import 'server-only';
import { randomUUID } from 'node:crypto';
import { del, get, put } from '@vercel/blob';
import sharp, { type Metadata, type Sharp } from 'sharp';
import { env } from './env';
import { bad } from './http';
import { sql } from './db';

export type Stored = { url: string; thumb: string; key: string; thumbKey: string; dhash: string };

/** Hesap silme ile fotoğraf yazma arasında aynı kullanıcı kilidini kullanır. */
export async function lockUserStorage(tx: any, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(726402, hashtext(${userId}))`;
}
async function save(key: string, bytes: Buffer): Promise<{ url: string; key: string }> {
  if (env.blob) { const b = await put(key, bytes, { access: 'private', contentType: 'image/webp', cacheControlMaxAge: 0 }); return { url: `/foto/${b.pathname}`, key: b.url }; }
  await sql`INSERT INTO files (key, type, bytes) VALUES (${key}, 'image/webp', ${bytes})`;
  return { url: `/foto/${key}`, key };
}
/** Fotoğrafı döndürür, küçültür, konum dahil tüm EXIF bilgisini atar ve iki boy WebP olarak saklar. */
export async function storePhoto(input: Buffer): Promise<Stored> {
  let img: Sharp; let meta: Metadata;
  try { img = sharp(input, { limitInputPixels: 60_000_000, failOn: 'error' }).rotate(); meta = await img.metadata(); } catch { return bad('Bu dosya fotoğraf olarak okunamadı veya piksel sınırı aşıldı. JPEG, PNG veya WebP yükle.'); }
  if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format ?? '')) return bad('Yalnız JPEG, PNG veya WebP fotoğraf yüklenebilir.');
  if ((meta.width ?? 0) * (meta.height ?? 0) > 60_000_000) return bad('Fotoğraf piksel sınırı aştığı için yüklenemedi.');
  if ((meta.width ?? 0) < 400 || (meta.height ?? 0) < 300) return bad('Fotoğraf çok küçük. En az 400x300 piksel olmalı.');
  const [big, small, tiny] = await Promise.all([
    img.clone().resize(1600, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    img.clone().resize(640, 480, { fit: 'cover' }).webp({ quality: 74 }).toBuffer(),
    img.clone().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer(),
  ]);
  let bits = ''; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += tiny[y * 9 + x]! < tiny[y * 9 + x + 1]! ? '1' : '0';
  const id = randomUUID();
  const [a, b] = await Promise.allSettled([save(`ilan/${id}.webp`, big), save(`ilan/${id}-k.webp`, small)]);
  const failure = a.status === 'rejected' ? a : b.status === 'rejected' ? b : null;
  if (failure) {
    await removeStored([a.status === 'fulfilled' ? a.value.key : null, b.status === 'fulfilled' ? b.value.key : null]);
    throw failure.reason;
  }
  if (a.status !== 'fulfilled' || b.status !== 'fulfilled') throw new Error('Fotoğraf kaydedilemedi.');
  return { url: a.value.url, thumb: b.value.url, key: a.value.key, thumbKey: b.value.key, dhash: BigInt(`0b${bits}`).toString(16).padStart(16, '0') };
}

async function deleteOne(key: string) {
  if (key.startsWith('https://')) await del(key);
  else await sql`DELETE FROM files WHERE key = ${key}`;
}

/** Anahtarları kalıcı kuyruğa yazar; veritabanı işlemi içinde de aynı fonksiyon kullanılabilir. */
export async function queueStorageDeletions(keys: (string | null)[], tx: any = sql): Promise<{ key: string; id: number }[]> {
  const out: { key: string; id: number }[] = [];
  for (const key of [...new Set(keys.filter((x): x is string => !!x))]) {
    const [q] = await tx`INSERT INTO storage_deletions (storage_key) VALUES (${key}) ON CONFLICT (storage_key) DO UPDATE SET attempts = 0, last_error = NULL, next_at = now() RETURNING id`;
    out.push({ key, id: Number(q!.id) });
  }
  return out;
}

/**
 * Dosya anahtarını önce kalıcı kuyruğa yazar, sonra silmeyi dener.
 * Başarısız silme anahtarını ve retry zamanını korur; hata sessizce kaybolmaz.
 */
export async function removeStored(keys: (string | null)[]): Promise<{ queued: number; failed: number }> {
  const queued = await queueStorageDeletions(keys); let failed = 0;
  for (const { key, id } of queued) {
    try {
      await deleteOne(key);
      await sql`DELETE FROM storage_deletions WHERE id = ${id}`;
    } catch (e) {
      failed++;
      await sql`UPDATE storage_deletions SET attempts = attempts + 1, last_error = ${String((e as Error).message).slice(0, 300)}, next_at = now() + interval '1 hour' WHERE id = ${id}`;
    }
  }
  return { queued: queued.length, failed };
}

export type StorageFlushResult = { done: number; failed: number };

/** Başarısız silmeleri yeniden dener; geri çekilme en fazla günlük olur, 10. hatada durmaz. */
export async function flushStorageDeletions(max = 100): Promise<StorageFlushResult> {
  const rows = await sql`SELECT id, storage_key, attempts FROM storage_deletions WHERE next_at <= now() ORDER BY id LIMIT ${max}`;
  let done = 0; let failed = 0;
  for (const r of rows) {
    try {
      await deleteOne(r.storage_key);
      await sql`DELETE FROM storage_deletions WHERE id = ${r.id}`;
      done++;
    } catch (e) {
      failed++;
      await sql`UPDATE storage_deletions SET attempts = attempts + 1, last_error = ${String((e as Error).message).slice(0, 300)}, next_at = now() + (LEAST(${r.attempts + 1}, 24) * interval '1 hour') WHERE id = ${r.id}`;
    }
  }
  return { done, failed };
}

/**
 * Özel erişimli (sohbet eki veya araç pasaportu belgesi) dosya saklama.
 * Asla public ilan/ yolunu kullanmaz; yalnızca yetkili API uçlarından akıtılır.
 */
export async function storePrivateMedia(
  prefix: 'mesaj' | 'pasaport',
  input: Buffer,
  declaredMime: string,
): Promise<{ key: string; mime: string }> {
  if (!input.length) bad('Dosya boş.');
  const id = randomUUID();

  // Görsel: sharp ile doğrula, EXIF/GPS sıyır ve WebP'ye çevir
  const isPdf = input.subarray(0, 5).toString('ascii') === '%PDF-';
  const isMp4 = input.length > 12 && input.subarray(4, 8).toString('ascii') === 'ftyp';
  const isWebm = input.length > 4 && input[0] === 0x1a && input[1] === 0x45 && input[2] === 0xdf && input[3] === 0xa3;

  let bytes: Buffer;
  let mime: string;
  let ext: string;

  if (prefix === 'pasaport' && isPdf) {
    if (input.length > 8_000_000) bad('PDF belgesi en fazla 8 MB olabilir.');
    bytes = input;
    mime = 'application/pdf';
    ext = 'pdf';
  } else if (prefix === 'mesaj' && (isMp4 || isWebm)) {
    if (input.length > 12_000_000) bad('Kısa video en fazla 12 MB olabilir.');
    bytes = input;
    mime = isMp4 ? 'video/mp4' : 'video/webm';
    ext = isMp4 ? 'mp4' : 'webm';
  } else {
    if (input.length > 4_500_000) bad('Görsel en fazla 4,5 MB olabilir.');
    try {
      const img = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();
      const meta = await img.metadata();
      if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format ?? '')) {
        return bad(prefix === 'pasaport' ? 'Yalnız JPEG, PNG, WebP veya PDF belge yüklenebilir.' : 'Yalnız JPEG, PNG, WebP fotoğraf veya kısa MP4/WebM video yüklenebilir.');
      }
      bytes = await img.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      mime = 'image/webp';
      ext = 'webp';
    } catch {
      return bad(`Dosya formatı desteklenmiyor (${declaredMime || 'bilinmiyor'}).`);
    }
  }

  const keyPath = `${prefix}/${id}.${ext}`;
  if (env.blob) {
    const b = await put(keyPath, bytes, { access: 'private', contentType: mime, cacheControlMaxAge: 0 });
    return { key: b.url, mime };
  }
  await sql`INSERT INTO files (key, type, bytes) VALUES (${keyPath}, ${mime}, ${bytes})`;
  return { key: keyPath, mime };
}

/** Özel erişimli dosyayı yalnızca sunucu yetki kontrolünden sonra okur. */
export async function readPrivateMedia(storageKey: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (/^https?:\/\//i.test(storageKey)) {
    if (!env.blob) return null;
    try {
      const result = await get(storageKey, { access: 'private', useCache: false });
      if (!result || result.statusCode !== 200) return null;
      return {
        bytes: new Uint8Array(await new Response(result.stream).arrayBuffer()),
        mime: result.blob.contentType || 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }
  const [f] = await sql`SELECT type, bytes FROM files WHERE key = ${storageKey}`;
  if (!f) return null;
  return { bytes: new Uint8Array(f.bytes), mime: String(f.type) };
}
