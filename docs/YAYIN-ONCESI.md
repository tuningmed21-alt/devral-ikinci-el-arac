# Yayından önce

## İşletme ve hukuk
- [ ] İşletme kurulsun, `src/domain/site.ts` içindeki unvan, adres, MERSİS, vergi ve iletişim bilgileri doldurulsun.
- [ ] **"Devral" adı TÜRKPATENT'te ve alan adında kontrol edilsin.** Ad çalışma adıdır; `site.ts` ve `src/views/shell.tsx` içindeki logo yazısından değişir.
- [ ] Avukat, `src/domain/legal.ts` içindeki altı metni işletmeye göre düzenlesin. Şu an `draft: true` ve sürüm `2026-12-taslak-5`; bilgiler ve onay tamamlanmadan `draft: false` yapma.
- [ ] Ticaret Bakanlığı'na EİDS başvurusu yapılsın (eids@ticaret.gov.tr): firma kodu, servis kullanıcısı, dönüş adresi (`https://adresin/api/eids/donus`) ve sunucu IP izni.
- [ ] Yer sağlayıcı bildirimi yapılsın (5651 sayılı Kanun).
- [ ] ETBİS kaydının gerekip gerekmediği avukat veya Bakanlıkla netleştirilsin.
- [ ] VERBİS yükümlülüğü ve istisnası kontrol edilsin.
- [ ] Vercel, Neon, e-posta, SMS ve görsel analiz sağlayıcılarının gerçek listesi ve hizmet bölgeleri doğrulansın. Yurt dışı aktarım varsa hukukçu onayıyla geçerli m.9 aracı ve gerekli bildirim tamamlanmadan yapılmış gibi yazılmasın.
- [ ] Telefonla destek hattı kurulsun (Yönetmelik internet ve telefonla destek istiyor), numarası künyeye yazılsın.
- [ ] 1 Ocak 2027 ve sonrasında "6 ay ve 6.000 km" kuralının uzatılıp uzatılmadığına bakılsın, **Yönetim > Ayarlar**'daki tarih güncellensin. Tavsiye fiyatı üzerindeki ilan kısıtlaması için resmî fiyat verisi ve uygulanabilirlik ayrıca netleştirilsin.
- [ ] Yeni taşıtlarda tavsiye edilen fiyat sınırı otomatik denetlenmiyor; süre uzarsa inceleme sırasında elle bakılsın.

## Teknik
- [ ] Production için `docs/VERCEL-KURULUM.md` adımları tamamlanıp yedek/geri dönüş planıyla migration/seed yapılsın, **Yönetim > Özet**'te uyarı kalmasın. Lokal izolasyonlu `001`–`005` migration ve **14/14 E2E** tamamlandı; production veritabanında ayrıca doğrulanmalı (`TEST_SONUCLARI.md`).
- [ ] EİDS bağlantısı canlı bilgilerle denensin. Kodda V2.2/Ekim 2024 entegrasyon notu var; güncel resmî teknik belgeyle karşılaştırma ve gerçek servis testi henüz yapılmadı.
- [ ] E-posta ve SMS gerçek sağlayıcıyla denensin.
- [ ] iPhone, Android ve bilgisayarda gerçek tarayıcıyla gezilsin.
- [ ] Veritabanı yedeği açılsın, `APP_SECRET` güvenli yerde saklansın.
- [ ] Marka ve model listesi TSB kasko değer listesiyle karşılaştırılsın. Eksikler **Yönetim > Marka ve model**'den toplu eklenir.
- [ ] Gerçek ilanlar gelince **Yönetim > Ayarlar > Örnek ilanları kaldır**.

## Mevzuat nerede uygulanıyor
| Yükümlülük | Sitedeki karşılığı |
|---|---|
| Telefon ve kimlik doğrulama, yılda bir yenileme (Yönetmelik m.22) | Telefon kodu, e-Devlet dönüşü, `jobs.ts` içindeki yıllık kontrol |
| Yayından önce ilan yetkisi | EİDS doğrulanmadan motorlu kara taşıtı ilanı onaylanamaz |
| İlanda ad veya baş harf | Varsayılan baş harf, üye isterse tam ad |
| Yetki belgesi kontrolü | Galeri başvurusu elle onaylanır, son kontrol tarihi vitrinde görünür |
| Galeri ilanında tanıtım bilgileri | Şasi son 6 hane ve tescil tarihi zorunlu |
| Yılda üçten fazla satış ticari sayılır | Dördüncü ilanda galeri üyeliği istenir |
| 5651 işlem kaydı | IP, port ve zaman; günlük özetle mühürlenir, 2 yıl sonra silinir |
| KVKK aydınlatma ve rıza ayrımı | Aydınlatma yalnız bilgi olarak sunulur, tanıtım izni ayrı ve boş kutudur |
| KVKK m.11 hakları | Verimi indir, üyeliğimi sil, başvuru formu |
| Hukuka aykırı içerik | Ayrı form, yönetimde ayrı kuyruk |
