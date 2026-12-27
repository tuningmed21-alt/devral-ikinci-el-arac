import type { Metadata } from 'next';
import { PublicPollPageView } from '@/views/community-views';

export const metadata: Metadata = {
  title: 'Aile ve Arkadaş Oylaması',
  robots: { index: false, follow: false },
};

export default async function PollPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PublicPollPageView token={token} />;
}
