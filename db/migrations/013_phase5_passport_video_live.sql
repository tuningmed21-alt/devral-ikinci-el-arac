-- 013: Faz 5 — Dijital Araç Pasaportu (18), Tanıtım Videosu Kayıtları (12) ve Uzaktan Canlı İnceleme Odaları (07)

-- 18: Dijital Araç Pasaportu zaman çizelgesi ve tek kullanımlık devir davetleri
CREATE TABLE IF NOT EXISTS vehicle_passport_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  garage_id uuid NOT NULL REFERENCES garage ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('bakim', 'yag', 'lastik', 'km', 'muayene', 'parca', 'garanti', 'fatura', 'ekspertiz')),
  event_date date NOT NULL,
  km int,
  title text NOT NULL,
  notes text NOT NULL DEFAULT '',
  doc_file_key text,
  doc_mime text,
  verification_level text NOT NULL DEFAULT 'elle' CHECK (verification_level IN ('elle', 'belgeli', 'dogrulandi')),
  share_on_listing_id bigint REFERENCES listings ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vehicle_passport_garage ON vehicle_passport_entries (garage_id, event_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS vehicle_passport_listing ON vehicle_passport_entries (share_on_listing_id) WHERE share_on_listing_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS vehicle_passport_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  garage_id uuid NOT NULL REFERENCES garage ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  entry_ids bigint[] NOT NULL,
  status text NOT NULL DEFAULT 'beklemede' CHECK (status IN ('beklemede', 'kabul', 'red', 'iptal', 'suresi_doldu')),
  expires_at timestamptz NOT NULL,
  accepted_by uuid REFERENCES users ON DELETE SET NULL,
  new_garage_id uuid REFERENCES garage ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS vehicle_passport_transfers_owner ON vehicle_passport_transfers (from_user_id, created_at DESC);

-- 12: İlan tanıtım videosu sürüm ve geçerlilik kaydı
CREATE TABLE IF NOT EXISTS listing_video_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  photo_ids uuid[] NOT NULL,
  duration_sec smallint NOT NULL CHECK (duration_sec IN (15, 30)),
  aspect text NOT NULL CHECK (aspect IN ('9:16', '1:1')),
  version_hash text NOT NULL,
  status text NOT NULL DEFAULT 'hazir' CHECK (status IN ('hazir', 'iptal', 'gecersiz')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listing_video_jobs_listing ON listing_video_jobs (listing_id, created_at DESC);

-- 07: Uzaktan canlı araç inceleme odaları ve sunucusuz WebRTC sinyalleşme tablosu
CREATE TABLE IF NOT EXISTS live_inspection_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
  listing_id bigint NOT NULL REFERENCES listings ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  scheduled_at timestamptz NOT NULL,
  checklist text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'istendi' CHECK (status IN ('istendi', 'onaylandi', 'reddedildi', 'iptal', 'tamamlandi')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (seller_id <> buyer_id)
);
CREATE INDEX IF NOT EXISTS live_inspection_rooms_thread ON live_inspection_rooms (thread_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_inspection_signals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES live_inspection_rooms ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('offer', 'answer', 'ice', 'bye', 'ready')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_inspection_signals_room ON live_inspection_signals (room_id, id);
