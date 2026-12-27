import type { Metadata } from 'next';
import { ValueView } from '@/views/tools';

export const metadata: Metadata = { title: 'Taşıtının değerini öğren', description: 'Taşıtının benzer ilanlara dayalı tahmini fiyat aralığını ücretsiz hesapla. Gerçekleşmiş satış fiyatı değildir; üyelik gerekmez.' };
export default function Page() { return <ValueView />; }
