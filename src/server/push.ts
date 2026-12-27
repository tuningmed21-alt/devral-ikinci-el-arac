import 'server-only';
import { sql } from './db';
import { env } from './env';

export type PushPayload = {
  title: string;
  body: string;
  url: string;
};

export type PushSubscriptionInput = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export const pushConfigured = (): boolean => env.vapid.enabled;
export const vapidPublicKey = (): string => env.vapid.publicKey;

/** Tarayıcı veya mobil PWA Web Push aboneliğini kaydeder / günceller. */
export async function savePushSubscription(opts: {
  userId: string | null;
  requestId?: number | null;
  subscription: PushSubscriptionInput;
}) {
  const { endpoint, keys } = opts.subscription;
  await sql`
    INSERT INTO push_subscriptions (user_id, request_id, endpoint, p256dh, auth, last_used_at)
    VALUES (${opts.userId}, ${opts.requestId ?? null}, ${endpoint}, ${keys.p256dh}, ${keys.auth}, now())
    ON CONFLICT (endpoint) DO UPDATE SET
      user_id = coalesce(${opts.userId}, push_subscriptions.user_id),
      request_id = coalesce(${opts.requestId ?? null}, push_subscriptions.request_id),
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      last_used_at = now()
  `;
}

/** Hedef kullanıcı ve/veya araç takip taleplerine kayıtlı cihazlara anlık Web Push bildirimi gönderir. */
export async function pushToTargets(opts: {
  userIds?: string[];
  requestIds?: number[];
  payload: PushPayload;
}): Promise<number> {
  if (!pushConfigured()) return 0;
  const uids = [...new Set((opts.userIds ?? []).filter(Boolean))];
  const rids = [...new Set((opts.requestIds ?? []).filter((n) => Number.isInteger(n) && n > 0))];
  if (!uids.length && !rids.length) return 0;

  const rows = uids.length && rids.length
    ? await sql`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ANY(${uids}::uuid[]) OR request_id = ANY(${rids}::bigint[])`
    : uids.length
      ? await sql`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ANY(${uids}::uuid[])`
      : await sql`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE request_id = ANY(${rids}::bigint[])`;

  if (!rows.length) return 0;

  const mod = await import('web-push');
  const wp = (mod as unknown as { default?: typeof mod }).default ?? mod;
  wp.setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);

  const message = JSON.stringify(opts.payload);
  let sent = 0;

  await Promise.all(
    rows.map(async (r) => {
      try {
        await wp.sendNotification(
          { endpoint: r.endpoint as string, keys: { p256dh: r.p256dh as string, auth: r.auth as string } },
          message,
          { TTL: 86_400, timeout: 6_000 },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await sql`DELETE FROM push_subscriptions WHERE endpoint = ${r.endpoint as string}`.catch(() => {});
        }
      }
    }),
  );
  return sent;
}
