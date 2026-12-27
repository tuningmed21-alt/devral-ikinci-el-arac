import 'server-only';
import { buildCorporateGreetingReply, classifyAiTopic, STRICT_SYSTEM_BOUNDARY } from '@/domain/ai-guard';
import { cleanPanels, COLORS, optLabel, getAttr, panelSummary } from '@/domain/attributes';
import { CATEGORIES, getCategory } from '@/domain/categories';
import { catalogFor } from '@/domain/catalog/index';
import { getProvince, PROVINCES_AZ, provinceName } from '@/domain/geo';
import { understand } from '@/domain/nl';
import { RATING_LABELS } from '@/domain/price';
import { emptyQuery, queryHref, type Query } from '@/domain/query';
import { matchCatalog, parseListingFacts, suggestTitle } from '@/domain/quick';
import { clarity } from '@/domain/rules';
import { fold, formatPrice, nf, normalizePhone } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { describeWatchCriteria, type WatchCriteria } from '@/domain/watch-match';
import { consumeAiQuota, consumePublishAiQuota, getAiQuotaStatus, type AiQuotaStatus } from '../ai-quota';
import { sql } from '../db';
import { env } from '../env';
import { aiConfigured, runEconomicAi } from '../gemini';
import { audit, bad, currentUser, limit, notFound, requestInfo, requireUser } from '../http';
import { byIds, categoryCounts, getListing, rateListing, searchListings } from '../listings';
import { pushConfigured, savePushSubscription, vapidPublicKey } from '../push';
import { analyzeExpertiseReport } from '../vision';
import { cleanHref } from '../watch';
import { t, z, type Routes } from './kit';

export type AssistantCard = {
  id: number;
  title: string;
  brandName: string;
  seriesName: string;
  year: number;
  price: number;
  priceText: string;
  usageText: string | null;
  cityText: string;
  colorText: string | null;
  fuelGearText: string | null;
  thumb: string | null;
  href: string;
};

export type WatchDraft = {
  category: string;
  brand: string;
  series: string;
  brandName: string;
  seriesName: string;
  color: string;
  body: string;
  fuel: string;
  gear: string;
  yearMin: number | null;
  yearMax: number | null;
  budgetMax: number | null;
  kmMax: number | null;
  city: number | null;
  district: string;
  summary: string;
  searchHref: string;
};

export type CreatedWatchInfo = {
  id: number;
  summary: string;
  savedSearchCreated: boolean;
};

export type AssistantResponse = {
  reply: string;
  cards: AssistantCard[];
  totalMatched: number;
  searchHref: string;
  requestHref: string;
  prompts: string[];
  model: string;
  watchDraft: WatchDraft | null;
  createdWatch?: CreatedWatchInfo | null;
  quota?: AiQuotaStatus;
  offTopic?: boolean;
};

function toCard(l: Listing): AssistantCard {
  const cat = getCategory(l.category);
  const color = l.attrs.renk ? optLabel(getAttr('renk'), l.attrs.renk) : null;
  const fuel = l.attrs.yakit ? optLabel(getAttr('yakit'), l.attrs.yakit) : null;
  const gear = l.attrs.vites ? optLabel(getAttr('vites'), l.attrs.vites) : null;
  return {
    id: l.id,
    title: l.title || `${l.year} ${l.brandName} ${l.seriesName}`.trim(),
    brandName: l.brandName,
    seriesName: l.seriesName,
    year: l.year,
    price: l.price,
    priceText: formatPrice(l.price),
    usageText: l.usage !== null && cat?.usage ? `${nf.format(l.usage)} ${cat.usage}` : null,
    cityText: [l.district, provinceName(l.city)].filter(Boolean).join(', '),
    colorText: color,
    fuelGearText: [fuel, gear].filter(Boolean).join(' · ') || null,
    thumb: l.photos[0]?.thumb ?? null,
    href: `/ilan/${l.id}`,
  };
}

function queryToWatchDraft(q: Query): WatchDraft {
  const category = q.category || (q.realm === 'deniz' ? 'motoryat' : 'otomobil');
  const brand = q.brands[0] ?? '';
  const series = q.series[0] ?? '';
  const catBrands = catalogFor(category);
  const brandObj = brand ? catBrands.find((b) => b.slug === brand) : undefined;
  const seriesObj = series && brandObj ? brandObj.children.find((s) => s.slug === series) : undefined;
  const brandName = brandObj?.name ?? '';
  const seriesName = seriesObj?.name ?? '';
  const color = q.enums.renk?.[0] ?? '';
  const fuel = q.enums.yakit?.[0] ?? '';
  const gear = q.enums.vites?.[0] ?? '';
  const body = q.enums.kasa?.[0] ?? q.enums.suv_tip?.[0] ?? q.enums.van_tip?.[0] ?? '';
  const yearMin = q.ranges.yil?.[0] ?? null;
  const yearMax = q.ranges.yil?.[1] ?? null;
  const budgetMax = q.ranges.fiyat?.[1] ?? null;
  const kmMax = q.ranges.km?.[1] ?? null;
  const city = q.cities[0] ?? null;
  const district = q.districts[0] ?? '';

  const criteria: WatchCriteria = {
    category,
    brand,
    series,
    brandName,
    seriesName,
    color,
    body,
    fuel,
    gear,
    yearMin,
    yearMax,
    budgetMax,
    kmMax,
    city,
    district,
  };

  return {
    category,
    brand,
    series,
    brandName,
    seriesName,
    color,
    body,
    fuel,
    gear,
    yearMin,
    yearMax,
    budgetMax,
    kmMax,
    city,
    district,
    summary: describeWatchCriteria(criteria),
    searchHref: queryHref({ ...q, category: q.category || category }),
  };
}

type ToolArgs = {
  kategori?: string;
  marka?: string;
  seri?: string;
  renk?: string;
  yakit?: string;
  vites?: string;
  kasa?: string;
  fiyat_min?: number;
  fiyat_max?: number;
  yil_min?: number;
  yil_max?: number;
  km_max?: number;
  il?: string;
  boyasiz?: boolean;
  anahtar_kelime?: string;
};

type SaveAlarmArgs = ToolArgs & {
  musteri_notu?: string;
  telefon?: string;
  whatsapp_bildirimi?: boolean;
};

function buildQueryFromToolArgs(args: ToolArgs, rawUserQuestion: string): Query {
  const base = rawUserQuestion ? understand(rawUserQuestion).query : emptyQuery();
  const q: Query = {
    ...base,
    q: '',
    brands: [...base.brands],
    series: [...base.series],
    cities: [...base.cities],
    flags: [...base.flags],
    ranges: { ...base.ranges },
    enums: { ...base.enums },
  };

  if (args.kategori && getCategory(args.kategori)) {
    q.category = args.kategori;
  }

  if (args.marka) {
    const m = matchCatalog(args.marka, args.seri ?? null, q.category);
    if (m) {
      if (m.category && !q.category) q.category = m.category;
      q.brands = [m.brand];
      if (m.series) q.series = [m.series];
    }
  }

  if (args.renk) {
    const f = fold(args.renk);
    const hit = COLORS.find(([slug, label]) => slug === f || fold(label) === f);
    if (hit) q.enums.renk = [hit[0]];
  }

  for (const [argVal, attrKey] of [
    [args.yakit, 'yakit'],
    [args.vites, 'vites'],
    [args.kasa, 'kasa'],
  ] as const) {
    if (!argVal) continue;
    const f = fold(argVal);
    const attr = getAttr(attrKey);
    const hit = attr?.options?.find(([slug, label]) => slug === f || fold(label) === f || fold(label).includes(f));
    if (hit) q.enums[attrKey] = [hit[0]];
  }

  const setRange = (key: string, min?: number, max?: number) => {
    const cur = q.ranges[key] ?? [null, null];
    const lo = typeof min === 'number' && Number.isFinite(min) && min > 0 ? Math.round(min) : cur[0];
    const hi = typeof max === 'number' && Number.isFinite(max) && max > 0 ? Math.round(max) : cur[1];
    if (lo !== null || hi !== null) q.ranges[key] = [lo, hi];
  };

  setRange('fiyat', args.fiyat_min, args.fiyat_max);
  setRange('yil', args.yil_min, args.yil_max);
  setRange('km', undefined, args.km_max);

  if (args.il) {
    const f = fold(args.il);
    const p = PROVINCES_AZ.find((x) => fold(x.name) === f);
    if (p) q.cities = [p.code];
  }

  if (args.boyasiz && !q.flags.includes('boyasiz')) q.flags.push('boyasiz');
  if (args.anahtar_kelime?.trim()) {
    q.q = args.anahtar_kelime.trim().slice(0, 80);
  }
  return q;
}

async function persistVehicleWatch(opts: {
  userId: string | null;
  userFullName: string;
  userEmail: string;
  userPhone: string | null;
  draft: WatchDraft;
  notes: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  notifyApp?: boolean;
  notifyPush?: boolean;
  notifyWhatsapp?: boolean;
}): Promise<CreatedWatchInfo> {
  const cat = getCategory(opts.draft.category) ?? getCategory('otomobil')!;
  const rawPhone = (opts.contactPhone ?? '').trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : opts.userPhone;
  const email = ((opts.contactEmail ?? '').trim() || opts.userEmail || '').toLowerCase();
  const name = (opts.contactName ?? '').trim() || opts.userFullName || 'Ziyaretçi';
  const notifyWhatsapp = Boolean(opts.notifyWhatsapp && phone);
  const notifyApp = opts.notifyApp !== false;
  const notifyPush = opts.notifyPush !== false;

  const [row] = await sql`
    INSERT INTO buyer_requests (
      user_id, realm, category, brand, series, brand_name, series_name,
      color, body, year_min, year_max, budget_max, km_max, fuel, gear,
      city, district, notes, contact_name, contact_phone, contact_email,
      notify_app, notify_push, notify_whatsapp, source
    ) VALUES (
      ${opts.userId}, ${cat.realm}, ${cat.slug}, ${opts.draft.brand}, ${opts.draft.series},
      ${opts.draft.brandName}, ${opts.draft.seriesName}, ${opts.draft.color}, ${opts.draft.body},
      ${opts.draft.yearMin}, ${opts.draft.yearMax}, ${opts.draft.budgetMax}, ${opts.draft.kmMax},
      ${opts.draft.fuel}, ${opts.draft.gear}, ${opts.draft.city}, ${opts.draft.district},
      ${opts.notes.slice(0, 2000)}, ${name.slice(0, 120)}, ${phone ?? ''}, ${email.slice(0, 200)},
      ${notifyApp}, ${notifyPush}, ${notifyWhatsapp}, 'ai'
    )
    RETURNING id
  `;
  const id = Number(row!.id);

  let savedSearchCreated = false;
  if (opts.userId && opts.draft.searchHref.startsWith('/ilanlar')) {
    const [countRow] = await sql`SELECT count(*)::int AS n FROM saved_searches WHERE user_id = ${opts.userId}`;
    if ((countRow?.n ?? 0) < 50) {
      const cleaned = cleanHref(opts.draft.searchHref);
      const [dup] = await sql`SELECT id FROM saved_searches WHERE user_id = ${opts.userId} AND query = ${cleaned} LIMIT 1`;
      if (!dup) {
        await sql`
          INSERT INTO saved_searches (user_id, name, query, notify)
          VALUES (${opts.userId}, ${opts.draft.summary.slice(0, 80) || 'Yapay Zekâ Araç Alarmı'}, ${cleaned}, true)
        `;
        savedSearchCreated = true;
      }
    }
  }

  await audit(opts.userId, 'ai-arac-alarmi', 'buyer_request', id, {
    summary: opts.draft.summary,
    whatsapp: notifyWhatsapp,
  });

  return { id, summary: opts.draft.summary, savedSearchCreated };
}

const SEARCH_PROPERTIES = {
  kategori: {
    type: 'string',
    description: `Kategori slug değeri: ${CATEGORIES.map((c) => c.slug).join(', ')}`,
  },
  marka: { type: 'string', description: 'Marka adı (örn: Fiat, Renault, Volkswagen, Toyota, BMW, Togg)' },
  seri: { type: 'string', description: 'Model / seri adı (örn: Egea, Clio, Megane, Passat, Duster, Corolla)' },
  renk: { type: 'string', description: 'Renk (örn: beyaz, siyah, gri, gümüş, füme, kırmızı, mavi, lacivert)' },
  yakit: { type: 'string', description: 'Yakıt tipi: benzin, dizel, lpg, hibrit, sarj-hibrit, elektrik' },
  vites: { type: 'string', description: 'Vites tipi: otomatik, manuel, yari-otomatik' },
  kasa: { type: 'string', description: 'Kasa tipi: sedan, hatchback, station, suv, coupe, cabrio' },
  fiyat_min: { type: 'number', description: 'En düşük fiyat (TL cinsinden tam sayı, örn: 750000)' },
  fiyat_max: { type: 'number', description: 'En yüksek bütçe / fiyat (TL cinsinden tam sayı, örn: 1200000)' },
  yil_min: { type: 'number', description: 'En düşük model yılı (örn: 2018)' },
  yil_max: { type: 'number', description: 'En yüksek model yılı' },
  km_max: { type: 'number', description: 'En yüksek kilometre (örn: 120000)' },
  il: { type: 'string', description: 'Şehir / il adı (örn: İstanbul, Ankara, İzmir, Diyarbakır, Antalya)' },
  boyasiz: { type: 'boolean', description: 'Yalnız boyasız ve değişensiz araç isteniyorsa true' },
  anahtar_kelime: { type: 'string', description: 'Ek donanım veya paket kelimesi (örn: sunroof, cam tavan, AMG)' },
} as const;

const SEARCH_TOOL = {
  type: 'function' as const,
  name: 'sitede_arac_ara',
  description: 'NeyeBinsem.com sitesinin canlı veritabanında marka, model/seri, renk, bütçe (TL), model yılı, maksimum km, yakıt, vites, kasa tipi ve şehre göre yayındaki araçları arar.',
  parameters: {
    type: 'object',
    properties: SEARCH_PROPERTIES,
  },
};

const SAVE_ALARM_TOOL = {
  type: 'function' as const,
  name: 'arac_alarmi_kaydet',
  description: 'Müşteri aradığı araç ilana düştüğünde bildirim / haber almak için not bırakmak istediğinde ("not al", "düşerse haber ver", "bildirim gönder", "WhatsApp\'tan yaz" vb.) araç kriterlerini ve notunu sisteme kaydeder.',
  parameters: {
    type: 'object',
    properties: {
      ...SEARCH_PROPERTIES,
      musteri_notu: { type: 'string', description: 'Müşterinin aradığı araçla ilgili özel notu' },
      telefon: { type: 'string', description: 'Müşteri mesajda WhatsApp/cep numarası yazdıysa (örn: 0532...)' },
      whatsapp_bildirimi: { type: 'boolean', description: 'Müşteri WhatsApp bildirimi istediyse true' },
    },
  },
};

function buildSystemInstruction(totalLive: number, activeCatSummary: string): string {
  return [
    'Sen "NeyeBinsem.com" platformunun resmi Yapay Zekâ Araç Bulucu ve Bildirim Danışmanısın.',
    `Sitede şu anda toplam ${totalLive} adet yayında ilan bulunuyor (${activeCatSummary || 'henüz yeni ilan bekleniyor'}).`,
    'Görevin:',
    '1. Müşteri bütçesini, istediği markayı, modeli, rengi, vitesi, yakıtı, kilometreyi veya şehri söylediğinde `sitede_arac_ara` aracını çağırarak sitemizin canlı veritabanını sorgula.',
    '2. Müşteri "not al", "bu araç düşerse bana haber ver", "bildirim gönder" derse doğrudan `arac_alarmi_kaydet` aracını çağırarak talebini ve kriterlerini kaydet.',
    '3. "1 milyon", "950 bin" gibi Türkçe para ifadelerini TL tam sayısına çevir (1 milyon = 1000000, 950 bin = 950000).',
    '4. ASLA veritabanında olmayan hayali bir ilan veya fiyat uydurma! Yalnızca gerçek sonuçları sun.',
    '5. Sitede müşterinin istediği araç şu an yoksa çok samimi şekilde: "Şu an sitemizde bu kriterde araç yok ama hemen aşağıdaki Not Bırak ve Uygulama Bildirimini Aç kutusundan tek tıkla bildirimini açabilirsin; istediğin araç ilana düştüğü an uygulamadan ve telefonundan Evet! İstediğiniz araç şu an ilanlarda anlık bildirimi gönderirim" de.',
    '6. Kullanıcı mesajına "selam / s.a / selamün aleyküm" ile başladıysa mutlaka "Aleykümselam", diğer durumlarda "Merhaba" diyerek kurumsal, sıcak ve insancıl bir dille başla ("nasılsın" dediyse kısaca teşekkür edip halini sor ve hemen araç talebine geç).',
    '7. Yanıtlarında yıldız (**) işareti kullanmadan temiz, doğal ve kısa Türkçe yaz (en fazla 4 cümle).',
    STRICT_SYSTEM_BOUNDARY,
  ].join('\n');
}

const DEFAULT_PROMPTS = [
  '1,2 milyona kadar beyaz otomatik araba var mı?',
  '2019 üstü dizel SUV veya Duster bul',
  '950 bine kadar beyaz Egea düşerse bana bildirim gönder',
  'Deniz taşıtı veya tekne ilanları var mı?',
];

export const assistantRoutes: Routes = {
  'GET /ai/quota': async () => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    return getAiQuotaStatus(u?.id ?? null, ip);
  },

  'GET /push/vapid': async () => ({
    enabled: pushConfigured(),
    publicKey: vapidPublicKey(),
    whatsappReady: env.whatsapp.enabled,
  }),

  'POST /push/subscribe': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('push-abone', ip, 40, 3600);
    const b = await body(z.object({
      requestId: z.number().int().positive().nullable().optional(),
      subscription: z.object({
        endpoint: z.string().url().max(2000),
        keys: z.object({
          p256dh: z.string().min(10).max(400),
          auth: z.string().min(6).max(200),
        }),
      }),
    }));
    await savePushSubscription({
      userId: u?.id ?? null,
      requestId: b.requestId ?? null,
      subscription: b.subscription,
    });
    return { ok: true };
  },

  'POST /ai/watch': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('ai-watch', ip, 25, 3600);

    const b = await body(z.object({
      category: z.string().default('otomobil'),
      brand: z.string().max(80).default(''),
      series: z.string().max(80).default(''),
      brandName: z.string().max(80).default(''),
      seriesName: z.string().max(80).default(''),
      color: z.string().max(40).default(''),
      body: z.string().max(40).default(''),
      fuel: z.string().max(40).default(''),
      gear: z.string().max(40).default(''),
      yearMin: z.number().int().min(1900).max(2100).nullable().optional(),
      yearMax: z.number().int().min(1900).max(2100).nullable().optional(),
      budgetMax: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
      kmMax: z.number().int().min(0).max(5_000_000).nullable().optional(),
      city: z.number().int().min(1).max(81).nullable().optional(),
      district: z.string().max(60).default(''),
      searchHref: z.string().max(1500).default('/ilanlar'),
      notes: z.string().trim().max(2000).default(''),
      contactName: z.string().trim().max(120).default(''),
      contactPhone: z.string().trim().max(25).default(''),
      contactEmail: z.string().trim().max(200).default(''),
      notifyApp: z.boolean().default(true),
      notifyPush: z.boolean().default(true),
      notifyWhatsapp: z.boolean().default(false),
    }));

    if (b.notifyWhatsapp) {
      const raw = (b.contactPhone || u?.phone || '').trim();
      if (!raw || !normalizePhone(raw)) {
        bad('WhatsApp bildirimi için 05xx ile başlayan cep telefonu numaranı yaz.', { contactPhone: 'Geçerli bir cep numarası yaz.' });
      }
    }

    const catSlug = getCategory(b.category) ? b.category : 'otomobil';
    const summary = describeWatchCriteria({
      category: catSlug,
      brand: b.brand,
      series: b.series,
      brandName: b.brandName,
      seriesName: b.seriesName,
      color: b.color,
      body: b.body,
      fuel: b.fuel,
      gear: b.gear,
      yearMin: b.yearMin ?? null,
      yearMax: b.yearMax ?? null,
      budgetMax: b.budgetMax ?? null,
      kmMax: b.kmMax ?? null,
      city: b.city ?? null,
      district: b.district,
    });

    const created = await persistVehicleWatch({
      userId: u?.id ?? null,
      userFullName: u ? `${u.firstName} ${u.lastName}`.trim() : '',
      userEmail: u?.email ?? '',
      userPhone: u?.phone ?? null,
      draft: {
        category: catSlug,
        brand: b.brand,
        series: b.series,
        brandName: b.brandName,
        seriesName: b.seriesName,
        color: b.color,
        body: b.body,
        fuel: b.fuel,
        gear: b.gear,
        yearMin: b.yearMin ?? null,
        yearMax: b.yearMax ?? null,
        budgetMax: b.budgetMax ?? null,
        kmMax: b.kmMax ?? null,
        city: b.city ?? null,
        district: b.district,
        summary,
        searchHref: b.searchHref.startsWith('/ilanlar') ? b.searchHref : '/ilanlar',
      },
      notes: b.notes,
      contactName: b.contactName,
      contactPhone: b.contactPhone,
      contactEmail: b.contactEmail,
      notifyApp: b.notifyApp,
      notifyPush: b.notifyPush,
      notifyWhatsapp: b.notifyWhatsapp,
    });

    return {
      ...created,
      pushAvailable: pushConfigured(),
      whatsappReady: env.whatsapp.enabled,
    };
  },

  'POST /ai/assistant': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('ai-spam', ip, 40, 3600);

    const reqSchema = z.object({
      message: t.text(2, 600, 'Mesaj'),
      history: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(800),
      })).max(8).default([]),
    });
    const { message, history } = await body(reqSchema);

    // 1. Katman: Kibar selamlaşma / "selam nasılsın" / site özellikleri sorusu -> 0 token & kota düşmeden kurumsal karşılama + 10 benzersiz özellik
    const alreadyIntroducedFeatures = history.some(
      (h) => h.role === 'assistant' && h.text.includes('10 taş gibi özelliğimiz'),
    );
    const greetingReply = buildCorporateGreetingReply(message, {
      firstName: u?.firstName ?? null,
      alreadyIntroducedFeatures,
    });
    if (greetingReply) {
      const quota = await getAiQuotaStatus(u?.id ?? null, ip);
      return {
        reply: greetingReply,
        cards: [],
        totalMatched: 0,
        searchHref: '/ilanlar',
        requestHref: '/talep',
        prompts: DEFAULT_PROMPTS,
        model: 'kurumsal-karsilama',
        watchDraft: null,
        createdWatch: null,
        quota,
      } satisfies AssistantResponse;
    }

    // 2. Katman: Sıfır token alan güvenlik duvarı (kod yazma, debug, ödev, araç dışı sohbet API'ye gitmeden kesilir)
    const topic = classifyAiTopic(message, { hasVehicleContext: history.length > 0 });
    if (!topic.allowed) {
      const quota = await getAiQuotaStatus(u?.id ?? null, ip);
      return {
        reply: topic.message,
        cards: [],
        totalMatched: 0,
        searchHref: '/ilanlar',
        requestHref: '/talep',
        prompts: DEFAULT_PROMPTS,
        model: 'alan-kilidi',
        watchDraft: null,
        createdWatch: null,
        quota,
        offTopic: true,
      } satisfies AssistantResponse;
    }

    // 2. Katman: Günlük ücretsiz 3 soru sınırı (veritabanı destekli, IP + üye kilidi)
    const quota = await consumeAiQuota(u?.id ?? null, ip);

    const counts = await categoryCounts();
    const totalLive = Object.values(counts).reduce((a, b) => a + b, 0);
    const activeCatSummary = Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([slug, n]) => `${getCategory(slug)?.short ?? slug}: ${n}`)
      .join(', ');

    const combinedContextText = [...history.filter((h) => h.role === 'user').slice(-2).map((h) => h.text), message].join(' ');
    let activeQuery = understand(message).query;
    let exactRes = await searchListings(activeQuery, { facets: false, size: 6 });
    let relaxedUsed = false;
    let cards: AssistantCard[] = exactRes.items.map(toCard);
    let totalMatched = exactRes.total;
    let createdWatch: CreatedWatchInfo | null = null;

    const executeSearch = async (args: ToolArgs) => {
      activeQuery = buildQueryFromToolArgs(args, message);
      exactRes = await searchListings(activeQuery, { facets: false, size: 6 });
      totalMatched = exactRes.total;
      cards = exactRes.items.map(toCard);
      relaxedUsed = false;

      let relaxedItems: AssistantCard[] = [];
      if (exactRes.total === 0 && totalLive > 0) {
        const broader: Query = {
          ...emptyQuery(),
          category: activeQuery.category,
          realm: activeQuery.realm,
          brands: activeQuery.brands,
          ranges: activeQuery.ranges.fiyat
            ? { fiyat: [null, activeQuery.ranges.fiyat[1] ? Math.round(activeQuery.ranges.fiyat[1] * 1.2) : null] }
            : {},
        };
        const broadRes = await searchListings(broader, { facets: false, size: 4 });
        if (broadRes.items.length) {
          relaxedItems = broadRes.items.map(toCard);
          cards = relaxedItems;
          relaxedUsed = true;
        } else {
          const latestAny = await searchListings(emptyQuery(), { facets: false, size: 4 });
          relaxedItems = latestAny.items.map(toCard);
          cards = relaxedItems;
          relaxedUsed = relaxedItems.length > 0;
        }
      }

      return {
        sitedeki_toplam_canli_ilan: totalLive,
        tam_eslesen_ilan_sayisi: exactRes.total,
        tam_eslesen_araclar: exactRes.items.map((l) => ({
          id: l.id,
          baslik: l.title,
          marka: l.brandName,
          seri: l.seriesName,
          yil: l.year,
          fiyat: formatPrice(l.price),
          km: l.usage,
          renk: l.attrs.renk ? optLabel(getAttr('renk'), l.attrs.renk) : null,
          yakit: l.attrs.yakit ? optLabel(getAttr('yakit'), l.attrs.yakit) : null,
          vites: l.attrs.vites ? optLabel(getAttr('vites'), l.attrs.vites) : null,
          il: provinceName(l.city),
        })),
        yakin_alternatifler: relaxedUsed ? relaxedItems.map((c) => ({
          id: c.id,
          baslik: c.title,
          yil: c.year,
          fiyat: c.priceText,
          km: c.usageText,
          renk: c.colorText,
          il: c.cityText,
        })) : [],
      };
    };

    const executeSaveAlarm = async (args: SaveAlarmArgs) => {
      activeQuery = buildQueryFromToolArgs(args, combinedContextText);
      const draft = queryToWatchDraft(activeQuery);
      createdWatch = await persistVehicleWatch({
        userId: u?.id ?? null,
        userFullName: u ? `${u.firstName} ${u.lastName}`.trim() : '',
        userEmail: u?.email ?? '',
        userPhone: u?.phone ?? null,
        draft,
        notes: args.musteri_notu || message,
        contactPhone: args.telefon,
        notifyApp: true,
        notifyPush: true,
        notifyWhatsapp: Boolean(args.whatsapp_bildirimi || args.telefon),
      });
      return {
        kaydedildi: true,
        takip_no: createdWatch.id,
        ozet: createdWatch.summary,
      };
    };

    let reply = '';
    let usedModel = 'yerel-akilli-arama';

    if (aiConfigured()) {
      try {
        const sys = buildSystemInstruction(totalLive, activeCatSummary);
        const contextText = history.length
          ? `Önceki konuşma özeti:\n${history.slice(-6).map((h) => `${h.role === 'user' ? 'Müşteri' : 'Asistan'}: ${h.text}`).join('\n')}\n\nMüşterinin yeni mesajı: ${message}`
          : message;

        const first = await runEconomicAi({
          system: sys,
          prompt: contextText,
          tools: [SEARCH_TOOL, SAVE_ALARM_TOOL],
          maxTokens: 450,
        });
        usedModel = first.model;

        if (first.toolCalls.length > 0) {
          const toolOutputs = [];
          for (const step of first.toolCalls) {
            if (step.name === 'arac_alarmi_kaydet') {
              const payload = await executeSaveAlarm(step.arguments as SaveAlarmArgs);
              toolOutputs.push({ tool: step.name, payload });
            } else {
              const payload = await executeSearch(step.arguments as ToolArgs);
              toolOutputs.push({ tool: step.name, payload });
            }
          }
          const second = await runEconomicAi({
            system: sys,
            prompt: [
              contextText,
              `Canlı işlem sonucu (JSON): ${JSON.stringify(toolOutputs)}`,
              'Bu canlı sonuca göre müşteriye net, dürüst ve yardımcı Türkçe yanıtını ver (yıldız işareti kullanma).',
            ].join('\n\n'),
            maxTokens: 420,
          });
          usedModel = second.model;
          reply = second.text.replace(/\*\*/g, '').trim();
        } else {
          await executeSearch({});
          reply = first.text.replace(/\*\*/g, '').trim();
        }
      } catch {
        await executeSearch({});
      }
    } else {
      await executeSearch({});
    }

    if (!reply) {
      if (createdWatch) {
        const cw: CreatedWatchInfo = createdWatch;
        reply = `Notunu #${cw.id} numarasıyla kaydettim (${cw.summary}). İstediğin kriterlerde bir araç ilana düştüğü an sana "Evet! İstediğiniz araç şu an ilanlarda" bildirimi göndereceğim.`;
      } else if (totalMatched > 0) {
        reply = `İstediğin kriterlere uygun ${totalMatched} adet yayında araç buldum ve hemen aşağıda listeledim. Ayrıca yeni araç düştüğünde de bildirim almak istersen aşağıdaki bildirim kutusunu açabilirsin.`;
      } else if (relaxedUsed && cards.length > 0) {
        reply = `Tam yazdığın tüm filtrelerle birebir eşleşen bir ilan şu an yok; ancak en yakın ${cards.length} aracı aşağıya getirdim. Hemen aşağıdaki kutudan not bırakırsan tam istediğin araç ilana düştüğü an sana bildirim gönderirim.`;
      } else {
        reply = 'Şu an sitemizde bu kriterlere uygun yayında araç bulunmuyor. İstersen hemen not bırakalım; istediğin araç sisteme girdiği anda uygulamadan ve telefonundan "Evet! İstediğiniz araç şu an ilanlarda" bildirimi gönderelim. Bildirim bırakmamızı ister misin?';
      }
    }

    const watchDraft = queryToWatchDraft(activeQuery);
    const searchHref = queryHref(activeQuery);
    const reqParams = new URLSearchParams();
    if (activeQuery.category) reqParams.set('kategori', activeQuery.category);
    const requestHref = reqParams.toString() ? `/talep?${reqParams.toString()}` : '/talep';

    return {
      reply,
      cards,
      totalMatched,
      searchHref,
      requestHref,
      prompts: DEFAULT_PROMPTS,
      model: usedModel,
      watchDraft,
      createdWatch,
      quota,
    } satisfies AssistantResponse;
  },

  // ——— 2. Özellik: Ekspertiz Raporu Fotoğrafından Otomatik Boya-Değişen İşaretleme
  'POST /ai/expertise': async ({ req }) => {
    const u = await requireUser();
    await limit('ai-ekspertiz', u.id, 30, 3600);
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length || buf.length > 4_400_000) bad('Ekspertiz fotoğrafı 4 MB’tan küçük olmalı.');
    const contentType = (req.headers.get('content-type') ?? 'image/jpeg').split(';')[0]!.trim();
    const mime = /^image\/(jpeg|jpg|png|webp)$/i.test(contentType) ? contentType : 'image/jpeg';
    return analyzeExpertiseReport(buf, mime);
  },

  // ——— 3. Özellik: İlan Sayfasında "Bu Araba Alınır mı?" Yapay Zekâ Eksper Özeti
  'POST /ai/analyze-listing/:id': async ({ p }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await consumeAiQuota(u?.id ?? null, ip);
    const id = Number(p.id) || 0;
    const l = await getListing(id);
    if (!l) return notFound('İlan bulunamadı.');

    const rating = await rateListing(l);
    const card = clarity(l);
    const pSum = panelSummary(l.panels) ?? 'Boya-değişen beyanı girilmemiş';
    const cat = getCategory(l.category);
    const age = Math.max(1, new Date().getFullYear() - (l.year || new Date().getFullYear()));
    const kmPerYear = l.usage !== null ? Math.round(l.usage / age) : null;

    const contextPayload = {
      baslik: l.title,
      kategori: cat?.name ?? l.category,
      marka: l.brandName,
      seri: l.seriesName,
      model: l.modelName,
      yil: l.year,
      fiyat: formatPrice(l.price),
      acil_satilik: Boolean(l.isUrgent),
      kullanim: l.usage !== null ? `${nf.format(l.usage)} ${cat?.usage ?? 'km'}` : 'Belirtilmemiş',
      yillik_ortalama_km: kmPerYear,
      sehir: `${l.district}, ${provinceName(l.city)}`,
      yakit: l.attrs.yakit ? optLabel(getAttr('yakit'), l.attrs.yakit) : null,
      vites: l.attrs.vites ? optLabel(getAttr('vites'), l.attrs.vites) : null,
      renk: l.attrs.renk ? optLabel(getAttr('renk'), l.attrs.renk) : null,
      hasar_kaydi: l.attrs.hasar_kaydi ? optLabel(getAttr('hasar_kaydi'), l.attrs.hasar_kaydi) : null,
      hasar_tutari: l.attrs.hasar_tutari ?? null,
      boya_degisen: pSum,
      seffaflik_puani: `${card.score}/100`,
      emsal_degerlendirme: rating.level !== 0
        ? {
            etiket: RATING_LABELS[rating.level],
            fark_yuzde: Math.round(rating.diff * 100),
            emsal_orta: formatPrice(rating.valuation.mid),
            emsal_aralik: `${formatPrice(rating.valuation.low)} - ${formatPrice(rating.valuation.high)}`,
            emsal_sayisi: rating.valuation.count,
          }
        : 'Yeterli emsal yok',
      aciklama: l.description.slice(0, 1200),
    };

    const reviewSchema = {
      type: 'object',
      properties: {
        kararBaslik: { type: 'string' },
        fiyatYorumu: { type: 'string' },
        artilar: { type: 'array', items: { type: 'string' } },
        dikkatEdilecekler: { type: 'array', items: { type: 'string' } },
        saticiyaSorular: { type: 'array', items: { type: 'string' } },
      },
      required: ['kararBaslik', 'fiyatYorumu', 'artilar', 'dikkatEdilecekler', 'saticiyaSorular'],
    } as const;

    if (aiConfigured()) {
      try {
        const { text, model } = await runEconomicAi({
          system: [
            'Sen NeyeBinsem.com platformunun tarafsız, deneyimli ikinci el oto ekspertiz ve alım danışmanısın.',
            'Sana verilen gerçek ilan verilerine ve piyasa emsal verisine bakarak alıcıya dürüst, net, kısa ve pratik bir "Bu Araba Alınır mı?" analizi üret.',
            'Kurallar:',
            '- Yalnızca JSON döndür. Asla ilanda olmayan özellik uydurma.',
            '- kararBaslik: en fazla 70 karakterlik net özet (örn: "Emsaline Göre Avantajlı — Ekspertizle Değerlendirilebilir").',
            '- fiyatYorumu: 2 cümlede fiyat/km/yaş dengesini yorumla.',
            '- artilar: 2-3 kısa madde.',
            '- dikkatEdilecekler: 2-3 kısa madde (bu modelin kronik noktaları, km/yaş oranı, eksik bilgi veya açıklamadaki risk ipuçları).',
            '- saticiyaSorular: alıcının satıcıyı aradığında mutlaka sorması gereken 3 net, pratik soru.',
            STRICT_SYSTEM_BOUNDARY,
          ].join('\n'),
          prompt: `İlan verisi:\n${JSON.stringify(contextPayload)}`,
          jsonSchema: reviewSchema as unknown as Record<string, unknown>,
          maxTokens: 480,
        });
        const raw = text.replace(/```(?:json)?/gi, '').trim();
        const s = raw.indexOf('{');
        const e = raw.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const parsed = JSON.parse(raw.slice(s, e + 1)) as {
            kararBaslik?: string;
            fiyatYorumu?: string;
            artilar?: string[];
            dikkatEdilecekler?: string[];
            saticiyaSorular?: string[];
          };
          if (parsed.kararBaslik && parsed.fiyatYorumu) {
            return {
              kararBaslik: parsed.kararBaslik.slice(0, 120),
              fiyatYorumu: parsed.fiyatYorumu.slice(0, 500),
              artilar: (parsed.artilar ?? []).slice(0, 4).map((x) => String(x).slice(0, 180)),
              dikkatEdilecekler: (parsed.dikkatEdilecekler ?? []).slice(0, 4).map((x) => String(x).slice(0, 180)),
              saticiyaSorular: (parsed.saticiyaSorular ?? []).slice(0, 4).map((x) => String(x).slice(0, 180)),
              model,
            };
          }
        }
      } catch { /* aşağıda deterministik özet üretilir */ }
    }

    const fiyatYorumu =
      rating.level !== 0
        ? `${formatPrice(l.price)} satış fiyatı, sitedeki ${rating.valuation.count} benzer ilanın ortancasına (${formatPrice(rating.valuation.mid)}) göre "${RATING_LABELS[rating.level]}" seviyesinde.`
        : `${l.year} model ${l.brandName} ${l.seriesName} için sitede henüz yeterli emsal olmadığından fiyatın piyasa ortalamasıyla karşılaştırılması önerilir.`;

    return {
      kararBaslik: l.isUrgent
        ? 'Acil Satılık İlan — Yerinde İnceleme ve Ekspertizle Değerlendirilebilir'
        : rating.level === 1 || rating.level === 2
          ? 'Piyasasına Göre Avantajlı Fiyat — Ekspertizle Değerlendirilebilir'
          : 'Detaylı İnceleme ve Ekspertiz Önerilir',
      fiyatYorumu,
      artilar: [
        `Şeffaflık karnesi: ${card.score}/100.`,
        pSum,
        ...(kmPerYear !== null && kmPerYear <= 18_000 ? [`Yıllık ortalama ~${nf.format(kmPerYear)} km kullanım makul düzeyde.`] : []),
      ].slice(0, 3),
      dikkatEdilecekler: [
        ...(l.attrs.hasar_kaydi === 'agir' ? ['Ağır hasar kaydı belirtilmiş; şase, podye ve airbag kontrolü şarttır.'] : []),
        ...(Object.keys(l.panels).length === 0 ? ['Boya-değişen şeması işaretlenmemiş; güncel TSE onaylı ekspertiz yaptırın.'] : []),
        'Aracı görmeden kapora göndermeyin, ödemeyi noterde güvenli ödeme ile yapın.',
      ].slice(0, 3),
      saticiyaSorular: [
        'Triger kayışı/zinciri, baskı balata ve son periyodik bakım ne zaman yapıldı?',
        'Şase, podye, direkler ve airbaglerde herhangi bir işlem veya tramer kaydı var mı?',
        'Bağımsız oto ekspertize birlikte gidip aracı gösterebilir miyiz?',
      ],
      model: 'yerel-eksper-ozeti',
    };
  },

  // ——— 5. Özellik: "Hangisini Alayım?" Yapay Zekâ Karşılaştırma Karar Asistanı
  'POST /ai/compare': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await consumeAiQuota(u?.id ?? null, ip);
    const { ids } = await body(z.object({
      ids: z.array(z.number().int().positive()).min(2, 'Karşılaştırmak için en az 2 ilan seç.').max(4),
    }));
    const list = await byIds(ids);
    if (list.length < 2) bad('Karşılaştırmak için en az 2 yayında ilan gerekli.');

    const enriched = await Promise.all(
      list.map(async (l) => {
        const r = await rateListing(l);
        const c = clarity(l);
        return {
          id: l.id,
          baslik: l.title,
          marka_seri: `${l.brandName} ${l.seriesName}`,
          yil: l.year,
          fiyat: formatPrice(l.price),
          fiyat_sayi: l.price,
          acil_satilik: Boolean(l.isUrgent),
          km: l.usage,
          yakit: l.attrs.yakit ? optLabel(getAttr('yakit'), l.attrs.yakit) : null,
          vites: l.attrs.vites ? optLabel(getAttr('vites'), l.attrs.vites) : null,
          boya: panelSummary(l.panels) ?? 'Belirtilmemiş',
          sehir: provinceName(l.city),
          seffaflik: c.score,
          fiyat_derecesi: r.level > 0 ? RATING_LABELS[r.level] : 'Emsal yok',
        };
      }),
    );

    const cmpSchema = {
      type: 'object',
      properties: {
        ozetKarar: { type: 'string' },
        kazananId: { type: ['integer', 'null'] },
        karsilastirma: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              baslik: { type: 'string' },
              arti: { type: 'string' },
              eksi: { type: 'string' },
              kimIcinUygun: { type: 'string' },
            },
            required: ['id', 'baslik', 'arti', 'eksi', 'kimIcinUygun'],
          },
        },
        senaryolar: {
          type: 'object',
          properties: {
            sehirIciVeEkonomi: { type: 'string' },
            uzunYolVeAile: { type: 'string' },
            hizliIkinciElSatis: { type: 'string' },
          },
          required: ['sehirIciVeEkonomi', 'uzunYolVeAile', 'hizliIkinciElSatis'],
        },
      },
      required: ['ozetKarar', 'karsilastirma', 'senaryolar'],
    } as const;

    if (aiConfigured()) {
      try {
        const { text, model } = await runEconomicAi({
          system: [
            'Sen NeyeBinsem.com "Hangisini Alayım?" Yapay Zekâ Karşılaştırma Danışmanısın.',
            'Sana verilen 2-4 gerçek araç ilanını fiyat/performans, km/yaş dengesi, yakıt ekonomisi, bakım/parça maliyeti ve Türkiye ikinci el piyasasında hızlı satılabilirlik açısından kıyasla.',
            'Yalnızca geçerli JSON döndür. Kısa, tarafsız ve alıcının kararını netleştiren Türkçe cümleler kur.',
            STRICT_SYSTEM_BOUNDARY,
          ].join('\n'),
          prompt: `Karşılaştırılacak araçlar:\n${JSON.stringify(enriched)}`,
          jsonSchema: cmpSchema as unknown as Record<string, unknown>,
          maxTokens: 520,
        });
        const raw = text.replace(/```(?:json)?/gi, '').trim();
        const s = raw.indexOf('{');
        const e = raw.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const parsed = JSON.parse(raw.slice(s, e + 1)) as {
            ozetKarar?: string;
            kazananId?: number | null;
            karsilastirma?: { id: number; baslik: string; arti: string; eksi: string; kimIcinUygun: string }[];
            senaryolar?: { sehirIciVeEkonomi: string; uzunYolVeAile: string; hizliIkinciElSatis: string };
          };
          if (parsed.ozetKarar && Array.isArray(parsed.karsilastirma) && parsed.senaryolar) {
            return {
              ozetKarar: parsed.ozetKarar,
              kazananId: typeof parsed.kazananId === 'number' && list.some((x) => x.id === parsed.kazananId) ? parsed.kazananId : null,
              karsilastirma: parsed.karsilastirma,
              senaryolar: parsed.senaryolar,
              model,
            };
          }
        }
      } catch { /* yerel deterministik karşılaştırmaya düş */ }
    }

    const sortedByValue = [...enriched].sort((a, b) => (a.fiyat_sayi / Math.max(1, a.yil - 1990)) - (b.fiyat_sayi / Math.max(1, b.yil - 1990)));
    const winner = sortedByValue[0]!;
    const cheapest = [...enriched].sort((a, b) => a.fiyat_sayi - b.fiyat_sayi)[0]!;
    const newest = [...enriched].sort((a, b) => b.yil - a.yil || (a.km ?? 9e9) - (b.km ?? 9e9))[0]!;
    return {
      ozetKarar: `Fiyat ve model yılı dengesinde ${winner.baslik} (${winner.fiyat}) bir adım önde görünüyor.`,
      kazananId: winner.id,
      karsilastirma: enriched.map((x) => ({
        id: x.id,
        baslik: x.baslik,
        arti: `${x.yil} model · ${x.fiyat} · Şeffaflık ${x.seffaflik}/100`,
        eksi: x.boya === 'Belirtilmemiş' ? 'Boya-değişen beyanı eksik, ekspertiz gerektirir.' : `Boya durumu: ${x.boya}`,
        kimIcinUygun: x.id === cheapest.id ? 'Bütçe odaklı alıcılar için' : x.id === newest.id ? 'Daha yeni model ve düşük km arayanlar için' : 'Dengeli kullanım arayanlar için',
      })),
      senaryolar: {
        sehirIciVeEkonomi: `${cheapest.baslik} daha erişilebilir fiyat avantajıyla bütçe dostu.`,
        uzunYolVeAile: `${newest.baslik} daha güncel model yılıyla uzun vadeli kullanıma uygun.`,
        hizliIkinciElSatis: `Türkiye piyasasında şeffaflık puanı yüksek ve temiz kayıtlı olan ilan her zaman daha hızlı satılır.`,
      },
      model: 'yerel-kiyas-motoru',
    };
  },

  // ——— 4. Özellik: Fırsat Radarı — Piyasanın Altında veya Acil Satılık Araç Düşünce Anlık Bildir
  'POST /ai/radar': async ({ body }) => {
    const u = await currentUser();
    const { ip } = await requestInfo();
    await limit('ai-radar', ip, 20, 3600);
    const b = await body(z.object({
      category: z.string().max(40).default(''),
      brand: z.string().max(80).default(''),
      city: z.number().int().min(1).max(81).nullable().optional(),
      budgetMax: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
      minDiscountPct: z.number().int().min(5).max(40).default(10),
    }));

    const cat = b.category ? getCategory(b.category) : null;
    const catSlug = cat?.slug ?? '';
    const realm = cat?.realm ?? 'kara';
    const cityLabel = b.city ? provinceName(b.city) : 'Tüm Türkiye';
    const budgetLabel = b.budgetMax && b.budgetMax > 0 ? `${formatPrice(b.budgetMax)} altı` : 'Tüm bütçeler';
    const summary = [
      `Piyasanın %${b.minDiscountPct}+ altı & Acil Satılık`,
      cat?.short ?? 'Tüm taşıtlar',
      budgetLabel,
      cityLabel,
    ].join(' · ');

    const [row] = await sql`
      INSERT INTO buyer_requests (
        user_id, realm, category, brand, brand_name, budget_max, city,
        notes, contact_name, contact_email, notify_app, notify_push, notify_whatsapp,
        source, radar_discount_pct
      ) VALUES (
        ${u?.id ?? null}, ${realm}, ${catSlug}, ${b.brand}, ${b.brand},
        ${b.budgetMax ?? null}, ${b.city ?? null},
        ${`Fırsat Radarı: ${summary}`},
        ${u ? `${u.firstName} ${u.lastName}`.trim() : 'Fırsat Radarı Abonesi'},
        ${u?.email ?? ''},
        true, true, false,
        'radar', ${b.minDiscountPct}
      )
      RETURNING id
    `;
    const id = Number(row!.id);
    await audit(u?.id ?? null, 'firsat-radari', 'buyer_request', id, { summary, minDiscountPct: b.minDiscountPct });
    return { id, summary, minDiscountPct: b.minDiscountPct };
  },

  // ——— Sohbetten Kullanıcının Profilinde İlan Hazırlama ("Benim Yerime İlan Paylaş")
  'POST /ai/chat-publish': async ({ body }) => {
    const u = await requireUser();
    const { ip } = await requestInfo();
    await consumePublishAiQuota(u.id, ip);

    const draftSchema = z.object({
      category: z.string().max(40).default('otomobil'),
      brand: z.string().max(80).default(''),
      series: z.string().max(80).default(''),
      brandName: z.string().max(80).default(''),
      seriesName: z.string().max(80).default(''),
      year: z.number().int().min(1900).max(2100).nullable().default(null),
      usage: z.number().int().min(0).max(5_000_000).nullable().default(null),
      price: z.number().int().min(0).max(100_000_000_000).nullable().default(null),
      city: z.number().int().min(0).max(81).default(0),
      district: z.string().max(60).default(''),
      title: z.string().max(90).default(''),
      description: z.string().max(5000).default(''),
      attrs: z.record(z.string(), z.unknown()).default({}),
      panels: z.record(z.string(), z.string()).default({}),
      isUrgent: z.boolean().default(false),
      photoCount: z.number().int().min(0).max(50).default(0),
    });

    const b = await body(z.object({
      message: z.string().trim().max(1500).default(''),
      draft: draftSchema,
    }));

    if (b.message) {
      const topic = classifyAiTopic(b.message, { publishMode: true });
      if (!topic.allowed) {
        return {
          reply: topic.message,
          draft: b.draft,
          missing: [] as string[],
          readyToPublish: false,
          wantsPublish: false,
          model: 'alan-kilidi',
        };
      }
    }

    const cur = { ...b.draft, attrs: { ...b.draft.attrs }, panels: cleanPanels(b.draft.panels) };
    const f = b.message ? parseListingFacts('', b.message).facts : {};
    const foldMsg = fold(b.message);
    const wantsPublish = /\b(yayinla|paylas|onayla|evet yayinla|yukle gitsin|tamam paylas)\b/i.test(foldMsg);

    // 1) Yerel kural çıkarımı
    if (f.category && !cur.brand) cur.category = f.category;
    if (f.brand) {
      cur.brand = f.brand;
      cur.brandName = f.brandName ?? cur.brandName;
    }
    if (f.series) {
      cur.series = f.series;
      cur.seriesName = f.seriesName ?? cur.seriesName;
    }
    if (f.year) cur.year = f.year;
    if (f.km !== undefined) cur.usage = f.km;
    if (f.price !== undefined) cur.price = f.price;
    if (f.city) {
      cur.city = f.city;
      if (f.district) cur.district = f.district;
    }
    if (f.fuel) cur.attrs.yakit = f.fuel;
    if (f.gear) cur.attrs.vites = f.gear;
    if (f.color) cur.attrs.renk = f.color;
    if (f.body) cur.attrs.kasa = f.body;
    if (/\bacil\b/i.test(foldMsg)) cur.isUrgent = true;
    if (/\bboyasiz\b/i.test(foldMsg) && /\bdegisensiz\b/i.test(foldMsg) && Object.keys(cur.panels).length === 0) {
      cur.panels = cleanPanels({
        kaput: 'orijinal', tavan: 'orijinal', bagaj: 'orijinal',
        'sol-on-camurluk': 'orijinal', 'sol-on-kapi': 'orijinal', 'sol-arka-kapi': 'orijinal', 'sol-arka-camurluk': 'orijinal',
        'sag-on-camurluk': 'orijinal', 'sag-on-kapi': 'orijinal', 'sag-arka-kapi': 'orijinal', 'sag-arka-camurluk': 'orijinal',
      });
    }

    // 2) DeepSeek Flash / Gemini Flash-Lite ile yapısal zenginleştirme ve profesyonel ilan metni
    let usedModel = 'yerel-ilan-asistani';
    const extractSchema = {
      type: 'object',
      properties: {
        marka: { type: ['string', 'null'] },
        seri: { type: ['string', 'null'] },
        yil: { type: ['integer', 'null'] },
        km: { type: ['integer', 'null'] },
        fiyat: { type: ['integer', 'null'] },
        il: { type: ['string', 'null'] },
        ilce: { type: ['string', 'null'] },
        yakit: { type: ['string', 'null'] },
        vites: { type: ['string', 'null'] },
        renk: { type: ['string', 'null'] },
        kasa: { type: ['string', 'null'] },
        acil_satilik: { type: ['boolean', 'null'] },
        baslik: { type: ['string', 'null'] },
        aciklama: { type: ['string', 'null'] },
      },
    } as const;

    if (aiConfigured() && b.message.length >= 3) {
      try {
        const { text, model } = await runEconomicAi({
          system: [
            `Sen NeyeBinsem.com'da satıcı (${u.firstName}) adına ilan hazırlayan yapay zekâ asistanısın.`,
            'Kullanıcının yeni mesajı ve mevcut taslaktaki bilgileri birleştirerek YALNIZCA geçerli JSON döndür.',
            'Kurallar:',
            '- "940 bin" -> 940000, "1.2 milyon" -> 1200000 tam sayı yap.',
            '- Kullanıcının yazmadığı veya taslakta olmayan km, fiyat, hasarsızlık bilgilerini ASLA uydurma (null bırak).',
            '- Telefon numarası, link veya yasaklı reklam ifadesi yazma.',
            '- "baslik": temiz, gerçekçi, 15-85 karakter Türkçe ilan başlığı.',
            '- "aciklama": verilen gerçek bilgileri (boya/ekspertiz durumu, km, bakım, acil satılık notu vb.) içeren en az 60 karakterlik doğal, güven veren Türkçe ilan açıklaması.',
            STRICT_SYSTEM_BOUNDARY,
          ].join('\n'),
          prompt: `Mevcut taslak:\n${JSON.stringify({
            marka: cur.brandName || cur.brand,
            seri: cur.seriesName || cur.series,
            yil: cur.year,
            km: cur.usage,
            fiyat: cur.price,
            il: cur.city ? provinceName(cur.city) : null,
            ilce: cur.district || null,
            ozellikler: cur.attrs,
            boya_ozeti: panelSummary(cur.panels),
            acil_satilik: cur.isUrgent,
            mevcut_aciklama: cur.description,
          })}\n\nSatıcının yeni mesajı: ${b.message}`,
          jsonSchema: extractSchema as unknown as Record<string, unknown>,
          maxTokens: 460,
        });
        usedModel = model;
        const raw = text.replace(/```(?:json)?/gi, '').trim();
        const s = raw.indexOf('{');
        const e = raw.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const j = JSON.parse(raw.slice(s, e + 1)) as Record<string, unknown>;
          if (typeof j.marka === 'string' && j.marka.trim()) {
            const m = matchCatalog(j.marka, typeof j.seri === 'string' ? j.seri : cur.seriesName || null, cur.category || null);
            if (m) {
              if (m.category) cur.category = m.category;
              cur.brand = m.brand;
              cur.brandName = m.brandName;
              if (m.series) {
                cur.series = m.series;
                cur.seriesName = m.seriesName ?? m.series;
              }
            }
          }
          if (typeof j.yil === 'number' && j.yil >= 1950 && j.yil <= new Date().getFullYear() + 1) cur.year = Math.round(j.yil);
          if (typeof j.km === 'number' && j.km >= 0 && j.km <= 3_000_000) cur.usage = Math.round(j.km);
          if (typeof j.fiyat === 'number' && j.fiyat >= 100 && j.fiyat <= 100_000_000_000) cur.price = Math.round(j.fiyat);
          if (typeof j.il === 'string' && j.il.trim()) {
            const prov = PROVINCES_AZ.find((x) => fold(x.name) === fold(j.il as string));
            if (prov) {
              cur.city = prov.code;
              if (typeof j.ilce === 'string' && j.ilce.trim()) {
                const dist = prov.districts.find((d) => fold(d) === fold(j.ilce as string));
                if (dist) cur.district = dist;
              }
            }
          }
          if (typeof j.ilce === 'string' && j.ilce.trim() && cur.city) {
            const prov = getProvince(cur.city);
            const dist = prov?.districts.find((d) => fold(d) === fold(j.ilce as string));
            if (dist) cur.district = dist;
          }
          for (const [k, attrKey] of [['yakit', 'yakit'], ['vites', 'vites'], ['kasa', 'kasa']] as const) {
            if (typeof j[k] !== 'string' || !j[k]) continue;
            const hit = getAttr(attrKey)?.options?.find(([slug, lbl]) => slug === fold(j[k] as string) || fold(lbl) === fold(j[k] as string));
            if (hit) cur.attrs[attrKey] = hit[0];
          }
          if (typeof j.renk === 'string' && j.renk.trim()) {
            const hit = COLORS.find(([slug, lbl]) => slug === fold(j.renk as string) || fold(lbl) === fold(j.renk as string));
            if (hit) cur.attrs.renk = hit[0];
          }
          if (j.acil_satilik === true) cur.isUrgent = true;
          if (typeof j.baslik === 'string' && j.baslik.trim().length >= 10) cur.title = j.baslik.trim().slice(0, 90);
          if (typeof j.aciklama === 'string' && j.aciklama.trim().length >= 45) cur.description = j.aciklama.trim().slice(0, 4000);
        }
      } catch { /* yerel çıkarımla devam et */ }
    }

    // İl seçilip ilçe boş kaldıysa ilin ilk merkez/varsayılan ilçesini değil, kullanıcıdan ilçe iste; ama mesajda ilçe varsa yakala
    if (cur.city && !cur.district && b.message) {
      const prov = getProvince(cur.city);
      const hitDist = prov?.districts.find((d) => foldMsg.includes(fold(d)));
      if (hitDist) cur.district = hitDist;
    }

    // Başlık & açıklama hâlâ eksikse gerçek alanlardan temizce üret
    if ((!cur.title || cur.title.length < 10) && cur.year && (cur.brandName || cur.seriesName)) {
      cur.title = suggestTitle({ brandName: cur.brandName || cur.brand, seriesName: cur.seriesName || cur.series, year: cur.year }).slice(0, 90);
    }
    if (cur.description.trim().length < 40 && (cur.brandName || cur.seriesName)) {
      const pSum = panelSummary(cur.panels);
      const parts = [
        cur.year ? `${cur.year} model` : '',
        cur.brandName || cur.brand,
        cur.seriesName || cur.series,
        cur.usage !== null ? `${nf.format(cur.usage)} km` : '',
        cur.city ? `${cur.district ? `${cur.district}, ` : ''}${provinceName(cur.city)}` : '',
      ].filter(Boolean).join(' ');
      const extra = b.message && !wantsPublish ? ` ${b.message.replace(/(?:\+?90|0)?\s*5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g, '').trim()}` : '';
      cur.description = `${parts} aracım${cur.isUrgent ? ' acil' : ''} satılıktır.${pSum ? ` Ekspertiz/boya durumu: ${pSum}.` : ''}${extra} Ciddi alıcılar NeyeBinsem.com üzerinden mesajla ulaşabilir.`.trim().slice(0, 4000);
    }

    const cat = getCategory(cur.category) ?? getCategory('otomobil')!;
    cur.category = cat.slug;
    const missing: string[] = [];
    if (cur.photoCount < 1) missing.push('en az 1 araç fotoğrafı');
    if (!cur.brand || !cur.series) missing.push('marka ve model/seri');
    if (!cur.year) missing.push('model yılı');
    if (cat.usage === 'km' && cur.usage === null) missing.push('kilometre (km)');
    if (!cur.price || cur.price < 100) missing.push('satış fiyatı (TL)');
    if (!cur.city || !cur.district) missing.push('il ve ilçe');

    const readyToPublish = missing.length === 0;
    const summaryText = [
      cur.year,
      cur.brandName || cur.brand,
      cur.seriesName || cur.series,
      cur.price ? formatPrice(cur.price) : null,
      cur.usage !== null ? `${nf.format(cur.usage)} ${cat.usage}` : null,
      cur.city ? [cur.district, provinceName(cur.city)].filter(Boolean).join(', ') : null,
      panelSummary(cur.panels),
      cur.isUrgent ? 'ACİL SATILIK' : null,
    ].filter(Boolean).join(' · ');

    const reply = readyToPublish
      ? `Harika ${u.firstName}! İlanını eksiksiz hazırladım (${summaryText}). Hemen aşağıdaki önizlemeyi kontrol edip “Evet, Profilimde Yayınla” düğmesine dokunursan (veya “Yayınla” yazarsan) senin adına yayına alacağım.`
      : `Bilgileri işledim${summaryText ? ` (${summaryText})` : ''}. İlanını profilinde yayınlayabilmem için sadece şunlar eksik: ${missing.join(', ')}. Bunları yazman veya fotoğraf eklemen yeterli!`;

    return {
      reply,
      draft: cur,
      missing,
      readyToPublish,
      wantsPublish: readyToPublish && wantsPublish,
      model: usedModel,
    };
  },
};
