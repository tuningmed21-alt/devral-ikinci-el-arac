-- 010: Faz 2 — Satıcı-alıcı izinli talep eşleşmesi (03) ve Garajım "Teklife açığım" özel ilgi kutusu (11)

ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS allow_seller_match boolean NOT NULL DEFAULT false;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS consent_revoked_at timestamptz;
ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS unsubscribe_token text;

CREATE INDEX IF NOT EXISTS buyer_requests_seller_match_idx
  ON buyer_requests (category, status, allow_seller_match)
  WHERE status IN ('acik', 'eslesti') AND allow_seller_match AND consent_revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS seller_match_proposals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES buyer_requests ON DELETE CASCADE,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'beklemede' CHECK (status IN ('beklemede', 'kabul', 'red', 'iptal')),
  thread_id uuid REFERENCES threads ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (request_id, listing_id)
);
CREATE INDEX IF NOT EXISTS seller_match_proposals_req ON seller_match_proposals (request_id, status);
CREATE INDEX IF NOT EXISTS seller_match_proposals_seller ON seller_match_proposals (seller_id, created_at DESC);

ALTER TABLE garage ADD COLUMN IF NOT EXISTS open_to_offers boolean NOT NULL DEFAULT false;
ALTER TABLE garage ADD COLUMN IF NOT EXISTS offer_share_fields jsonb NOT NULL DEFAULT '{"brandSeries":true,"year":true,"usage":true,"region":true}'::jsonb;
ALTER TABLE garage ADD COLUMN IF NOT EXISTS city smallint;
ALTER TABLE garage ADD COLUMN IF NOT EXISTS min_expected_price bigint;

CREATE INDEX IF NOT EXISTS garage_open_offers_idx
  ON garage (open_to_offers)
  WHERE open_to_offers = true;

CREATE TABLE IF NOT EXISTS garage_offer_inquiries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  garage_id uuid NOT NULL REFERENCES garage ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  request_id bigint REFERENCES buyer_requests ON DELETE SET NULL,
  offer_price bigint,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'beklemede' CHECK (status IN ('beklemede', 'kabul', 'red', 'kapandi', 'sikayet')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_id <> buyer_id)
);
CREATE INDEX IF NOT EXISTS garage_offer_inquiries_owner ON garage_offer_inquiries (owner_id, garage_id, created_at DESC);
CREATE INDEX IF NOT EXISTS garage_offer_inquiries_buyer ON garage_offer_inquiries (buyer_id, created_at DESC);
