-- 004: Fotoğraftan taşıt tanıma sonuçlarının önbelleği.
-- Aynı fotoğraf her istekte yeniden analiz edilmez; sonuç fotoğrafa bağlı saklanır.
ALTER TABLE photos ADD COLUMN IF NOT EXISTS analysis jsonb;
