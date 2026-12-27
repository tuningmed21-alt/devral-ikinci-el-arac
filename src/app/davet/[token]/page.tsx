import type { Metadata } from 'next';
import { InviteView } from '@/views/invite';

export const metadata: Metadata = { title: 'Ücretsiz ilan daveti', robots: { index: false } };
type P = { params: Promise<{ token: string }> };
export default async function Page({ params }: P) { return <InviteView token={(await params).token} />; }
