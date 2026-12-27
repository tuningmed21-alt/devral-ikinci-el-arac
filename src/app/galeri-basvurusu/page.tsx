import type { Metadata } from 'next';
import { DealerApplyView } from '@/views/dealer';

export const metadata: Metadata = { title: 'Galeriler için', description: 'Galeriler ve yetkili bayiler için ücretsiz vitrin ve ilan.' };
export default function Page() { return <DealerApplyView />; }
