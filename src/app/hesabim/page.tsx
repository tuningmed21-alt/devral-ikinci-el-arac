import type { Metadata } from 'next';
import { AccountView } from '@/views/account';

export const metadata: Metadata = { title: 'Hesabım', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) { return <AccountView tab={one((await searchParams).bolum)} />; }
