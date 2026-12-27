-- 003: Rızaya dayalı satıcı daveti. İlan sahibine kişisel link gönderilir; ilanı sahibi kendi hesabıyla onaylayıp yayınlar.
CREATE TABLE IF NOT EXISTS invites (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token text NOT NULL UNIQUE,
  created_by uuid REFERENCES users ON DELETE SET NULL,
  source_url text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  prefill jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'gonderildi' CHECK (status IN ('gonderildi','acildi','yayinlandi','reddetti')),
  listing_id bigint REFERENCES listings ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  used_at timestamptz
);
CREATE INDEX IF NOT EXISTS invites_status ON invites (status, created_at DESC);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS invite_id bigint REFERENCES invites ON DELETE SET NULL;
