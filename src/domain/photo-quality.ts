/**
 * Faz 1 saf alan kuralları:
 * - 15: Kategoriye uygun rehberli fotoğraf açıları ve hafif cihaz içi kalite eşikleri
 * - 05: İlan tutarlılık kontrolü (metin vs yapısal alanlar vs boya şeması vs gösterge OCR vs fotoğraf tekrarı)
 * - 08: Satıcı performans tanısı ("Arabam neden satılmıyor?") ve en fazla 3 öncelikli öneri
 */
import { panelSummary, type PanelMap } from './attributes';
import { getCategory } from './categories';
import { provinceName } from './geo';
import { parseListingFacts } from './quick';
import { clarity } from './rules';
import { fold, formatPrice, nf } from './text';
import type { Listing, PriceRating } from './types';

export type PhotoAngleSpec = {
  slug: string;
  label: string;
  hint: string;
  silhouette: 'front' | 'rear' | 'side' | 'diag' | 'cabin' | 'gauge' | 'trunk' | 'defect' | 'moto' | 'boat';
  recommended: boolean;
};

export const VALID_ANGLE_SLUGS = new Set([
  'on', 'arka', 'sol-yan', 'sag-yan', 'capraz', 'kabin', 'gosterge', 'bagaj', 'kusur',
  'motor', 'kasa', 'govde', 'guverte', 'dumen',
]);

export function photoAnglesFor(category: string): PhotoAngleSpec[] {
  const cat = getCategory(category);
  if (cat?.realm === 'deniz') {
    return [
      { slug: 'govde', label: 'Dış profil', hint: 'Teknenin gövdesini yatay kadrajda tam al.', silhouette: 'boat', recommended: true },
      { slug: 'on', label: 'Baş / Pruva', hint: 'Burun ve borda hattını aydınlıkta çek.', silhouette: 'boat', recommended: true },
      { slug: 'guverte', label: 'Güverte / Havuzluk', hint: 'Oturma alanı ve tik/zemin durumunu göster.', silhouette: 'cabin', recommended: true },
      { slug: 'dumen', label: 'Dümen / Elektronik', hint: 'Seyir cihazları ve kumanda paneli net görünsün.', silhouette: 'gauge', recommended: true },
      { slug: 'motor', label: 'Motor / Saat', hint: 'Makine dairesi veya motor saati göstergesi.', silhouette: 'gauge', recommended: false },
      { slug: 'kusur', label: 'Kusur / Detay', hint: 'Varsa çizik, onarım veya özel donanım.', silhouette: 'defect', recommended: false },
    ];
  }
  if (['motosiklet', 'atv-utv', 'bisiklet'].includes(category)) {
    return [
      { slug: 'sol-yan', label: 'Sol profil', hint: 'Motosikleti yatay ve tam gövde çek.', silhouette: 'moto', recommended: true },
      { slug: 'sag-yan', label: 'Sağ profil', hint: 'Egzoz ve sağ grenaj net görünsün.', silhouette: 'moto', recommended: true },
      { slug: 'on', label: 'Ön / Far', hint: 'Ön maşa, far ve lastik profili.', silhouette: 'front', recommended: true },
      { slug: 'gosterge', label: 'Gösterge / Km', hint: 'Kontak açıkken kilometre net okunsun.', silhouette: 'gauge', recommended: true },
      { slug: 'motor', label: 'Motor / Zincir', hint: 'Motor bloğu ve lastik diş durumu.', silhouette: 'defect', recommended: false },
      { slug: 'kusur', label: 'Kusur / Çizik', hint: 'Varsa düşme izi veya çizikleri açıkça göster.', silhouette: 'defect', recommended: false },
    ];
  }
  if (['minivan-panelvan', 'kamyon-kamyonet', 'cekici', 'otobus-minibus', 'karavan', 'traktor', 'romork'].includes(category)) {
    return [
      { slug: 'capraz', label: 'Ön çapraz', hint: 'Kapak için taşıtı 45 derece açıdan tam al.', silhouette: 'diag', recommended: true },
      { slug: 'arka', label: 'Arka / Kasa', hint: 'Kasa kapağı veya arka cepheyi net göster.', silhouette: 'rear', recommended: true },
      { slug: 'sol-yan', label: 'Yan profil', hint: 'Şasi ve gövde bütünlüğü görünsün.', silhouette: 'side', recommended: true },
      { slug: 'kabin', label: 'Kabin / İç alan', hint: 'Koltuk, direksiyon veya yaşam alanı.', silhouette: 'cabin', recommended: true },
      { slug: 'gosterge', label: 'Gösterge / Km', hint: 'Kilometre veya çalışma saati net okunsun.', silhouette: 'gauge', recommended: true },
      { slug: 'kasa', label: 'Yük / İç bölüm', hint: 'Yük bölümü veya karavan içi.', silhouette: 'trunk', recommended: false },
      { slug: 'kusur', label: 'Kusur / Detay', hint: 'Varsa boya, ezik veya lastik detayı.', silhouette: 'defect', recommended: false },
    ];
  }
  return [
    { slug: 'capraz', label: 'Ön çapraz (Kapak)', hint: '45 derece açıdan aracı kadraj ortasında çek.', silhouette: 'diag', recommended: true },
    { slug: 'on', label: 'Ön cephe', hint: 'Farlar, kaput ve tampon düz hizada görünsün.', silhouette: 'front', recommended: true },
    { slug: 'arka', label: 'Arka cephe', hint: 'Bagaj kapağı ve stop lambalarını tam al.', silhouette: 'rear', recommended: true },
    { slug: 'sol-yan', label: 'Sol yan', hint: 'Sol kapı ve çamurluk hattı bütünüyle sığsın.', silhouette: 'side', recommended: true },
    { slug: 'sag-yan', label: 'Sağ yan', hint: 'Sağ kapı ve çamurluk hattı bütünüyle sığsın.', silhouette: 'side', recommended: true },
    { slug: 'kabin', label: 'İç kabin', hint: 'Direksiyon, konsol ve ön koltukları göster.', silhouette: 'cabin', recommended: true },
    { slug: 'gosterge', label: 'Gösterge / Km', hint: 'Kilometre ve uyarı ışıkları net okunsun.', silhouette: 'gauge', recommended: true },
    { slug: 'bagaj', label: 'Bagaj', hint: 'Bagaj içini açık ve aydınlık çek.', silhouette: 'trunk', recommended: false },
    { slug: 'kusur', label: 'Varsa kusurlar', hint: 'Çizik, göçük veya boya detaylarını ekle.', silhouette: 'defect', recommended: false },
  ];
}

export type ImageQualityIssue = {
  code: 'blur' | 'dark' | 'overexposed' | 'low_res' | 'framing' | 'similar';
  label: string;
};

export function evaluateImageMetrics(m: {
  width: number;
  height: number;
  meanLuma: number;
  sharpness: number;
  similarFound?: boolean;
}): { ok: boolean; issues: ImageQualityIssue[] } {
  const issues: ImageQualityIssue[] = [];
  if (m.width < 600 || m.height < 420) {
    issues.push({ code: 'low_res', label: 'Çözünürlük düşük; daha yakından veya yüksek kalitede çek.' });
  }
  if (m.meanLuma < 42) {
    issues.push({ code: 'dark', label: 'Fotoğraf fazla karanlık görünüyor; daha aydınlık bir ortamda çek.' });
  } else if (m.meanLuma > 232) {
    issues.push({ code: 'overexposed', label: 'Fotoğraf aşırı parlak; gölgede veya ışığı arkana alarak çek.' });
  }
  if (m.sharpness < 14) {
    issues.push({ code: 'blur', label: 'Fotoğraf bulanık görünüyor; telefonu sabit tutup tekrar çekebilirsin.' });
  }
  const ratio = m.width > 0 && m.height > 0 ? m.width / m.height : 1;
  if (ratio < 0.55 || ratio > 2.4) {
    issues.push({ code: 'framing', label: 'Kadraj oranı alışılmadık; aracı yatay veya standart 4:3 çerçevede çek.' });
  }
  if (m.similarFound) {
    issues.push({ code: 'similar', label: 'Bu kare önceki yüklediğin fotoğraflardan birine çok benziyor; farklı açı deneyebilirsin.' });
  }
  return { ok: issues.length === 0, issues };
}

// ——— 05: İlan Tutarlılık Kontrolü
export type ConsistencyWarning = {
  id: string;
  field: string;
  severity: 'uyari' | 'bilgi';
  source: 'aciklama' | 'gosterge' | 'boya' | 'foto-tekrar' | 'alan';
  message: string;
  actionLabel: string;
  allowReview?: boolean;
};

export type OdometerOcrReading = {
  km: number | null;
  confidence: number;
  photoId: string;
  uncertain?: boolean;
};

export function runConsistencyAnalysis(input: {
  title: string;
  description: string;
  year: number;
  usage: number | null;
  price: number;
  city: number;
  brand: string;
  brandName: string;
  series: string;
  seriesName: string;
  attrs: Record<string, unknown>;
  panels: PanelMap;
  odometerOcr?: OdometerOcrReading | null;
  otherUserDupCount?: number;
  sameUserDupCount?: number;
}): { status: 'temiz' | 'uyari'; warnings: ConsistencyWarning[] } {
  const warnings: ConsistencyWarning[] = [];
  const parsed = parseListingFacts(input.title, input.description);
  const f = parsed.facts;

  // 1. Başlık ile açıklama arası kendi çelişkisi
  for (const c of parsed.conflicts) {
    warnings.push({
      id: `text-conflict-${c.field}`,
      field: c.field,
      severity: 'uyari',
      source: 'aciklama',
      message: c.message,
      actionLabel: 'Başlık/açıklamayı kontrol et',
    });
  }

  // 2. Açıklamadaki yıl vs seçili yıl
  if (f.year && input.year >= 1900 && Math.abs(f.year - input.year) >= 1) {
    warnings.push({
      id: 'year-mismatch',
      field: 'year',
      severity: 'uyari',
      source: 'aciklama',
      message: `İlan alanında model yılı ${input.year} seçili; metinde ${f.year} geçiyor olabilir. Kontrol etmek ister misin?`,
      actionLabel: 'Model yılını kontrol et',
    });
  }

  // 3. Açıklamadaki km vs seçili km (%8 veya >= 3.000 km fark)
  if (f.km !== undefined && input.usage !== null && Math.abs(f.km - input.usage) >= Math.max(3000, input.usage * 0.08)) {
    warnings.push({
      id: 'km-text-mismatch',
      field: 'usage',
      severity: 'uyari',
      source: 'aciklama',
      message: `İlanda ${nf.format(input.usage)} km yazıyor; açıklamada ${nf.format(f.km)} km geçiyor olabilir. Kontrol etmek ister misin?`,
      actionLabel: 'Kilometreyi kontrol et',
    });
  }

  // 4. Açıklamadaki fiyat vs ilan fiyatı (%5+ fark)
  if (f.price !== undefined && input.price > 0 && Math.abs(f.price - input.price) >= Math.max(15_000, input.price * 0.05)) {
    warnings.push({
      id: 'price-text-mismatch',
      field: 'price',
      severity: 'uyari',
      source: 'aciklama',
      message: `İlan fiyatı ${formatPrice(input.price)}; metinde ${formatPrice(f.price)} ifadesi geçiyor olabilir. Güncel fiyatı kontrol et.`,
      actionLabel: 'Fiyatı kontrol et',
    });
  }

  // 5. Açıklamadaki şehir vs seçili şehir
  if (f.city && input.city && f.city !== input.city) {
    warnings.push({
      id: 'city-mismatch',
      field: 'city',
      severity: 'bilgi',
      source: 'aciklama',
      message: `Konum ${provinceName(input.city)} seçili ama açıklamada ${provinceName(f.city)} geçiyor. Araç konumu doğru mu?`,
      actionLabel: 'Konumu kontrol et',
    });
  }

  // 6. Yakıt / vites çelişkisi
  if (f.fuel && typeof input.attrs.yakit === 'string' && input.attrs.yakit && f.fuel !== input.attrs.yakit) {
    warnings.push({
      id: 'fuel-mismatch',
      field: 'yakit',
      severity: 'uyari',
      source: 'aciklama',
      message: `Özelliklerde yakıt “${input.attrs.yakit}”, metinde “${f.fuel}” geçiyor. Doğru olanı seçebilirsin.`,
      actionLabel: 'Yakıt türünü kontrol et',
    });
  }
  if (f.gear && typeof input.attrs.vites === 'string' && input.attrs.vites && f.gear !== input.attrs.vites) {
    warnings.push({
      id: 'gear-mismatch',
      field: 'vites',
      severity: 'uyari',
      source: 'aciklama',
      message: `Özelliklerde vites “${input.attrs.vites}”, metinde “${f.gear}” geçiyor. Kontrol etmek ister misin?`,
      actionLabel: 'Vites türünü kontrol et',
    });
  }

  // 7. Boya/değişen şeması vs "boyasız / değişensiz / hatasız" beyanı
  const foldedText = fold(`${input.title} ${input.description}`);
  const vals = Object.values(input.panels ?? {});
  const hasPainted = vals.some((v) => v === 'boyali' || v === 'lokal');
  const hasChanged = vals.some((v) => v === 'degisen');
  if (hasPainted && /\b(boyasiz|hatasiz boyasiz|tamamen orijinal)\b/.test(foldedText)) {
    warnings.push({
      id: 'panel-paint-conflict',
      field: 'panels',
      severity: 'uyari',
      source: 'boya',
      message: `Boya şemasında boyalı/lokal parça işaretli (${panelSummary(input.panels) ?? ''}), ancak metinde “boyasız” ifadesi geçiyor. İkisini uyumlu hâle getir.`,
      actionLabel: 'Boya şemasını kontrol et',
    });
  }
  if (hasChanged && /\b(degisensiz|hatasiz)\b/.test(foldedText)) {
    warnings.push({
      id: 'panel-change-conflict',
      field: 'panels',
      severity: 'uyari',
      source: 'boya',
      message: `Boya şemasında değişen parça işaretli, ancak metinde “değişensiz/hatasız” ifadesi geçiyor. Kontrol etmek ister misin?`,
      actionLabel: 'Boya şemasını kontrol et',
    });
  }

  // 8. Gösterge fotoğrafı OCR kontrolü (belirsiz okuma kesin değer sayılmaz!)
  if (input.odometerOcr) {
    const { km, confidence, uncertain } = input.odometerOcr;
    if (uncertain || km === null || confidence < 0.7) {
      warnings.push({
        id: 'odometer-unclear',
        field: 'usage',
        severity: 'bilgi',
        source: 'gosterge',
        message: 'Gösterge fotoğrafındaki kilometre rakamları net okunamadı. İstersen daha net bir gösterge fotoğrafı ekleyebilirsin.',
        actionLabel: 'Fotoğrafları kontrol et',
      });
    } else if (input.usage !== null && Math.abs(km - input.usage) >= Math.max(2000, input.usage * 0.05)) {
      warnings.push({
        id: 'odometer-mismatch',
        field: 'usage',
        severity: 'uyari',
        source: 'gosterge',
        message: `İlanda ${nf.format(input.usage)} km yazıyor. Gösterge fotoğrafında ${nf.format(km)} km okunuyor olabilir. Kontrol etmek ister misin?`,
        actionLabel: 'Kilometreyi kontrol et',
        allowReview: true,
      });
    }
  }

  // 9. Başka satıcı / aynı satıcı benzer fotoğraf uyarısı (suçlama yok; galeri inceleme seçeneği var)
  if ((input.otherUserDupCount ?? 0) > 0) {
    warnings.push({
      id: 'photo-dup-other',
      field: 'photos',
      severity: 'uyari',
      source: 'foto-tekrar',
      message: 'Fotoğraflardan biri başka bir ilandaki kareyle çok benzer görünüyor. Kendi çektiğin fotoğrafları kullan ya da meşru bir ortak galeri/katalog çekimi ise inceleme iste.',
      actionLabel: 'Fotoğrafları kontrol et',
      allowReview: true,
    });
  } else if ((input.sameUserDupCount ?? 0) > 0) {
    warnings.push({
      id: 'photo-dup-self',
      field: 'photos',
      severity: 'bilgi',
      source: 'foto-tekrar',
      message: 'Fotoğraflardan biri başka bir ilanında da kullanılmış görünüyor. Aynı araç değilse güncel çekim yükle.',
      actionLabel: 'Fotoğrafları kontrol et',
      allowReview: true,
    });
  }

  return {
    status: warnings.some((w) => w.severity === 'uyari') ? 'uyari' : 'temiz',
    warnings,
  };
}

// ——— 08: "Arabam Neden Satılmıyor?" Satıcı Performans Tanısı
export type FunnelWindow = {
  uniqueViews: number;
  favorites: number;
  threads: number;
  phoneReveals: number;
  appointments: number;
};

export type SellerSuggestion = {
  id: string;
  priority: 1 | 2 | 3;
  area: 'fiyat' | 'fotograf' | 'aciklama' | 'donusum';
  title: string;
  detail: string;
  canImproveText?: boolean;
};

export type SellerDiagnostics = {
  listingId: number;
  daysLive: number;
  lowSample: boolean;
  lowSampleNote: string | null;
  phoneRevealNote: string;
  last7d: FunnelWindow;
  last30d: FunnelWindow;
  priceBand: { level: number; label: string; low: number; mid: number; high: number; diffPct: number } | null;
  missingAngles: string[];
  clarityScore: number;
  suggestions: SellerSuggestion[];
};

export function buildSellerDiagnostics(input: {
  listing: Listing;
  last7d: FunnelWindow;
  last30d: FunnelWindow;
  rating: PriceRating;
  photoAngles: (string | null)[];
  now?: number;
}): SellerDiagnostics {
  const { listing: l, last7d, last30d, rating, photoAngles } = input;
  const now = input.now ?? Date.now();
  const publishedMs = l.publishedAt ? Date.parse(l.publishedAt) : Date.parse(l.createdAt);
  const daysLive = Math.max(0, Math.floor((now - publishedMs) / 86400_000));
  const lowSample = last30d.uniqueViews < 20 || daysLive < 3;
  const lowSampleNote = lowSample
    ? 'İlan henüz yeni veya tekil görüntüleme sayısı düşük; bu aşamada dönüşüm yorumları sınırlıdır.'
    : null;

  const expectedAngles = photoAnglesFor(l.category).filter((a) => a.recommended);
  const tagged = new Set(photoAngles.filter((x): x is string => Boolean(x)));
  const missingAngles = expectedAngles
    .filter((a) => !tagged.has(a.slug))
    .map((a) => a.label);

  const card = clarity(l);
  const priceBand =
    rating.level !== 0
      ? {
          level: rating.level,
          label: rating.label,
          low: rating.valuation.low,
          mid: rating.valuation.mid,
          high: rating.valuation.high,
          diffPct: Math.round(rating.diff * 100),
        }
      : null;

  const candidates: (SellerSuggestion & { weight: number })[] = [];

  if (priceBand && priceBand.diffPct >= 8) {
    candidates.push({
      id: 'price-high',
      priority: 1,
      weight: 100 + priceBand.diffPct,
      area: 'fiyat',
      title: `Fiyat emsallerin yaklaşık %${priceBand.diffPct} üstünde`,
      detail: `Benzer ilanların beklenen aralığı ${formatPrice(priceBand.low)} – ${formatPrice(priceBand.high)}. Fiyatı satıcı olarak yalnızca sen güncellersin; ilanda ek donanım/bakım avantajın varsa açıklamada net vurgula.`,
    });
  }

  if (l.photos.length < 6) {
    candidates.push({
      id: 'photo-count',
      priority: 1,
      weight: 92 - l.photos.length * 4,
      area: 'fotograf',
      title: `Fotoğraf sayısı az (${l.photos.length} kare)`,
      detail: `Alıcılar en az 6-8 net kare olan ilanlara daha sık mesaj atıyor. Eksik açılar: ${missingAngles.slice(0, 4).join(', ') || 'iç kabin, gösterge ve çapraz dış açılar'}.`,
    });
  } else if (missingAngles.length >= 3 && tagged.size > 0) {
    candidates.push({
      id: 'photo-angles',
      priority: 2,
      weight: 70,
      area: 'fotograf',
      title: 'Bazı önemli fotoğraf açıları eksik',
      detail: `Rehberli çekimle şu açıları eklemen güveni artırır: ${missingAngles.slice(0, 3).join(', ')}.`,
    });
  }

  if (l.description.trim().length < 140 || card.score < 70) {
    candidates.push({
      id: 'desc-clarity',
      priority: 2,
      weight: 85 - Math.round(card.score * 0.3),
      area: 'aciklama',
      title: 'Açıklama ve şeffaflık bilgisi güçlendirilebilir',
      detail: `Şeffaflık karnen ${card.score}/100. Son bakım, muayene, lastik ve boya-değişen detaylarını eklemek alıcı sorularını azaltır. “İlanımı iyileştir” ile başlık ve açıklama önizlemesi alabilirsin.`,
      canImproveText: true,
    });
  }

  if (!lowSample && last30d.uniqueViews >= 25 && last30d.threads === 0 && last30d.phoneReveals === 0) {
    candidates.push({
      id: 'low-conversion',
      priority: 1,
      weight: 88,
      area: 'donusum',
      title: 'Görüntüleme var ama henüz görüşme başlamadı',
      detail: `Son 30 günde ${nf.format(last30d.uniqueViews)} tekil kişi baktı ancak mesaj veya numara gösterimi oluşmadı. Kapak fotoğrafını, başlığı ve piyasa fiyat konumunu gözden geçir.`,
      canImproveText: true,
    });
  } else if (!lowSample && last30d.favorites >= 3 && last30d.threads === 0) {
    candidates.push({
      id: 'fav-no-msg',
      priority: 2,
      weight: 75,
      area: 'donusum',
      title: 'Favoriye ekleniyor, mesaj bekliyor',
      detail: `Son 30 günde ${last30d.favorites} kişi favoriye aldı; alıcılar genellikle fiyat esnekliği veya ekspertiz açıklığı için bekliyor olabilir.`,
      canImproveText: true,
    });
  }

  const suggestions = candidates
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((x, idx) => ({
      id: x.id,
      priority: (idx + 1) as 1 | 2 | 3,
      area: x.area,
      title: x.title,
      detail: x.detail,
      canImproveText: x.canImproveText,
    }));

  return {
    listingId: l.id,
    daysLive,
    lowSample,
    lowSampleNote,
    phoneRevealNote: 'Telefon gösterimi, alıcının “Numarayı göster” düğmesine dokunmasını sayar; gerçekleşmiş telefon araması teyidi değildir.',
    last7d,
    last30d,
    priceBand,
    missingAngles,
    clarityScore: card.score,
    suggestions,
  };
}
