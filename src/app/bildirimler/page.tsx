import type { Metadata } from 'next';
import { NoticesView } from '@/views/saved';

export const metadata: Metadata = { title: 'Bildirimler', robots: { index: false } };
export default function Page() { return <NoticesView />; }
