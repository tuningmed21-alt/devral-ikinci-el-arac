/**
 * Kategori kutuları ve taşıt türleri için fotoğrafik stüdyo görselleri.
 * Tüm görseller bu proje için özel üretilmiştir; eski 3D demo görselleri kaldırılmıştır.
 */
export type Art = keyof typeof SHOTS;
type Shot = { colors: readonly string[]; views: string };
const S = (colors: string, views: string): Shot => ({ colors: colors.split(' '), views });

export const SHOTS = {
  sedan: S('beyaz kirmizi', 'fn'),
  hatch: S('kirmizi', 'f'),
  suv: S('yesil', 'f'),
  ev: S('beyaz', 'f'),
  wagon: S('fume', 'f'),
  pickup: S('mavi', 'f'),
  van: S('beyaz', 'f'),
  classic: S('bej', 'f'),
  truck: S('kirmizi', 'f'),
  tractorunit: S('lacivert', 'f'),
  trailer: S('mavi', 'f'),
  bus: S('beyaz', 'f'),
  camper: S('gri mavi', 'f'),
  caravan: S('mavi', 'f'),
  moto: S('turuncu', 'f'),
  scooter: S('kirmizi', 'f'),
  bicycle: S('mavi', 's'),
  escooter: S('siyah', 's'),
  atv: S('yesil', 'f'),
  tractor: S('kirmizi', 'f'),
  excavator: S('sari', 'f'),
  forklift: S('sari', 'f'),
  yacht: S('lacivert', 'f'),
  sailboat: S('lacivert', 'fs'),
  speedboat: S('turkuaz', 'f'),
  gulet: S('ahsap', 'f'),
  fishing: S('mavi', 'f'),
  rib: S('siyah', 'f'),
  jetski: S('kirmizi', 'f'),
};

export const VIEW_NAMES: Record<string, string> = { f: 'önden', r: 'arkadan', s: 'yandan', n: 'yakından' };

const EXACT_FILES: Record<string, string> = {
  'sedan-beyaz-f': '/gorsel/sedan-beyaz-f.webp',
  'sedan-kirmizi-n': '/gorsel/sedan-kirmizi-n.webp',
  'hatch-kirmizi-f': '/gorsel/hatch-kirmizi-f.webp',
  'suv-yesil-f': '/gorsel/suv-yesil-f.webp',
  'ev-beyaz-f': '/gorsel/ev-beyaz-f.webp',
  'wagon-fume-f': '/gorsel/wagon-fume-f.webp',
  'pickup-mavi-f': '/gorsel/pickup-mavi-f.webp',
  'van-beyaz-f': '/gorsel/van-beyaz-f.webp',
  'classic-bej-f': '/gorsel/classic-bej-f.webp',
  'truck-kirmizi-f': '/gorsel/truck-kirmizi-f.webp',
  'tractorunit-lacivert-f': '/gorsel/tractorunit-lacivert-f.webp',
  'trailer-mavi-f': '/gorsel/trailer-mavi-f.webp',
  'bus-beyaz-f': '/gorsel/bus-beyaz-f.webp',
  'camper-mavi-f': '/gorsel/camper-mavi-f.webp',
  'camper-gri-f': '/gorsel/camper-gri-f.webp',
  'caravan-mavi-f': '/gorsel/caravan-mavi-f.webp',
  'moto-turuncu-f': '/gorsel/moto-turuncu-f.webp',
  'scooter-kirmizi-f': '/gorsel/scooter-kirmizi-f.webp',
  'escooter-siyah-s': '/gorsel/escooter-siyah-s.webp',
  'bicycle-mavi-s': '/gorsel/bicycle-mavi-s.webp',
  'atv-yesil-f': '/gorsel/atv-yesil-f.webp',
  'tractor-kirmizi-f': '/gorsel/tractor-kirmizi-f.webp',
  'excavator-sari-f': '/gorsel/excavator-sari-f.webp',
  'forklift-sari-f': '/gorsel/forklift-sari-f.webp',
  'yacht-lacivert-f': '/gorsel/yacht-lacivert-f.webp',
  'sailboat-lacivert-f': '/gorsel/sailboat-lacivert-f.webp',
  'sailboat-lacivert-s': '/gorsel/sailboat-lacivert-s.webp',
  'speedboat-turkuaz-f': '/gorsel/speedboat-turkuaz-f.webp',
  'gulet-ahsap-f': '/gorsel/gulet-ahsap-f.webp',
  'fishing-mavi-f': '/gorsel/fishing-mavi-f.webp',
  'rib-siyah-f': '/gorsel/rib-siyah-f.webp',
  'jetski-kirmizi-f': '/gorsel/jetski-kirmizi-f.webp',
};

const ART_FALLBACK: Record<Art, string> = {
  sedan: '/gorsel/sedan-beyaz-f.webp',
  hatch: '/gorsel/hatch-kirmizi-f.webp',
  suv: '/gorsel/suv-yesil-f.webp',
  ev: '/gorsel/ev-beyaz-f.webp',
  wagon: '/gorsel/wagon-fume-f.webp',
  pickup: '/gorsel/pickup-mavi-f.webp',
  van: '/gorsel/van-beyaz-f.webp',
  classic: '/gorsel/classic-bej-f.webp',
  truck: '/gorsel/truck-kirmizi-f.webp',
  tractorunit: '/gorsel/tractorunit-lacivert-f.webp',
  trailer: '/gorsel/trailer-mavi-f.webp',
  bus: '/gorsel/bus-beyaz-f.webp',
  camper: '/gorsel/camper-gri-f.webp',
  caravan: '/gorsel/caravan-mavi-f.webp',
  moto: '/gorsel/moto-turuncu-f.webp',
  scooter: '/gorsel/scooter-kirmizi-f.webp',
  bicycle: '/gorsel/bicycle-mavi-s.webp',
  escooter: '/gorsel/escooter-siyah-s.webp',
  atv: '/gorsel/atv-yesil-f.webp',
  tractor: '/gorsel/tractor-kirmizi-f.webp',
  excavator: '/gorsel/excavator-sari-f.webp',
  forklift: '/gorsel/forklift-sari-f.webp',
  yacht: '/gorsel/yacht-lacivert-f.webp',
  sailboat: '/gorsel/sailboat-lacivert-f.webp',
  speedboat: '/gorsel/speedboat-turkuaz-f.webp',
  gulet: '/gorsel/gulet-ahsap-f.webp',
  fishing: '/gorsel/fishing-mavi-f.webp',
  rib: '/gorsel/rib-siyah-f.webp',
  jetski: '/gorsel/jetski-kirmizi-f.webp',
};

export function artFor(category: string, attrs: Record<string, unknown> = {}): Art {
  const m: Record<string, Art | undefined> = {
    otomobil: ({ hatchback: 'hatch', station: 'wagon', mpv: 'wagon', suv: 'suv' } as Record<string, Art>)[String(attrs.kasa)] ?? 'sedan',
    elektrikli: attrs.kasa === 'sedan' ? 'sedan' : 'ev', klasik: 'classic', 'suv-arazi-pickup': attrs.suv_tip === 'pickup' ? 'pickup' : 'suv',
    motosiklet: ['scooter', 'cub'].includes(String(attrs.moto_tip)) ? 'scooter' : 'moto', 'minivan-panelvan': 'van', 'kamyon-kamyonet': 'truck', cekici: 'tractorunit', 'dorse-romork': 'trailer', 'otobus-minibus': attrs.otobus_tip === 'minibus' ? 'van' : 'bus',
    karavan: attrs.karavan_tip === 'cekme' ? 'caravan' : 'camper', 'bisiklet-scooter': attrs.bisiklet_tip === 'e-scooter' ? 'escooter' : 'bicycle', 'atv-utv': 'atv', traktor: 'tractor', 'is-makinesi': attrs.makine_tip === 'forklift' ? 'forklift' : 'excavator',
    motoryat: 'yacht', yelkenli: 'sailboat', 'surat-teknesi': 'speedboat', 'gulet-tirhandil': 'gulet', 'balikci-gezi': 'fishing', 'sisme-bot': 'rib', 'jet-ski': 'jetski',
  };
  return m[category] ?? 'sedan';
}

export const shotPath = (art: Art, color: string = SHOTS[art].colors[0]!, view: string = SHOTS[art].views[0]!) => {
  const key = `${art}-${color}-${view}`;
  return EXACT_FILES[key] ?? ART_FALLBACK[art];
};
