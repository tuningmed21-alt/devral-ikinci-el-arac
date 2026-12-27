-- 009: Faz 1 — Rehberli fotoğraf meta verileri, ilan tutarlılık kontrolleri ve satıcı dönüşüm olayları

ALTER TABLE photos ADD COLUMN IF NOT EXISTS angle_tag text;
ALTER TABLE photos ADD COLUMN IF NOT EXISTS masked boolean NOT NULL DEFAULT false;
ALTER TABLE photos ADD COLUMN IF NOT EXISTS quality_flags jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE photos ADD COLUMN IF NOT EXISTS version int NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS listing_consistency_checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  listing_updated_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('temiz', 'uyari', 'inceleme_istendi')),
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listing_consistency_checks_listing
  ON listing_consistency_checks (listing_id, created_at DESC);

ALTER TABLE listing_events ADD COLUMN IF NOT EXISTS actor_hash text;
ALTER TABLE listing_events DROP CONSTRAINT IF EXISTS listing_events_event_check;
ALTER TABLE listing_events ADD CONSTRAINT listing_events_event_check
  CHECK (event IN ('view', 'phone', 'favorite', 'message', 'share', 'compare', 'appointment'));
CREATE INDEX IF NOT EXISTS listing_events_listing_event_at
  ON listing_events (listing_id, event, created_at DESC);
