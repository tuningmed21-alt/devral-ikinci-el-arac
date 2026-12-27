import { get } from '@vercel/blob';
import { photoAccessDecision } from '@/domain/photo-access';
import { sql } from '@/server/db';
import { env } from '@/server/env';
import { currentUser } from '@/server/http';

const notFound = () => new Response('Bulunamadı', { status: 404, headers: { 'cache-control': 'no-store' } });
const localPath = (value: unknown) => typeof value === 'string' && value.startsWith('/foto/') ? value.slice('/foto/'.length) : null;

async function photoAccess(key: string) {
  const localUrl = `/foto/${key}`;
  const [p] = await sql`
    SELECT l.user_id, l.status, l.expires_at, l.dealer_id, l.seller_type, d.status AS dealer_status,
      p.storage_key, p.thumb_key, p.url, p.thumb
    FROM photos p JOIN listings l ON l.id = p.listing_id
    LEFT JOIN dealers d ON d.id = l.dealer_id
    WHERE p.storage_key = ${key} OR p.thumb_key = ${key} OR p.url = ${localUrl} OR p.thumb = ${localUrl}
    ORDER BY p.id LIMIT 1`;
  if (!p) return null;
  const dealerOk = p.seller_type === 'bireysel'
    ? !p.dealer_id || p.dealer_status === 'onayli'
    : !!p.dealer_id && p.dealer_status === 'onayli';
  const decision = photoAccessDecision(p.status, p.expires_at, dealerOk, p.user_id, await currentUser());
  if (!decision.allowed) return { allowed: false, public: false };
  const isThumb = p.thumb_key === key || p.thumb === key || p.thumb === localUrl || localPath(p.thumb) === key;
  const stored = (isThumb ? p.thumb_key : p.storage_key) ?? key;
  const storageKey = typeof stored === 'string' && stored.startsWith('/foto/') ? stored.slice('/foto/'.length) : stored;
  const fileKey = (isThumb ? localPath(p.thumb) : localPath(p.url)) ?? (typeof storageKey === 'string' && !/^https?:\/\//i.test(storageKey) ? storageKey : key);
  return { allowed: true, public: decision.isPublic, storageKey, fileKey };
}

/** Yerel ve private Blob fotoğraflarını aynı yetki kurallarıyla sunar. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  if (!/^ilan\/[A-Za-z0-9_-]+\.webp$/.test(key)) return notFound();
  const access = await photoAccess(key);
  if (!access?.allowed) return notFound();
  const cacheControl = access.public ? 'public, max-age=300, s-maxage=300, must-revalidate' : 'private, no-store';

  const [f] = await sql`SELECT type, bytes FROM files WHERE key = ${access.fileKey ?? key}`;
  if (f) return new Response(new Uint8Array(f.bytes), {
    headers: { 'content-type': f.type, 'cache-control': cacheControl, 'x-content-type-options': 'nosniff' },
  });
  if (!env.blob) return notFound();
  try {
    // Kayıttaki gerçek Blob URL'si/pathname'i kullanılır; istemciden gelen anahtar tek başına yetki vermez.
    const result = await get(access.storageKey, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return notFound();
    return new Response(result.stream, {
      headers: {
        'content-type': result.blob.contentType || 'image/webp',
        'cache-control': cacheControl,
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return notFound();
  }
}
