import 'server-only';
import { sql } from './db';
import { env } from './env';
import { vehicleAuthority } from './eids';
import { whereFor } from './listings';
import { flushOutbox, notice, send } from './notify';
import { decrypt } from './security';
import { ACCESS_SEAL_FORMAT, accessSealHash, type AccessSealRow } from '@/domain/access-log';
import { flushStorageDeletions, queueStorageDeletions, removeStored } from './storage';
import { sweepExpiredWaitlists } from './api/phase3';
import { fromHref } from './watch';

/** Her çalıştığında baştan güvenle yinelenebilir; günde bir (Hobby) ya da daha sık (Pro) çağrılabilir. */
export async function runJobs() {
  const out: Record<string, number | string> = {};
  const [lock] = await sql`INSERT INTO rate_limits (key, count, reset_at) VALUES ('is-kilidi', 1, now() + interval '4 minutes') ON CONFLICT (key) DO UPDATE SET reset_at = excluded.reset_at WHERE rate_limits.reset_at < now() RETURNING key`;
  if (!lock) return { atlandi: 'başka bir çalışma sürüyor' };
  const step = async (name: string, fn: () => Promise<number>) => { try { out[name] = await fn(); } catch (e) { out[name] = `hata: ${(e as Error).message}`; console.error('Zamanlı iş', name, e); } };

  // Yetki süresi dolan ilanlar için EİDS'e yeniden sorulur; olumsuzsa ilan kalkar
  await step('yetki', async () => { const rows = await sql`SELECT l.id, l.plate_enc, l.title, l.user_id, u.eids_user_code, d.tax_no FROM listings l JOIN users u ON u.id = l.user_id LEFT JOIN dealers d ON d.id = l.dealer_id WHERE l.status = 'yayinda' AND l.verification = 'dogrulandi' AND l.authority_until < now() LIMIT 200`; for (const r of rows) { const a = env.eids.mode === 'kapali' || !r.eids_user_code ? null : await vehicleAuthority({ userCode: r.eids_user_code, plate: decrypt(r.plate_enc) ?? '', listingId: Number(r.id), taxNo: r.tax_no }).catch(() => null); if (a) await sql`UPDATE listings SET authority_until = ${a.until}, expires_at = least(expires_at, ${a.until}) WHERE id = ${r.id}`; else { await sql`UPDATE listings SET status = 'suresi-doldu', verification = 'beklemede' WHERE id = ${r.id}`; await notice(r.user_id, 'İlan yetkinin süresi doldu', `${r.title}: Yetkiyi e-Devlet’ten yenileyip ilanı yeniden gönderebilirsin.`, `/ilan-ver?id=${r.id}`, true); } } return rows.length; });
  await step('suresi-dolan', async () => { const rows = await sql`UPDATE listings SET status = 'suresi-doldu', updated_at = now() WHERE status = 'yayinda' AND expires_at < now() RETURNING id, user_id, title`; for (const r of rows) await notice(r.user_id, 'İlanının süresi doldu', `${r.title}: Taşıt hâlâ satılıksa tek dokunuşla yeniden yayına gönder.`, '/hesabim', true); return rows.length; });
  // Kayıtlı aramalar: günde bir özet e-posta
  await step('arama-ozeti', async () => { let n = 0; for (const s of await sql`SELECT s.*, u.email FROM saved_searches s JOIN users u ON u.id = s.user_id WHERE s.notify AND s.mailed_at < now() - interval '20 hours' AND u.status = 'active' AND u.email_verified_at IS NOT NULL LIMIT 1000`) { const rows = await sql`SELECT l.id, l.title, l.price FROM listings l WHERE ${whereFor(fromHref(s.query))} AND l.published_at > ${s.mailed_at} AND NOT l.is_sample AND l.user_id <> ${s.user_id} ORDER BY l.published_at DESC LIMIT 10`; await sql`UPDATE saved_searches SET mailed_at = now() WHERE id = ${s.id}`; if (rows.length) { n++; await send('email', s.email, `“${s.name}” aramanda ${rows.length} yeni ilan`, `${rows.map((r) => `${r.title}: ${Number(r.price).toLocaleString('tr-TR')} TL\n${env.siteUrl}/ilan/${r.id}`).join('\n\n')}\n\nBu iletiyi kayıtlı aramandaki bildirimi kapatarak durdurabilirsin: ${env.siteUrl}/hesabim`); } } return n; });
  // Garaj hatırlatmaları: 14 gün ve 3 gün kala
  await step('garaj', async () => { let n = 0; const names: Record<string, string> = { muayene: 'Muayene', sigorta: 'Trafik sigortası', kasko: 'Kasko', bakim: 'Bakım' }; for (const g of await sql`SELECT id, user_id, data, reminded FROM garage`) for (const [k, d] of Object.entries((g.data.dates ?? {}) as Record<string, string>)) { const left = Math.ceil((Date.parse(d) - Date.now()) / 86400_000); const mark = left <= 3 ? 3 : left <= 14 ? 14 : 0; if (!mark || left < 0 || (g.reminded[k] && g.reminded[k] <= mark)) continue; g.reminded[k] = mark; n++; await sql`UPDATE garage SET reminded = ${sql.json(g.reminded)} WHERE id = ${g.id}`; await notice(g.user_id, `${names[k]} tarihi yaklaşıyor`, `${g.data.nickname || `${g.data.brandName} ${g.data.seriesName}`}: ${left} gün kaldı.`, '/garaj', true); } return n; });
  // Yönetmelik m.22: kimlik ve telefon bilgisi yılda en az bir kez kontrol edilir
  await step('yillik-kontrol', async () => { const rows = await sql`UPDATE users SET phone_verified_at = CASE WHEN phone_verified_at < now() - interval '365 days' THEN NULL ELSE phone_verified_at END, identity_verified_at = CASE WHEN identity_verified_at < now() - interval '365 days' THEN NULL ELSE identity_verified_at END, identity_checked_at = CASE WHEN identity_checked_at < now() - interval '365 days' THEN NULL ELSE identity_checked_at END WHERE status = 'active' AND NOT is_sample AND (phone_verified_at < now() - interval '365 days' OR identity_verified_at < now() - interval '365 days' OR identity_checked_at < now() - interval '365 days') RETURNING id`; for (const r of rows) await notice(r.id, 'Yıllık doğrulamayı yenile', 'Telefon ve/veya e-Devlet kimlik doğrulamanın süresi doldu. Hesabım sayfasından yeniden doğrula.', '/hesabim', true); return rows.length; });
  await step('islem-kaydi-muhru', async () => { let n = 0; for (const d of await sql`SELECT DISTINCT (at AT TIME ZONE 'UTC')::date::text AS day FROM access_log WHERE at < date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AND (at AT TIME ZONE 'UTC')::date NOT IN (SELECT day FROM access_seals) ORDER BY 1 LIMIT 40`) { const rows = await sql`SELECT id, at, ip, port, method, path, status, user_id FROM access_log WHERE at >= (${d.day} || 'T00:00:00Z')::timestamptz AND at < (${d.day} || 'T00:00:00Z')::timestamptz + interval '1 day' ORDER BY id`; const [prev] = await sql`SELECT hash FROM access_seals ORDER BY day DESC LIMIT 1`; const hash = accessSealHash(rows as unknown as AccessSealRow[], prev?.hash ?? ''); await sql`INSERT INTO access_seals (day, rows, hash, previous, format) VALUES (${d.day}, ${rows.length}, ${hash}, ${prev?.hash ?? ''}, ${ACCESS_SEAL_FORMAT}) ON CONFLICT DO NOTHING`; n++; } return n; });
  // Saklama süreleri (docs/HUKUK.md ile aynı)
  await step('temizlik', async () => {
    const orphan = await sql.begin(async (tx) => {
      const rows = await tx`DELETE FROM photos p USING listings l WHERE l.id = p.listing_id AND ((l.status = 'taslak' AND l.updated_at < now() - interval '90 days') OR l.status = 'kaldirildi') RETURNING storage_key, thumb_key`;
      await queueStorageDeletions(rows.flatMap((x) => [x.storage_key, x.thumb_key]), tx);
      return rows;
    });
    await removeStored(orphan.flatMap((x) => [x.storage_key, x.thumb_key]));
    const r = await Promise.all([
      sql`DELETE FROM search_telemetry WHERE created_at < now() - interval '365 days'`,
      sql`DELETE FROM valuation_logs WHERE created_at < now() - interval '365 days'`,
      sql`DELETE FROM advisor_logs WHERE created_at < now() - interval '365 days'`,
      sql`DELETE FROM listing_events WHERE created_at < now() - interval '365 days'`,
      sql`UPDATE invites SET contact_name = '', note = '', source_url = '', prefill = '{}'::jsonb WHERE status = 'reddetti' AND created_at < now() - interval '90 days'`,
      sql`DELETE FROM invites WHERE created_at < now() - interval '90 days' AND (expires_at < now() OR listing_id IS NULL)`,
      sql`UPDATE buyer_requests SET user_id = NULL, contact_name = '', contact_phone = '', contact_email = '', notes = '' WHERE status = 'kapandi' AND created_at < now() - interval '365 days' AND (user_id IS NOT NULL OR contact_name <> '' OR contact_phone <> '' OR contact_email <> '' OR notes <> '')`,
      sql`UPDATE cases SET user_id = NULL, name = '', email = '', phone = '', body = '', url = '' WHERE status = 'kapandi' AND closed_at < now() - interval '5 years' AND (user_id IS NOT NULL OR name <> '' OR email <> '' OR phone <> '' OR body <> '' OR url <> '')`,
      sql`DELETE FROM sessions WHERE expires_at < now()`, sql`DELETE FROM codes WHERE created_at < now() - interval '2 days'`, sql`DELETE FROM rate_limits WHERE reset_at < now() - interval '1 day'`, sql`DELETE FROM outbox WHERE created_at < now() - interval '30 days'`, sql`DELETE FROM notices WHERE created_at < now() - interval '180 days'`, sql`DELETE FROM listings WHERE status = 'taslak' AND updated_at < now() - interval '90 days'`, sql`DELETE FROM access_log WHERE at < now() - interval '2 years'`, sql`DELETE FROM threads WHERE last_at < now() - interval '2 years'`,
      sql`DELETE FROM consents c USING users u WHERE u.id = c.user_id AND u.status = 'deleted' AND u.deleted_at < now() - interval '5 years'`,
      sql`UPDATE dealers d SET phone = '', address = '', tax_no = '', license_no = 'silindi', trade_name = 'Silinmiş işletme', legal_name = 'Silinmiş işletme', about = '', note = NULL, slug = 'silinmis-' || d.id::text FROM users u WHERE u.id = d.user_id AND u.status = 'deleted' AND u.deleted_at < now() - interval '5 years' AND (d.phone <> '' OR d.address <> '' OR d.tax_no <> '' OR d.license_no <> 'silindi' OR d.trade_name <> 'Silinmiş işletme')`,
      sql`UPDATE listings l SET plate_enc = NULL, authority_until = NULL, verification = 'beklemede' FROM users u WHERE u.id = l.user_id AND u.status = 'deleted' AND u.deleted_at < now() - interval '5 years' AND (l.plate_enc IS NOT NULL OR l.authority_until IS NOT NULL)`,
      sql`UPDATE users SET email = 'silindi-' || id || '@gecersiz.invalid', phone = NULL, first_name = 'Silinmiş', last_name = 'Üye', eids_user_code = NULL, email_verified_at = NULL, phone_verified_at = NULL, identity_verified_at = NULL, identity_checked_at = NULL, avatar_url = NULL, google_sub = NULL WHERE status = 'deleted' AND deleted_at < now() - interval '5 years' AND (first_name <> 'Silinmiş' OR last_name <> 'Üye' OR phone IS NOT NULL OR email_verified_at IS NOT NULL OR phone_verified_at IS NOT NULL OR identity_verified_at IS NOT NULL OR identity_checked_at IS NOT NULL OR avatar_url IS NOT NULL OR google_sub IS NOT NULL)`]);
    return r.reduce((a, x) => a + x.count, orphan.length);
  });
  await step('depo-silmeleri', async () => {
    const r = await flushStorageDeletions();
    if (r.failed) out['depo-silmeleri-hatasi'] = r.failed;
    return r.done;
  });
  await step('bekleme-sirasi', () => sweepExpiredWaitlists());
  await step('e-posta', () => flushOutbox());
  await sql`UPDATE rate_limits SET reset_at = now() WHERE key = 'is-kilidi'`;
  return out;
}
