export const SITE_NAME = 'NeyeBinsem.com';
export const SITE_TAGLINE = 'Otomobilden Ötesi';

const operatorValue = (key: string, fallback: string) => {
  const value = typeof process !== 'undefined' && process.env ? process.env[key]?.trim() : '';
  return value || fallback;
};
/** Yayına almadan önce gerçek işletme bilgileriyle doldurulur; yer tutucular uydurma veri değildir. */
export const OPERATOR = {
  legalName: operatorValue('OPERATOR_LEGAL_NAME', '[İşletme unvanı]'),
  address: operatorValue('OPERATOR_ADDRESS', '[Açık adres]'),
  mersis: operatorValue('OPERATOR_MERSIS', '[MERSİS no]'),
  taxOffice: operatorValue('OPERATOR_TAX_OFFICE', '[Vergi dairesi ve no]'),
  email: operatorValue('OPERATOR_EMAIL', '[destek e-postası]'),
  kep: operatorValue('OPERATOR_KEP', '[KEP adresi]'),
  phone: operatorValue('OPERATOR_PHONE', '[destek telefonu]'),
  hostingProvider: operatorValue('OPERATOR_HOSTING_PROVIDER', '[Barındırma sağlayıcısının unvanı ve adresi]'),
};

const requiredOperatorFields = Object.values(OPERATOR);
/** Köşeli ayraçlı yer tutucu kalan alan varsa canlı yayın hazırlığı tamamlanmamıştır. */
export function isOperatorConfigured(): boolean {
  return requiredOperatorFields.every((value) => value.trim().length > 0 && !value.trim().startsWith('['));
}
export const OPERATOR_WARNING = 'Canlı yayından önce işletme künyesi (OPERATOR_*) ve hukukçu onaylı metinler tamamlanmalıdır.';

/** Metinler değiştiğinde sürüm de değişir; üyelerin hangi sürümü onayladığı saklanır. */
export const DOC_VERSIONS = {
  sozlesme: '2026-12-taslak-5',
  aydinlatma: '2026-12-taslak-5',
  ticari: '2026-12-taslak-5',
  ilanKurallari: '2026-12-taslak-5',
  cerez: '2026-12-taslak-5',
} as const;
