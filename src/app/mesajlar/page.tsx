import type { Metadata } from 'next';
import { MessagesView } from '@/views/messages';

export const metadata: Metadata = { title: 'Mesajlar', robots: { index: false } };
type P = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
export default async function Page({ searchParams }: P) { return <MessagesView open={one((await searchParams).g)} />; }
