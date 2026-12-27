import type { Metadata } from 'next';
import { GarageView } from '@/views/tools';

export const metadata: Metadata = { title: 'Garajım', robots: { index: false } };
export default function Page() { return <GarageView />; }
