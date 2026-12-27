import type { Metadata } from 'next';
import { AdminView } from '@/views/admin';

export const metadata: Metadata = { title: 'Yönetim', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) { return <AdminView tab={one((await searchParams).bolum)} />; }
