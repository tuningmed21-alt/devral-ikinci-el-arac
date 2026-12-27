# Yayın Öncesi Eksikler

Rapor güncelleme: 26 Aralık 2026, 09:28 UTC. Resmî kaynak kontrol tarihi: 26 Aralık 2026.

Bu dosya bir hukuki uygunluk belgesi değildir. Hukuk belgeleri `draft: true` ve sürüm `2026-12-taslak-5` olarak kalmalıdır. Gerçek işletme bilgileri ve hukukçu değerlendirmesi tamamlanmadan `draft: false` yapılmamalı; eski kullanıcılara geriye dönük kabul kaydı oluşturulmamalı.

> Lokal doğrulama notu: Typecheck, 41/41 birim testi ve geçici UTF-8 PostgreSQL üzerinde 14/14 izolasyonlu E2E geçti. Production migration/seed/deployment yapılmadı; gerçek dış hizmet ve tarayıcı doğrulamaları bekliyor. Ayrıntılar: `TEST_SONUCLARI.md`.

## 1. İşletme ve sağlayıcı bilgileri — kodla uydurulamaz

`src/domain/site.ts` içindeki yer tutucular hâlâ dolu değil:

- `[İşletme unvanı]`
- `[Açık adres]`
- `[MERSİS no]`
- `[Vergi dairesi ve no]`
- `[destek e-postası]`
- `[KEP adresi]`
- `[destek telefonu]`

Ayrıca aşağıdaki gerçek bilgiler doğrulanmalı:

| Eksik | Etki | Somut tamamlanma koşulu |
|---|---|---|
| Barındırma, veritabanı, Blob, e-posta, SMS ve görsel analiz sağlayıcılarının unvanı | KVKK “kimlere aktarıyoruz” ve sözleşme/künye | Fiilen kullanılan hizmetlerin listesi ve veri işleme rolleri |
| Sağlayıcıların hizmet bölgesi ve yurt dışı aktarım durumu | Kanun m.9 analizi | Gerçek bölge/aktarım haritası ve hukukçu onayı |
| Standart sözleşme, bağlayıcı şirket kuralları veya diğer m.9 aracı; Kurul bildirimi | Yurt dışı aktarım | Fiili aktarım varsa geçerli aracın imzalanması ve gerekli bildirimin yapılması; yapılmamış işlem iddia edilmemeli |
| Yer sağlayıcı bildirimi / ETBİS / VERBİS uygulanabilirliği | Operasyon ve hukuk | İşletmenin fiilî faaliyetine göre resmi değerlendirme |
| Üretim alan adı ve iletişim kanalları | Canonical, sitemap, künye ve destek | Gerçek alan adı ve erişilebilir destek kanalları |

`src/views/admin.tsx` içindeki bazı doğrudan iletişim/ulaşım metinleri de gerçek işletme bilgisine göre kontrol edilmeli; uydurma adres veya telefon eklenmemeli.

## 2. Güncel resmî kaynak kontrolü

Aşağıdaki sayfalar 26 Aralık 2026 tarihinde resmî kaynaklardan okunabildi. İçerik, hukukçu tarafından konsolide mevzuatla birlikte değerlendirilmelidir.

| Kaynak | Kontrol edilen ifade | Kalan iş |
|---|---|---|
| [Ticaret Bakanlığı — Tüm taşıt ilanlarında EİDS yetki doğrulaması](https://ticaret.gov.tr/haberler/ticaret-bakanligindan-yeni-ve-zorunlu-uygulama-tum-tasit-ilanlarinda-eids-yetki-dogrulama-uygulamasi-basladi) (18 Haziran 2025) | Kimlik ve yetki doğrulama yükümlülüğü; yetki doğrulamasının 16 Haziran 2025 itibarıyla tüm taşıt ilanlarında zorunlu olduğu duyurusu. | Uygulamanın `EIDS_CATS` kapsamı ve deniz taşıtlarına otomatik uygulanmaması hukukçu tarafından kontrol edilmeli. Gerçek API entegrasyon belgesi ayrıca doğrulanmalı. |
| [Ticaret Bakanlığı — 6 ay uzatma kararı](https://ticaret.gov.tr/haberler/ticaret-bakanligindan-ikinci-el-otomotiv-piyasasinda-tuketiciyi-ve-piyasa-istikrarini-koruyan-duzenlemelere-iliskin-6-ay-uzatma-karari) (22 Haziran 2026) | 6 ay/6.000 km ve ilan fiyatı kısıtlamasının 1 Ocak 2027’ye kadar devam edeceği duyurusu. | Kodda 6 ay/6.000 km kontrolü var; üretici/distribütör tavsiye fiyatı üzerindeki ilan kısıtlaması için resmî fiyat verisi ve uygulanabilirlik kararı yok. |
| [Resmî Gazete — 27 Aralık 2025, sayı 33120](https://www.resmigazete.gov.tr/eskiler/2025/12/20251227-7.htm) | Geçici maddelerdeki bazı tarihlerde değişiklik. | Güncel konsolide yönetmelik ve sonraki değişiklikler hukukçu tarafından taranmalı; tek bir değişiklik metniyle tüm kurallar çıkarılmamalı. |
| [KVKK — Aydınlatma yükümlülüğü](https://www.kvkk.gov.tr/Icerik/2033/Aydinlatma-Yukumlulugu-) ve [Yurt dışına aktarım](https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim) | Arama sonuçlarında rehber ve resmi sayfa bağlantıları görüldü; doğrudan sayfa açma ağ hatası verdi. | Metinler doğrudan resmî metinle karşılaştırılmadan hukuki uygunluk iddia edilmemeli. |
| [KVKK — Çerez Uygulamaları Hakkında Rehber](https://www.kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkinda-Rehber) | Resmi rehber bağlantısı bulundu. | Analitik/reklam çerezi eklenmedi; gelecekte eklenecekse eşit kabul/ret ve önceden onay gerekir. |

**EİDS teknik belgesi:** `src/server/eids.ts` içindeki V2.2/Ekim 2024 notu güncel resmî entegrasyon belgesiyle karşılaştırılmadı. `authority_until = NULL` için zorunlu bir kural eklenmedi; güncel belge doğrulanmadan NULL’un geçersiz sayılması veya cron davranışının değiştirilmesi önerilmez.

## 3. Hukukçu değerlendirmesi gereken noktalar

- Üyelik sözleşmesinde 18 yaş koşulu var; karşılık gelen yaş onayı/sunucu kontrolü bulunmuyor. Metin mi kod mu değişecek, hukukçu ve işletme karar vermeli.
- Sözleşmedeki genel sorumsuzluk ifadeleri, platformun kendi doğrulama ve denetim yükümlülükleriyle birlikte hukukçu tarafından gözden geçirilmeli.
- KVKK saklama süreleri: arama telemetrisi, değerleme logları, öneri aracı logları ve ilan etkileşimlerinin saklama süreleri hukuki karara açık; karşılık gelen temizlik işleri henüz tam uygulanmış değil.
- Kimlik/telefon/yetki kayıtlarının “5 yıl” ifadesi ile gerçek anonymizasyon/silme davranışları karşılaştırılmalı; bütün veriler için tek sabit süre varsayılmamalı.
- Kara taşıtı kurallarının deniz taşıtlarına kendiliğinden uygulanıp uygulanmayacağı ayrıca değerlendirilmeli.
- Kapora, plaka gösterimi, yaş, ilan denetimi ve yetki belgesi kayıtları fiilî işleyişle eşleştirilmeli.

## 4. Dış hizmet ve veritabanı eksikleri

| Hizmet / iş | Mevcut durum | Tamamlanma koşulu |
|---|---|---|
| EİDS | Yayın engeli kodda; canlı API hiç test edilmedi | Bakanlıktan gerçek erişim, güncel teknik belge, kontrollü test ve dönüş/yetki yanıtlarının doğrulanması |
| E-posta / SMS | Kod var; gerçek sağlayıcı doğrulanmadı | Kontrollü test alıcılarıyla kayıt, doğrulama ve sıfırlama teslim testi |
| Google OAuth | Kod var; gerçek hesap testi yok | Test Google uygulaması ve callback akışı |
| Blob / yerel dosya deposu | Yeni yüklemeler private ve yetkili `/foto` rotasıyla; gerçek depo testi yok, eski public nesneler incelenmedi | Yükleme, EXIF temizliği, eski/ yeni nesne erişimi, okuma ve silme testi |
| Görsel analiz | İstemci var; API anahtarı yok | Sağlayıcı koşulları, veri işleme anlaşması ve ölçülmüş doğruluk testi |
| PostgreSQL migration | `001`–`005` dahil migrations yalnız geçici lokal UTF-8 `devral_test` veritabanında uygulandı; production’a uygulanmadı | Production için yedek/geri dönüş planı ve açık onay; başarısız silme/retry için kontrollü hata senaryosu |
| E2E | **14/14 lokal izolasyonlu E2E geçti**; uygulama/test aynı veritabanını kullandı, 146 test-only kurgusal ilan fixture’ı kullanıldı | Production veritabanında veya gerçek sağlayıcılarla test yapılmadı; tarayıcı akışları ayrıca doğrulanmalı |
| Cron | Kod ve yerel cron endpoint’i E2E’de çalıştı; production zamanlayıcısı doğrulanmadı | Kontrollü production cron çağrısı ve zamanlı temizlik sonuçlarının doğrulanması |

## 5. Teknik yayın öncesi kontroller

1. `005_storage_deletions.sql` yalnız geçici lokal test veritabanında uygulandı ve temel E2E akışı geçti; production migration için yedek/geri dönüş planı ve açık onay gerekir. Başarısız silme/retry için kontrollü hata enjeksiyonu ayrıca yapılmalı.
2. Temel arama, askıya alınmış galeri ve sayaç/facet akışları izolasyonlu lokal PostgreSQL E2E’sinde kontrol edildi; SQL `word_similarity` yazım toleransı ve production/Neon davranışında ayrıca test edilmeli.
3. Hızlı taslak giriş/oturum dönüşü, fotoğraf ekleme ve paylaşım masaüstü ile 360 px mobilde tarayıcıda denenmeli.
4. Sitemap’te sabit kırpma kaldırıldı; büyük veri performansı, onaylanmış galeri URL’leri ve gerçek alan adı ayrıca kontrol edilmeli.
5. PWA manifest/simgeleri var; kurulum, çevrimdışı ve özel veri önbelleği tarayıcıda doğrulanmadı.
6. Hukuk belgeleri ve işletme bilgileri tamamlanmadan canlı yayına geçilmemeli.

## 6. Alan adı ve Vercel proje eşleşmesi

İlan sitesinin üretim adresi `https://devral-rho.vercel.app` olarak kullanılmalı. Farklı bir projeye veya alan adına müdahale edilmemeli. İlan sitesinin mevcut yayını eski metinleri içeriyor; lokaldeki son değişiklikler henüz dağıtılmadı. Canlıya yayın bu görevde gerçekleştirilmedi.

## Öncelik sırası

1. Lokal izolasyonlu migration ve **14/14 E2E tamamlandı**; production migration/seed/deploy için açık onay, yedek ve geri dönüş planı gerekir.
2. Gerçek işletme bilgileri ve sağlayıcı envanteri.
3. EİDS erişimi ve güncel teknik belge karşılaştırması.
4. Hukukçu değerlendirmesi; ardından belge sürümü ve kabul akışı.
5. Tarayıcı/mobil/PWA ve gerçek dış hizmet doğrulamaları.
