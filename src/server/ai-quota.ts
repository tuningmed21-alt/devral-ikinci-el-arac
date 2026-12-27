import 'server-only';
import { sql } from './db';
import { HttpError } from './http';
import { mac } from './security';

const envLimit = Number(process.env.AI_DAILY_FREE_LIMIT);
export const AI_DAILY_FREE_LIMIT = Number.isInteger(envLimit) && envLimit >= 1 && envLimit <= 50 ? envLimit : 5;
export const AI_DAILY_PUBLISH_LIMIT = 15;

export type AiQuotaStatus = {
  used: number;
  limit: number;
  remaining: number;
  day: string;
};

/** İstanbul saat dilimine göre bugünün takvim günü (YYYY-MM-DD). */
export function istanbulDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function quotaKeys(bucket: string, userId: string | null, ip: string, day: string): string[] {
  const ipKey = `${bucket}:${day}:ip:${mac(ip).slice(0, 20)}`;
  if (!userId) return [ipKey];
  return [`${bucket}:${day}:u:${userId}`, ipKey];
}

/** Kullanıcının bugünkü ücretsiz soru hakkından kaçını kullandığını okur (artırmaz). */
export async function getAiQuotaStatus(userId: string | null, ip: string): Promise<AiQuotaStatus> {
  const day = istanbulDay();
  const keys = quotaKeys('ai-soru', userId, ip, day);
  const rows = (await sql`
    SELECT count FROM rate_limits
    WHERE key = ANY(${keys}::text[]) AND reset_at > now()
  `) as { count: number }[];
  const used = rows.reduce((m, r) => Math.max(m, Number(r.count) || 0), 0);
  return {
    used,
    limit: AI_DAILY_FREE_LIMIT,
    remaining: Math.max(0, AI_DAILY_FREE_LIMIT - used),
    day,
  };
}

/**
 * Günlük ücretsiz yapay zekâ soru sınırını (varsayılan 5) veritabanında atomik olarak denetler ve 1 düşer.
 * Hem üye kimliği hem IP üzerinden kontrol eder; çıkış yapıp tekrar girerek sınır aşılamaz.
 */
export async function consumeAiQuota(userId: string | null, ip: string): Promise<AiQuotaStatus> {
  const day = istanbulDay();
  const keys = quotaKeys('ai-soru', userId, ip, day);

  const cur = await getAiQuotaStatus(userId, ip);
  if (cur.used >= AI_DAILY_FREE_LIMIT) {
    throw new HttpError(
      429,
      `Bugünkü ücretsiz ${AI_DAILY_FREE_LIMIT} yapay zekâ soru hakkını tamamladın. Hakların yarın otomatik yenilenir; o zamana kadar sitedeki arama ve filtreleri sınırsız ücretsiz kullanabilirsin.`,
    );
  }

  let maxAfter = cur.used + 1;
  for (const key of keys) {
    const [r] = await sql`
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (${key}, 1, now() + interval '26 hours')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END
      RETURNING count
    `;
    maxAfter = Math.max(maxAfter, Number(r?.count ?? 1));
  }

  if (maxAfter > AI_DAILY_FREE_LIMIT) {
    throw new HttpError(
      429,
      `Bugünkü ücretsiz ${AI_DAILY_FREE_LIMIT} yapay zekâ soru hakkını tamamladın. Hakların yarın otomatik yenilenir; o zamana kadar sitedeki arama ve filtreleri sınırsız ücretsiz kullanabilirsin.`,
    );
  }

  return {
    used: maxAfter,
    limit: AI_DAILY_FREE_LIMIT,
    remaining: Math.max(0, AI_DAILY_FREE_LIMIT - maxAfter),
    day,
  };
}

/** Giriş yapmış satıcının "Benim Yerime İlan Paylaş" sohbet akışı için ayrı kötüye kullanım tavanı. */
export async function consumePublishAiQuota(userId: string, ip: string): Promise<void> {
  const day = istanbulDay();
  const keys = quotaKeys('ai-ilan-paylas', userId, ip, day);
  for (const key of keys) {
    const [r] = await sql`
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (${key}, 1, now() + interval '26 hours')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END
      RETURNING count
    `;
    if (Number(r?.count ?? 0) > AI_DAILY_PUBLISH_LIMIT) {
      throw new HttpError(429, 'Bugünkü yapay zekâ ilan asistanı kullanım sınırına ulaştın. Normal ilan formunu sınırsız kullanabilirsin.');
    }
  }
}
