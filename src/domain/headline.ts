import { CATEGORIES, getCategory, REALM_NAMES } from './categories';
import { catalogFor } from './catalog/index';
import { provinceName } from './geo';
import type { Query } from './query';

export const brandName = (q: Query, slug: string) => (q.category ? catalogFor(q.category) : CATEGORIES.flatMap((c) => catalogFor(c.slug))).find((b) => b.slug === slug)?.name ?? slug;
export const seriesName = (q: Query, slug: string) => (q.category ? catalogFor(q.category) : CATEGORIES.flatMap((c) => catalogFor(c.slug))).filter((b) => q.brands.includes(b.slug)).flatMap((b) => b.children).find((s) => s.slug === slug)?.name ?? slug;
export function headline(q: Query): string {
  const c = getCategory(q.category); const place = q.cities.length === 1 ? `${provinceName(q.cities[0]!)} ` : '';
  const urgent = q.flags.includes('acil') ? 'Acil satılık ' : '';
  const what = q.brands.length === 1 ? `${brandName(q, q.brands[0]!)}${q.series.length === 1 ? ` ${seriesName(q, q.series[0]!)}` : ''}${c && !q.series.length ? ` ${c.name}` : ''}` : c ? c.name : q.realm ? REALM_NAMES[q.realm] : urgent ? 'taşıt' : 'İkinci el taşıt';
  return `${place}${urgent}${what} ilanları`;
}
