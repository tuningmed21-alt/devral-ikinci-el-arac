/** Türkçe'ye duyarlı metin yardımcıları. Sunucu ve tarayıcıda ortak kullanılır. */
const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u', é: 'e', ë: 'e', š: 's' };

export const lower = (s: string) => s.toLocaleLowerCase('tr-TR');

/** Aramada kullanılan sadeleştirme: küçük harf, Türkçe karakterler katlanmış. */
export function fold(s: string): string {
  return lower(s).normalize('NFC').replace(/[çğıöşüâîûéëš]/g, (c) => FOLD[c] ?? c).replace(/\u0307/g, '');
}

export function slugify(s: string): string {
  return fold(s).replace(/\+/g, ' plus ').replace(/&/g, ' ve ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}

export const nf = new Intl.NumberFormat('tr-TR');
export const formatPrice = (n: number) => `${nf.format(n)} TL`;

export function formatDate(d: string | Date): string {
  return new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });
}

export function relativeTime(d: string | Date, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(d).getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dakika önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} saat önce`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} gün önce`;
  return formatDate(d);
}

/** "0532 111 22 33", "+90 532..." -> "+905321112233"; geçersizse null. */
export function normalizePhone(raw: string): string | null {
  const d = raw.replace(/\D/g, '').replace(/^(0090|90|0)(?=\d{10}$)/, '');
  return /^[2-5]\d{9}$/.test(d) ? `+90${d}` : null;
}
export const isMobile = (e164: string) => /^\+905\d{9}$/.test(e164);
export const formatPhone = (e: string) => e.replace(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/, '0$1 $2 $3 $4');

/** "34 abc 123" -> "34ABC123"; geçersizse null. */
export function normalizePlate(raw: string): string | null {
  const p = raw.toLocaleUpperCase('en-US').replace(/İ/g, 'I').replace(/[\s-]/g, '');
  const m = /^(\d{2})([A-Z]{1,3})(\d{2,5})$/.exec(p);
  return m && +m[1]! >= 1 && +m[1]! <= 81 ? p : null;
}
export const formatPlate = (p: string) => p.replace(/^(\d{2})([A-Z]+)(\d+)$/, '$1 $2 $3');

export const initials = (first: string, last: string) => `${first.charAt(0)}. ${last.charAt(0)}.`.toLocaleUpperCase('tr-TR');
