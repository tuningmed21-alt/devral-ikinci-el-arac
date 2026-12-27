-- 006: Güvenlik ve saklama süreleri. Bu dosya yalnız yetkili migration sürecinde uygulanır.
ALTER TABLE invites ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days');

-- Oturumlara token hash'ini ifşa etmeyen rastgele bir id eklenir.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS id uuid;
UPDATE sessions SET id = gen_random_uuid() WHERE id IS NULL;
ALTER TABLE sessions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE sessions ALTER COLUMN id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_id ON sessions (id);

-- Eski mühürler legacy biçimini korur; yeni mühürler port alanını da içerir.
ALTER TABLE access_seals ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'sha256:legacy-v0';

CREATE INDEX IF NOT EXISTS listings_expired_live ON listings (expires_at) WHERE status = 'yayinda';
CREATE INDEX IF NOT EXISTS listing_events_created_at ON listing_events (created_at);
CREATE INDEX IF NOT EXISTS invites_expires_at ON invites (expires_at);
CREATE INDEX IF NOT EXISTS search_telemetry_retention ON search_telemetry (created_at);
CREATE INDEX IF NOT EXISTS valuation_logs_retention ON valuation_logs (created_at);
CREATE INDEX IF NOT EXISTS advisor_logs_retention ON advisor_logs (created_at);
CREATE INDEX IF NOT EXISTS buyer_requests_retention ON buyer_requests (status, created_at);
CREATE INDEX IF NOT EXISTS cases_retention ON cases (status, closed_at);
