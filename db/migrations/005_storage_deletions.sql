-- Başarısız uzak/yerel dosya silmelerini anahtar kaybetmeden, bounded geri çekilmeye açık retries için izler.
CREATE TABLE IF NOT EXISTS storage_deletions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  storage_key text NOT NULL UNIQUE,
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  next_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS storage_deletions_retry ON storage_deletions (next_at, id);
