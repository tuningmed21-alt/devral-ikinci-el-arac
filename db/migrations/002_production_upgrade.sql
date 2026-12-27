-- 002: Üretim geçişi — örnek/demo verilerinin tamamen temizlenmesi, Google OAuth girişi ve A'dan Z'ye pazar/veri toplama tabloları

-- 1. Tüm demo / örnek ilanları, fotoğraf ve kullanıcılarını temizle (gerçek kayıtlara dokunmaz)
DELETE FROM photos WHERE listing_id IN (SELECT id FROM listings WHERE is_sample);
DELETE FROM changes WHERE listing_id IN (SELECT id FROM listings WHERE is_sample);
DELETE FROM listings WHERE is_sample;
DELETE FROM dealers WHERE user_id IN (SELECT id FROM users WHERE is_sample);
DELETE FROM users WHERE is_sample;

-- 2. Google ile giriş (OAuth 2.0 / OIDC) alanları
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL AND status <> 'deleted';

-- 3. Alıcı Taşıt Talepleri ("Aradığın taşıtı bulamadın mı?" A'dan Z'ye talep toplama)
CREATE TABLE IF NOT EXISTS buyer_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid REFERENCES users ON DELETE SET NULL,
  realm text NOT NULL CHECK (realm IN ('kara','deniz')),
  category text NOT NULL,
  brand text NOT NULL DEFAULT '',
  series text NOT NULL DEFAULT '',
  brand_name text NOT NULL DEFAULT '',
  series_name text NOT NULL DEFAULT '',
  year_min smallint,
  year_max smallint,
  budget_max bigint,
  km_max int,
  fuel text NOT NULL DEFAULT '',
  gear text NOT NULL DEFAULT '',
  city smallint,
  district text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  contact_name text NOT NULL,
  contact_phone text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'acik' CHECK (status IN ('acik','eslesti','kapandi')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS buyer_requests_status ON buyer_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS buyer_requests_cat ON buyer_requests (category, brand, created_at DESC);

-- 4. Anonim Arama & Sıfır-Sonuç Fırsat Telemetrisi
CREATE TABLE IF NOT EXISTS search_telemetry (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  q text NOT NULL DEFAULT '',
  realm text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT '',
  series text NOT NULL DEFAULT '',
  city smallint,
  price_max bigint,
  result_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS search_telemetry_at ON search_telemetry (created_at DESC);
CREATE INDEX IF NOT EXISTS search_telemetry_zero ON search_telemetry (created_at DESC) WHERE result_count = 0;

-- 5. Değerleme Sorguları (Piyasa Fiyat Nabzı)
CREATE TABLE IF NOT EXISTS valuation_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category text NOT NULL,
  brand text NOT NULL,
  series text NOT NULL,
  year smallint NOT NULL,
  usage int,
  estimated_mid bigint,
  comparables int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS valuation_logs_at ON valuation_logs (created_at DESC);

-- 6. Taşıt Öneri Sihirbazı Tercih Profili
CREATE TABLE IF NOT EXISTS advisor_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answers jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS advisor_logs_at ON advisor_logs (created_at DESC);

-- 7. İlan Dönüşüm & Etkileşim Hunisi (görüntüleme, telefon, favori, mesaj, paylaşım, karşılaştırma)
CREATE TABLE IF NOT EXISTS listing_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id bigint REFERENCES listings ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('view','phone','favorite','message','share','compare')),
  category text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT '',
  city smallint,
  price bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listing_events_at ON listing_events (created_at DESC);
CREATE INDEX IF NOT EXISTS listing_events_kind ON listing_events (event, created_at DESC);
