import type { Metadata } from 'next';
import { CompareView } from '@/views/saved';

export const metadata: Metadata = { title: 'Karşılaştırma', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) { const ids = (one((await searchParams).ids) ?? '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 4); return <CompareView ids={ids} />; }
