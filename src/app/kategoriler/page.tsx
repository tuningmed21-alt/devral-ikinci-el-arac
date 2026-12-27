import type { Metadata } from 'next';
import { categoryCounts } from '@/server/listings';
import { CategoriesView } from '@/views/tools';

export const metadata: Metadata = { title: 'Bütün kategoriler', description: 'Otomobilden yelkenliye, bisikletten iş makinesine bütün kara ve deniz taşıtı kategorileri.' };
export default async function Page() { return <CategoriesView counts={await categoryCounts()} />; }
