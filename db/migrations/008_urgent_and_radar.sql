-- Acil Satılık işareti ve Fırsat Radarı (piyasa altı / fiyat düşüşü anlık bildirim) altyapısı

ALTER TABLE listings
  ADD COLUMN IF NOT EXISTS is_urgent boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS listings_urgent_idx
  ON listings (published_at DESC)
  WHERE status = 'yayinda' AND is_urgent;

ALTER TABLE buyer_requests
  ADD COLUMN IF NOT EXISTS radar_discount_pct smallint NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS buyer_requests_radar_idx
  ON buyer_requests (radar_discount_pct, created_at DESC)
  WHERE radar_discount_pct > 0;
