-- 011: Faz 3 — Karşılıklı/üçlü takas (02), Gizli pazarlık (04) ve "Satılmazsa sıradaki benim" bekleme sırası (19)

-- 02: Takas tercihleri ve teklif döngüleri
CREATE TABLE IF NOT EXISTS trade_preferences (
  listing_id bigint PRIMARY KEY REFERENCES listings ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  accepted_categories text[] NOT NULL DEFAULT '{}',
  accepted_brands text[] NOT NULL DEFAULT '{}',
  accepted_series text[] NOT NULL DEFAULT '{}',
  year_min smallint,
  km_max int,
  cities smallint[] NOT NULL DEFAULT '{}',
  max_cash_pay bigint NOT NULL DEFAULT 0,
  min_cash_receive bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trade_proposals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('ikili', 'uclu')),
  cycle_key text NOT NULL,
  status text NOT NULL DEFAULT 'beklemede' CHECK (status IN ('beklemede', 'onaylandi', 'reddedildi', 'iptal', 'gecersiz')),
  created_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trade_proposals_active_cycle
  ON trade_proposals (cycle_key)
  WHERE status IN ('beklemede', 'onaylandi');

CREATE TABLE IF NOT EXISTS trade_legs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proposal_id bigint NOT NULL REFERENCES trade_proposals ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  give_listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  receive_listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  cash_delta bigint NOT NULL,
  give_version timestamptz NOT NULL,
  decision text NOT NULL DEFAULT 'beklemede' CHECK (decision IN ('beklemede', 'kabul', 'red')),
  decided_at timestamptz,
  UNIQUE (proposal_id, owner_id)
);
CREATE INDEX IF NOT EXISTS trade_legs_owner ON trade_legs (owner_id, decision);
CREATE INDEX IF NOT EXISTS trade_legs_listing ON trade_legs (give_listing_id);

-- 04: Gizli pazarlık (tutarlar yalnız sunucuda AES-256-GCM ile şifreli tutulur, asla dışarı verilmez)
CREATE TABLE IF NOT EXISTS secret_bargains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  round_no smallint NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'acik' CHECK (status IN ('acik', 'eslesti', 'uyusmadi', 'onaylandi', 'reddedildi', 'iptal', 'suresi_doldu')),
  listing_price_snapshot bigint NOT NULL,
  buyer_max_enc text,
  seller_min_enc text,
  buyer_submitted_at timestamptz,
  seller_submitted_at timestamptz,
  proposed_price bigint,
  buyer_approved boolean NOT NULL DEFAULT false,
  seller_approved boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> seller_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS secret_bargains_active_thread
  ON secret_bargains (thread_id)
  WHERE status IN ('acik', 'eslesti');
CREATE INDEX IF NOT EXISTS secret_bargains_listing ON secret_bargains (listing_id, status);

-- 19: "Görüşme sürüyor" durumu ve kaporasız bekleme sırası
ALTER TABLE listings ADD COLUMN IF NOT EXISTS deal_stage text NOT NULL DEFAULT 'acik';
ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_deal_stage_check;
ALTER TABLE listings ADD CONSTRAINT listings_deal_stage_check CHECK (deal_stage IN ('acik', 'gorusme_suruyor'));

CREATE TABLE IF NOT EXISTS listing_waitlist (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'sirada' CHECK (status IN ('sirada', 'cagrildi', 'ilgileniyor', 'vazgecti', 'suresi_doldu', 'kapandi')),
  called_at timestamptz,
  respond_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS listing_waitlist_active_user
  ON listing_waitlist (listing_id, user_id)
  WHERE status IN ('sirada', 'cagrildi', 'ilgileniyor');
CREATE UNIQUE INDEX IF NOT EXISTS listing_waitlist_one_called
  ON listing_waitlist (listing_id)
  WHERE status = 'cagrildi';
CREATE INDEX IF NOT EXISTS listing_waitlist_listing_order
  ON listing_waitlist (listing_id, status, id);
