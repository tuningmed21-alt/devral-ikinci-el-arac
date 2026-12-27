# Vercel'de yayına alma

Bu belge bir yayına alma kontrol listesidir. Gerçek hesap, alan adı, barındırma ve ödeme kararları işletmeye aittir; bu görevde satın alma veya canlı yayın yapılmadı.

## Hangi plan?

Barındırma planı işletmenin kendi kararıdır; site üyelerine ücretli paket veya otomatik tahsilat eklenmez. EİDS için sabit IP gereksinimi ve sağlayıcı maliyeti, satın almadan önce Bakanlığın güncel teknik belgesiyle ve sağlayıcının güncel fiyat sayfasıyla doğrulanmalı. Kesin fiyat bu belgede varsayılmıyor.

## Adımlar

1. Bu klasörü kendi GitHub hesabında **özel** bir depoya yükle. `.env` dosyasını yükleme (`.gitignore` engelliyor).
2. Vercel'de **Add New > Project** ile depoyu seç. Henüz **Deploy**'a basma, önce veritabanı gerekiyor. Bastıysan sorun değil, 5. adımda yinelersin.
3. Projede **Storage** sekmesinden **Neon (Postgres)** ekle, bölge olarak Frankfurt'u seç. `DATABASE_URL` ve `DATABASE_URL_UNPOOLED` kendiliğinden gelir.
4. Yine **Storage**'dan bir **Blob** deposu ekle. Yeni fotoğraflar private erişimle yazılır ve `/foto/[...key]` rotası üzerinden yetki kontrolüyle okunur. Eski herkese açık nesnelerin erişimi ayrıca incelenmelidir.
5. **Settings > Environment Variables** bölümüne aşağıdaki değerleri gir, sonra **Deployments**'tan yeniden yayımla. Derleme komutu migrations ve katalog seed'ini çalıştırabilir; gerçek örnek ilan eklenmez. Yeni `005_storage_deletions.sql` dahil bütün migrations önce ayrı test veritabanında denenmelidir.
6. **Settings > Domains**'ten alan adını bağla, `SITE_URL`'i bu adres yap ve yeniden yayımla.
7. `ADMIN_EMAIL`'e yazdığın adresle siteye üye ol ve e-postanı doğrula. Yönetici olursun, **Hesabım > Yönetim** açılır. E-posta gönderimi henüz yoksa bilgisayarında `DATABASE_URL` ile `npm run admin -- adresin` komutunu çalıştır.

## Ortam değişkenleri

| Ad | Zorunlu mu | Açıklama |
|---|---|---|
| `DATABASE_URL` | Evet | Neon bağlayınca gelir |
| `DATABASE_URL_UNPOOLED` | Önerilir | Neon bağlayınca gelir, kurulum betikleri kullanır |
| `APP_SECRET` | Evet | En az 32 karakter. `openssl rand -hex 32`. Kaybolursa şifreli plakalar okunamaz, yedekle |
| `CRON_SECRET` | Evet | `openssl rand -hex 24`. Zamanlı işleri korur |
| `SITE_URL` | Evet | Yayındaki adres |
| `ADMIN_EMAIL` | Evet | İlk yönetici |
| `BLOB_READ_WRITE_TOKEN` veya `BLOB_STORE_ID` | Önerilir | Blob bağlayınca gelir. Yoksa fotoğraflar veritabanında durur, yalnız deneme için uygundur |
| `SMTP_URL`, `MAIL_FROM` | Evet | E-posta doğrulama ve bildirimler |
| `SMS_URL`, `SMS_AUTH_HEADER`, `SMS_BODY_TEMPLATE` | İlan için | Telefon doğrulama. Şablonda `{to}` ve `{text}` doldurulur |
| `EIDS_MODE` | İlan için | `kapali`, `deneme`, `canli`. Yayında `deneme` çalışmaz |
| `EIDS_FIRMA_KODU`, `EIDS_KULLANICI`, `EIDS_SIFRE` | `canli` için | Bakanlık verir |
| `SEED_SAMPLES` | Hayır | `0` yazarsan örnek ilanlar yüklenmez |

## Zamanlı işler

`vercel.json` günde bir kez `/api/cron` adresini çağırır: süresi dolan ilanlar, kayıtlı arama özeti, garaj hatırlatmaları, işlem kaydı mührü, eski kayıtların silinmesi ve başarısız dosya silme kuyruğunun yeniden denenmesi. Sağlayıcının çalışma sınırı ve gerçek tetikleme testi ayrıca doğrulanmalı.

## Önizleme yayınları

Vercel her dal için ayrı bir önizleme adresi açar. Önizleme aynı veritabanını kullanmasın diye ayrı bir test veritabanı bağla. Önizleme production-benzeri davranır; EİDS yayın engeli `ALLOW_TEST_MODE=1` olmadan gevşetilmez. Yalnız kontrollü test ortamında `ALLOW_TEST_MODE=1`, `EIDS_MODE=deneme` ve `SHOW_CODES=1` kullanılabilir; gerçek e-posta/SMS gönderimi açılmaz ve üretim veritabanına dokunulmaz.

## Kendi sunucunda çalıştırma (EİDS için sabit IP)

```bash
cp .env.example .env      # doldur
docker compose up -d --build
```

Önüne HTTPS sonlandıran bir ters vekil (Caddy veya Nginx) koy. Vekil `x-forwarded-for` başlığını kendisi yazmalı. Sunucunun zamanlayıcısından günde bir şu isteği gönder: `curl -H "Authorization: Bearer $CRON_SECRET" https://adresin/api/cron`

Docker bu çalışma ortamında bulunmadığı için Docker akışı doğrulanmadı. Geçici embedded PostgreSQL ile izolasyonlu lokal E2E **14/14 geçti**; uygulama ve test aynı `devral_test` veritabanını kullandı. Bu, production veritabanı migration/seed veya canlı yayın doğrulaması değildir; ayrıntılar `TEST_SONUCLARI.md` dosyasındadır.
