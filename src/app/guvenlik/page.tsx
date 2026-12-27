import type { Metadata } from 'next';
import { SafetyView } from '@/views/tools';

export const metadata: Metadata = { title: 'Güvenli alışveriş', description: 'İkinci el taşıt alırken dolandırıcılıktan korunma rehberi.' };
export default function Page() { return <SafetyView />; }
