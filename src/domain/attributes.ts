import { CATEGORIES, getCategory } from './categories';

export type Opt = readonly [value: string, label: string];
export type Attr = {
  key: string; label: string; type: 'enum' | 'int' | 'dec' | 'bool' | 'multi' | 'text' | 'date';
  group: 'temel' | 'teknik' | 'durum' | 'donanim'; cats: readonly string[];
  options?: readonly Opt[]; unit?: string; required?: boolean; filter?: boolean; help?: string; min?: number; max?: number;
};
const o = (s: string): Opt[] => s.split('|').map((x) => { const [v, l] = x.split('=') as [string, string]; return [v, l] as const; });

const CAR = ['otomobil', 'suv-arazi-pickup', 'elektrikli', 'klasik', 'minivan-panelvan'];
const FUELCAR = CAR.filter((c) => c !== 'elektrikli');
const HEAVY = ['kamyon-kamyonet', 'cekici', 'otobus-minibus'];
const BOAT = CATEGORIES.filter((c) => c.realm === 'deniz').map((c) => c.slug);
const HULL = BOAT.filter((c) => c !== 'jet-ski');
const LAND = CATEGORIES.filter((c) => c.realm === 'kara').map((c) => c.slug);
const MOTORLAND = LAND.filter((c) => !['dorse-romork', 'bisiklet-scooter'].includes(c));
const PLATED = CATEGORIES.filter((c) => c.eids).map((c) => c.slug);

export const COLORS: readonly (readonly [string, string, string])[] = [
  ['beyaz', 'Beyaz', '#eef1f2'], ['siyah', 'Siyah', '#23282b'], ['gri', 'Gri', '#8b959b'], ['gumus', 'Gümüş', '#c3cacd'], ['fume', 'Füme', '#565f65'],
  ['mavi', 'Mavi', '#2867b2'], ['lacivert', 'Lacivert', '#1d3461'], ['turkuaz', 'Turkuaz', '#1f9aa5'], ['kirmizi', 'Kırmızı', '#c4302b'], ['bordo', 'Bordo', '#6e1f2c'],
  ['turuncu', 'Turuncu', '#e5702a'], ['sari', 'Sarı', '#e9b930'], ['yesil', 'Yeşil', '#3f7d4f'], ['kahverengi', 'Kahverengi', '#6b4a34'], ['bej', 'Bej', '#d6c8ab'], ['mor', 'Mor', '#6b4a8c'], ['ahsap', 'Ahşap', '#9a5f33'],
];

export const ATTRS: Attr[] = [
  // ——— temel
  { key: 'yakit', label: 'Yakıt', type: 'enum', group: 'temel', cats: [...FUELCAR, ...HEAVY, 'karavan', 'motosiklet', 'atv-utv', 'traktor', 'is-makinesi', ...HULL], required: true, filter: true, options: o('benzin=Benzin|dizel=Dizel|lpg=Benzin ve LPG|hibrit=Hibrit|sarj-hibrit=Şarjlı hibrit|elektrik=Elektrik|cng=CNG|yok=Motorsuz') },
  { key: 'vites', label: 'Vites', type: 'enum', group: 'temel', cats: [...CAR, ...HEAVY, 'karavan', 'motosiklet', 'traktor', 'atv-utv'], required: true, filter: true, options: o('manuel=Manuel|otomatik=Otomatik|yari-otomatik=Yarı otomatik') },
  { key: 'kasa', label: 'Kasa tipi', type: 'enum', group: 'temel', cats: ['otomobil', 'elektrikli', 'klasik'], required: true, filter: true, options: o('sedan=Sedan|hatchback=Hatchback|station=Station wagon|coupe=Coupe|cabrio=Cabrio|suv=SUV|mpv=MPV|roadster=Roadster') },
  { key: 'suv_tip', label: 'Araç tipi', type: 'enum', group: 'temel', cats: ['suv-arazi-pickup'], required: true, filter: true, options: o('suv=SUV|crossover=Crossover|arazi=Arazi aracı|pickup=Pick-up') },
  { key: 'van_tip', label: 'Araç tipi', type: 'enum', group: 'temel', cats: ['minivan-panelvan'], required: true, filter: true, options: o('camli=Camlı van|panelvan=Panelvan|minivan=Minivan|yari-camli=Yarı camlı|frigorifik=Frigorifik') },
  { key: 'moto_tip', label: 'Motosiklet tipi', type: 'enum', group: 'temel', cats: ['motosiklet'], required: true, filter: true, options: o('scooter=Scooter|naked=Naked|supersport=Supersport|touring=Touring|adventure=Adventure|enduro=Enduro ve cross|chopper=Chopper ve cruiser|commuter=Commuter|cafe=Cafe racer|cub=Cub|elektrikli=Elektrikli') },
  { key: 'bisiklet_tip', label: 'Tür', type: 'enum', group: 'temel', cats: ['bisiklet-scooter'], required: true, filter: true, options: o('dag=Dağ|yol=Yol|sehir=Şehir ve tur|gravel=Gravel|elektrikli=Elektrikli bisiklet|katlanir=Katlanır|bmx=BMX|cocuk=Çocuk|e-scooter=Elektrikli scooter') },
  { key: 'kamyon_tip', label: 'Üst yapı', type: 'enum', group: 'temel', cats: ['kamyon-kamyonet'], required: true, filter: true, options: o('acik=Açık kasa|kapali=Kapalı kasa|tenteli=Tenteli|damperli=Damperli|frigorifik=Frigorifik|tanker=Tanker|mikser=Beton mikseri|vincli=Vinçli|kurtarici=Oto kurtarıcı|sasi=Şasi') },
  { key: 'dorse_tip', label: 'Dorse tipi', type: 'enum', group: 'temel', cats: ['dorse-romork'], required: true, filter: true, options: o('tenteli=Tenteli|mega=Mega|frigorifik=Frigorifik|damperli=Damperli|lowbed=Lowbed|konteyner=Konteyner taşıyıcı|silobas=Silobas|tanker=Tanker|oto-tasiyici=Oto taşıyıcı|romork=Römork') },
  { key: 'otobus_tip', label: 'Araç tipi', type: 'enum', group: 'temel', cats: ['otobus-minibus'], required: true, filter: true, options: o('otobus=Otobüs|midibus=Midibüs|minibus=Minibüs|sehirici=Şehir içi otobüs') },
  { key: 'karavan_tip', label: 'Karavan tipi', type: 'enum', group: 'temel', cats: ['karavan'], required: true, filter: true, options: o('motokaravan=Motokaravan|cekme=Çekme karavan|kamper=Kamper van|cadir=Çadır karavan') },
  { key: 'atv_tip', label: 'Araç tipi', type: 'enum', group: 'temel', cats: ['atv-utv'], required: true, filter: true, options: o('atv=ATV|utv=UTV|cocuk=Çocuk ATV') },
  { key: 'traktor_tip', label: 'Tür', type: 'enum', group: 'temel', cats: ['traktor'], required: true, filter: true, options: o('tarla=Tarla traktörü|bahce=Bahçe traktörü|bicerdover=Biçerdöver|ekipman=Tarım ekipmanı') },
  { key: 'makine_tip', label: 'Makine tipi', type: 'enum', group: 'temel', cats: ['is-makinesi'], required: true, filter: true, options: o('ekskavator=Ekskavatör|mini-ekskavator=Mini ekskavatör|beko=Beko loder|loder=Lastikli loder|dozer=Dozer|greyder=Greyder|forklift=Forklift|telehandler=Telehandler|vinc=Vinç|silindir=Silindir|platform=Platform|diger=Diğer') },
  { key: 'yelken_tip', label: 'Tekne tipi', type: 'enum', group: 'temel', cats: ['yelkenli'], required: true, filter: true, options: o('tek=Tek gövde|katamaran=Katamaran|trimaran=Trimaran') },
  { key: 'govde', label: 'Gövde malzemesi', type: 'enum', group: 'temel', cats: HULL, required: true, filter: true, options: o('fiber=Fiber (GRP)|ahsap=Ahşap|epoksi=Epoksi laminasyon|celik=Çelik|aluminyum=Alüminyum|karbon=Karbon|pvc=PVC|hypalon=Hypalon') },
  { key: 'boy', label: 'Tam boy', type: 'dec', unit: 'm', group: 'temel', cats: HULL, required: true, filter: true, min: 1, max: 120 },
  { key: 'renk', label: 'Renk', type: 'enum', group: 'temel', cats: [...LAND, ...BOAT], required: true, filter: true, options: COLORS.map(([v, l]) => [v, l] as const) },
  // ——— teknik
  { key: 'motor_hacmi', label: 'Motor hacmi', type: 'int', unit: 'cc', group: 'teknik', cats: [...FUELCAR, 'motosiklet', 'atv-utv', 'karavan', 'jet-ski', 'kamyon-kamyonet', 'otobus-minibus'], filter: true, min: 0, max: 20000 },
  { key: 'guc', label: 'Motor gücü', type: 'int', unit: 'hp', group: 'teknik', cats: [...MOTORLAND, ...BOAT], filter: true, min: 0, max: 6000 },
  { key: 'cekis', label: 'Çekiş', type: 'enum', group: 'teknik', cats: [...CAR, 'karavan', 'atv-utv', 'traktor'], filter: true, options: o('onden=Önden|arkadan=Arkadan|4x4=4x4|awd=Sürekli dört çeker') },
  { key: 'menzil', label: 'Beyan edilen menzil', type: 'int', unit: 'km', group: 'teknik', cats: ['elektrikli'], filter: true, min: 0, max: 1200 },
  { key: 'batarya', label: 'Batarya kapasitesi', type: 'dec', unit: 'kWh', group: 'teknik', cats: ['elektrikli', 'bisiklet-scooter'], filter: true, min: 0, max: 300 },
  { key: 'batarya_saglik', label: 'Batarya sağlığı', type: 'int', unit: '%', group: 'teknik', cats: ['elektrikli'], filter: true, min: 0, max: 100, help: 'Servis raporundaki SoH değeri. Bilmiyorsan boş bırak.' },
  { key: 'koltuk', label: 'Koltuk sayısı', type: 'int', group: 'teknik', cats: ['minivan-panelvan', 'otobus-minibus', 'suv-arazi-pickup'], filter: true, min: 1, max: 90 },
  { key: 'dingil', label: 'Dingil düzeni', type: 'enum', group: 'teknik', cats: ['kamyon-kamyonet', 'cekici'], filter: true, options: o('4x2=4x2|4x4=4x4|6x2=6x2|6x4=6x4|8x2=8x2|8x4=8x4') },
  { key: 'dingil_sayisi', label: 'Dingil sayısı', type: 'int', group: 'teknik', cats: ['dorse-romork'], filter: true, min: 1, max: 12 },
  { key: 'kapasite', label: 'Taşıma kapasitesi', type: 'int', unit: 'kg', group: 'teknik', cats: ['kamyon-kamyonet', 'dorse-romork', 'minivan-panelvan', 'is-makinesi'], filter: true, min: 0, max: 300000 },
  { key: 'kabin', label: 'Kabin', type: 'enum', group: 'teknik', cats: ['kamyon-kamyonet', 'cekici'], filter: true, options: o('gunduz=Gündüz kabini|yatakli=Yataklı|cift=Çift kabin|yuksek=Yüksek tavan') },
  { key: 'euro', label: 'Emisyon', type: 'enum', group: 'teknik', cats: [...HEAVY, 'minivan-panelvan'], filter: true, options: o('e3=Euro 3 ve altı|e4=Euro 4|e5=Euro 5|e6=Euro 6') },
  { key: 'kadro', label: 'Kadro boyu', type: 'enum', group: 'teknik', cats: ['bisiklet-scooter'], filter: true, options: o('xs=XS|s=S|m=M|l=L|xl=XL|cocuk=Çocuk') },
  { key: 'jant', label: 'Jant', type: 'enum', group: 'teknik', cats: ['bisiklet-scooter'], filter: true, options: o('12=12"|16=16"|20=20"|24=24"|26=26"|275=27,5"|28=28"|29=29"|8-10=8-10" (scooter)') },
  { key: 'kadro_malzeme', label: 'Kadro malzemesi', type: 'enum', group: 'teknik', cats: ['bisiklet-scooter'], filter: true, options: o('aluminyum=Alüminyum|karbon=Karbon|celik=Çelik|titanyum=Titanyum') },
  { key: 'yatak', label: 'Yatak kapasitesi', type: 'int', unit: 'kişi', group: 'teknik', cats: ['karavan', 'motoryat', 'yelkenli', 'gulet-tirhandil', 'balikci-gezi', 'surat-teknesi'], filter: true, min: 0, max: 60 },
  { key: 'kabin_sayisi', label: 'Kabin sayısı', type: 'int', group: 'teknik', cats: HULL.filter((c) => c !== 'sisme-bot'), filter: true, min: 0, max: 30 },
  { key: 'en', label: 'Genişlik', type: 'dec', unit: 'm', group: 'teknik', cats: HULL, min: 0.5, max: 30 },
  { key: 'su_kesimi', label: 'Su kesimi', type: 'dec', unit: 'm', group: 'teknik', cats: HULL.filter((c) => c !== 'sisme-bot'), min: 0.1, max: 8 },
  { key: 'motor_sayisi', label: 'Motor sayısı', type: 'int', group: 'teknik', cats: HULL, filter: true, min: 0, max: 6 },
  { key: 'motor_konum', label: 'Motor tipi', type: 'enum', group: 'teknik', cats: HULL, filter: true, options: o('icten=İçten|distan=Dıştan takma|kuyruklu=Kuyruklu|pod=Pod (IPS)|yok=Motorsuz') },
  { key: 'bayrak', label: 'Bayrak', type: 'enum', group: 'teknik', cats: BOAT, filter: true, options: o('tr=Türk bayrağı|yabanci=Yabancı bayrak') },
  { key: 'baglama_limani', label: 'Bağlama limanı', type: 'text', group: 'teknik', cats: BOAT },
  // ——— durum
  { key: 'hasar_kaydi', label: 'Hasar kaydı', type: 'enum', group: 'durum', cats: [...PLATED, 'atv-utv'], required: true, filter: true, options: o('yok=Hasar kaydı yok|var=Hasar kaydı var|agir=Ağır hasar kayıtlı|bilinmiyor=Bilinmiyor') },
  { key: 'hasar_tutari', label: 'Toplam hasar kaydı tutarı', type: 'int', unit: 'TL', group: 'durum', cats: PLATED, min: 0, max: 1_000_000_000 },
  { key: 'serh', label: 'Rehin, haciz veya şerh', type: 'enum', group: 'durum', cats: [...PLATED, ...BOAT, 'dorse-romork'], required: true, filter: true, options: o('yok=Yok|var=Var, satışta kalkacak') },
  { key: 'plaka_tur', label: 'Plaka', type: 'enum', group: 'durum', cats: PLATED, filter: true, options: o('tr=Türkiye plakalı|ma=Mavi (MA/MZ) plakalı|yabanci=Yabancı plakalı') },
  { key: 'garanti', label: 'Garantisi devam ediyor', type: 'bool', group: 'durum', cats: [...LAND, ...BOAT], filter: true },
  { key: 'takas', label: 'Takasa açık', type: 'bool', group: 'durum', cats: [...LAND, ...BOAT], filter: true },
  { key: 'kredi_uygun', label: 'Taşıt kredisine uygun', type: 'bool', group: 'durum', cats: [...CAR, ...HEAVY, 'motosiklet', 'karavan', ...BOAT], filter: true },
  { key: 'servis_bakimli', label: 'Yetkili servis bakımlı', type: 'bool', group: 'durum', cats: [...PLATED, ...BOAT], filter: true },
  { key: 'yedek_anahtar', label: 'Yedek anahtar var', type: 'bool', group: 'durum', cats: [...PLATED, ...BOAT] },
  { key: 'ekspertiz', label: 'Ekspertiz raporu', type: 'enum', group: 'durum', cats: [...CAR, ...HEAVY, 'motosiklet', 'karavan'], filter: true, options: o('var-guncel=Güncel ekspertiz raporu var|var-eski=Eski ekspertiz raporu var|yok=Ekspertiz yapılmadı') },
  { key: 'lastik_durumu', label: 'Lastik durumu', type: 'enum', group: 'durum', cats: [...CAR, ...HEAVY, 'motosiklet', 'karavan', 'traktor'], options: o('yeni=Yeni (%85+)|iyi=İyi (%60-85)|orta=Orta (%40-60)|degismeli=Değişmesi gerekir') },
  { key: 'yakit_tuketim', label: 'Ortalama yakıt tüketimi', type: 'dec', unit: 'lt/100km', group: 'teknik', cats: [...FUELCAR, 'motosiklet', 'karavan'], min: 0.5, max: 60 },
  { key: 'engelli', label: 'Engelli aracı', type: 'bool', group: 'durum', cats: CAR, filter: true },
  { key: 'ilk_tescil', label: 'İlk tescil tarihi', type: 'date', group: 'durum', cats: PLATED },
  { key: 'sahip_sayisi', label: 'Kaçıncı sahibi', type: 'int', group: 'durum', cats: [...PLATED, ...BOAT], filter: true, min: 1, max: 30 },
  { key: 'muayene', label: 'Muayene bitişi', type: 'date', group: 'durum', cats: [...PLATED, 'dorse-romork'] },
  { key: 'sasi_son6', label: 'Şasi numarasının son 6 hanesi', type: 'text', group: 'durum', cats: PLATED, help: 'Galeriler için tanıtım bilgisi olarak zorunludur.' },
  // ——— donanım
  { key: 'donanim', label: 'Donanım', type: 'multi', group: 'donanim', cats: CAR, filter: true, options: o('klima=Klima|dijital-klima=Dijital klima|deri=Deri koltuk|isitmali=Isıtmalı koltuk|sunroof=Sunroof|cam-tavan=Panoramik cam tavan|navigasyon=Navigasyon|carplay=CarPlay ve Android Auto|geri-kamera=Geri görüş kamerası|kamera360=360 derece kamera|park-sensor=Park sensörü|acc=Adaptif hız sabitleyici|hiz-sabit=Hız sabitleyici|serit=Şerit takip|kor-nokta=Kör nokta uyarısı|led=LED far|abs=ABS|esp=ESP|isofix=ISOFIX|anahtarsiz=Anahtarsız giriş|elk-bagaj=Elektrikli bagaj|ceki=Çeki demiri') },
  { key: 'moto_donanim', label: 'Donanım', type: 'multi', group: 'donanim', cats: ['motosiklet', 'atv-utv'], filter: true, options: o('abs=ABS|tcs=Çekiş kontrolü|quick=Quickshifter|elcik=Elcik ısıtma|canta=Yan çanta|topcase=Arka çanta|cam=Rüzgâr camı|koruma=Koruma demiri|led=LED far|usb=USB çıkışı|vinc=Vinç') },
  { key: 'karavan_donanim', label: 'Donanım', type: 'multi', group: 'donanim', cats: ['karavan'], filter: true, options: o('mutfak=Mutfak|wc=WC|dus=Duş|buzdolabi=Buzdolabı|isitici=Isıtıcı|klima=Klima|gunes=Güneş paneli|tente=Tente|invertor=İnvertör|sicak-su=Sıcak su') },
  { key: 'agir_donanim', label: 'Donanım', type: 'multi', group: 'donanim', cats: [...HEAVY, 'traktor', 'is-makinesi'], filter: true, options: o('klima=Klima|kabinli=Kabinli|retarder=Retarder|webasto=Webasto|takograf=Dijital takograf|abs=ABS|on-yukleyici=Ön yükleyici|hidrolik=Ek hidrolik hat|kirici=Kırıcı hattı|kamera=Geri görüş kamerası|4x4=4x4') },
  { key: 'deniz_donanim', label: 'Donanım', type: 'multi', group: 'donanim', cats: BOAT, filter: true, options: o('gps=GPS ve chartplotter|radar=Radar|vhf=VHF telsiz|otopilot=Otopilot|jenerator=Jeneratör|klima=Klima|bow=Baş pervane|irgat=Elektrikli ırgat|gunes=Güneş paneli|su-yapici=Su yapıcı|tik=Tik güverte|bimini=Bimini|derinlik=Derinlik ölçer|can-sali=Can salı|treyler=Treyler dahil|dus=Güverte duşu') },
];

const byCat = new Map<string, Attr[]>();
export function attrsFor(category: string): Attr[] {
  let a = byCat.get(category);
  if (!a) byCat.set(category, (a = ATTRS.filter((x) => x.cats.includes(category))));
  return a;
}
export const getAttr = (key: string) => ATTRS.find((a) => a.key === key);
export const optLabel = (a: Attr | undefined, v: unknown) => a?.options?.find(([x]) => x === v)?.[1] ?? String(v ?? '');

export type AttrValue = string | number | boolean | string[];
export type Attrs = Record<string, AttrValue>;

export function formatAttr(a: Attr, v: AttrValue | undefined): string {
  if (v === undefined || v === null || v === '') return '';
  if (a.type === 'bool') return v ? 'Evet' : 'Hayır';
  if (a.type === 'enum') return optLabel(a, v);
  if (a.type === 'multi') return (v as string[]).map((x) => optLabel(a, x)).join(', ');
  if (a.type === 'date') return new Date(`${v}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  if (typeof v === 'number') return `${v.toLocaleString('tr-TR')}${a.unit ? ` ${a.unit}` : ''}`;
  return String(v);
}

/** Formdan gelen ham alanları temizler; hataları alan anahtarıyla döndürür. */
export function cleanAttrs(category: string, raw: Record<string, unknown>, opts: { partial?: boolean } = {}): { attrs: Attrs; errors: Record<string, string> } {
  const attrs: Attrs = {}; const errors: Record<string, string> = {};
  for (const a of attrsFor(category)) {
    const v = raw[a.key];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty) { if (a.required && !opts.partial) errors[a.key] = `${a.label} seçilmeli.`; continue; }
    switch (a.type) {
      case 'enum': if (a.options!.some(([x]) => x === v)) attrs[a.key] = v as string; else errors[a.key] = `${a.label} geçersiz.`; break;
      case 'multi': attrs[a.key] = (Array.isArray(v) ? v : []).filter((x): x is string => a.options!.some(([y]) => y === x)); break;
      case 'bool': if (v === true || v === 'true' || v === '1') attrs[a.key] = true; break;
      case 'date': if (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(String(v)))) attrs[a.key] = String(v); else errors[a.key] = `${a.label} geçerli bir tarih olmalı.`; break;
      case 'text': attrs[a.key] = String(v).trim().slice(0, 80); break;
      default: {
        const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'));
        if (!Number.isFinite(n) || (a.type === 'int' && !Number.isInteger(n))) errors[a.key] = `${a.label} sayı olmalı.`;
        else if (n < (a.min ?? 0) || n > (a.max ?? 1e12)) errors[a.key] = `${a.label} ${a.min ?? 0} ile ${a.max?.toLocaleString('tr-TR')} arasında olmalı.`;
        else attrs[a.key] = n;
      }
    }
  }
  return { attrs, errors };
}

export const usageLabel = (category: string) => { const u = getCategory(category)?.usage; return u === 'km' ? 'Kilometre' : u === 'saat' ? 'Motor çalışma saati' : null; };
export const usageUnit = (category: string) => getCategory(category)?.usage ?? '';

// ——— Boya / değişen şeması
export const PANELS: Opt[] = o('on-tampon=Ön tampon|kaput=Motor kaputu|tavan=Tavan|bagaj=Bagaj kapağı|arka-tampon=Arka tampon|sol-on-camurluk=Sol ön çamurluk|sol-on-kapi=Sol ön kapı|sol-arka-kapi=Sol arka kapı|sol-arka-camurluk=Sol arka çamurluk|sag-on-camurluk=Sağ ön çamurluk|sag-on-kapi=Sağ ön kapı|sag-arka-kapi=Sağ arka kapı|sag-arka-camurluk=Sağ arka çamurluk');
export const PANEL_STATES: Opt[] = o('orijinal=Orijinal|lokal=Lokal boyalı|boyali=Boyalı|degisen=Değişen');
export type PanelMap = Record<string, string>;
export function cleanPanels(raw: unknown): PanelMap {
  const out: PanelMap = {};
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (PANELS.some(([p]) => p === k) && PANEL_STATES.some(([s]) => s === v)) out[k] = v as string;
  return out;
}
export function panelSummary(p: PanelMap): string | null {
  if (!Object.keys(p).length) return null;
  const c = (s: string) => Object.values(p).filter((x) => x === s).length;
  const [l, b, d] = [c('lokal'), c('boyali'), c('degisen')];
  if (!l && !b && !d) return 'Boyasız ve değişensiz';
  return [d && `${d} değişen`, b && `${b} boyalı`, l && `${l} lokal boyalı`].filter(Boolean).join(', ');
}
