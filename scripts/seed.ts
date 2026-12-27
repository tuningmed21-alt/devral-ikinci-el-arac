/** Yalnız gerçek 22 kategori / 800+ marka / ~7.900 seri kataloğunu yükler. Demo/örnek ilan üretmez. */
import postgres from 'postgres';
import { catalogCategories, catalogFor, type CatalogNode } from '../src/domain/catalog/index';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL tanımlı değil.'); process.exit(1); }
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

type Row = { category: string; parent_id: number | null; level: number; name: string; slug: string };
async function insert(rows: Row[]) {
  const ids = new Map<string, number>();
  const key = (r: { category: string; parent_id: unknown; slug: string }) => `${r.category}/${r.parent_id ?? ''}/${r.slug}`;
  for (let i = 0; i < rows.length; i += 2000) {
    const batch = rows.slice(i, i + 2000);
    // Aynı ad ve slug zaten varsa UPDATE yazılmaz; ID'ler ayrıca toplu okunur.
    await sql`INSERT INTO catalog ${sql(batch)} ON CONFLICT (category, coalesce(parent_id, 0), slug) DO UPDATE SET name = excluded.name WHERE catalog.name IS DISTINCT FROM excluded.name`;
    const categories = [...new Set(batch.map((r) => r.category))];
    const slugs = [...new Set(batch.map((r) => r.slug))];
    const stored = await sql`SELECT id, category, parent_id, slug FROM catalog WHERE category = ANY(${categories}::text[]) AND slug = ANY(${slugs}::text[])`;
    for (const r of stored as unknown as { id: number; category: string; parent_id: number | null; slug: string }[]) ids.set(key(r), Number(r.id));
  }
  return (r: Row) => ids.get(key(r))!;
}

try {
  const [n] = await sql`SELECT count(*)::int AS n FROM catalog`;
  let level: { category: string; parent: number | null; nodes: CatalogNode[] }[] = catalogCategories.map((c) => ({ category: c, parent: null, nodes: catalogFor(c) }));
  for (let l = 1; l <= 3 && level.length; l++) {
    const flat = level.flatMap((g) => g.nodes.map((node) => ({ node, row: { category: g.category, parent_id: g.parent, level: l, name: node.name, slug: node.slug } })));
    const id = await insert(flat.map((x) => x.row));
    level = flat.filter((x) => x.node.children.length).map((x) => ({ category: x.row.category, parent: id(x.row), nodes: x.node.children }));
  }
  const [m] = await sql`SELECT count(*)::int AS n FROM catalog`;
  console.log(`Katalog hazır: ${m!.n} kayıt (${m!.n - n!.n} yeni). Örnek/demo ilan yüklenmedi.`);
} finally {
  await sql.end();
}
