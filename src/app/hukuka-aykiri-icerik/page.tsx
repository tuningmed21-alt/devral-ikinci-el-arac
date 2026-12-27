import type { Metadata } from 'next';
import { CaseView } from '@/views/tools';

export const metadata: Metadata = { title: 'Hukuka aykırı içerik bildir' };
export default function Page() { return <CaseView kind="yasal" />; }
