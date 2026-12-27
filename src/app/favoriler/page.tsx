import type { Metadata } from 'next';
import { FavoritesView } from '@/views/saved';

export const metadata: Metadata = { title: 'Favoriler', robots: { index: false } };
export default function Page() { return <FavoritesView />; }
