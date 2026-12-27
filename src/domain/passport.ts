/**
 * Faz 5 saf alan yardımcıları:
 * - 18: Dijital Araç Pasaportu kayıt türleri, doğrulama etiketleri ve devir/ilan öncesi PII ayıklayıcı
 * - 12: Tanıtım videosu sürüm parmak izi
 * - 07: WebRTC ICE/STUN/TURN yapılandırma ayrıştırıcısı
 */

export const PASSPORT_KINDS = [
  ['bakim', 'Periyodik Bakım'],
  ['yag', 'Yağ / Filtre Değişimi'],
  ['lastik', 'Lastik Değişimi'],
  ['km', 'Kilometre Kaydı'],
  ['muayene', 'Muayene'],
  ['parca', 'Parça Değişimi'],
  ['garanti', 'Garanti Kaydı'],
  ['fatura', 'Servis Faturası'],
  ['ekspertiz', 'Ekspertiz'],
] as const;

export type PassportKind = (typeof PASSPORT_KINDS)[number][0];

export const VERIFICATION_LEVEL_LABEL = {
  elle: 'Elle girildi',
  belgeli: 'Belge ekli (kullanıcı yükledi)',
  dogrulandi: 'Doğrulandı',
} as const;

export type VerificationLevel = keyof typeof VERIFICATION_LEVEL_LABEL;

/**
 * 18: Yeni sahibe devir veya ilanda özet paylaşım öncesi kişisel verileri (telefon, e-posta,
 * IBAN, TCKN/VKN, plaka, 17 haneli şasi/VIN, açık adres ipuçları) temizler.
 * Özel fatura/belge dosyaları ve gizli notlar asla devredilmez.
 */
export function sanitizePassportTitle(raw: string): string {
  return raw
    .replace(/\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi, '[gizlendi]')
    .replace(/(?:\+?90|0)?\s*5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g, '[gizlendi]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[gizlendi]')
    .replace(/\b(?:0[1-9]|[1-7]\d|8[01])\s*[A-ZÇĞİÖŞÜ]{1,3}\s*\d{2,5}\b/g, '[plaka gizlendi]')
    .replace(/\b[A-HJ-NPR-Z0-9]{17}\b/g, '[şasi gizlendi]')
    .replace(/\b\d{10,11}\b/g, '[kimlik/vergi gizlendi]')
    .trim()
    .slice(0, 140);
}

/** 12: Fiyat veya fotoğraf değişince önceki tanıtım videosunun sürümünü geçersiz kılan parmak izi */
export function videoVersionFingerprint(args: {
  listingId: number;
  price: number;
  photoIds: string[];
}): string {
  return `v1:${args.listingId}:${args.price}:${args.photoIds.join(',')}`;
}

/** 07: ICE/STUN/TURN ortam değişkenini güvenle ayrıştırır ve TURN durumunu dürüstçe raporlar. */
export type IceServerConfig = { urls: string | string[]; username?: string; credential?: string };

export function parseIceServers(raw: string | undefined | null): {
  iceServers: IceServerConfig[];
  stunConfigured: boolean;
  turnConfigured: boolean;
} {
  if (!raw || !raw.trim()) {
    return { iceServers: [], stunConfigured: false, turnConfigured: false };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return { iceServers: [], stunConfigured: false, turnConfigured: false };
    const clean: IceServerConfig[] = [];
    let stun = false;
    let turn = false;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const urls = typeof obj.urls === 'string'
        ? [obj.urls]
        : Array.isArray(obj.urls)
          ? obj.urls.filter((x): x is string => typeof x === 'string')
          : [];
      const safeUrls = urls.filter((u) => /^(stuns?|turns?):/i.test(u.trim()));
      if (!safeUrls.length) continue;
      for (const u of safeUrls) {
        if (/^stuns?:/i.test(u)) stun = true;
        if (/^turns?:/i.test(u)) turn = true;
      }
      clean.push({
        urls: safeUrls.length === 1 ? safeUrls[0]! : safeUrls,
        ...(typeof obj.username === 'string' && obj.username ? { username: obj.username } : {}),
        ...(typeof obj.credential === 'string' && obj.credential ? { credential: obj.credential } : {}),
      });
    }
    return { iceServers: clean, stunConfigured: stun, turnConfigured: turn };
  } catch {
    return { iceServers: [], stunConfigured: false, turnConfigured: false };
  }
}

export const LIVE_CHECKLIST_OPTIONS = [
  'Soğuk motor çalıştırma ve rölanti sesi',
  'Gösterge paneli ve güncel kilometre',
  'Kaporta, boya ve cam çizikleri',
  'İç kabin, koltuk ve multimedya',
  'Bagaj, stepne ve şasi/etiket alanları',
  'Lastik diş durumu ve farlar',
] as const;
