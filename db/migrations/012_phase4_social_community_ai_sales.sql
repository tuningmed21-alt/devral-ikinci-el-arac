-- 012: Faz 4 — Fotoğraf noktası soruları (17), Model kullanıcıları S&C (14), Aile/Arkadaş oylaması (16) ve AI Satış Asistanı (20)

-- 17: Fotoğrafa dokun, soru sor
CREATE TABLE IF NOT EXISTS photo_pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  photo_id uuid REFERENCES photos ON DELETE SET NULL,
  photo_version int NOT NULL DEFAULT 1,
  thread_id uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  x real NOT NULL CHECK (x >= 0 AND x <= 1),
  y real NOT NULL CHECK (y >= 0 AND y <= 1),
  question text NOT NULL,
  answer text NOT NULL DEFAULT '',
  reply_media_key text,
  reply_media_mime text,
  buyer_public_consent boolean NOT NULL DEFAULT false,
  seller_public_consent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE INDEX IF NOT EXISTS photo_pins_thread ON photo_pins (thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS photo_pins_listing_public ON photo_pins (listing_id) WHERE buyer_public_consent AND seller_public_consent;

-- 14: Bu modeli kullananlara sor (garaj sahiplerinden yalnız açıkça katılanlara gider)
ALTER TABLE garage ADD COLUMN IF NOT EXISTS qa_opt_in boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS owner_qa_questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category text NOT NULL,
  brand text NOT NULL,
  series text NOT NULL,
  year_hint smallint,
  fuel_hint text NOT NULL DEFAULT '',
  listing_id bigint REFERENCES listings ON DELETE SET NULL,
  asker_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  question text NOT NULL,
  status text NOT NULL DEFAULT 'yayinda' CHECK (status IN ('yayinda', 'gizlendi', 'silindi')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_qa_questions_model ON owner_qa_questions (category, brand, series, created_at DESC);

CREATE TABLE IF NOT EXISTS owner_qa_answers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id bigint NOT NULL REFERENCES owner_qa_questions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  garage_id uuid REFERENCES garage ON DELETE SET NULL,
  ownership_months smallint,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'yayinda' CHECK (status IN ('yayinda', 'gizlendi', 'silindi')),
  helpful_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_qa_answers_q ON owner_qa_answers (question_id, helpful_count DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS owner_qa_votes (
  answer_id bigint NOT NULL REFERENCES owner_qa_answers ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (answer_id, user_id)
);

-- 16: Aileme ve arkadaşlarıma sor (tahmin edilemeyen süreli özel oylama bağlantısı)
CREATE TABLE IF NOT EXISTS comparison_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  creator_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Hangi taşıtı seçmeliyim?',
  listing_ids bigint[] NOT NULL,
  expires_at timestamptz NOT NULL,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comparison_polls_creator ON comparison_polls (creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS comparison_poll_votes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  poll_id uuid NOT NULL REFERENCES comparison_polls ON DELETE CASCADE,
  listing_id bigint NOT NULL,
  voter_hash text NOT NULL,
  voter_name text NOT NULL DEFAULT '',
  comment text NOT NULL DEFAULT '',
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, voter_hash)
);
CREATE INDEX IF NOT EXISTS comparison_poll_votes_poll ON comparison_poll_votes (poll_id, created_at DESC);

-- 20: Yapay zekâ satış asistanı (varsayılan KAPALI, tek mesaj = tek yanıt, satıcı devralınca durur)
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_ai_assistant boolean NOT NULL DEFAULT false;
ALTER TABLE threads ADD COLUMN IF NOT EXISTS ai_paused_at timestamptz;

CREATE TABLE IF NOT EXISTS seller_assistant_config (
  listing_id bigint PRIMARY KEY REFERENCES listings ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'kapali' CHECK (mode IN ('kapali', 'taslak', 'otomatik')),
  bargain_note text NOT NULL DEFAULT '',
  trade_note text NOT NULL DEFAULT '',
  visit_hours text NOT NULL DEFAULT '',
  maintenance_note text NOT NULL DEFAULT '',
  extra_faq text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seller_assistant_drafts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
  source_message_id bigint NOT NULL UNIQUE REFERENCES messages ON DELETE CASCADE,
  draft_body text NOT NULL,
  status text NOT NULL DEFAULT 'taslak' CHECK (status IN ('taslak', 'gonderildi', 'iptal', 'devredildi')),
  handoff_reason text NOT NULL DEFAULT '',
  listing_version timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS seller_assistant_drafts_thread ON seller_assistant_drafts (thread_id, status, created_at DESC);
