import type { Metadata } from 'next';
import { AuthView } from '@/views/auth';

export const metadata: Metadata = { title: 'Giriş yap veya üye ol', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) {
  const sp = await searchParams;
  return <AuthView next={one(sp.devam) ?? '/'} error={one(sp.hata)} />;
}
