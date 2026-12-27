import type { Metadata } from 'next';
import { SellView } from '@/views/sell';

export const metadata: Metadata = { title: 'Ücretsiz ilan ver', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) {
  const s = await searchParams; const id = Number(one(s.id)); const m = one(s.mesaj); const d = one(s.davet); const quick = one(s.quick) === '1';
  return <SellView id={Number.isSafeInteger(id) && id > 0 ? id : null} quick={quick} notice={m ? { ok: one(s.eids) === 'tamam', text: m.slice(0, 200) } : null} davet={d && /^[\w-]{16,64}$/.test(d) ? d : null} />;
}
