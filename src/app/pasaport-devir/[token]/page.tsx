import type { Metadata } from 'next';
import { PassportTransferPageView } from '@/views/passport-views';

export const metadata: Metadata = {
  title: 'Dijital Araç Pasaportu Devri',
  robots: { index: false, follow: false },
};

export default async function PassportTransferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PassportTransferPageView token={token} />;
}
