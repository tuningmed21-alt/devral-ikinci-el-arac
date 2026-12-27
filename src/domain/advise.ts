/** Dört yanıttan taşıt türü önerileri ve bunlara karşılık gelen aramalar */
import { getCategory } from './categories';
import { emptyQuery, type Query } from './query';

export function advise(a: Record<string, string>): { title: string; why: string; query: Query }[] {
  const out: { title: string; why: string; query: Query }[] = []; const add = (category: string, title: string, why: string, f: Partial<Query> = {}) => {
    const q: Query = { ...emptyQuery(), category, ...f, enums: { ...f.enums }, ranges: { ...f.ranges }, flags: [...(f.flags ?? [])] }; const c = getCategory(category)!; if (Number(a.butce)) q.ranges.fiyat = [null, Number(a.butce)];
    if (a.onem === 'yeni') q.ranges.yil = [new Date().getFullYear() - 6, null]; if (a.onem === 'temiz' && c.panels) q.flags.push('boyasiz'); if (a.onem === 'kolay' && ['otomobil', 'suv-arazi-pickup'].includes(category)) q.enums.vites = ['otomatik']; out.push({ title, why, query: q });
  };
  const n = Number(a.kisi);
  if (a.yer === 'deniz') { if (n <= 2) add('jet-ski', 'Jet ski', 'İki kişiyle kısa ve hızlı turlar için, römorkla taşınır.'); add('sisme-bot', 'Şişme bot veya RIB', 'Bakımı kolay, kıyıya yanaşması rahat, yakıtı görece az.'); if (n >= 4) add('motoryat', 'Motoryat', 'Aileyle konaklamalı gezi için kabin ve güverte alanı sunar.'); add('yelkenli', 'Yelkenli', 'Yakıt masrafı en düşük seçenek, denizde uzun kalmak için uygun.'); if (n <= 5) add('balikci-gezi', 'Balıkçı ve gezi teknesi', 'Günübirlik gezi ve amatör balık için.'); }
  else if (a.yer === 'is') { add('minivan-panelvan', 'Hafif ticari', 'Dar sokaklara girer, hem yük hem yolcu taşır.'); add('kamyon-kamyonet', 'Kamyon veya kamyonet', 'Düzenli ve ağır yük için.'); add('suv-arazi-pickup', 'Pick-up', 'Şantiye ve köy yolunda yük taşımak için.', { enums: { suv_tip: ['pickup'] } }); }
  else {
    if (n >= 7) { add('minivan-panelvan', 'Minivan', 'Yedi kişi ve bagaj için geniş kabin.'); add('otobus-minibus', 'Minibüs', 'Kalabalık gruplar için.'); }
    if (a.yer === 'arazi') { add('suv-arazi-pickup', 'Dört çeker arazi aracı', 'Yerden yüksekliği ve çekişi kötü yola uygun.', { enums: { cekis: ['4x4', 'awd'] } }); if (n <= 2) { add('motosiklet', 'Adventure motosiklet', 'Toprak yolda da uzun yolda da kullanılır.', { enums: { moto_tip: ['adventure', 'enduro'] } }); add('atv-utv', 'ATV veya UTV', 'Yalnız arazide kullanacaksan.'); } }
    if (a.yer === 'sehir') { if (n <= 2) { add('motosiklet', 'Scooter', 'Trafikte ve park yerinde en rahatı, yakıtı çok az.', { enums: { moto_tip: ['scooter'] } }); add('bisiklet-scooter', 'Elektrikli bisiklet', 'Kısa mesafe ve düz yol için hafif bir çözüm.', { enums: { bisiklet_tip: ['elektrikli', 'sehir', 'katlanir'] } }); } if (n < 7) { add('otomobil', 'Hatchback otomobil', 'Kısa boyuyla park etmesi kolay.', { enums: { kasa: ['hatchback'] } }); if (a.onem === 'yakit') add('elektrikli', 'Elektrikli otomobil', 'Evde şarj imkânın varsa kilometre başına enerji masrafı düşük.'); } }
    if (a.yer === 'yol' && n < 7) { add('otomobil', a.onem === 'yakit' ? 'Dizel sedan' : 'Sedan otomobil', 'Uzun yolda sessiz ve bagajı geniş.', { enums: a.onem === 'yakit' ? { kasa: ['sedan'], yakit: ['dizel', 'hibrit'] } : { kasa: ['sedan', 'station'] } }); add('suv-arazi-pickup', 'SUV', 'Yüksek oturuş ve geniş bagaj.'); if (n <= 2) add('motosiklet', 'Touring motosiklet', 'İki kişiyle uzun yol için rahat oturuş.', { enums: { moto_tip: ['touring', 'adventure'] } }); if (n >= 2) add('karavan', 'Karavan', 'Konaklamayı da çözer.'); }
  }
  return out.slice(0, 4);
}
