import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LEGAL } from '@/domain/legal';
import { DocView } from '@/views/doc';

type P = { params: Promise<{ slug: string }> };
const find = async (p: P['params']) => { const { slug } = await p; return LEGAL.find((d) => d.slug === slug); };
export async function generateMetadata({ params }: P): Promise<Metadata> { const d = await find(params); return { title: d?.title ?? 'Sayfa bulunamadı', robots: { index: !!d && !d.draft } }; }
export default async function Page({ params }: P) { const d = await find(params); if (!d) notFound(); return <DocView doc={d} />; }
