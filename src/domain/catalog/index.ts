import { slugify } from '../text';
import { OTOMOBIL, SUV, ELEKTRIKLI, KLASIK } from './cars';
import { VAN, KAMYON, CEKICI, DORSE, OTOBUS } from './commercial';
import { MOTOSIKLET, BISIKLET, ATV } from './twowheel';
import { KARAVAN, TRAKTOR, IS_MAKINESI } from './other';
import { MOTORYAT, YELKENLI, SURAT, GULET, BALIKCI, BOT, JETSKI } from './marine';

export type CatalogNode = { name: string; slug: string; children: CatalogNode[] };

const RAW: Record<string, string> = {
  otomobil: OTOMOBIL, 'suv-arazi-pickup': SUV, elektrikli: ELEKTRIKLI, klasik: KLASIK,
  'minivan-panelvan': VAN, 'kamyon-kamyonet': KAMYON, cekici: CEKICI, 'dorse-romork': DORSE, 'otobus-minibus': OTOBUS,
  motosiklet: MOTOSIKLET, 'bisiklet-scooter': BISIKLET, 'atv-utv': ATV,
  karavan: KARAVAN, traktor: TRAKTOR, 'is-makinesi': IS_MAKINESI,
  motoryat: MOTORYAT, yelkenli: YELKENLI, 'surat-teknesi': SURAT, 'gulet-tirhandil': GULET, 'balikci-gezi': BALIKCI, 'sisme-bot': BOT, 'jet-ski': JETSKI,
};
export const OTHER = 'Diğer';

function node(name: string, children: CatalogNode[] = []): CatalogNode {
  return { name, slug: slugify(name), children };
}
/** Aynı düzeyde yinelenen adları tekilleştirir. */
function uniq(list: CatalogNode[]): CatalogNode[] {
  const seen = new Map<string, CatalogNode>();
  for (const n of list) if (!seen.has(n.slug)) seen.set(n.slug, n);
  return [...seen.values()];
}

export function parseCatalog(raw: string): CatalogNode[] {
  const brands: CatalogNode[] = [];
  for (const line of raw.trim().split('\n')) {
    const i = line.indexOf(': ');
    if (i < 0) throw new Error(`Katalog satırı okunamadı: ${line.slice(0, 60)}`);
    const series = [...line.slice(i + 2).matchAll(/([^,\[\]]+)(?:\[([^\]]*)\])?(?:,\s*|$)/g)].map((m) =>
      node(m[1]!.trim(), uniq((m[2] ?? '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => node(s)))),
    );
    brands.push(node(line.slice(0, i).trim(), uniq([...series, node(OTHER)])));
  }
  const list = uniq(brands);
  list.sort((a, b) => Number(a.name === OTHER) - Number(b.name === OTHER) || a.name.localeCompare(b.name, 'tr'));
  if (!list.some((b) => b.name === OTHER)) list.push(node(OTHER, [node(OTHER)]));
  return list;
}

const cache = new Map<string, CatalogNode[]>();
export function catalogFor(category: string): CatalogNode[] {
  let c = cache.get(category);
  if (!c) cache.set(category, (c = parseCatalog(RAW[category] ?? '')));
  return c;
}
export const catalogCategories = Object.keys(RAW);

export function findNode(category: string, ...path: (string | null | undefined)[]): CatalogNode | undefined {
  let list = catalogFor(category);
  let found: CatalogNode | undefined;
  for (const slug of path) {
    if (!slug) return found;
    found = list.find((n) => n.slug === slug);
    if (!found) return undefined;
    list = found.children;
  }
  return found;
}
