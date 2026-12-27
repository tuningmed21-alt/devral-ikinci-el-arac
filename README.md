# Devral

Karada ve denizde ikinci el taşıtlar için ücretsiz ilan sitesi. Otomobilden yelkenliye 22 kategori, 800'den fazla marka, yaklaşık 7.900 seri.

Üye olmadan bütün ilanlar, fiyat değerlendirmesi, değer hesabı, karşılaştırma ve öneri aracı açıktır. İlan vermek, mesaj yazmak, favori ve garaj için ücretsiz üyelik gerekir.
İlan verirken hızlı akış varsayılandır: başlık, açıklama ve fotoğrafla başlanır; eksik zorunlu bilgiler kısa kontrolle tamamlanır. Fotoğraflardan taşıt tanıma önerisi (yalnız yapılandırıldıysa) ve açıklamadan bilgi ayırma desteklenir; ayrıntılı form isteğe bağlıdır.

## Belgeler

| Dosya | İçindekiler |
|---|---|
| `docs/VERCEL-KURULUM.md` | Vercel'de yayına alma adımları ve ortam değişkenleri |
| `docs/YAYIN-ONCESI.md` | Yayından önce yapılacaklar, hukuki ve teknik kontrol listesi |
| `docs/ARASTIRMA.md` | Hukuk, yazılım, tasarım ve platform araştırması |
| `src/domain/legal.ts` | Sözleşme, KVKK ve çerez metinlerinin taslakları (avukat kontrolü gerekir) |

## Bilgisayarında çalıştırma

Node.js 22 veya üstü ve PostgreSQL 15 veya üstü gerekir.

```bash
npm install
cp .env.example .env      # DATABASE_URL ve APP_SECRET'i doldur; SHOW_CODES=1, ALLOW_TEST_MODE=1 ve EIDS_MODE=deneme satırlarını aç
npm run db:migrate
npm run db:seed           # yalnız katalog: 22 kategori, 835 marka, 7.871 seri
npm run dev               # http://localhost:3000
npm run admin -- senin@adresin.com   # üye olduktan sonra kendini yönetici yap
```

## Klasörler

| Klasör | Görevi |
|---|---|
| `src/domain` | Kategoriler, katalog, arama, fiyat hesabı, ilan kuralları, görsel eşlemesi. Hem sunucu hem tarayıcı kullanır |
| `src/server` | Veritabanı, oturum, ilan, mesaj, EİDS, bildirim, zamanlı işler |
| `src/views` | Ekranlar |
| `src/app` | Next.js sayfaları ve API |
| `db/migrations` | Veritabanı şeması |
| `tests` | `npm test` (kurallar) ve `npm run test:e2e` (çalışan siteye karşı uçtan uca) |

Arayüzde Plus Jakarta Sans ve Outfit kullanılır (SIL Open Font License, `public/font`). `public/font` altındaki Archivo dosyaları artık kullanılmıyor. `public/gorsel` altındaki taşıt görsellerinin hepsi bu proje için üç boyutlu olarak üretildi; başka bir siteden alınmış fotoğraf yoktur. Bu görseller yalnız geliştirme ve testteki örnek ilanlarda (`src/domain/samples.ts`) kullanılır; veritabanına örnek ilan yüklenmez, gerçek ilanlarda satıcının yüklediği fotoğraflar görünür.

## Eski sürümden geçiş

Bu paketi aynı Vercel projesine ve aynı veritabanına yüklemen yeterli. Üyeler, gerçek ilanlar ve mesajlar olduğu gibi kalır; kurulum yalnız eksik katalog kayıtlarını ekler.
