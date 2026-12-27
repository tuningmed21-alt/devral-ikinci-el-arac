/** Kurgusal örnek ilanlar. Gerçek satıcı, plaka, telefon veya ilan içermez; hepsi üretilmiştir. */
import { attrsFor, PANELS, type Attrs, type PanelMap } from '../../src/domain/attributes';
import { catalogFor } from '../../src/domain/catalog/index';
import { mustCategory } from '../../src/domain/categories';
import { getProvince } from '../../src/domain/geo';
import { artFor, SHOTS, shotPath, VIEW_NAMES } from '../../src/domain/gorsel';
import type { Dealer, Listing, Photo, Seller } from '../../src/domain/types';

function rng(seed: number) { let a = seed * 2654435761 >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** kategori | marka | seri | model | orta yıl | o yılın fiyatı (bin TL) | adet | alanlar */
const SPECS = `
otomobil|Fiat|Egea|1.4 Fire Easy|2020|985|8|yakit=lpg,vites=manuel,kasa=sedan,motor_hacmi=1368,guc=95,cekis=onden
otomobil|Renault|Clio|1.0 TCe Touch|2021|1080|7|yakit=benzin,vites=otomatik,kasa=hatchback,motor_hacmi=999,guc=90,cekis=onden
otomobil|Toyota|Corolla|1.5 Dream|2021|1420|6|yakit=benzin,vites=otomatik,kasa=sedan,motor_hacmi=1490,guc=123,cekis=onden
otomobil|Volkswagen|Passat|1.6 TDI BlueMotion Comfortline|2017|1490|6|yakit=dizel,vites=otomatik,kasa=sedan,motor_hacmi=1598,guc=120,cekis=onden
otomobil|Hyundai|i20|1.4 MPI Style|2019|890|5|yakit=benzin,vites=otomatik,kasa=hatchback,motor_hacmi=1368,guc=100,cekis=onden
otomobil|BMW|3 Serisi|320i ED M Sport|2016|1850|3|yakit=benzin,vites=otomatik,kasa=sedan,motor_hacmi=1598,guc=170,cekis=arkadan
otomobil|Mercedes-Benz|C Serisi|C 180 AMG 7G-Tronic|2018|2350|2|yakit=benzin,vites=otomatik,kasa=sedan,motor_hacmi=1595,guc=156,cekis=arkadan
otomobil|Honda|Civic|1.6 i-VTEC Eco Elegance|2018|1180|5|yakit=lpg,vites=otomatik,kasa=sedan,motor_hacmi=1597,guc=125,cekis=onden
otomobil|Tofaş|Şahin|S 1.6|1996|185|2|yakit=lpg,vites=manuel,kasa=sedan,motor_hacmi=1581,guc=83,cekis=arkadan
otomobil|Skoda|Octavia|1.6 TDI Style CR|2018|1290|2|yakit=dizel,vites=otomatik,kasa=station,motor_hacmi=1598,guc=115,cekis=onden
suv-arazi-pickup|Dacia|Duster|1.5 BlueDCi Comfort|2020|1250|6|yakit=dizel,vites=manuel,suv_tip=suv,motor_hacmi=1461,guc=115,cekis=4x4,koltuk=5
suv-arazi-pickup|Peugeot|3008|1.5 BlueHDi Allure|2021|1980|3|yakit=dizel,vites=otomatik,suv_tip=crossover,motor_hacmi=1499,guc=130,cekis=onden,koltuk=5
suv-arazi-pickup|Nissan|Qashqai|1.3 DIG-T Skypack|2020|1560|5|yakit=benzin,vites=otomatik,suv_tip=crossover,motor_hacmi=1332,guc=160,cekis=onden,koltuk=5
suv-arazi-pickup|Ford|Ranger|2.0 EcoBlue Wildtrak|2021|2280|2|yakit=dizel,vites=otomatik,suv_tip=pickup,motor_hacmi=1996,guc=213,cekis=4x4,koltuk=5
suv-arazi-pickup|Lada|Niva|1.7|2012|460|2|yakit=lpg,vites=manuel,suv_tip=arazi,motor_hacmi=1690,guc=83,cekis=4x4,koltuk=4
elektrikli|Togg|T10X|V2 RWD Uzun Menzil|2024|1790|6|yakit=elektrik,vites=otomatik,kasa=suv,guc=218,cekis=arkadan,menzil=523,batarya=88.5,batarya_saglik=97
elektrikli|Tesla|Model Y|Long Range AWD|2023|2150|3|yakit=elektrik,vites=otomatik,kasa=suv,guc=514,cekis=awd,menzil=533,batarya=75,batarya_saglik=94
elektrikli|BYD|Dolphin|Comfort|2024|1380|2|yakit=elektrik,vites=otomatik,kasa=hatchback,guc=204,cekis=onden,menzil=427,batarya=60.4,batarya_saglik=98
motosiklet|Honda|PCX 125||2022|148|6|yakit=benzin,vites=otomatik,moto_tip=scooter,motor_hacmi=125,guc=13
motosiklet|Yamaha|MT-07||2021|435|3|yakit=benzin,vites=manuel,moto_tip=naked,motor_hacmi=689,guc=73
motosiklet|BMW|R 1250 GS||2020|1150|2|yakit=benzin,vites=manuel,moto_tip=adventure,motor_hacmi=1254,guc=136
motosiklet|Royal Enfield|Classic 350||2023|245|2|yakit=benzin,vites=manuel,moto_tip=commuter,motor_hacmi=349,guc=20
minivan-panelvan|Volkswagen|Transporter|2.0 TDI City Van|2017|1580|3|yakit=dizel,vites=manuel,van_tip=camli,motor_hacmi=1968,guc=114,cekis=onden,koltuk=6,euro=e6
minivan-panelvan|Fiat|Doblo Combi|1.6 MultiJet Safeline|2019|960|3|yakit=dizel,vites=manuel,van_tip=camli,motor_hacmi=1598,guc=105,cekis=onden,koltuk=5,euro=e6
kamyon-kamyonet|Isuzu|NPR 10||2016|1650|2|yakit=dizel,vites=manuel,kamyon_tip=kapali,motor_hacmi=5193,guc=190,dingil=4x2,kapasite=6500,kabin=gunduz,euro=e6
kamyon-kamyonet|Ford Trucks|Cargo 2526||2012|2100|2|yakit=dizel,vites=manuel,kamyon_tip=damperli,motor_hacmi=7330,guc=260,dingil=6x2,kapasite=16000,kabin=yatakli,euro=e5
cekici|Mercedes-Benz|Actros 1845||2019|3650|2|yakit=dizel,vites=otomatik,guc=449,dingil=4x2,kabin=yuksek,euro=e6
cekici|Ford Trucks|F-Max 500||2021|3980|2|yakit=dizel,vites=otomatik,guc=500,dingil=4x2,kabin=yuksek,euro=e6
dorse-romork|Tırsan|Tenteli||2018|980|2|dorse_tip=tenteli,dingil_sayisi=3,kapasite=27000
otobus-minibus|Mercedes-Benz|Sprinter 516 CDI||2018|2450|2|yakit=dizel,vites=manuel,otobus_tip=minibus,motor_hacmi=2143,guc=163,koltuk=19,euro=e6
otobus-minibus|Temsa|Maraton||2014|3900|1|yakit=dizel,vites=otomatik,otobus_tip=otobus,motor_hacmi=10837,guc=460,koltuk=46,euro=e5
karavan|Hobby|De Luxe||2018|890|2|yakit=yok,vites=manuel,karavan_tip=cekme,yatak=4
karavan|Fiat|Ducato Karavan||2016|2350|2|yakit=dizel,vites=manuel,karavan_tip=motokaravan,motor_hacmi=2287,guc=130,yatak=4,cekis=onden
klasik|Mercedes-Benz|W123||1982|720|1|yakit=benzin,vites=manuel,kasa=sedan,motor_hacmi=1997,guc=109,cekis=arkadan
klasik|Anadol|A1||1974|480|1|yakit=benzin,vites=manuel,kasa=coupe,motor_hacmi=1298,guc=63,cekis=arkadan
klasik|Chevrolet|Impala||1965|2900|1|yakit=benzin,vites=otomatik,kasa=sedan,motor_hacmi=4638,guc=195,cekis=arkadan
bisiklet-scooter|Bianchi|Via Nirone 7||2021|42|2|bisiklet_tip=yol,kadro=m,jant=28,kadro_malzeme=aluminyum
bisiklet-scooter|Trek|Marlin||2022|36|2|bisiklet_tip=dag,kadro=l,jant=29,kadro_malzeme=aluminyum
bisiklet-scooter|Segway-Ninebot|G30 Max||2023|24|1|bisiklet_tip=e-scooter,jant=8-10,kadro_malzeme=aluminyum,batarya=0.55
atv-utv|CFMoto|CForce 450||2022|395|2|yakit=benzin,vites=otomatik,atv_tip=atv,motor_hacmi=400,guc=31,cekis=4x4
traktor|New Holland|TT 65||2015|1080|2|yakit=dizel,vites=manuel,traktor_tip=tarla,guc=65,cekis=4x4
traktor|Massey Ferguson|240||1998|540|1|yakit=dizel,vites=manuel,traktor_tip=bahce,guc=47,cekis=arkadan
is-makinesi|Hidromek|HMK 102 B||2017|3150|2|yakit=dizel,makine_tip=beko,guc=100,kapasite=8400
is-makinesi|Linde|H 25||2016|780|1|yakit=lpg,makine_tip=forklift,guc=48,kapasite=2500
motoryat|Azimut|50||2012|21500|1|yakit=dizel,govde=fiber,boy=15.6,guc=1140,yatak=6,kabin_sayisi=3,en=4.6,su_kesimi=1.2,motor_sayisi=2,motor_konum=icten,bayrak=tr
motoryat|Jeanneau|Merry Fisher 795||2020|3400|2|yakit=benzin,govde=fiber,boy=7.4,guc=200,yatak=4,kabin_sayisi=1,en=2.8,su_kesimi=0.6,motor_sayisi=1,motor_konum=distan,bayrak=tr
yelkenli|Bavaria|46||2010|6900|2|yakit=dizel,yelken_tip=tek,govde=fiber,boy=14.3,guc=75,yatak=10,kabin_sayisi=4,en=4.4,su_kesimi=2.1,motor_sayisi=1,motor_konum=icten,bayrak=tr
yelkenli|Lagoon|400||2013|14800|1|yakit=dizel,yelken_tip=katamaran,govde=fiber,boy=11.97,guc=80,yatak=10,kabin_sayisi=4,en=7.25,su_kesimi=1.2,motor_sayisi=2,motor_konum=icten,bayrak=yabanci
surat-teknesi|Bayliner|VR 5||2019|1750|2|yakit=benzin,govde=fiber,boy=5.96,guc=200,yatak=0,kabin_sayisi=0,en=2.4,su_kesimi=0.9,motor_sayisi=1,motor_konum=kuyruklu,bayrak=tr
gulet-tirhandil|Bodrum Yapımı|Gulet||2008|16500|1|yakit=dizel,govde=ahsap,boy=22,guc=380,yatak=12,kabin_sayisi=6,en=6.2,su_kesimi=2.4,motor_sayisi=1,motor_konum=icten,bayrak=tr
gulet-tirhandil|Ayvalık Yapımı|Tirhandil||2003|2850|1|yakit=dizel,govde=ahsap,boy=10.5,guc=85,yatak=4,kabin_sayisi=2,en=3.6,su_kesimi=1.4,motor_sayisi=1,motor_konum=icten,bayrak=tr
balikci-gezi|Yerli Üretim|Fiber Balıkçı||2017|520|3|yakit=dizel,govde=fiber,boy=6.8,guc=35,yatak=2,kabin_sayisi=1,en=2.4,su_kesimi=0.6,motor_sayisi=1,motor_konum=icten,bayrak=tr
sisme-bot|Zodiac|Medline 580||2020|1250|2|yakit=benzin,govde=hypalon,boy=5.8,guc=115,en=2.5,motor_sayisi=1,motor_konum=distan,bayrak=tr
jet-ski|Sea-Doo|GTX 170||2021|690|3|motor_hacmi=1630,guc=170,bayrak=tr
jet-ski|Yamaha|VX Cruiser||2019|560|1|motor_hacmi=1049,guc=125,bayrak=tr
`;
const SEA_CITIES: [number, string][] = [[48, 'Bodrum'], [48, 'Marmaris'], [48, 'Fethiye'], [7, 'Kaş'], [35, 'Çeşme'], [34, 'Tuzla'], [10, 'Ayvalık'], [33, 'Mezitli'], [77, 'Merkez'], [61, 'Ortahisar']];
const LAND_CITIES: [number, string][] = [[34, 'Kadıköy'], [34, 'Beylikdüzü'], [34, 'Pendik'], [6, 'Çankaya'], [6, 'Etimesgut'], [35, 'Bornova'], [35, 'Karşıyaka'], [16, 'Nilüfer'], [7, 'Muratpaşa'], [1, 'Seyhan'], [42, 'Selçuklu'], [27, 'Şehitkamil'], [41, 'Gebze'], [55, 'Atakum'], [38, 'Melikgazi'], [21, 'Kayapınar'], [26, 'Tepebaşı'], [31, 'İskenderun'], [61, 'Akçaabat'], [20, 'Pamukkale'], [54, 'Serdivan'], [33, 'Yenişehir'], [25, 'Yakutiye'], [59, 'Çorlu']];
const NAMES = ['Deniz Örnek', 'Ada Deneme', 'Çınar Kurgu', 'Ege Temsil', 'Umut Örnek', 'Derya Deneme', 'Toprak Kurgu', 'Yağmur Temsil', 'Güneş Örnek', 'Rüzgâr Deneme'];

export const SAMPLE_DEALERS: Dealer[] = [
  { id: 'd1', slug: 'ornek-oto-kadikoy', tradeName: 'Örnek Oto Kadıköy', legalName: 'Örnek Otomotiv Ltd. Şti. (kurgusal)', licenseNo: '0000001', city: 34, district: 'Kadıköy', address: 'Örnek Mahallesi, Deneme Caddesi No: 1', phone: '+905000000001', about: 'Tanıtım amaçlı oluşturulmuş kurgusal bir galeridir. Gerçek bir işletmeyi temsil etmez.', type: 'galeri', status: 'onayli', licenseCheckedAt: '2026-11-02T09:00:00Z', since: '2026-03-01T09:00:00Z' },
  { id: 'd2', slug: 'deneme-agir-vasita', tradeName: 'Deneme Ağır Vasıta', legalName: 'Deneme Ağır Vasıta A.Ş. (kurgusal)', licenseNo: '0000002', city: 6, district: 'Etimesgut', address: 'Örnek Sanayi Sitesi, 10. Sokak No: 5', phone: '+905000000002', about: 'Kamyon, çekici ve iş makinesi için kurgusal örnek işletme. Gerçek bir işletmeyi temsil etmez.', type: 'galeri', status: 'onayli', licenseCheckedAt: '2026-10-18T09:00:00Z', since: '2026-04-12T09:00:00Z' },
  { id: 'd3', slug: 'temsili-marin', tradeName: 'Temsili Marin', legalName: 'Temsili Denizcilik Ltd. Şti. (kurgusal)', licenseNo: '0000003', city: 48, district: 'Bodrum', address: 'Örnek Marina, B İskelesi', phone: '+905000000003', about: 'Yelkenli, motoryat ve bot için kurgusal örnek işletme. Gerçek bir işletmeyi temsil etmez.', type: 'yetkili', status: 'onayli', licenseCheckedAt: '2026-12-01T09:00:00Z', since: '2026-05-20T09:00:00Z' },
];

const TEXTS: Record<string, string[]> = {
  km: ['Düzenli bakımları yapıldı, bakım kayıtları görüşmede gösterilir.', 'Şehir içinde ve uzun yolda sorunsuz kullanıldı.', 'Lastikler geçen sezon değişti, triger ve balata yeni.', 'İstediğiniz ekspertizde kontrol ettirebilirsiniz, masrafı size ait.', 'Araçta sigara içilmedi, iç döşeme temiz.', 'Yedek anahtarı ve ruhsatı hazır.'],
  saat: ['Çalışır durumda, yerinde görülüp denenebilir.', 'Yağ ve filtre bakımları saatinde yapıldı.', 'Kapalı alanda saklandı.', 'Yedek parçaları ve kullanım kitabı birlikte verilir.'],
  deniz: ['Her sezon başı karaya alınıp zehirli boyası ve tutyaları yenilendi.', 'Bağlama kütüğü kaydı güncel, belgeleri tam.', 'Motor bakımı yetkili serviste yapıldı, faturaları var.', 'Seyir denemesi için önceden haberleşmek yeterli.', 'Güvenlik donanımı tam ve tarihi geçerli.'],
  none: ['Kapalı alanda saklandı.', 'Kullanıma hazır, ek masrafı yok.', 'Faturası mevcut.'],
};

const parseVal = (k: string, v: string, cat: string) => { const a = attrsFor(cat).find((x) => x.key === k); return a && (a.type === 'int' || a.type === 'dec') ? Number(v) : v; };

/** Gövdesi beyaz olan görseller: ilanda renk beyaz yazar, görselin rengi yalnız şeridini belirler */
const WHITE_BODY = ['camper', 'caravan', 'yacht', 'sailboat', 'speedboat', 'fishing'];

export function buildSamples(now = Date.now(), toUrl: (path: string) => string = (p) => p): Listing[] {
  const out: Listing[] = []; let n = 0;
  for (const line of SPECS.trim().split('\n')) {
    const [cat, brandName, seriesName, modelName, year, price, count, attrStr] = line.split('|') as string[];
    const c = mustCategory(cat!); const b = catalogFor(cat!).find((x) => x.name === brandName); const s = b?.children.find((x) => x.name === seriesName); const m = modelName ? s?.children.find((x) => x.name === modelName) : null;
    if (!b || !s || (modelName && !m)) throw new Error(`Örnek ilan katalogda yok: ${line}`);
    for (let i = 0; i < +count!; i++) {
      n++; const r = rng(n + 11); const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
      const y = Math.min(2025, +year! + (cat === 'klasik' ? 0 : Math.round((r() - 0.5) * 4)));
      const age = Math.max(0.5, 2026.9 - y);
      const usage = c.usage === null ? null : c.realm === 'deniz' ? Math.round(age * (60 + r() * 90)) : c.usage === 'saat' ? Math.round(age * (450 + r() * 500)) : cat === 'karavan' && attrStr!.includes('cekme') ? null
        : Math.round((age * (['cekici', 'otobus-minibus', 'kamyon-kamyonet'].includes(cat!) ? 62000 : cat === 'motosiklet' ? 5200 : cat === 'klasik' ? 1900 : cat === 'atv-utv' ? 900 : 15500) * (0.65 + r() * 0.7)) / 100) * 100;
      const typical = c.usage === 'km' && usage !== null ? 1 - Math.max(-0.1, Math.min(0.12, (usage / age / 15500 - 1) * 0.12)) : 1;
      const noise = [1, 0.93, 1.04, 0.98, 1.17, 0.8][i % 6]! + (r() - 0.5) * 0.03;
      const raw = +price! * 1000 * 1.06 ** (y - +year!) * typical * noise;
      const step = raw > 2e6 ? 25000 : raw > 3e5 ? 5000 : 500; const pr = Math.round(raw / step) * step;
      const attrs: Attrs = {};
      for (const kv of attrStr!.split(',')) { const [k, v] = kv.split('=') as [string, string]; attrs[k] = parseVal(k, v, cat!); }
const art = artFor(cat!, attrs); const color = pick(SHOTS[art].colors); attrs.renk = WHITE_BODY.includes(art) ? 'beyaz' : color;
      const keys = new Set(attrsFor(cat!).map((a) => a.key));
      if (keys.has('hasar_kaydi')) attrs.hasar_kaydi = pick(['yok', 'yok', 'yok', 'var', 'var', 'bilinmiyor']);
      if (attrs.hasar_kaydi === 'var' && keys.has('hasar_tutari')) attrs.hasar_tutari = Math.round(2 + r() * 40) * 1000;
      if (keys.has('serh')) attrs.serh = 'yok';
      if (keys.has('plaka_tur')) attrs.plaka_tur = 'tr';
      if (r() < 0.35) attrs.takas = true;
      if (age < 3.2) attrs.garanti = true;
      if (keys.has('sahip_sayisi')) attrs.sahip_sayisi = Math.min(6, 1 + Math.floor(r() * Math.min(5, 1 + age / 3)));
      if (keys.has('muayene') && r() < 0.75) attrs.muayene = `2027-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-15`;
      for (const a of attrsFor(cat!)) if (a.type === 'multi') { const o = a.options!.filter(() => r() < (y > 2018 ? 0.55 : 0.32)).map(([v]) => v); if (o.length) attrs[a.key] = o; }
      const panels: PanelMap = {};
      if (c.panels && r() < 0.8) { const dirty = r(); for (const [p] of PANELS) panels[p] = dirty < 0.35 ? 'orijinal' : r() < 0.78 ? 'orijinal' : pick(['lokal', 'boyali', 'boyali', 'degisen']); }
      const [city, district] = pick(c.realm === 'deniz' ? SEA_CITIES : LAND_CITIES);
      if (!getProvince(city)?.districts.includes(district)) throw new Error(`İlçe yok: ${district}`);
      const dealer = r() < 0.38 ? SAMPLE_DEALERS[c.realm === 'deniz' ? 2 : ['cekici', 'kamyon-kamyonet', 'dorse-romork', 'otobus-minibus', 'is-makinesi', 'traktor'].includes(cat!) ? 1 : 0]! : null;
      const who = pick(NAMES);
      const seller: Seller = dealer ? { id: dealer.id, name: dealer.tradeName, type: dealer.type, since: dealer.since, phoneVerified: true, identityVerified: true, dealer: { slug: dealer.slug, name: dealer.tradeName, licenseNo: dealer.licenseNo } }
        : { id: `u${NAMES.indexOf(who) + 1}`, name: who.split(' ').map((w) => `${w[0]}.`).join(' '), type: 'bireysel', since: '2026-06-01T09:00:00Z', phoneVerified: true, identityVerified: r() < 0.7 };
      const published = new Date(now - Math.floor((r() ** 1.6) * 34 * 86400_000) - n * 60_000).toISOString();
      const pool = TEXTS[c.realm === 'deniz' ? 'deniz' : (c.usage ?? 'none')]!; const start = Math.floor(r() * pool.length);
      const body = Array.from({ length: Math.min(4, pool.length) }, (_, k) => pool[(start + k) % pool.length]!).join(' ');
      const boy = typeof attrs.boy === 'number' ? `${attrs.boy.toLocaleString('tr-TR')} m ` : '';
      const extra = attrs.garanti ? ', garantili' : attrs.takas ? ', takasa açık' : attrs.hasar_kaydi === 'yok' ? ', hasar kayıtsız' : '';
      const l: Listing = {
        id: 100200000 + n * 7, category: cat!, brand: b.slug, series: s.slug, model: m?.slug ?? null, brandName: b.name, seriesName: s.name, modelName: m?.name ?? null,
        title: `${y} ${b.name.replace(' Yapımı', '')} ${s.name}${m ? ` ${m.name}` : ''}${boy ? `, ${boy.trim()}` : ''}${extra}`.slice(0, 90), description: `Bu, siteyi denemen için hazırlanmış örnek bir ilandır; taşıt ve satıcı kurgusaldır.\n\n${body}`,
        price: pr, year: y, usage, city, district, attrs, panels, photos: [], seller, verification: c.eids ? 'ornek' : 'gerekmez', status: 'yayinda',
        createdAt: published, publishedAt: published, expiresAt: new Date(Date.parse(published) + 60 * 86400_000).toISOString(), changes: [], views: Math.floor(20 + r() * 900), favorites: Math.floor(r() * 40), isSample: true,
      };
      if (r() < 0.28) { const from = Math.round((pr * (1.03 + r() * 0.06)) / step) * step; if (from > pr) l.changes.push({ at: new Date(Math.min(now - 3600_000, Date.parse(published) + r() * 6 * 86400_000)).toISOString(), field: 'price', from, to: pr }); }
      l.photos = [...SHOTS[art].views].map((v, k): Photo => { const u = toUrl(shotPath(art, color, v)); return { id: `${l.id}-${k}`, url: u, thumb: u, alt: `${b.name} ${s.name}, ${VIEW_NAMES[v]} (temsili görsel)` }; });
      out.push(l);
    }
  }
  return out;
}
