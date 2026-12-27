-- 007: Yapay zekâ araç takip notları, otomatik ilan eşleşme bildirimleri, Web Push abonelikleri ve WhatsApp kuyruk desteği

ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '';
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS body text NOT NULL DEFAULT '';
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS notify_app boolean NOT NULL DEFAULT true;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS notify_push boolean NOT NULL DEFAULT true;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS notify_whatsapp boolean NOT NULL DEFAULT false;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'form';
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS matched_listing_id bigint REFERENCES listings ON DELETE SET NULL;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS notified_at timestamptz;

CREATE INDEX IF NOT EXISTS buyer_requests_active_watch
  ON buyer_requests (category, status)
  WHERE status IN ('acik', 'eslesti');

-- Aynı ilanın aynı talebe mükerrer bildirim göndermesini önleyen eşleşme kaydı
CREATE TABLE IF NOT EXISTS buyer_request_matches (
  request_id bigint NOT NULL REFERENCES buyer_requests ON DELETE CASCADE,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  matched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, listing_id)
);

-- Tarayıcı ve mobil PWA anlık bildirim (Web Push) abonelikleri (üye veya misafir araç alarmı için)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users ON DELETE CASCADE,
  request_id bigint REFERENCES buyer_requests ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS push_subscriptions_request ON push_subscriptions (request_id) WHERE request_id IS NOT NULL;

-- Giden bildirim kuyruğuna (outbox) WhatsApp kanalını ekle
ALTER TABLE outbox DROP CONSTRAINT IF EXISTS outbox_channel_check;
ALTER TABLE outbox ADD CONSTRAINT outbox_channel_check CHECK (channel IN ('email', 'sms', 'whatsapp'));
