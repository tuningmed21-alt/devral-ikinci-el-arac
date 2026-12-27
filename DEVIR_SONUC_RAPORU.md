# Devral / 2.El Araba — Devir ve Geliştirme Sonucu

Tarih: 26 Aralık 2026, 09:28 UTC  
Kapsam: Yalnız `D:\programlar\2.el araç`. İhaleTakip, Şasi ve RotaYük klasörlerine dokunulmadı.

## Durum özeti

| Alan | Durum |
|---|---|
| Kodda gerçekleştirilen işler | Hızlı ilan akışı, metinden bilgi çıkarma, taslak geri yükleme, arama/güvenlik, hesap ve dosya kuyruğu düzeltmeleri uygulandı. |
| Testle doğrulanan | `npm run typecheck`: geçti. `npm test`: 41/41 geçti. İzole lokal E2E: 14/14 geçti. `npm run build`: dummy/test ortam değişkenleriyle geçti. |
| Gerçek dış hizmetle doğrulanan | Yok. Gerçek EİDS, Google OAuth, SMTP, SMS, Blob, görsel analiz ve üretim veritabanı test edilmedi. |
| İşletme bilgisi / hukuki değerlendirme bekleyen | İşletme künyesi, sağlayıcı ve yurt dışı aktarım bilgileri, hukukçu onayı, yaş/retansiyon ve bazı mevzuat ayrıntıları. |
| Henüz yapılmadı | Production migration/seed/deployment, tarayıcıda masaüstü/mobil/PWA akışları ve canlı dış servis doğrulaması. |

Proje Git deposu değildir; bu oturumda commit veya canlı yayın yapılmadı. Kullanıcı production migration/seed/deploy için açık onay vermediği için production veritabanına migration/seed/temizlik uygulanmadı ve canlıya deployment yapılmadı; yalnız lokal kontroller yapıldı. E2E, geçici UTF-8 PostgreSQL `devral_test` veritabanında, uygulama/test aynı veritabanı kullanacak biçimde ve test-only 146 örnek ilan fixture’ıyla çalıştırıldı; **14/14 geçti**. Test sunucuları durduruldu, geçici veritabanı ve dosyalar kaldırıldı. Ayrıntılar: `TEST_SONUCLARI.md`. Önceki whole-project yedeği geri yükleme amacıyla kullanılmadı. Bu oturum için alınan geri alınabilir yedek: `C:\Users\ugury\AppData\Local\Codex\backups\devral-handoff-20261226-0651`.

## Başlangıçta ne vardı?

- Next.js 16.5.3 ile kara ve deniz taşıtları için ilan platformu; katalog, arama, ilan verme, mesajlaşma, favoriler, kayıtlı aramalar, galeri üyeliği, yönetim ve EİDS istemcisi vardı.
- Önceki asistanın telefon doğrulama, Google `email_verified`/hesap çakışması ve EİDS yayın kontrolü değişiklikleri yerel dosyalardaydı.
- Eski raporlar bazı testlerin yapılamadığını ve Node.js bulunmadığını söylüyordu; bu ortamda Node `v24.19.0` ve npm `11.17.0` mevcut. Eski iddia güncel değil.

## Önceki değişiklikler korundu

- Telefon numarası değiştiğinde doğrulama durumu ve bekleyen telefon kodları geçersiz kılınır; aynı numara korunursa mevcut doğrulama gereksiz yere sıfırlanmaz.
- Google profilinde `email_verified === true` ve başka Google hesabıyla çakışma kontrolü korunuyor.
- `eidsPublicationError`, kullanıcı gönderimi, yeniden yayın ve yönetici onayı yollarında ortak yayın kontrolüyle korunuyor.
- `tests/unit/publication.test.ts` çalışıyor; üretimde kapalı/deneme EİDS, doğrulanmamış/süresi dolmuş yetki, kapsam dışı kategori ve yerel deneme davranışları test ediliyor.

## Bu oturumda yeni gerçekleştirilenler

### Hızlı ilan ve taslak güvenliği

- `/ilan-ver` varsayılan olarak tek ekranlı hızlı akış açıyor: başlık, açıklama, açıklamanın altında fotoğraf ekleme ve “İlanı paylaş”.
- Marka/model listeleri, teknik alanlar, donanım kutuları, boya şeması ve çok adımlı form başlangıçta gösterilmiyor. “Daha fazla bilgi ekle” kapalı; ayrıntılı form isteğe bağlı.
- Başlık ve açıklama birlikte okunuyor; kategori, marka/seri, yıl, fiyat, kullanım, il/ilçe ve açıkça yazılan yakıt/vites yapısal alanlara taşınıyor.
- Yazılmayan yıl, fiyat, kilometre, hasar, yakıt veya vites uydurulmuyor. Başlık/açıklama çelişkisi kısa soru olarak gösteriliyor.
- Açıklama yer tutucusu verilen örnektir; otomatik olarak ilan metni yapılmıyor.
- Metin 700 ms sonra taslağa kaydediliyor; ilk metinde taslak otomatik oluşturuluyor. Taslak ID’si `?id=...&quick=1` adresine yazılıyor ve giriş/oturum dönüşünde metin ile fotoğraflar sunucudan geri yükleniyor.
- Doğrulama hatasında metin ve fotoğraflar taslakta kalıyor; inceleme bekleyen ilan “yayında” gösterilmiyor.
- Ayrıntılı formda teknik alanların genel “zorunlu” işaretleri kaldırıldı. Kilometre/konum ve özel galeri/yeni taşıt kuralları sunucuda denetlenmeye devam ediyor.

### Arama ve yazım toleransı

- Başlık ve açıklama metin aramasına dahil; katalogdan güvenilir biçimde çıkarılan alanlar arama filtrelerine aktarılıyor.
- Türkçe karakter katlaması ve sınırlı tek harfli yazım toleransı eklendi (`src/domain/fuzzy.ts`). Kısa/belirsiz sözcüklerde tolerans açılmıyor; birden fazla belirsiz katalog eşleşmesinde seçim yapılmıyor.
- Bilinmeyen `0` fiyat/yıl ve `NULL` kullanım değerleri kesin fiyat/yıl/kilometre filtreleriyle eşleşmiyor.
- SQL metin aramasında uzun sözcükler için konservatif trigram benzerliği kullanılıyor. Bu SQL’in gerçek PostgreSQL’de davranış testi yapılmadı.
- Askıya alınmış galeri ilanları artık liste, detay, benzer ilan, sayaç, facet ve fiyat karşılaştırması sorgularından halk açık sonuçlara girmiyor; galeri eşlemesi eksik kayıtlar da halk açık görünmüyor.
- Süresi dolmuş canlı ilan `effectiveListingStatus` ile `suresi-doldu` olarak normalize ediliyor. `submit` ve `surdur` yeniden gönderimde aynı tam ilan süresini hesaplıyor; mesaj listesi de aynı durumu kullanıyor.
- Hızlı metin güncellemesi başlık/açıklamayla birlikte `search` ve `clean` alanlarını yeniliyor; düzenleme sonrası arama indeksi eski metne kalmıyor.
- Plaka alanında gönderilmeyen değer eski plakayı korur, açık boş gönderim siler; doğrulanmış plaka değişikliği engellenir. Temel ilan güncelleme ve inceleme geçişleri ham durumla koşullu; gerçek yarış testi yapılmadı.
- Alıcı talebi ekranlarındaki otomatik eşleşme bildirimi vaadi kaldırıldı; gerçek akış yönetim kuyruğuna kayıttır.

### Güvenlik, hesap ve dosya yönetimi

- Google hesap bağlama için mevcut e-postanın doğrulanmış olması, şifre rotasyonu ve oturumların iptali; yeni Google kaydında açık sözleşme onayı eklendi.
- Aydınlatma bilgilendirmesi toplu rıza gibi kaydedilmiyor; pazarlama kutusu varsayılan işaretsiz ve ayrı.
- Kullanıcı veri indirme çıktısında kendi mesajları, talepleri, destek kayıtları ve fotoğraf metadata’sı var; parola özeti ve oturum belirteci yok.
- Hesap silmede fotoğraf anahtarları kalıcı silme kuyruğuna atomik yazılıyor; alıcı talebi ve destek iletişim alanları anonimleştiriliyor. Kuyrukta bekleyen silme varsa kullanıcıya yeniden deneme uyarısı gösteriliyor.
- `storage_deletions` kuyruğu ve zamanlı yeniden deneme eklendi. Fotoğraf kaydı silinirken kuyruk kaydı aynı veritabanı işlemine alınıyor.
- Zamanlı temizlikte mesajlar son mesaj tarihine göre, doğrulama kayıtları yıllık yenileme kuralına göre işleniyor.
- Yönetici CSV dışa aktarımında formül enjeksiyonu nötrleniyor; moderatörün yetkisiz veri/ayar/kayıt görünümü kapatıldı.

### Hukuk ve ücretsiz kullanım metinleri

- Hukuk belgeleri hâlâ `draft: true`; sürüm `2026-12-taslak-5`.
- Ücretsiz hizmet ve gelecekteki ücretlendirme ifadesi metinlere eklendi. Ödeme, kart, komisyon veya otomatik tahsilat kodu eklenmedi.
- KVKK ve çerez envanteri gerçek koddaki veri gruplarıyla güncellendi; `g_oauth`, `eids`, oturum ve tarayıcı tercihleri dahil.
- Doğrulanmamış “sunucularımızın bir kısmı yurt dışındadır / standart sözleşme yapıldı / Kurum’a bildirildi” ifadesi kaldırıldı. Sağlayıcı ve aktarım durumu henüz doğrulanmamış olarak işaretli.
- Eski kullanıcılara yeni taslak sürümü için geriye dönük kabul kaydı oluşturulmadı.

## Değişen başlıca dosyalar

- `src/views/sell.tsx`, `src/app/ilan-ver/page.tsx`: hızlı akış, taslak geri yükleme, isteğe bağlı teknik alanlar.
- `src/domain/quick.ts`, `src/domain/fuzzy.ts`, `src/domain/query.ts`: metin çıkarma, çelişki, Türkçe/yazım toleransı ve filtre kuralları.
- `src/server/api/listings.ts`, `src/server/listings.ts`, `src/server/api/auth.ts`, `src/server/api/admin.ts`, `src/server/api/social.ts`: yayın, sahiplik, galeri, hesap, dışa aktarma ve yönetim kontrolleri.
- `src/server/storage.ts`, `src/server/jobs.ts`, `src/server/vision.ts`, `src/app/foto/[...key]/route.ts`: kalıcı dosya silme kuyruğu, private fotoğraf erişimi ve zamanlı temizlik.
- `src/domain/types.ts`, `src/server/api/social.ts`, `src/views/account.tsx`, `src/views/home.tsx`, `src/views/tools.tsx`, `src/app/talep/page.tsx`: ilan durumu normalizasyonu, mesaj listesi, hesap eylemleri ve gerçek akışa uygun metinler.
- `src/domain/legal.ts`, `src/domain/site.ts` ve ilgili görüşler: taslak hukuk/ücretsiz kullanım metinleri.
- `db/migrations/005_storage_deletions.sql`: yeni; yalnız geçici lokal `devral_test` veritabanında uygulandı. Production veritabanında uygulanmadı.
- `tests/unit/quick.test.ts`, `tests/unit/fuzzy.test.ts`, `tests/unit/domain.test.ts`, `tests/unit/publication.test.ts`.
- `public/icon-192.png`, `src/app/manifest.ts`, `scripts/icons.mjs`.

## Kullanıcı açısından sonuç

Kullanıcı uzun teknik form doldurmadan ilan hazırlamaya başlayabiliyor; açıkça yazdığı bilgiler aranabilir alanlara dönüşüyor, eksik bilgi uydurulmuyor ve taslak giriş sonrası korunmaya çalışılıyor. Güvenlik ve EİDS kontrolleri kaldırılmadı.

## Doğrulanamayan / bekleyenler

- Production veritabanında migration/seed/deployment yapılmadı; `.env.local` üretim benzeri olduğu için E2E veri yazma testi kullanılmadı.
- `005_storage_deletions.sql` yalnız geçici lokal test veritabanında uygulandı; production fotoğraf silme/account silme akışı henüz çalıştırılmamalı.
- Yeni galeri, süresi dolmuş ilan, plaka ve private fotoğraf değişiklikleri tip derlemesi, kod incelemesi ve ilgili izolasyonlu lokal E2E akışlarıyla kontrol edildi. Yarış koşulları, gerçek production veritabanı ve tarayıcı davranışları ayrıca doğrulanmalı.
- Alan adı eşleşmesi doğrulandı: ilan sitesinin üretim adresi `https://devral-rho.vercel.app`'tir. Farklı bir projeye veya alan adına müdahale edilmemelidir.
- Gerçek EİDS/e-posta/SMS/Google/Blob/Vision servisi doğrulanmadı.
- İşletme bilgileri, sağlayıcı listesi, yurt dışı aktarım ve hukukçu onayı bekliyor; hukuk belgeleri taslak kalacak.
- SQL yazım toleransı, 360 px mobil yerleşim, PWA önbelleği ve gerçek tarayıcı davranışları ayrıca doğrulanmalı.
