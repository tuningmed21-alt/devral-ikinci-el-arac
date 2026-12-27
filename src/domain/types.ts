import type { Attrs, PanelMap } from './attributes';

export type SellerType = 'bireysel' | 'galeri' | 'yetkili';
export const SELLER_TYPES: Record<SellerType, string> = { bireysel: 'Sahibinden', galeri: 'Galeriden', yetkili: 'Yetkili bayiden' };

export type Verification = 'dogrulandi' | 'gerekmez' | 'beklemede' | 'ornek';
export type ListingStatus = 'taslak' | 'incelemede' | 'yayinda' | 'reddedildi' | 'durduruldu' | 'satildi' | 'suresi-doldu' | 'kaldirildi';
export const STATUS_LABEL: Record<ListingStatus, string> = {
  taslak: 'Taslak', incelemede: 'İncelemede', yayinda: 'Yayında', reddedildi: 'Düzeltme bekliyor', durduruldu: 'Yayını durduruldu',
  satildi: 'Satıldı', 'suresi-doldu': 'Süresi doldu', kaldirildi: 'Kaldırıldı',
};

/** Veritabanındaki ham durumu, süresi dolmuş canlı ilanın kullanıcıya gösterilen durumuna çevirir. */
export function effectiveListingStatus(status: ListingStatus, expiresAt: string | Date | null | undefined, now = Date.now()): ListingStatus {
  if (status === 'yayinda' && expiresAt) {
    const until = new Date(expiresAt as string).getTime();
    if (Number.isFinite(until) && until <= now) return 'suresi-doldu';
  }
  return status;
}

export type Photo = { id: string; url: string; thumb: string; alt: string; angleTag?: string | null; masked?: boolean; version?: number };
export type Change = { at: string; field: 'price' | 'usage'; from: number; to: number };
export type Seller = {
  id: string; name: string; type: SellerType; since: string; phoneVerified: boolean; identityVerified: boolean;
  dealer?: { slug: string; name: string; licenseNo: string };
};

export type MeritKey = 'en-uygun-fiyat' | 'sinifinin-en-temizi' | 'sinifinin-en-dolusu';
export type MeritBadge = {
  key: MeritKey;
  label: string;
  detail: string;
};

export type Listing = {
  id: number; category: string; brand: string; series: string; model: string | null;
  brandName: string; seriesName: string; modelName: string | null;
  title: string; description: string; price: number; year: number; usage: number | null;
  city: number; district: string; attrs: Attrs; panels: PanelMap; photos: Photo[];
  seller: Seller; verification: Verification; status: ListingStatus; plate?: string | null;
  createdAt: string; publishedAt: string | null; expiresAt: string | null;
  changes: Change[]; views: number; favorites: number; isSample: boolean; isUrgent?: boolean; dealStage?: 'acik' | 'gorusme_suruyor'; rejectReason?: string | null;
  merits?: MeritBadge[];
};
export type Facets = Record<string, Record<string, number>>;
export type SearchResult = { items: Listing[]; total: number; page: number; pages: number; facets: Facets };

export type Dealer = {
  id: string; slug: string; tradeName: string; legalName: string; licenseNo: string; taxNo?: string; city: number; district: string; address: string; phone: string; about: string;
  type: 'galeri' | 'yetkili'; status: 'beklemede' | 'onayli' | 'reddedildi' | 'askida'; licenseCheckedAt: string | null; since: string; listingCount?: number; followed?: boolean; note?: string | null;
};
export type User = {
  id: string; firstName: string; lastName: string; email: string; phone: string | null; role: 'user' | 'moderator' | 'admin';
  emailVerified: boolean; phoneVerified: boolean; identityVerified: boolean; showFullName: boolean; marketing: boolean;
  avatarUrl?: string | null; hasGoogle?: boolean; hasPassword?: boolean;
  dealer: Dealer | null; createdAt: string;
};
export type BuyerRequest = {
  id: number; realm: 'kara' | 'deniz'; category: string; brand: string; series: string; brandName: string; seriesName: string;
  yearMin: number | null; yearMax: number | null; budgetMax: number | null; kmMax: number | null; fuel: string; gear: string;
  city: number | null; district: string; notes: string; contactName: string; contactPhone: string; contactEmail: string;
  status: 'acik' | 'eslesti' | 'kapandi'; createdAt: string;
};
export type Visit = { at: string; place: string; status: 'onerildi' | 'kabul' | 'red' };
export type Message = { id: string; mine: boolean; body: string; at: string; warn: boolean; visit?: Visit | null; isAiAssistant?: boolean };
export type Thread = { id: string; listing: Pick<Listing, 'id' | 'title' | 'price' | 'status'> & { thumb: string }; other: string; role: 'alici' | 'satici'; last: string; at: string; unread: number; blocked: boolean };
export type SavedSearch = { id: string; name: string; query: string; notify: boolean; createdAt: string; newCount: number };
export type Notice = { id: string; title: string; body: string; href: string | null; at: string; read: boolean };
export type GarageDates = { muayene?: string; sigorta?: string; kasko?: string; bakim?: string };
export type GarageVehicle = { id: string; category: string; brand: string; series: string; model: string | null; brandName: string; seriesName: string; year: number; usage: number | null; attrs: Attrs; nickname: string; dates: GarageDates; openToOffers?: boolean; offerShareFields?: { brandSeries: boolean; year: boolean; usage: boolean; region: boolean }; city?: number | null; minExpectedPrice?: number | null; qaOptIn?: boolean };
export type Comparable = { id: number; title: string; price: number; year: number; usage: number | null; city: number };
export type Valuation = { low: number; mid: number; high: number; count: number; comparables: Comparable[] };
export type PriceRating = { level: 1 | 2 | 3 | 4 | 5; label: string; diff: number; valuation: Valuation } | { level: 0; reason: string };

export const REPORT_REASONS = [
  ['sahte', 'İlan sahte veya taşıt satıcıya ait değil'], ['yanlis', 'Bilgiler yanlış (km, hasar, model)'], ['fiyat', 'Fiyat gerçeği yansıtmıyor'], ['satilmis', 'Taşıt satılmış'],
  ['kapora', 'Kapora veya ödeme istedi'], ['foto', 'Fotoğraflar başka taşıta ait'], ['uygunsuz', 'Uygunsuz içerik'], ['diger', 'Başka bir neden'],
] as const;
