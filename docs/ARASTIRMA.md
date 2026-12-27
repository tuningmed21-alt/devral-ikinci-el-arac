---
title: "Devral: araştırma raporu"
lang: tr
---

Aralık 2026. Hukuki bölümler bilgilendirmedir, avukat görüşünün yerini tutmaz. Resmî Gazete, mevzuat.gov.tr ve kvkk.gov.tr sayfaları açılamadığı için mevzuat, bu metinleri yayımlayan ve özetleyen başka kaynaklardan okundu. Yayından önce resmî metinden teyit edilmeli.

# Kısa sonuç

- Site kurulabilir ve ücretsiz çalışabilir. Önündeki en büyük şart, motorlu kara taşıtı ilanlarında Ticaret Bakanlığı'nın **EİDS** doğrulamasıdır. Bu bağlantı açılmadan otomobil, motosiklet, kamyon gibi ilanlar yayımlanamaz.
- Deniz taşıtı, bisiklet, dorse, ATV ve iş makinesi ilanlarında EİDS şartı bulmadık. İstenirse yayın bu kategorilerle başlayabilir.
- Vercel'in ücretsiz planı kişisel ve ticari olmayan kullanım içindir. Deneme için yeterlidir, işletme sitesi için ücretli plan gerekir.

# Hukuk

## İkinci el motorlu kara taşıtı ticareti
Dayanak: Motorlu Kara Taşıtlarının Ticareti Hakkında Yönetmelik, 27 Ağustos 2024 tarihli ve 32645 sayılı Resmî Gazete.

- **Kapsam (m.4):** motosiklet, otomobil, arazi taşıtı, otobüs, kamyonet, kamyon ve lastik tekerlekli traktör.
- **Platformun görevleri (m.22):** kimlik ve telefon doğrulama, yılda bir yenileme, 5 yıl saklama; ilanda ad veya baş harf; yayından önce ilan yetkisi sorgusu; yetki belgesi kontrolü; internet ve telefonla destek; yanıltıcı ilanı önleme.
- **Galerinin ilanı (m.20 ve 21):** tanıtım bilgileri ve yetki belgesi numarası.
- **Üç satış sınırı:** bir takvim yılında üçten fazla satış, aksi ispatlanmadıkça ticari sayılır.
- **6 ay ve 6.000 km:** yeni taşıtın ticari satışını sınırlayan geçici kural 1 Ocak 2027'ye kadar uzatılmıştı. 11 Aralık 2026 itibarıyla devam edip etmeyeceği belli değildi. Sitede tarih yönetimden değişir.
- **EİDS:** Bakanlık duyurusuna göre Haziran 2025'ten beri bütün taşıt ilanlarında zorunlu. Başvuruda firma kodu, dönüş adresi ve sunucu IP'si isteniyor. Basına yansıyan yaptırımlar: Mart 2025'te 1,2 milyon TL, Haziran 2026'da bir sosyal medya şirketine 5 milyon TL.

## Elektronik ticaret (6563)
- Site üzerinden sipariş veya sözleşme kurulmuyorsa Bakanlığın soru-cevap metnine göre ETBİS kaydı gerekmeyebilir. Bu yüzden sitede "satın al" ve ödeme yoktur. Teyit gerekir.
- Tanıtım iletisi için önceden onay ve 3 iş gününde durdurma gerekir.
- Anayasa Mahkemesi, m.9/1'i tüketici sözleşmeleri yönünden iptal etti (Resmî Gazete 2 Haziran 2026). Karar Mart 2027 başında yürürlüğe giriyor. Platform sorumluluğunu etkileyebilir, avukata sorulmalı.

## İnternet yayını (5651)
Yer sağlayıcı bildirimi, trafik kaydının 1-2 yıl saklanması, uyarı üzerine kaldırma, bazı kararların 4 saat içinde uygulanması.

## Kişisel veriler (KVKK)
- Aydınlatma ile açık rıza ayrı sunulmalı (Kurul'un Mart 2026'da yayımlanan 2026/347 sayılı ilke kararı). Kayıt formu buna göre yazıldı.
- Çalışanı 50'den ve bilançosu 100 milyon TL'den az olan işletmeler için VERBİS istisnası var.
- Vercel ve Neon yurt dışında olduğu için standart sözleşme ve 5 iş günü içinde bildirim gerekir.

## Deniz taşıtları
2,5 metre ve üstü özel tekneler bağlama kütüğüne kayıtlıdır, devir liman başkanlığında veya noterde yapılır. Güvenlik sayfası ve kontrol listesi buna göre hazırlandı.

## Fiyatın para birimi
Taşıt satış sözleşmelerinde döviz yasağı nedeniyle fiyatlar yalnız Türk lirası.

# İncelenen platformlar

| Platform | Aldığımız incelik |
|---|---|
| arabam.com | Ücretsiz değer hesabı, garaj ve hatırlatmalar, uygun araç önerisi |
| sahibinden (Oto360 haberleri) | Tek yerde değer, geçmiş ve ekspertiz düşüncesi |
| mobile.de | Beş basamaklı fiyat değerlendirmesi, kayıtlı arama, satıcı takibi |
| AutoScout24 | Fiyat etiketini yeterli veri yoksa göstermemek |
| Autotrader UK | Favorinin fiyatı düşünce haber verme |
| CarGurus | Fiyat geçmişi ve ilanın kaç gündür yayında olduğu |
| YachtWorld | Boy, gövde malzemesi, motor ve kabin gibi tekneye özgü filtreler |

Tasarım, metin, fotoğraf ve ilanların hiçbiri bu sitelerden alınmadı.

## Bizim ileri götürdüklerimiz
1. **Türkçe cümleyle arama:** "14 metre yelkenli Muğla" yazınca filtreler kendiliğinden ayarlanır.
2. **Açık fiyat hesabı:** değerlendirmenin dayandığı ilanlar tek tek listelenir.
3. **Şeffaflık karnesi:** ilanın ne kadar açık bilgi verdiğini 100 üzerinden gösterir, eksikleri yazar.
4. **Değişiklik geçmişi:** fiyat gibi kilometre de sonradan değiştiyse ilanda tarihiyle görünür.
5. **Mesajda dolandırıcılık uyarısı:** kapora, IBAN, onay kodu veya bağlantı isteyen mesajın altına uyarı düşer.
6. **Görüşme önerisi:** gün, saat ve yer önerilir, karşı taraf tek dokunuşla yanıtlar.
7. **Taşıta göre kontrol listesi:** otomobil, tekne, bisiklet ve iş makinesi için ayrı ayrı.
8. **Kara ve deniz tek yerde,** boya ve değişen şemasıyla, farkları vurgulayan karşılaştırmayla.

# Tasarım

- Araç alışverişinin büyük bölümü telefondan yapılıyor. Alt menü, kaydırmalı fotoğraf ve sabit iletişim çubuğu bunun için var.
- Baymard araştırmaları: seçili filtreler görünür olmalı, birden çok değer seçilebilmeli, kartta en az üç fotoğraf bulunmalı. Üçü de uygulandı.
- Vitrin tasarımı: beyaz zemin, büyük görseller, geniş ve kalın başlıklar, fren lambası kırmızısı. Taşıt görsellerinin hepsi bu proje için üç boyutlu üretildi, başka sitelerden fotoğraf alınmadı.

# Yazılım

| Konu | Seçim | Neden |
|---|---|---|
| Çatı | Next.js 16, React 19, TypeScript | Vercel'de doğrudan çalışır, sayfalar arama motorlarına hazır gelir |
| Veritabanı | PostgreSQL (Neon) | Filtre, metin araması ve kayıt bütünlüğü tek yerde |
| Fotoğraf | Vercel Blob | Yüklemede küçültülür, konum bilgisi silinir |
| Mesajlaşma | 5 saniyede bir tazeleme | Vercel işlevleri açık bağlantı tutmak için uygun değil |
| Zamanlı işler | Vercel Cron | Ücretsiz planda günde bir |
| Güvenlik | scrypt şifre özeti, şifreli plaka, istek sınırları, içerik güvenliği başlığı | Kütüphane sayısı az tutuldu, bilinen açık yok (npm audit) |

# Doğrulanamayanlar

- EİDS bağlantısı gerçek servise karşı çalıştırılmadı. Bakanlığın verdiği bilgiler gerekir.
- E-posta ve SMS gerçek sağlayıcıyla denenmedi.
- Görünüm gerçek tarayıcıda değil, çizim aracıyla kontrol edildi. Tıklama ve formlar benzetimli tarayıcıda denendi.
- Marka ve model listesi genel bilgiyle derlendi, resmî bir listeyle karşılaştırılmadı.
- "Devral" adının marka durumu sorgulanmadı.

# Kaynaklar

- 27.08.2024 tarihli ve 32645 sayılı Resmî Gazete'deki yönetmelik (alomaliye ve Lexpera yayını), Aralık 2025 değişikliği (alomaliye)
- Ticaret Bakanlığı EİDS duyurusu (Haziran 2025), EİDS Yetki Doğrulama entegrasyon belgesi V2.2 (ticaret odaları yayını), elektronik ticaret soru-cevap metni
- Anadolu Ajansı (Mart 2025), TRT Haber, Satınalma Dergisi (Aralık 2026), yerel basın (Haziran 2026)
- Yer Sağlayıcı Yönetmeliği (Lexpera), KVKK ilke kararı 2026/347 (RG 24.03.2026/33203), Bağlama Kütüğü Uygulama Yönetmeliği m.14
- Vercel: Fair Use, Limits, Cron, Static IPs ve Blob belgeleri. Neon: fiyat ve bağlantı belgeleri
- Baymard Institute ürün listesi araştırmaları, Microsoft Clarity ve Overfuel otomotiv verileri
- arabam.com, mobile.de, AutoScout24, Autotrader, CarGurus ve YachtWorld'ün kendi yardım ve özellik sayfaları
