import type { Metadata } from 'next';
import { AdviseView } from '@/views/tools';

export const metadata: Metadata = { title: 'Bana taşıt öner', description: 'Dört soruda ihtiyacına uygun taşıt türünü ve ilanları bul.' };
export default function Page() { return <AdviseView />; }
