export type Realm = 'kara' | 'deniz';
export type Category = {
  slug: string; name: string; short: string; realm: Realm;
  /** Görsel türü (bkz. gorsel.ts) */
  art: string;
  /** Yönetmelik m.4 kapsamındaki motorlu kara taşıtı: EİDS yetki doğrulaması yayından önce gerekir. */
  eids: boolean;
  /** Kullanım ölçüsü: km, çalışma saati ya da hiçbiri. */
  usage: 'km' | 'saat' | null;
  /** Boya / değişen şeması gösterilsin mi */
  panels: boolean;
  /** Geçici madde 2 (6 ay / 6.000 km) kapsamı */
  newVehicleRule?: boolean;
  hint: string;
};

export const CATEGORIES: Category[] = [
  { slug: 'otomobil', name: 'Otomobil', short: 'Otomobil', realm: 'kara', art: 'sedan', eids: true, usage: 'km', panels: true, newVehicleRule: true, hint: 'Sedan, hatchback, station wagon, coupe, cabrio' },
  { slug: 'suv-arazi-pickup', name: 'SUV, Arazi ve Pick-up', short: 'SUV ve Pick-up', realm: 'kara', art: 'suv', eids: true, usage: 'km', panels: true, newVehicleRule: true, hint: 'SUV, crossover, arazi aracı, pick-up' },
  { slug: 'elektrikli', name: 'Elektrikli Araç', short: 'Elektrikli', realm: 'kara', art: 'ev', eids: true, usage: 'km', panels: true, newVehicleRule: true, hint: 'Tamamen elektrikli otomobil ve SUV' },
  { slug: 'motosiklet', name: 'Motosiklet', short: 'Motosiklet', realm: 'kara', art: 'moto', eids: true, usage: 'km', panels: false, newVehicleRule: true, hint: 'Scooter, naked, touring, enduro, chopper' },
  { slug: 'minivan-panelvan', name: 'Minivan ve Panelvan', short: 'Minivan ve Panelvan', realm: 'kara', art: 'van', eids: true, usage: 'km', panels: true, hint: 'Hafif ticari, camlı van, panelvan, MPV' },
  { slug: 'kamyon-kamyonet', name: 'Kamyon ve Kamyonet', short: 'Kamyon', realm: 'kara', art: 'truck', eids: true, usage: 'km', panels: false, hint: 'Açık kasa, damperli, frigorifik, kapalı kasa' },
  { slug: 'cekici', name: 'Çekici', short: 'Çekici', realm: 'kara', art: 'tractorunit', eids: true, usage: 'km', panels: false, hint: '4x2, 6x2, 6x4 tır çekicisi' },
  { slug: 'dorse-romork', name: 'Dorse ve Römork', short: 'Dorse ve Römork', realm: 'kara', art: 'trailer', eids: false, usage: null, panels: false, hint: 'Tenteli, lowbed, silobas, damperli dorse' },
  { slug: 'otobus-minibus', name: 'Otobüs, Midibüs ve Minibüs', short: 'Otobüs ve Minibüs', realm: 'kara', art: 'bus', eids: true, usage: 'km', panels: false, hint: 'Şehirler arası, servis, okul, dolmuş' },
  { slug: 'karavan', name: 'Karavan', short: 'Karavan', realm: 'kara', art: 'camper', eids: true, usage: 'km', panels: false, hint: 'Motokaravan, çekme karavan, kamper van' },
  { slug: 'klasik', name: 'Klasik Araç', short: 'Klasik', realm: 'kara', art: 'classic', eids: true, usage: 'km', panels: true, hint: '30 yaşını geçmiş, koleksiyonluk araçlar' },
  { slug: 'bisiklet-scooter', name: 'Bisiklet ve Elektrikli Scooter', short: 'Bisiklet', realm: 'kara', art: 'bicycle', eids: false, usage: null, panels: false, hint: 'Dağ, yol, şehir, elektrikli, katlanır, çocuk' },
  { slug: 'atv-utv', name: 'ATV ve UTV', short: 'ATV ve UTV', realm: 'kara', art: 'atv', eids: false, usage: 'km', panels: false, hint: 'Dört tekerli arazi ve iş araçları' },
  { slug: 'traktor', name: 'Traktör ve Tarım Makinesi', short: 'Traktör', realm: 'kara', art: 'tractor', eids: true, usage: 'saat', panels: false, hint: 'Tarla ve bahçe traktörü, biçerdöver' },
  { slug: 'is-makinesi', name: 'İş Makinesi', short: 'İş Makinesi', realm: 'kara', art: 'excavator', eids: false, usage: 'saat', panels: false, hint: 'Ekskavatör, loder, forklift, vinç' },
  { slug: 'motoryat', name: 'Motoryat', short: 'Motoryat', realm: 'deniz', art: 'yacht', eids: false, usage: 'saat', panels: false, hint: 'Flybridge, hardtop, trawler' },
  { slug: 'yelkenli', name: 'Yelkenli ve Katamaran', short: 'Yelkenli', realm: 'deniz', art: 'sailboat', eids: false, usage: 'saat', panels: false, hint: 'Tek gövde yelkenli, katamaran, trimaran' },
  { slug: 'surat-teknesi', name: 'Sürat Teknesi', short: 'Sürat Teknesi', realm: 'deniz', art: 'speedboat', eids: false, usage: 'saat', panels: false, hint: 'Bowrider, cuddy, konsol tekne' },
  { slug: 'gulet-tirhandil', name: 'Gulet ve Tirhandil', short: 'Gulet', realm: 'deniz', art: 'gulet', eids: false, usage: 'saat', panels: false, hint: 'Gulet, tirhandil, ayna kıç ahşap tekne' },
  { slug: 'balikci-gezi', name: 'Balıkçı ve Gezi Teknesi', short: 'Balıkçı Teknesi', realm: 'deniz', art: 'fishing', eids: false, usage: 'saat', panels: false, hint: 'Amatör ve profesyonel balıkçı, piyade, gezi' },
  { slug: 'sisme-bot', name: 'Şişme Bot ve RIB', short: 'Bot ve RIB', realm: 'deniz', art: 'rib', eids: false, usage: 'saat', panels: false, hint: 'Fiber tabanlı RIB, katlanır bot' },
  { slug: 'jet-ski', name: 'Jet Ski', short: 'Jet Ski', realm: 'deniz', art: 'jetski', eids: false, usage: 'saat', panels: false, hint: 'Oturarak ve ayakta kullanılan su motosikleti' },
];

export const REALM_NAMES: Record<Realm, string> = { kara: 'Kara taşıtları', deniz: 'Deniz taşıtları' };
const bySlug = new Map(CATEGORIES.map((c) => [c.slug, c]));
export const getCategory = (slug: string | null | undefined) => (slug ? bySlug.get(slug) : undefined);
export const mustCategory = (slug: string): Category => {
  const c = bySlug.get(slug);
  if (!c) throw new Error(`Bilinmeyen kategori: ${slug}`);
  return c;
};
