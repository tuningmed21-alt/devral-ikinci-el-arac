import 'server-only';
/**
 * Ticaret Bakanlığı EİDS (Elektronik İlan Doğrulama Sistemi) bağlayıcısı.
 * Kaynak: Bakanlığın "EİDS Yetki Doğrulama" entegrasyon belgesi V2.2 (Ekim 2024).
 * Canlı kullanım için Bakanlıktan firma kodu, servis kullanıcı bilgisi, returnUrl tanımı ve sunucu IP izni gerekir (eids@ticaret.gov.tr).
 * Canlı servis bu bilgiler olmadan denenemedi; alan adlarını Bakanlığın güncel yanıtıyla karşılaştır.
 */
import { env } from './env';
import { HttpError } from './http';

export type Authority = { brand: string; tradeName: string; year: number | null; until: Date | null };
const auth = () => `Basic ${Buffer.from(`${env.eids.user}:${env.eids.pass}`).toString('base64')}`;
async function call(path: string, body: unknown): Promise<Record<string, any>> {
  let r: Response;
  try { r = await fetch(`${env.eids.base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth() }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000), cache: 'no-store' }); }
  catch { throw new HttpError(503, 'Bakanlığın doğrulama servisine şu anda ulaşılamıyor. Biraz sonra yeniden dene.'); }
  const data = (await r.json().catch(() => null)) as Record<string, any> | null;
  if (!data) throw new HttpError(503, 'Bakanlığın doğrulama servisi beklenmeyen bir yanıt verdi.');
  return data;
}
export const loginUrl = () => `${env.eids.login}?firmaKodu=${encodeURIComponent(env.eids.firmaKodu)}`;

/** e-Devlet dönüşündeki 2 dakikalık yetki kodunu kullanıcı koduna çevirir. */
export async function resolveUser(yetkiKodu: string, gsm: string, vergiNo?: string) {
  if (env.eids.mode === 'deneme') return { code: '00000000-0000-4000-8000-000000000001', first: null as string | null, last: null as string | null };
  const d = await call('/EidsApi/Kullanici/GetKullaniciKodu', { yetkiKodu, gsmNo: gsm.replace(/^\+90/, ''), ...(vergiNo ? { vergiNo } : {}) });
  const v = d.data ?? d; const code = v.kullaniciKodu;
  if (!code || /^0{8}-/.test(code)) throw new HttpError(422, { 'TB-0002': 'Doğrulama süresi doldu, e-Devlet adımını yeniden başlat.', 'TB-0003': 'Bu şirketi temsil yetkin görünmüyor.', 'TB-0005': 'Vergi numarası ile kimlik bilgisi eşleşmedi.' }[String(v.hataKodu)] ?? 'Kimlik doğrulanamadı.');
  return { code: String(code), first: (v.ad as string) ?? null, last: (v.soyad as string) ?? null };
}
/** Taşıt için ilan yetkisini sorgular. Yetki yoksa null. */
export async function vehicleAuthority(o: { userCode: string; plate: string; listingId: number; taxNo?: string }): Promise<Authority | null> {
  if (env.eids.mode === 'deneme') return o.plate.endsWith('000') ? null : { brand: '', tradeName: '', year: null, until: new Date(Date.now() + 90 * 86400_000) };
  const d = await call('/EidsAracApi', { firmaKod: env.eids.firmaKodu, kullaniciKodu: o.userCode, plakaNo: o.plate, ilanNo: String(o.listingId), vergiNo: o.taxNo || null });
  const err = JSON.stringify(d.errors ?? '');
  if (!d.data) { if (err.includes('ERR-200')) throw new HttpError(409, 'Kimlik doğrulaman yenilenmeli.'); if (d.statusCode === 200 || err.includes('ERR-300')) return null; throw new HttpError(503, 'Yetki sorgusu tamamlanamadı.'); }
  return { brand: d.data.markaAdi ?? '', tradeName: d.data.ticariAdi ?? '', year: Number(d.data.modelYili) || null, until: d.data.ilanSuresi ? new Date(d.data.ilanSuresi) : null };
}
