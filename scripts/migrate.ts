/** db/migrations altındaki SQL dosyalarını sırayla ve bir kez uygular. */
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL tanımlı değil. .env.example dosyasına bak.'); process.exit(1); }
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql`SELECT pg_advisory_lock(726401)`;
  try {
    await sql`CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    const done = new Set((await sql`SELECT name FROM migrations`).map((r) => r.name));
    const dir = new URL('../db/migrations/', import.meta.url);
    for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      const text = await readFile(new URL(f, dir), 'utf8');
      await sql.begin(async (tx) => { await tx.unsafe(text); await tx`INSERT INTO migrations (name) VALUES (${f})`; });
      console.log('Uygulandı:', f);
    }
  } finally {
    // Hata olsa bile oturum bazlı kilit serbest bırakılmalı.
    await sql`SELECT pg_advisory_unlock(726401)`;
  }
} finally {
  await sql.end();
}
console.log('Veritabanı güncel.');
