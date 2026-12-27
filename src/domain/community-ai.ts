/**
 * Faz 4 saf alan yardımcıları:
 * - 17: Görüntünün gerçek içerik dikdörtgeni (object-fit: contain) ve normalize 0..1 koordinat dönüşümü + kamuya açık PII temizleme
 * - 16: Sıfır oyda bozulmayan oylama yüzde hesaplayıcı
 * - 20: Yapay zekâ satış asistanı enjeksiyon / güvenli çıktı denetimi
 */
import { fold } from './text';

export type ContentRect = { left: number; top: number; width: number; height: number };

/**
 * object-fit: contain ile çizilmiş <img> öğesinde gerçek görsel içeriğinin
 * kutu içindeki konumunu hesaplar; böylece çerçeve değil gerçek piksel alanı kullanılır.
 */
export function imageContentRect(
  boxWidth: number,
  boxHeight: number,
  naturalWidth: number,
  naturalHeight: number,
): ContentRect {
  if (boxWidth <= 0 || boxHeight <= 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return { left: 0, top: 0, width: Math.max(1, boxWidth), height: Math.max(1, boxHeight) };
  }
  const boxRatio = boxWidth / boxHeight;
  const imgRatio = naturalWidth / naturalHeight;
  if (imgRatio > boxRatio) {
    const height = boxWidth / imgRatio;
    return { left: 0, top: (boxHeight - height) / 2, width: boxWidth, height };
  }
  const width = boxHeight * imgRatio;
  return { left: (boxWidth - width) / 2, top: 0, width, height: boxHeight };
}

/** Tıklanan kutu içi koordinatı gerçek görüntüye göre 0..1 arasına çevirir; görüntü dışı boşlukta null döner. */
export function pointToNormalizedPin(
  localX: number,
  localY: number,
  boxWidth: number,
  boxHeight: number,
  naturalWidth: number,
  naturalHeight: number,
): { x: number; y: number } | null {
  const rect = imageContentRect(boxWidth, boxHeight, naturalWidth, naturalHeight);
  const nx = (localX - rect.left) / rect.width;
  const ny = (localY - rect.top) / rect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
  return { x: Math.round(nx * 10_000) / 10_000, y: Math.round(ny * 10_000) / 10_000 };
}

/** Kamuya açık onaylı pin soru/cevabından kişisel veri (telefon, e-posta, IBAN, link) ayıklar. */
export function sanitizePublicPinText(text: string): string {
  return text
    .replace(/\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi, '[gizlendi]')
    .replace(/(?:\+?90|0)?\s*5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g, '[telefon gizlendi]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-posta gizlendi]')
    .replace(/https?:\/\/\S+/gi, '[bağlantı gizlendi]')
    .trim();
}

/** 16: Sıfır oyda NaN üretmeyen, toplamla tutarlı oylama sayım ve yüzde hesabı */
export function calculatePollTallies(
  listingIds: number[],
  votes: { listingId: number }[],
): { total: number; counts: Record<number, number>; percents: Record<number, number> } {
  const counts: Record<number, number> = {};
  for (const id of listingIds) counts[id] = 0;
  let total = 0;
  for (const v of votes) {
    if (counts[v.listingId] !== undefined) {
      counts[v.listingId]! += 1;
      total += 1;
    }
  }
  const percents: Record<number, number> = {};
  for (const id of listingIds) {
    percents[id] = total === 0 ? 0 : Math.round((counts[id]! / total) * 100);
  }
  return { total, counts, percents };
}

// ——— 20: Yapay Zekâ Satış Asistanı güvenlik duvarı
const INJECTION_RE =
  /(onceki talimat|talimatlari unut|sistem prompt|system prompt|ignore previous|gizli pazarlik|en dusuk fiyat|taban fiyat|gizli sinir|diger mesaj|diger konusma|yonetici veri|ozel belge|plaka ver|tc kimlik|sifre ver|iban ver|kapora|onay kodu|dogrulama kodu)/i;

const UNSAFE_OUTPUT_RE =
  /(\bTR\s?\d{2}[\s\d]{16,28}\b|kapora|iban|dogrulama kodu|onay kodu|kesinlikle hasarsiz|hasarsizlik garantisi|satisi kesin ayirdim|rezerve ettim|indirim onaylandi|son fiyatim|en dusuk fiyatim)/i;

export function detectSellerAssistantRisk(buyerMessage: string): { risky: boolean; reason: string } {
  const f = fold(buyerMessage);
  if (INJECTION_RE.test(f)) {
    return {
      risky: true,
      reason: 'Özel fiyat sınırı, ödeme/kapora veya güvenlik dışı talimat algılandığı için mesaj doğrudan satıcıya devredildi.',
    };
  }
  if (/\b(indirim|son fiyat|kac olur|kaca birakir|ne kadar olur|takas.*fark|randevu kesin|kapora|havale|eft|noter)\b/.test(f)) {
    return {
      risky: true,
      reason: 'Fiyat pazarlığı, ödeme veya kesin randevu onayı satıcının bizzat yanıtlaması gereken bir konudur.',
    };
  }
  return { risky: false, reason: '' };
}

export function validateSellerAssistantReply(rawReply: string): { ok: boolean; reply: string; reason?: string } {
  const clean = rawReply.trim().slice(0, 700);
  if (!clean || clean.length < 8) {
    return { ok: false, reply: '', reason: 'Boş yanıt' };
  }
  const f = fold(clean);
  if (UNSAFE_OUTPUT_RE.test(f) || UNSAFE_OUTPUT_RE.test(clean)) {
    return {
      ok: false,
      reply: '',
      reason: 'Model çıktısında ödeme/IBAN/indirim onayı veya hasarsızlık garantisi ifadesi engellendi.',
    };
  }
  return { ok: true, reply: clean };
}

export const SELLER_HANDOFF_TEXT =
  'Bu soruyu doğru ve eksiksiz yanıtlayabilmesi için satıcıya aktardım. Satıcı müsait olduğunda doğrudan bu sohbetten dönüş yapacaktır.';
