/** İlan ve mesaj kuralları, şeffaflık karnesi, inceleme listeleri. */
import { attrsFor } from './attributes';
import { getCategory } from './categories';
import type { Listing } from './types';
import { fold } from './text';

export type Issue = { level: 'engel' | 'uyari'; field: string; text: string };
const PHONE = /(?:\+?9?0?[\s.-]*)?5\d{2}[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}/;
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{3,}\.(?:com|net|org|xyz|site|shop|online|com\.tr)\b)/i;
const MAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){2,}/i;
const BANNED = ['sahte ruhsat', 'calinti', 'change arac', 'km dusurme', 'kilometre dusurme', 'plakasiz satilir', 'evraksiz', 'kacak'];

export type Draft = {
  category: string; title: string; description: string; price: number; year: number; usage: number | null; attrs: Listing['attrs']; panels: Listing['panels']; photoCount: number;
};
export type RuleContext = { commercial: boolean; soldThisYear: number; now: Date; newVehicleRuleUntil: string | null; marketMid?: number | null };

/** Yayına göndermeden önce çalışır. "engel" düzeltilmeden gönderilemez, "uyari" yalnız bilgi verir. */
export function checkDraft(d: Draft, c: RuleContext): Issue[] {
  const out: Issue[] = []; const cat = getCategory(d.category);
  const add = (level: Issue['level'], field: string, text: string) => out.push({ level, field, text });
  if (!cat) { add('engel', 'category', 'Kategori seçilmeli.'); return out; }
  const all = `${d.title}\n${d.description}`; const f = fold(all);
  if (d.title.trim().length < 10) add('engel', 'title', 'Başlık en az 10 karakter olmalı.');
  if (d.title.length > 90) add('engel', 'title', 'Başlık en fazla 90 karakter olabilir.');
  if (d.description.trim().length < 40) add('engel', 'description', 'Açıklama en az 40 karakter olmalı.');
  if (PHONE.test(all)) add('engel', 'description', 'Telefon numarasını başlık veya açıklamaya yazma. Numaran ilanda ayrı ve korumalı biçimde gösterilir.');
  if (LINK.test(all) || MAIL.test(all)) add('engel', 'description', 'Başlık ve açıklamada bağlantı veya e-posta adresi olamaz.');
  if (IBAN.test(all)) add('engel', 'description', 'İlana IBAN yazılamaz.');
  const bad = BANNED.find((b) => f.includes(b)); if (bad) add('engel', 'description', 'Açıklamada mevzuata aykırı bir ifade var, bu taşıt ilana konu olamaz.');
  if (/\b(kapora|kaparo)/.test(f)) add('uyari', 'description', 'Kapora istemek alıcıların güvenini azaltır. Ödemeyi devir sırasında almanı öneririz.');
  if (!(d.price >= 100)) add('engel', 'price', 'Fiyat yazılmalı.');
  if (/^(\d)\1{4,}$|^123456/.test(String(d.price))) add('engel', 'price', 'Gerçek satış fiyatını yaz.');
  const maxYear = c.now.getFullYear() + 1;
  if (!(d.year >= 1900 && d.year <= maxYear)) add('engel', 'year', `Model yılı 1900 ile ${maxYear} arasında olmalı.`);
  if (d.category === 'klasik' && c.now.getFullYear() - d.year < 30) add('engel', 'year', 'Klasik araç kategorisi en az 30 yaşındaki taşıtlar içindir.');
  if (cat.usage === 'km' && d.usage === null) add('engel', 'usage', 'Kilometre yazılmalı.');
  if (cat.usage === 'km' && d.usage !== null && d.usage < 1000 && c.now.getFullYear() - d.year > 3) add('uyari', 'usage', 'Kilometre yaşına göre çok düşük görünüyor. Bin çarpanını unutmuş olabilirsin.');
  if (d.photoCount < 1) add('engel', 'photos', 'En az bir fotoğraf ekle.');
  else if (d.photoCount < 5) add('uyari', 'photos', 'En az 5 fotoğraf ekle: ön, arka, iki yan ve gösterge.');
  if (cat.panels && !Object.keys(d.panels).length) add('uyari', 'panels', 'Boya ve değişen şeması boş. Doldurursan alıcı daha az soru sorar.');
  if (cat.eids && c.commercial) {
    if (!/^[A-HJ-NPR-Z0-9]{6}$/i.test(String(d.attrs.sasi_son6 ?? ''))) add('engel', 'sasi_son6', 'Galeri ilanında şasi numarasının son 6 hanesi zorunlu.');
  }
  if (cat.eids && !c.commercial && c.soldThisYear >= 3) add('engel', 'category', 'Bu takvim yılında üç taşıt sattın. Yönetmelik daha fazlasını ticari satış saydığı için yetki belgeli galeri üyeliği gerekiyor.');
  if (c.commercial && cat.newVehicleRule && c.newVehicleRuleUntil && c.now < new Date(c.newVehicleRuleUntil)) {
    const reg = d.attrs.ilk_tescil ? Date.parse(String(d.attrs.ilk_tescil)) : null;
    const half = 183 * 86400_000;
    if (reg === null && d.year >= c.now.getFullYear() - 1) add('engel', 'ilk_tescil', 'Yeni taşıtlarda ilk tescil tarihi yazılmalı (6 ay ve 6.000 km kuralı).');
    else if (reg !== null && c.now.getTime() - reg < half) add('engel', 'ilk_tescil', 'İlk tescilin üzerinden 6 ay geçmeden bu taşıt ticari olarak satılamaz.');
    else if (d.usage !== null && d.usage < 6000 && d.year >= c.now.getFullYear() - 1) add('engel', 'usage', '6.000 km dolmadan bu taşıt ticari olarak satılamaz.');
  }
  if (c.marketMid && d.price < c.marketMid * 0.55) add('uyari', 'price', 'Fiyat benzer ilanların çok altında. Bir sıfır eksik olabilir.');
  if (c.marketMid && d.price > c.marketMid * 1.9) add('uyari', 'price', 'Fiyat benzer ilanların çok üstünde. Bir sıfır fazla olabilir.');
  const letters = d.title.replace(/[^\p{L}]/gu, '');
  if (letters.length > 12 && letters === letters.toLocaleUpperCase('tr-TR')) add('uyari', 'title', 'Başlığı büyük harfle yazmak okunmasını zorlaştırır.');
  return out;
}

/** Mesajlarda dolandırıcılık belirtisi varsa alıcıya gösterilecek uyarı. */
export function messageWarning(body: string): string | null {
  const f = fold(body);
  if (IBAN.test(body) || /\b(iban|havale|papara|western union|kripto)|\b(eft|usdt)\b/.test(f)) return 'Bu mesajda para gönderme isteği olabilir. Taşıtı görmeden ve devir yapılmadan ödeme yapma.';
  if (/\b(kapora|kaparo|on odeme|rezerve ucret|depozito)/.test(f)) return 'Kapora isteyen satıcılara dikkat. Noterlerin telefonla ya da “güvenli kapora” adıyla yürüttüğü bir işlem yok.';
  if (/\b(sms kod|dogrulama kod|onay kod|sifreni|anydesk|teamviewer|ekran paylas|ekranini paylas)/.test(f)) return 'Doğrulama kodunu, şifreni veya ekranını kimseyle paylaşma.';
  if (LINK.test(body)) return 'Bu mesajda bağlantı var. Ödeme veya giriş isteyen sayfalara bilgi yazma.';
  return null;
}

export type Clarity = { score: number; items: { ok: boolean; text: string }[] };
/** Şeffaflık karnesi: ilanın ne kadar açık bilgi verdiği. Taşıtın durumunu değil, bilginin tamlığını ölçer. */
export function clarity(l: Listing): Clarity {
  const cat = getCategory(l.category)!; const items: [boolean, string][] = [];
  if (cat.eids && l.verification !== 'gerekmez') items.push([l.verification === 'dogrulandi', 'İlan yetkisi EİDS ile doğrulandı']);
  items.push([l.seller.phoneVerified, 'Satıcının telefonu doğrulandı']);
  items.push([l.photos.length >= 5, `En az 5 fotoğraf (şu an ${l.photos.length})`]);
  if (cat.panels) items.push([Object.keys(l.panels).length >= 13, 'Boya ve değişen şeması eksiksiz']);
  if ('hasar_kaydi' in l.attrs || cat.eids) items.push([!!l.attrs.hasar_kaydi && l.attrs.hasar_kaydi !== 'bilinmiyor', 'Hasar kaydı durumu açıklandı']);
  if (attrsFor(cat.slug).some((a) => a.key === 'serh')) items.push([!!l.attrs.serh, 'Rehin ve haciz bilgisi verildi']);
  if (cat.usage) items.push([l.usage !== null, cat.usage === 'km' ? 'Kilometre yazıldı' : 'Çalışma saati yazıldı']);
  items.push([l.description.length >= 200, 'Ayrıntılı açıklama var']);
  if (cat.eids) items.push([!!l.attrs.muayene, 'Muayene tarihi yazıldı']);
  const ok = items.filter(([x]) => x).length;
  return { score: Math.round((ok / items.length) * 100), items: items.map(([o, text]) => ({ ok: o, text })) };
}

/** Görmeye giderken bakılacaklar. */
export function checklist(category: string): { title: string; items: string[] }[] {
  const c = getCategory(category);
  if (c?.realm === 'deniz') return [
    { title: 'Belgeler', items: ['Bağlama kütüğü ruhsatnamesinin sahibi satıcı mı?', 'Bağlama kaydı örneğinde rehin veya haciz var mı?', 'Motor seri numarası belgedekiyle aynı mı?', 'Devrin liman başkanlığında veya noterde yapılacağı konuşuldu mu?'] },
    { title: 'Gövde ve güverte', items: ['Karada, su altı kısmı görülerek incelendi mi?', 'Ozmoz kabarcığı, çatlak veya onarım izi var mı?', 'Güvertede esneme veya yumuşaklık var mı?', 'Sintine suyu temiz ve az mı?'] },
    { title: 'Motor ve donanım', items: ['Motor soğukken ilk denemede çalıştı mı?', 'Çalışma saati ve bakım kayıtları görüldü mü?', 'Şaft, pervane ve tutya durumu kontrol edildi mi?', 'Seyir denemesi yapıldı mı?'] },
  ];
  if (category === 'bisiklet-scooter') return [
    { title: 'Sahiplik', items: ['Fatura veya kadro numarası görüldü mü?', 'Kadro numarası kazınmış ya da silinmiş mi?'] },
    { title: 'Durum', items: ['Kadroda çatlak, göçük veya kaynak izi var mı?', 'Jantlar düz dönüyor mu?', 'Fren ve vites ayarlı mı?', 'Elektrikliyse batarya tam doluyken menzili denendi mi?'] },
  ];
  if (c?.usage === 'saat') return [
    { title: 'Belgeler', items: ['Ruhsat veya fatura satıcının adına mı?', 'Rehin ve haciz sorgusu yapıldı mı?', 'Şase numarası belgeyle aynı mı?'] },
    { title: 'Makine', items: ['Çalışma saati bakım kayıtlarıyla uyumlu mu?', 'Hidrolik kaçağı var mı?', 'Yük altında denendi mi?', 'Lastik veya yürüyüş takımı durumu nedir?', 'Şasede kaynak veya çatlak var mı?'] },
  ];
  return [
    { title: 'Gitmeden önce', items: ['Plaka veya şasi numarasıyla hasar kaydı sorgulandı mı?', 'Satıcı ruhsat sahibi mi, değilse vekâleti var mı?', 'Bağımsız bir ekspertiz için saat alındı mı?', 'Kapora göndermeden görüşme kararlaştırıldı mı?'] },
    { title: 'Taşıtın başında', items: ['Şasi numarası ruhsatla aynı mı?', 'Motor soğukken çalıştırıldı mı?', 'Kapı ve kaput aralıkları eşit mi?', 'Lastiklerin üretim yılı ve diş derinliği nedir?', 'Kilometre; servis kaydı ve muayene raporuyla uyumlu mu?'] },
    { title: 'Deneme ve devir', items: ['Fren, direksiyon ve vites sürüşte denendi mi?', 'Rehin, haciz ve ceza sorgusu devirden hemen önce yapıldı mı?', 'Ödeme, noterde güvenli ödeme sistemiyle mi yapılacak?'] },
  ];
}

export const SAFETY_TIPS = [
  'Taşıtı görmeden para gönderme. Kapora ve “rezerve” ücreti isteyenlere dikkat et.',
  'Noterler telefonla işlem yapmaz ve “güvenli kapora” adıyla bir sistemleri yoktur.',
  'Ödemeyi devir sırasında yap, noterdeki resmî güvenli ödeme sistemini kullan.',
  'SMS kodunu, şifreni ve banka uygulamandaki onayı kimseyle paylaşma.',
];
/** Gerçek yayında kapalı/deneme bağlantısı yetki doğrulamasının yerine geçmez. */
export function eidsPublicationError(input: {
  required: boolean; production: boolean; mode: 'kapali' | 'deneme' | 'canli';
  verification: string; authorityUntil?: string | Date | null;
}, now = Date.now()): string | null {
  if (!input.required) return null;
  if (input.production && input.mode !== 'canli') return 'EİDS bağlantısı canlı olarak açılmadan bu taşıt ilanı yayımlanamaz.';
  if (!input.production && input.mode !== 'canli') return null;
  if (input.verification !== 'dogrulandi') return 'EİDS yetkisi doğrulanmadan bu ilan yayına alınamaz.';
  if (input.authorityUntil) {
    const until = new Date(input.authorityUntil).getTime();
    if (!Number.isFinite(until) || until <= now) return 'İlan yetkisinin süresi dolmuş veya geçersiz. EİDS doğrulamasını yenile.';
  }
  return null;
}

