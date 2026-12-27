import 'server-only';
/**
 * Fotoğraftan taşıt tanıma: öncelikle Google Gemini Flash-Lite (gemini-3.5-flash-lite /
 * gemini-3.1-flash-lite) görsel anlama katmanını, yoksa OpenAI uyumlu VISION_API_URL
 * yedeğini kullanır. Anahtar yalnız sunucuda tutulur, hiçbir günlüğe yazılmaz.
 * Sonuç öneridir: kullanıcı her alanı tek tıkla düzeltebilir; EİDS veya ekspertiz yerine geçmez.
 */
import { get } from '@vercel/blob';
import { cleanPanels, PANELS, panelSummary } from '@/domain/attributes';
import { matchCatalog, suggestTitle } from '@/domain/quick';
import { sql } from './db';
import { env } from './env';
import { aiConfigured, runEconomicAi } from './gemini';

export type VisionVehicle = {
  brand: string;
  series: string | null;
  body: string | null;
  color: string | null;
  /** Kasa nesli / yaklaşık üretim dönemi. */
  era: string | null;
  /** Kasa nesline göre tahmin edilen örnek model yılı (kullanıcı dilerse değiştirebilir). */
  estimatedYear?: number | null;
  /** Fotoğraftan üretilen doğal başlık önerisi. */
  suggestedTitle?: string | null;
  /** Fotoğraftan üretilen sade, abartısız Türkçe ilan açıklaması taslağı. */
  suggestedDescription?: string | null;
  /** Modelin kendi güven tahmini; gerçek başarı garantisi değildir. */
  confidence: number;
  /** Katalog eşleşmesi bulundu mu? */
  matched: boolean;
  category: string | null;
  brandSlug: string | null;
  seriesSlug: string | null;
  brandName: string;
  seriesName: string | null;
};

export type VisionAnalysis = {
  kind: 'tamam' | 'hizmet-yok' | 'hata';
  vehicles: VisionVehicle[];
  multiple: boolean;
  irrelevant: boolean;
  message?: string;
};

export function visionConfigured(): boolean {
  return aiConfigured() || env.vision.enabled;
}

const SYSTEM_PROMPT = [
  'Sen Türkiye ikinci el taşıt pazarına hâkim bir taşıt fotoğrafı uzmanısın. Yalnızca şu JSON şemasını döndür:',
  '{"araclar":[{"marka":"...","seri":null,"kasa":null,"renk":null,"donem":null,"tahmini_yil":null,"taslak_aciklama":null,"guven":0}],"coklu":false,"ilgisiz":false}',
  'Kurallar:',
  '- Emin olmadığın alan için null yaz, asla kilometre, fiyat veya hasarsızlık/boyasızlık uydurma.',
  '- "kasa" alanı otomobil/SUV için şunlardan biri olsun: sedan, hatchback, station, suv, coupe, cabrio, pickup, panelvan, minivan.',
  '- "renk" alanı Türkçe temel renk olsun: Beyaz, Siyah, Gri, Gümüş, Füme, Kırmızı, Bordo, Mavi, Lacivert, Yeşil, Kahverengi, Bej, Sarı, Turuncu.',
  '- "donem" kasa nesli dönemidir (örn. "2019-2023 makyajlı kasa"). "tahmini_yil" ise bu kasaya uygun tek bir tam sayı yıl tahminidir (örn. 2021).',
  '- "taslak_aciklama" fotoğrafta görünen marka, model, kasa ve rengi belirten 2-3 cümlelik doğal, samimi ve dürüst Türkçe satış ilanı açıklaması olsun (telefon, fiyat, km veya boyasız iddiası yazma; en az 65 karakter olsun).',
  '- Fotoğrafta birden fazla satılık aday taşıt varsa coklu=true. Taşıt içermeyen ilgisiz görselde ilgisiz=true.',
  '- Plaka, insan yüzü veya kişisel veri okuma/yazma. Yanıtında yalnız geçerli JSON bulundur.',
].join('\n');

const GEMINI_VISION_SCHEMA = {
  type: 'object',
  properties: {
    araclar: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          marka: { type: 'string' },
          seri: { type: ['string', 'null'] },
          kasa: { type: ['string', 'null'] },
          renk: { type: ['string', 'null'] },
          donem: { type: ['string', 'null'] },
          tahmini_yil: { type: ['integer', 'null'] },
          taslak_aciklama: { type: ['string', 'null'] },
          guven: { type: 'number' },
        },
        required: ['marka'],
      },
    },
    coklu: { type: 'boolean' },
    ilgisiz: { type: 'boolean' },
  },
  required: ['araclar', 'coklu', 'ilgisiz'],
} as const;

type RawVehicle = {
  marka?: unknown;
  seri?: unknown;
  kasa?: unknown;
  renk?: unknown;
  donem?: unknown;
  tahmini_yil?: unknown;
  taslak_aciklama?: unknown;
  guven?: unknown;
};

const str = (v: unknown, max = 60): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

function cleanYear(v: unknown, era: string | null): number | null {
  const maxYear = new Date().getFullYear() + 1;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1960 && v <= maxYear) return v;
  if (typeof v === 'string') {
    const n = Number(v.trim());
    if (Number.isInteger(n) && n >= 1960 && n <= maxYear) return n;
  }
  if (era) {
    const years = [...era.matchAll(/\b(19[6-9]\d|20[0-3]\d)\b/g)].map((m) => Number(m[1])).filter((y) => y <= maxYear);
    if (years.length === 1) return years[0]!;
    if (years.length >= 2) return Math.round((years[0]! + years[1]!) / 2);
  }
  return null;
}

function buildFallbackDescription(brandName: string, seriesName: string | null, body: string | null, color: string | null, year: number | null): string {
  const parts = [year ? `${year} model` : null, color ? `${color.toLowerCase()} renk` : null, brandName, seriesName, body].filter(Boolean).join(' ');
  return `${parts || brandName} aracım satılıktır. Günlük kullanımda özenle korunmuş olup bakımları zamanında yapılmıştır. Ciddi alıcılar mesaj üzerinden ulaşabilir, araç başında incelenebilir.`;
}

function parseModelJson(text: string): { vehicles: RawVehicle[]; multiple: boolean; irrelevant: boolean } | null {
  const clean = text.replace(/```(?:json)?/gi, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(clean.slice(start, end + 1)) as Record<string, unknown>;
    if (!Array.isArray(o.araclar)) return null;
    return {
      vehicles: o.araclar.filter((x): x is RawVehicle => !!x && typeof x === 'object'),
      multiple: o.coklu === true,
      irrelevant: o.ilgisiz === true,
    };
  } catch {
    return null;
  }
}

function mapVehicles(parsed: { vehicles: RawVehicle[]; multiple: boolean; irrelevant: boolean }): VisionAnalysis {
  if (parsed.irrelevant) {
    return { kind: 'tamam', vehicles: [], multiple: false, irrelevant: true, message: 'Fotoğrafta tanınabilir bir taşıt bulunamadı.' };
  }
  const vehicles: VisionVehicle[] = parsed.vehicles.slice(0, 5).map((v) => {
    const brand = str(v.marka) ?? '';
    const series = str(v.seri);
    const body = str(v.kasa);
    const color = str(v.renk);
    const era = str(v.donem);
    const estimatedYear = cleanYear(v.tahmini_yil, era);
    const conf = typeof v.guven === 'number' ? Math.max(0, Math.min(1, v.guven)) : 0.8;
    const m = brand ? matchCatalog(brand, series) : null;
    const brandName = m?.brandName ?? brand;
    const seriesName = m?.seriesName ?? series;
    const rawDesc = str(v.taslak_aciklama, 600);
    const suggestedDescription = rawDesc && rawDesc.length >= 45
      ? rawDesc
      : brandName
        ? buildFallbackDescription(brandName, seriesName, body, color, estimatedYear)
        : null;
    const suggestedTitle = brandName
      ? suggestTitle({ brandName, seriesName: seriesName ?? undefined, year: estimatedYear ?? undefined })
      : null;
    return {
      brand,
      series,
      body,
      color,
      era,
      estimatedYear,
      suggestedTitle,
      suggestedDescription,
      confidence: conf,
      matched: !!m,
      category: m?.category ?? null,
      brandSlug: m?.brand ?? null,
      seriesSlug: m?.series ?? null,
      brandName,
      seriesName,
    };
  }).filter((v) => v.brand);

  if (!vehicles.length) {
    return { kind: 'tamam', vehicles: [], multiple: parsed.multiple, irrelevant: true, message: 'Fotoğraftan taşıt bilgisi çıkarılamadı.' };
  }
  return { kind: 'tamam', vehicles, multiple: parsed.multiple, irrelevant: false };
}

/** Tek fotoğrafı Gemini Flash-Lite (veya yedek VISION_API_URL) ile analiz eder. */
export async function analyzeVehiclePhoto(bytes: Buffer, mime = 'image/webp'): Promise<VisionAnalysis> {
  if (!visionConfigured()) {
    return { kind: 'hizmet-yok', vehicles: [], multiple: false, irrelevant: false, message: 'Fotoğraftan taşıt tanıma hizmeti henüz yapılandırılmadı.' };
  }
  if (bytes.length > 6_000_000) {
    return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: 'Fotoğraf analiz için çok büyük.' };
  }

  if (aiConfigured()) {
    try {
      const { text } = await runEconomicAi({
        system: SYSTEM_PROMPT,
        prompt: 'Bu fotoğraftaki taşıtın marka, model/seri, kasa tipi, rengi, kasa nesline göre tahmini model yılı ve Türkçe ilan açıklama taslağını JSON olarak döndür.',
        image: { base64: bytes.toString('base64'), mime },
        jsonSchema: GEMINI_VISION_SCHEMA as unknown as Record<string, unknown>,
        maxTokens: 500,
      });
      const parsed = parseModelJson(text);
      if (parsed) return mapVehicles(parsed);
    } catch {
      if (!env.vision.enabled) {
        return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: 'Fotoğraf analizi şu an tamamlanamadı; bilgileri elle kontrol edebilirsin.' };
      }
    }
  }

  try {
    const res = await fetch(env.vision.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.vision.key}` },
      body: JSON.stringify({
        model: env.vision.model,
        max_tokens: 450,
        temperature: 0,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: [
            { type: 'text', text: 'Bu fotoğraftaki taşıtı tanı.' },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${bytes.toString('base64')}` } },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: `Fotoğraf analizi başarısız oldu (HTTP ${res.status}).` };
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const text = typeof data.choices?.[0]?.message?.content === 'string' ? data.choices[0]!.message!.content! : '';
    const parsed = parseModelJson(text);
    if (!parsed) return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: 'Analiz sonucu okunamadı.' };
    return mapVehicles(parsed);
  } catch (e) {
    const msg = e instanceof Error && e.name === 'TimeoutError' ? 'Fotoğraf analizi zaman aşımına uğradı.' : 'Fotoğraf analizi sırasında beklenmeyen bir hata oldu.';
    return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: msg };
  }
}

/** Depodaki fotoğrafın baytlarını getirir: private Blob için sunucu kimliği, yerel için files tablosu. */
export async function storedPhotoBytes(storageKey: string | null, url: string): Promise<Buffer | null> {
  const remote = storageKey && /^https?:\/\//i.test(storageKey) ? storageKey : /^https?:\/\//i.test(url) ? url : null;
  if (remote) {
    try {
      const result = await get(remote, { access: 'private', useCache: false });
      if (result?.statusCode === 200) return Buffer.from(await new Response(result.stream).arrayBuffer());
    } catch { /* eski herkese açık nesne için aşağıdaki fallback */ }
    try {
      const res = await fetch(remote, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    } catch { return null; }
  }
  if (storageKey && env.blob && !remote) {
    try {
      const result = await get(storageKey, { access: 'private', useCache: false });
      if (result?.statusCode === 200) return Buffer.from(await new Response(result.stream).arrayBuffer());
    } catch { /* yerel files fallback'ine geç */ }
  }
  if (!storageKey) return null;
  const [f] = (await sql`SELECT bytes FROM files WHERE key = ${storageKey}`) as { bytes: Uint8Array }[];
  return f ? Buffer.from(f.bytes) : null;
}

/** Depolanmış fotoğrafı analiz eder ve katalog eşleşmesiyle döndürür. */
export async function recognizeStoredPhoto(storageKey: string | null, url: string): Promise<VisionAnalysis> {
  const bytes = await storedPhotoBytes(storageKey, url);
  if (!bytes) return { kind: 'hata', vehicles: [], multiple: false, irrelevant: false, message: 'Fotoğraf okunamadı.' };
  return analyzeVehiclePhoto(bytes);
}

export type ExpertiseAnalysis = {
  status: 'tamam' | 'hizmet-yok' | 'hata';
  panels: Record<string, string>;
  filledCount: number;
  summary: string;
  tramerNote?: string | null;
  message?: string;
};

const EXPERTISE_PANEL_KEYS = PANELS.map(([k]) => k);
const EXPERTISE_PROMPT = [
  'Sen Türkiye oto ekspertiz raporları (TSE, Otorapor, Pilot Garage, Dynobil, Tarcanlar, Eksperix vb.) okuma uzmanısın.',
  'Sana verilen ekspertiz şeması veya boya-değişen tablosu fotoğrafını incele ve YALNIZCA şu JSON formatında döndür:',
  '{"parcalar":{"on-tampon":null,"kaput":null,"tavan":null,"bagaj":null,"arka-tampon":null,"sol-on-camurluk":null,"sol-on-kapi":null,"sol-arka-kapi":null,"sol-arka-camurluk":null,"sag-on-camurluk":null,"sag-on-kapi":null,"sag-arka-kapi":null,"sag-arka-camurluk":null},"tramer_notu":null,"rapor_mu":true}',
  'Kurallar:',
  '- Her parça için YALNIZCA şu 4 değerden biri veya null kullan: "orijinal", "lokal", "boyali", "degisen".',
  '- Şemada Orijinal/Hatası Yok/Yeşil/Beyaz/O işaretli parçalar -> "orijinal".',
  '- Lokal Boya / Yarım Boya / LB -> "lokal".',
  '- Boyalı / Tam Boya / B / Sök-Tak Boyalı -> "boyali".',
  '- Değişen / D / Yenilenmiş / Kırmızı -> "degisen".',
  '- Raporda okunmayan veya belirsiz parçalar için null yaz, asla tahmin uydurma.',
  '- Görselde ekspertiz/boya-değişen raporu yoksa rapor_mu=false döndür.',
  '- Varsa kısa tramer/hasar notunu (plaka veya kişi adı olmadan) tramer_notu alanına yaz.',
].join('\n');

const EXPERTISE_SCHEMA = {
  type: 'object',
  properties: {
    parcalar: {
      type: 'object',
      properties: Object.fromEntries(
        EXPERTISE_PANEL_KEYS.map((k) => [k, { type: ['string', 'null'] }]),
      ),
    },
    tramer_notu: { type: ['string', 'null'] },
    rapor_mu: { type: 'boolean' },
  },
  required: ['parcalar', 'rapor_mu'],
} as const;

/** Ekspertiz kâğıdı fotoğrafından 13 parçalık boya-değişen şemasını otomatik çıkarır. */
export async function analyzeExpertiseReport(bytes: Buffer, mime = 'image/jpeg'): Promise<ExpertiseAnalysis> {
  if (!aiConfigured()) {
    return { status: 'hizmet-yok', panels: {}, filledCount: 0, summary: '', message: 'Yapay zekâ ekspertiz okuma servisi şu an yapılandırılmadı.' };
  }
  if (bytes.length > 4_500_000) {
    return { status: 'hata', panels: {}, filledCount: 0, summary: '', message: 'Ekspertiz görseli 4,5 MB sınırından büyük.' };
  }
  try {
    const { text } = await runEconomicAi({
      system: EXPERTISE_PROMPT,
      prompt: 'Bu oto ekspertiz raporundaki tüm boya/değişen/orijinal parçaları JSON şemasına eksiksiz çıkar.',
      image: { base64: bytes.toString('base64'), mime },
      jsonSchema: EXPERTISE_SCHEMA as unknown as Record<string, unknown>,
      maxTokens: 480,
    });
    const rawText = text.replace(/```(?:json)?/gi, '').trim();
    const s = rawText.indexOf('{');
    const e = rawText.lastIndexOf('}');
    if (s < 0 || e <= s) {
      return { status: 'hata', panels: {}, filledCount: 0, summary: '', message: 'Rapor okunamadı. Daha net bir ekspertiz fotoğrafı yükleyebilirsin.' };
    }
    const obj = JSON.parse(rawText.slice(s, e + 1)) as { parcalar?: Record<string, unknown>; tramer_notu?: unknown; rapor_mu?: unknown };
    if (obj.rapor_mu === false) {
      return { status: 'hata', panels: {}, filledCount: 0, summary: '', message: 'Yüklenen görselde boya-değişen ekspertiz tablosu tespit edilemedi.' };
    }
    const normalized: Record<string, string> = {};
    for (const [k, val] of Object.entries(obj.parcalar ?? {})) {
      if (typeof val !== 'string') continue;
      const v = val.trim().toLowerCase();
      if (v === 'orijinal' || v === 'lokal' || v === 'boyali' || v === 'degisen') normalized[k] = v;
    }
    const panels = cleanPanels(normalized);
    const filledCount = Object.keys(panels).length;
    if (!filledCount) {
      return { status: 'hata', panels: {}, filledCount: 0, summary: '', message: 'Rapordaki parça işaretleri net okunamadı; elle seçebilir veya daha yakın çekim yükleyebilirsin.' };
    }
    const summary = panelSummary(panels) ?? `${filledCount} parça okundu`;
    const tramerNote = str(obj.tramer_notu, 220);
    return { status: 'tamam', panels, filledCount, summary, tramerNote };
  } catch {
    return { status: 'hata', panels: {}, filledCount: 0, summary: '', message: 'Ekspertiz raporu şu an analiz edilemedi, birkaç saniye sonra tekrar dene.' };
  }
}

const ODOMETER_SCHEMA = {
  type: 'object',
  properties: {
    gosterge_mi: { type: 'boolean' },
    toplam_km: { type: ['integer', 'null'] },
    guven: { type: 'number' },
  },
  required: ['gosterge_mi', 'toplam_km', 'guven'],
} as const;

/** Gösterge fotoğrafından toplam kilometre tahmini yapar; belirsiz değerleri kesin veri saymaz. */
export async function readOdometerFromPhoto(storageKey: string | null, url: string): Promise<{ isGauge: boolean; km: number | null; confidence: number }> {
  if (!aiConfigured()) return { isGauge: false, km: null, confidence: 0 };
  const bytes = await storedPhotoBytes(storageKey, url);
  if (!bytes || bytes.length > 5_000_000) return { isGauge: false, km: null, confidence: 0 };
  try {
    const { text } = await runEconomicAi({
      system: [
        'Sana verilen araç fotoğrafında gösterge paneli / kilometre sayacı varsa toplam kilometreyi (trip/günlük sayaç değil, ODO toplam km) oku.',
        'Yalnızca geçerli JSON döndür: {"gosterge_mi":true/false,"toplam_km":integer|null,"guven":0..1}.',
        'Rakamlar bulanıksa, kısmen kesikse veya emin değilsen toplam_km=null ve düşük güven ver; ASLA tahmin uydurma.',
      ].join('\n'),
      prompt: 'Bu fotoğraftaki toplam kilometre (ODO) değerini yalnızca net okunuyorsa JSON olarak bildir.',
      image: { base64: bytes.toString('base64'), mime: 'image/webp' },
      jsonSchema: ODOMETER_SCHEMA as unknown as Record<string, unknown>,
      maxTokens: 120,
    });
    const clean = text.replace(/```(?:json)?/gi, '').trim();
    const s = clean.indexOf('{'); const e = clean.lastIndexOf('}');
    if (s < 0 || e <= s) return { isGauge: false, km: null, confidence: 0 };
    const j = JSON.parse(clean.slice(s, e + 1)) as { gosterge_mi?: unknown; toplam_km?: unknown; guven?: unknown };
    const isGauge = j.gosterge_mi === true;
    const km = typeof j.toplam_km === 'number' && Number.isInteger(j.toplam_km) && j.toplam_km >= 0 && j.toplam_km <= 3_000_000 ? j.toplam_km : null;
    const confidence = typeof j.guven === 'number' ? Math.max(0, Math.min(1, j.guven)) : 0;
    return { isGauge, km, confidence };
  } catch {
    return { isGauge: false, km: null, confidence: 0 };
  }
}
