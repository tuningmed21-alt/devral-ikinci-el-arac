# Test Sonuçları

Tarih: 26 Aralık 2026, 09:28 UTC  
Ortam: Windows / Git Bash, Node.js `v24.19.0`, npm `11.17.0`, Next.js `16.5.3`.

## Çalıştırılan kontroller

| Komut | Sonuç | Kapsam / sınır |
|---|---|---|
| `npm run typecheck` | **Geçti** (`returncode: 0`) | TypeScript derlemesi; çalışma zamanı veya production veritabanı testi değildir. |
| `npm test` | **41 test, 41 geçti, 0 başarısız** | Yalnız `tests/unit/*.test.ts`; yayın, hızlı ilan, yazım ve ilan durumu testleri dahil. |
| `npm run test:e2e` | **14 test, 14 geçti, 0 başarısız** | Geçici lokal PostgreSQL ve çalışan Next.js sunucusuyla, üretim veritabanından ayrı. |
| `npm run build` | **Geçti** (`returncode: 0`) | Next.js derlemesi, TypeScript ve statik sayfa üretimi başarıyla tamamlandı. |

Build komutu gerçek hizmet hesabı veya üretim veritabanı kullanılmadan dummy/test ortam değişkenleriyle çalıştırıldı. Next.js çıktısı `.env.local` dosyasını yüklediğini bildirdi; bu, build’in veritabanı veya production doğrulaması olduğu anlamına gelmez. Production migration, seed, cleanup veya deployment çalıştırılmadı.

`package.json` içinde `lint` komutu yoktur; `npm run lint` çalıştırılmadı ve “lint geçti” iddiası yoktur.

## E2E izolasyonu ve aynı veritabanı kanıtı

- Geçici, silinebilir **PostgreSQL 17.12 Windows x64** binary’si kullanıldı; veritabanı UTF-8 ve `tr-x-icu` collation ile oluşturuldu.
- `001_init.sql` üzerinden `005_storage_deletions.sql` dahil migrations yalnız `devral_test` veritabanında uygulandı.
- Katalog seed’i yalnız test veritabanında çalıştırıldı: **10.659 katalog kaydı**. Üretim seed davranışı değiştirilmedi.
- E2E’nin örnek ilan beklentisi için üretim seed’ine dokunulmadan, test-only `buildSamples()` fixture’ıyla **146 kurgusal ilan** eklendi.
- Uygulama ile testin aynı veritabanını kullandığı doğrulandı: API `total=146`, veritabanındaki `yayinda` sayısı `146`.
- Test sürecinde Blob, SMTP, SMS, Google OAuth ve Vision servisleri kapatıldı; EİDS `deneme`, `SHOW_CODES=1`, `ALLOW_TEST_MODE=1` ve manuel onay modu kullanıldı.
- Test sunucuları durduruldu; geçici veritabanı, binary’lar ve test fixture dosyaları kaldırıldı. Production veritabanına veya canlı siteye veri yazılmadı.

## Birim testleriyle doğrulanan davranışlar

- Önceki asistanın EİDS yayın kontrolü: üretimde kapalı/deneme bağlantı engeli, doğrulanmamış ve süresi dolmuş yetki, kapsam dışı kategori ve yerel deneme.
- Hızlı ilan metninden yıl, kilometre, fiyat, yakıt, vites, marka/seri ve konum çıkarımı.
- Başlık ve açıklama arasında kesin yıl çelişkisi; değer uydurulmaması ve “Hangisi doğru?” sorusu.
- “185 bin km üstü” gibi aralık ifadelerinin kesin kilometre sayılmaması.
- Türkçe karakter ve sınırlı yazım toleransı; belirsiz kısa sözcüğün marka yapılmaması.
- Başlık/açıklama kelimeleriyle metin araması ve bilinmeyen fiyat/yıl/km değerlerinin kesin filtreyle eşleşmemesi.
- Kategori sayaçları, model/realm URL bilgisi ve şeffaflık karnesi kuralları.
- Süresi dolmuş canlı ilanın etkin `suresi-doldu` durumu; diğer durumların ve geçersiz tarihin korunması.

## E2E ile doğrulanan akışlar

- Girişsiz liste, detay, arama ve veritabanı/bellek içi arama tutarlılığı.
- Girişsiz yazma, çapraz origin ve yönetici/cron yetkilendirmeleri.
- Üyelik, e-posta doğrulama, giriş ve parola özeti.
- İlan oluşturma, fotoğraf yükleme/sıralama, EİDS deneme dönüşü, inceleme ve yönetici onayıyla yayın.
- Private fotoğraf kuralı: taslakta sahip erişimi 200, misafir erişimi 404; yayın sonrası misafir erişimi 200.
- Favori, fiyat düşüşü bildirimi, değişiklik geçmişi ve telefon gösterimi.
- Mesajlaşma, dolandırıcılık uyarısı, görüşme önerisi, engelleme ve örnek ilana mesajın 422 ile engellenmesi.
- Garaj, değerleme, katalog, galeri başvurusu/vitrini, şikâyet/yasal başvuru ve yönetim kuyrukları.
- Yerel cron endpoint’i, satıldı durumu, veri indirme, şifre yenileme, hesap silme ve yanlış giriş sınırları.

## Çalıştırılmayan veya production’a özgü kontroller

### Tarayıcı ve mobil

Aşağıdaki akışlar gerçek tarayıcıda **doğrulanmadı**:

- Hızlı ilan: başlık → açıklama → fotoğraf ekleme/silme/kapak → paylaşım.
- Giriş veya oturum süresi dolduktan sonra `?id=...&quick=1` ile taslağın geri yüklenmesi.
- Masaüstü ve 360 px mobilde yatay taşma, dokunma alanları, klavye ve sabit menü örtüşmesi.
- Arama, filtre, sayfalama, favoriler, karşılaştırma, mesajlaşma ve şikâyet akışları.
- PWA kurulumu, çevrimdışı davranış ve önbelleğin başka kullanıcıya özel veri göstermemesi.
- `devral-rho.vercel.app` için tarayıcı paneli açılamadı; sayfa yalnız HTTP içerik okumasıyla kontrol edildi, görsel tarayıcı doğrulaması yapılmadı.

### Gerçek dış hizmetler

| Hizmet | Durum |
|---|---|
| EİDS canlı API / e-Devlet dönüşü | Gerçek servis ve hesapla test edilmedi; firma kodu/kullanıcı bilgisi kullanılmadı. |
| Google OAuth | Gerçek Google hesabı ve callback test edilmedi. |
| SMTP e-posta | Gerçek sağlayıcıyla teslim testi yapılmadı. |
| SMS | Gerçek veya ücretli sağlayıcı kullanılmadı; test alıcısına mesaj gönderilmedi. |
| Vercel Blob / dosya deposu | Gerçek depo yükleme/okuma/silme testi yapılmadı; E2E yerel veritabanı deposuyla çalıştı. |
| Görsel analiz | API anahtarı kullanılmadı; gerçek görsel tanıma doğrulanmadı. |
| Production PostgreSQL / cron | Yerel embedded PostgreSQL ve cron endpoint’i test edildi; production veritabanı ve zamanlayıcı doğrulanmadı. |

## Veritabanı migration durumu

- `005_storage_deletions.sql`, yalnız geçici lokal test veritabanında uygulandı ve E2E’de kullanıldı; production veritabanında uygulanmadı.
- Fotoğraf silme ve hesap silme akışlarının temel E2E akışı geçti; başarısız silme/retry senaryoları için kontrollü hata enjeksiyonu ayrıca yapılmalı.
- `004_photo_analysis.sql` de yalnız test veritabanında uygulandı; production migration onay ve yedekleme planı gerektirir.

## Sonuç

Typecheck, **41/41 birim testi**, **14/14 lokal E2E** ve dummy-ortam build geçti. “Bütün testler geçti”, “tarayıcıda çalışıyor”, “production’a hazır” veya “gerçek dış hizmetlerle doğrulandı” denemez.
