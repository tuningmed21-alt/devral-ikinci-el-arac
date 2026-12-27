import type { Metadata } from 'next';
import { CaseView } from '@/views/tools';

export const metadata: Metadata = { title: 'Destek' };
export default function Page() { return <CaseView kind="destek" />; }
