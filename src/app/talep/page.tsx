import type { Metadata } from 'next';
import { BuyerRequestView } from '@/views/tools';

export const metadata: Metadata = {
  title: 'Ücretsiz Taşıt Talebi Bırak',
  description: 'Aradığın otomobil, motosiklet, ticari araç veya deniz taşıtını bütçen ve kriterlerinle ücretsiz yaz; talebin yönetim kuyruğuna kaydedilir.',
};
export default function Page() { return <BuyerRequestView />; }
