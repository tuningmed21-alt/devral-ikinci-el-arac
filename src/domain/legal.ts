import { CATEGORIES } from './categories';
import { OPERATOR as O, SITE_NAME as S } from './site';

export type LegalDoc = { slug: string; title: string; draft: boolean; body: string };
const D = '2026-12-taslak-5';
const EIDS_CATEGORIES = CATEGORIES.filter((c) => c.eids).map((c) => c.name).join(', ');
const NEW_VEHICLE_CATEGORIES = CATEGORIES.filter((c) => c.newVehicleRule).map((c) => c.name).join(', ');
/** TASLAK metinler. Yayına çıkmadan önce bir avukat işletmenin gerçek durumuna göre düzenlemeli. */
export const LEGAL: LegalDoc[] = [
  { slug: 'uyelik-sozlesmesi', title: 'Üyelik ve platform kullanım sözleşmesi', draft: true, body: `
Sürüm: ${D}

## 1. Taraflar ve platformun hukuki konumu
Bu sözleşme, ${S} sitesini işleten ${O.legalName} (${O.address}, MERSİS ${O.mersis}) ile siteyi kullanan kişi arasında kurulur. Aşağıda işletmeye "${S}", kişiye "üye" denir.
${S}, 5651 sayılı İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanun kapsamında yer sağlayıcıdır; 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun kapsamında elektronik ticaret ortamı sağlar. Ancak mesafeli satış sözleşmesinin tarafı, satıcısı, komisyoncusu, ödeme aracısı veya yediemini değildir; taşıt satış bedeline veya kapora tahsilatına aracılık etmez. Platformdaki üyelik ve ilan hizmetleri şu anda ücretsiz sunulmaktadır; ileride isteğe bağlı ücretli galeri/vitrin veya ek hizmet paketleri sunulması hâlinde kapsam ve fiyatlar önceden açıkça duyurulur.

## 2. Üyelik ve 18 yaş beyanı
Üye olmak için "18 yaşını doldurduğumu ve Üyelik Sözleşmesi'ni okuduğumu, kabul ettiğimi beyan ederim." beyanını kayıt ekranındaki onay kutusuyla verir. Üyelik kişiye özeldir, başkasına kullandırılamaz ve verilen bilgilerin doğru olması üyenin sorumluluğundadır.

## 3. Bireysel ve ticari üyelik
Bireysel üyeler kendi taşıtlarını veya satma yetkisi bulunan taşıtları ilan edebilir. Taşıt ticaretini meslek edinenler yetki belgeleriyle galeri veya yetkili bayi üyeliğine başvurur. İkinci El Motorlu Kara Taşıtlarının Ticareti Hakkında Yönetmelik uyarınca bir takvim yılında üçten fazla ikinci el motorlu kara taşıtı satışı aksi ispatlanmadıkça ticari faaliyet karinesi doğurur; yetki belgesi zorunludur. Yetki belgesi askıya alınan veya iptal edilen işletmenin ilanları yayından düşürülür veya durdurulur.

## 4. Ücret
Üyelik, ilan vermek, ilanlara bakmak, mesajlaşmak ve site içindeki temel araçları kullanmak ücretsizdir. Kullanıcı ayrıca satın alma işlemi yapmadıkça ücret veya otomatik tahsilat doğmaz. İleride ücretli bir hizmet sunulursa kapsamı ve fiyatı önceden ayrıca açıklanır.

## 5. İlan ve mesajlaşma kuralları
İlandaki bilgilerin doğru ve güncel olması üyenin sorumluluğundadır. [İlan kurallarına](/sayfa/ilan-kurallari) uyulur. Başkasının fotoğrafı, metni veya kişisel verisi izinsiz kullanılmaz; mesajlaşma dolandırıcılık, taciz veya reklam için kullanılamaz. Platform, kapora veya ön ödeme tahsilatı yapmadığı için böyle bir ödeme talebini alıcıya risk uyarısı olarak gösterir.

## 6. Fikri mülkiyet ve otomatik erişim yasağı
Site tasarımı, metinleri, görselleri ve yazılımı ${S}'ye veya ilgili hak sahiplerine aittir. İçerik izinsiz çoğaltılamaz, indekslenemez, taranamaz veya toplu olarak kopyalanamaz. Herkese açık sayfaların arama motorlarınca taranması bu kısıtlama kapsamında değildir; özel hesap, mesaj ve yönetim alanları indekslenmez. Robot, scraping, otomatik sorgu veya hizmetin güvenliğini zayıflatacak teknik müdahale yasaktır.

## 7. İçerik denetimi, askıya alma ve itiraz
${S} kurallara aykırı ilanı düzeltmeye gönderebilir, durdurabilir veya kaldırabilir. Mevzuata aykırılık, sahtecilik şüphesi, yetkili makam talebi veya güvenlik riski varsa üyelik askıya alınabilir. Karara [destek sayfasından](/destek) itiraz edebilir; hukuka aykırı içerik iddiasında [bildirim formunu](/hukuka-aykiri-icerik) kullanabilirsin.

## 8. Sorumluluk
${S}, kodda açıklanan EİDS, kimlik, telefon ve galeri kontrollerini uygular. Bunun dışında taşıtın ayıplarından, tarafların beyanlarından ve aralarında kurulan sözleşmeden satıcı ve alıcı sorumludur. Kast ve ağır kusur hâlleri ile kanunun sınırlandırılmasına izin vermediği sorumluluklar saklıdır.

## 9. Üyeliğin sona ermesi
Üye, Hesabım > Güvenlik ve Gizlilik altındaki "Üyeliğimi sil" aracıyla üyeliğini istediği an silebilir. Mevzuat gereği saklanan kayıtlar [aydınlatma metnindeki](/sayfa/aydinlatma-metni) süre ve usullerle silinir veya anonimleştirilir.

## 10. Değişiklikler
Sözleşme değişirse üyeye yürürlükten makul bir süre önce bildirilir. Üye yeni metni kabul etmezse üyeliğini sona erdirebilir.

## 11. Uygulanacak hukuk ve başvuru yolları
Türk hukuku uygulanır. Tüketici sıfatı taşıyan üyelerin tüketici hakem heyetlerine ve tüketici mahkemelerine başvuru hakkı saklıdır. Siteyle ilgili başvurular için [künye ve iletişim](/sayfa/kunye) sayfasındaki kanallar kullanılır.` },
  { slug: 'ilan-kurallari', title: 'İlan verme ve yayın kuralları', draft: true, body: `
Sürüm: ${D}

## Kimler ilan verebilir
- Taşıtın sahibi ya da satma yetkisi verdiği kişi veya işletme. Motorlu kara taşıtlarında bu yetki, yayından önce Elektronik İlan Doğrulama Sistemi (EİDS) üzerinden sorgulanır; kimin yetkili sayıldığını bu sistem belirler.
- Taşıt ticareti yapan işletmeler, geçerli yetki belgesiyle galeri veya yetkili bayi üyeliği açar.

## EİDS kapsamındaki kategoriler
Aşağıdaki kategorilerde EİDS yetki doğrulaması yayından önce gerekir: ${EIDS_CATEGORIES}. Kategori eşleşmesi uygulamanın categories.ts tanımıyla aynıdır; kapsam dışı kategorilerde bu zorunluluk otomatik uygulanmaz.

## İlanda bulunması gerekenler
- Gerçek satış fiyatı, Türk lirası olarak.
- Marka, seri, model yılı ve kategoriye göre kilometre veya çalışma saati; il/ilçe.
- Taşıtın kendisine ait, güncel en az bir fotoğraf.
- Boya, değişen parça, hasar kaydı, rehin ve haciz gibi ayrıntılar biliniyorsa eklenir; bilinmeyen bilgi uydurulmaz.
- Galeri ilanlarında ayrıca yetki belgesi numarası ve şasi numarasının son 6 hanesi.

## 6 ay / 6.000 km ve fiyat kısıtı
newVehicleRule: true olarak işaretlenen kategoriler: ${NEW_VEHICLE_CATEGORIES}. Yürürlükteki geçici düzenleme kapsamındaysa ticari satıcılar ilk tescilinden itibaren 6 ay geçmemiş ve 6.000 kilometreyi aşmamış bu taşıtları ilana koyamaz. Ayrıca üretici veya distribütör tarafından tavsiye edilen güncel satış fiyatının üzerinde fiyatla pazarlama/ilan kısıtlaması uygulanabilir. Sürenin ve fiyat kısıtının yürürlükte olup olmadığı Ticaret Bakanlığı duyurularına ve site ayarındaki geçerli tarihe göre kontrol edilir; uydurma tarih yazılmaz.

## Deniz taşıtları
Deniz taşıtı ilanında Bağlama Kütüğü Ruhsatnamesi veya gemi sicil kaydı, gövde boyu, motor çalışma saati ve bayrak bilgisi istenir. Rehin, haciz veya diğer takyidat beyanları açıkça belirtilir. Devir işlemleri liman başkanlığı veya noter esaslarına göre yapılır; site devir işlemi yapmaz.

## Yasaklı ilan ve güvenlik kuralları
- Olmayan, satılmış veya satma yetkisi bulunmayan taşıt için ilan vermek.
- Kapora, ön ödeme veya başka bir ödeme talep etmek; platform böyle bir tahsilat yapmaz.
- Kilometre düşürmek, şasi veya plaka bilgisini manipüle etmek (change araç).
- Başkasının fotoğrafını kullanmak; farklı ilanlardaki aynı fotoğraf dHash kontrolüyle tespit edilebilir.
- Açıklama içine telefon, bağlantı, e-posta veya IBAN yazmak.
- Başka sitedeki ilanın metnini veya fotoğraflarını kopyalamak; kaçak, çalıntı veya sahte taşıt ilanı vermek.
- Kişileri ayıran, aşağılayan veya kişisel verilerini açıklayan ifadeler kullanmak.

## Kurallara uyulmazsa
İlan düzeltme için geri gönderilir veya kaldırılır. Yinelenmesi ya da sahtecilik hâlinde üyelik askıya alınır, gerektiğinde yetkili makamlara bildirim yapılır.` },
  { slug: 'aydinlatma-metni', title: 'KVKK aydınlatma metni', draft: true, body: `
Sürüm: ${D}

6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 10. maddesi kapsamında, veri sorumlusu ${O.legalName} (${O.address}, ${O.email}) olarak kişisel verilerini nasıl işlediğimizi açıklıyoruz. Bu metin bir bilgilendirmedir, onay istemez.

## Veri envanteri, amaç ve hukuki sebep
| Veri kategorisi | Amaç | Hukuki sebep |
|---|---|---|
| Ad, soyad, e-posta, şifrenin geri döndürülemez özeti | Üyeliği açmak ve yürütmek | Sözleşmenin kurulması ve ifası (m.5/2-c) |
| Google ile giriş verileri: google_sub, doğrulanmış e-posta, ad/soyad | Kimlik doğrulama ve güvenli giriş | Sözleşmenin kurulması ve ifası (m.5/2-c) |
| Telefon, kimlik doğrulama sonucu, ilan yetkisi sorgu sonucu, plaka | Yönetmeliğin ilan platformlarına yüklediği doğrulama | Hukuki yükümlülük (m.5/2-ç) |
| İlan bilgileri, fotoğraflar, değişiklik geçmişi | İlanı yayımlamak ve yönetmek | Sözleşmenin ifası (m.5/2-c) |
| Mesajlar, görüşme önerileri ve engelleme tercihleri | Alıcı ile satıcıyı görüştürmek, şikâyetleri incelemek | Sözleşmenin ifası (m.5/2-c), meşru menfaat (m.5/2-f) |
| Alıcı taşıt talepleri: ad-soyad, telefon, e-posta, taşıt kriterleri, bütçe ve notlar (buyer_requests) | Talep kaydını oluşturmak ve uygun ilan/yönetim süreçlerini yürütmek; üye olmadan bırakılabilir | Sözleşmenin ifası (m.5/2-c), meşru menfaat (m.5/2-f) |
| Satıcı davet kayıtları: kaynak ilan bağlantısı, hitap adı ve ön doldurma bilgileri (invites) | Rızaya dayalı ücretsiz ilan davetini iletmek ve "İlgilenmiyorum" tercihini hatırlamak | Meşru menfaat (m.5/2-f), hukuki yükümlülük (m.5/2-ç) |
| Şikâyet, hukuka aykırı içerik ve destek başvuruları: ad-soyad/kurum, e-posta, telefon, URL/ilan no, konu ve çözüm (cases) | Başvuruyu incelemek, 5651 kapsamındaki yükümlülükleri yerine getirmek ve hakkı korumak | Hukuki yükümlülük (m.5/2-ç), bir hakkın tesisi/kullanılması/korunması (m.5/2-e) |
| 5651 erişim/işlem kayıtları ve günlük hash mühürleri (access_log, access_seals) ile yönetim denetim izi (audit) | IP, port, zaman, işlem yolu ve durum kodunu güvenlik ve yasal kayıt amacıyla tutmak | Kanunlarda öngörülmesi ve hukuki yükümlülük (m.5/2-ç) |
| Galeri bilgileri: unvan, yetki belgesi, vergi numarası, adres | Ticari üyeliği doğrulamak | Hukuki yükümlülük (m.5/2-ç) |
| Favoriler, kayıtlı aramalar, garaj, dealer takip tercihleri | İstediğin hizmeti sunmak | Sözleşmenin ifası (m.5/2-c) |
| E-posta/SMS pazarlama tercihi ve onay kayıtları | Yalnız izin verilen kanallardan tanıtım iletisi göndermek | Açık rıza (m.5/1) |
| İlan fotoğraflarından taşıt tanıma önerisi | İlan formunu senin yerine doldurmak | Sözleşmenin ifası (m.5/2-c) |
| Arama metni, filtreler ve sonuç sayısı (search_telemetry) | Arama önerisi ve boş sonuç takibi | Meşru menfaat (m.5/2-f) |
| Değerleme sorgusu ve yaklaşık sonuç (valuation_logs) | Benzer ilanlara dayalı fiyat tahmini | Sözleşmenin ifası/meşru menfaat (m.5/2-c, m.5/2-f) |
| Öneri aracı yanıtları (advisor_logs) | Taşıt önerisi üretmek | Sözleşmenin ifası (m.5/2-c) |
| İlan görüntüleme, telefon, favori ve mesaj etkileşimleri (listing_events) | İlan istatistiği ve hizmet bildirimi | Meşru menfaat (m.5/2-f) |
| Oturum, doğrulama kodu, bildirim ve e-posta/SMS kuyruğu kayıtları | Güvenli oturum, doğrulama ve hizmet bildirimi | Sözleşmenin ifası (m.5/2-c), hukuki yükümlülük (m.5/2-ç) |
| Dosya anahtarları ve kalıcı silme kuyruğu (files, storage_deletions) | Fotoğrafı saklamak ve silme işlemini tamamlamak | Sözleşmenin ifası (m.5/2-c) |

T.C. kimlik numaranı saklamayız. Kimlik ve ilan yetkisi sorgusunda e-Devlet kullanıcı kodu ile döndürülen ad/soyad doğrulama amacıyla işlenir. Plaka şifreli saklanır ve herkese açık ilan yanıtında gösterilmez. Fotoğraflardaki konum bilgisi yükleme sırasında silinir. Google profil resmi varsayılan olarak kullanılmaz; baş harflerle oluşturulan avatar gösterilir.

İlan verirken fotoğraflarından taşıt tanıma önerisi sunabiliriz. Analiz için fotoğraf, konum bilgisi silindikten sonra görsel analiz hizmeti aldığımız işletmeye iletilir; sağlayıcının adı ve koşulları kesinleşince bu metin güncellenir. Analiz sonucu öneridir; sahipliği, ilan yetkisini veya taşıtın durumunu doğrulamaz.

## Kimlere aktarıyoruz
- İlan yetkisi sorgusu için Ticaret Bakanlığı'na: telefon, plaka ve ilan numarası.
- Barındırma, veritabanı, dosya saklama, e-posta, SMS ve görsel analiz hizmeti aldığımız işletmelere, yalnız hizmetin gerektirdiği kadar: [Barındırma/Veritabanı/Dosya/E-posta/SMS/Görsel Analiz Sağlayıcıları].
- Google ile giriş tercih edilirse kimlik doğrulama için Google'a: e-posta, ad/soyad ve google_sub.
- Kanunun yetki verdiği makamlara, usulüne uygun talep hâlinde.
- Diğer üyelere: ilanında adının baş harfleri (tercih edersen tam adın) ve isteyen ziyaretçiye doğrulanmış iletişim numarası görünür.

Hizmet sağlayıcıların unvanı, veri işleme rolü, sunucu bölgesi ve yurt dışına aktarım durumu henüz doğrulanmamıştır. Gerçekleşmiş bir Kurul bildirimi veya imzalanmış standart sözleşme varmış gibi beyanda bulunulmaz. Yurt dışına aktarım söz konusuysa KVKK m.9 kapsamındaki uygun güvenceler tamamlanmadan ilgili dış aktarım servisi canlıda açılmaz; sağlayıcı listesi ve aktarım değerlendirmesi hukukçu onayıyla tamamlanır.

## Ne kadar saklıyoruz
| Kayıt | Süre ve işlem |
|---|---|
| Arama telemetrisi, değerleme logları, öneri logları ve ilan etkileşim logları | Kayıt tarihinden itibaren 365 gün sonra otomatik silinir |
| Satıcı davetleri | Süresi dolmuş veya kullanılmamış davetler 90 gün sonra otomatik silinir; reddedilenlerde ad, not, kaynak ve ön doldurma alanları temizlenir |
| Kapanmış alıcı taşıt talepleri | 365 gün sonra kullanıcı ve iletişim alanları anonimleştirilir |
| Kapanmış destek/şikâyet kayıtları | Kapanma tarihinden itibaren 5 yıl sonra kişisel iletişim ve içerik alanları anonimleştirilir |
| Kimlik, telefon ve ilan yetkisi doğrulama alanları | Üyelik silindikten sonra 5 yıl sonra anonimleştirilir; mevzuat süresi hukukçu tarafından gözden geçirilir |
| Yayımlanmış veya kaldırılmış ilan satırı | Mevcut kod kaldırılmış ilan satırını silmez; saklama süresi hukukçu tarafından netleştirilecek |
| Üyelik onay kayıtları | Üyelik silindikten sonra 5 yıl sonra silinir |
| İşlem (trafik) kayıtları | 2 yıl |
| Mesajlar ve görüşmeler | Son etkinlikten itibaren 2 yıl |
| Tamamlanmamış ilan taslağı | 90 gün |
| Hizmet bildirimleri | 180 gün |
| Doğrulama kodları | 2 gün |
| E-posta/SMS kuyruğu | 30 gün |
| Süresi dolan oturumlar ve hız sınırları | Oturum için expires_at; hız sınırı kaydı 1 gün sonra silinir |
| Favoriler, kayıtlı aramalar, garaj | Sen silene veya üyelik kapanana kadar |

Zamanlı temizlik işi yukarıdaki süreleri uygular; "otomatik temizlik yok" açığı bu sürümde kapatılmıştır.

## Haklarını nasıl kullanırsın
Kanun'un 11. maddesindeki haklarını (verine erişme, düzeltme, silme, itiraz etme ve diğerleri) kullanabilirsin. Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ uyarınca başvuru yazılı olarak, ${O.kep} KEP adresinden, güvenli elektronik imza/mobil imza ile veya sistemde kayıtlı ${O.email} e-posta adresinden yapılabilir. Başvuruda ad-soyad, başvuru konusu, talep ve kimliği doğrulayacak zorunlu bilgiler bulunmalıdır; [başvuru formu](/hukuka-aykiri-icerik) da kullanılabilir.

Hesabım > Güvenlik ve Gizlilik altındaki "Verilerimi indir" ve "Üyeliğimi sil" öz-servis araçlarını kullanabilirsin. Başvurunu en geç 30 gün içinde sonuçlandırırız. Yanıtımızdan memnun kalmazsan Kişisel Verileri Koruma Kurulu'na şikâyet edebilirsin.` },
  { slug: 'cerez-politikasi', title: 'Çerez politikası', draft: true, body: `
Sürüm: ${D}

Sitenin çalışması için zorunlu oturum ve doğrulama çerezleri ile tarayıcıdaki işlevsel tercihleri kullanırız. Reklam veya üçüncü taraf izleme çerezi kullanılmaz. Google profil resmi varsayılan olarak yüklenmez; böylece ziyaretçi IP'si Google'a otomatik olarak iletilmez.

| Ad | Amaç | Tür | Taraf | Saklama süresi |
|---|---|---|---|---|
| __Host-oturum (üretim), oturum (yerel/önizleme) | Giriş yaptığını hatırlar | Zorunlu çerez | 1. taraf | 30 gün veya çıkış yapana kadar |
| eids | e-Devlet dönüşünde doğru ilana bağlanır | Zorunlu çerez | 1. taraf | 20 dakika |
| g_oauth | Google ile giriş işlemini güvenli biçimde taşır | Zorunlu çerez | 1. taraf | En fazla 10 dakika; işlem bitince silinir |
| karsilastir | Karşılaştırma listesini bu cihazda tutar | İşlevsel localStorage | 1. taraf | Sen silene kadar |
| son-bakilan | Son bakılan ilanları bu cihazda tutar | İşlevsel localStorage | 1. taraf | Sen silene kadar |
| gorunum | Liste görünümü tercihini bu cihazda tutar | İşlevsel localStorage | 1. taraf | Sen silene kadar |
| tema | Aydınlık/karanlık tema tercihini bu cihazda tutar | İşlevsel localStorage | 1. taraf | Sen silene kadar |
| cerez-bilgi | Bu bilgilendirmeyi gördüğünü hatırlar | İşlevsel localStorage | 1. taraf | Sen silene kadar |

Tarayıcı ayarlarından çerezleri ve localStorage kayıtlarını silebilirsin. Oturum çerezini kapatırsan giriş yapamazsın ama ilanlara bakmaya devam edebilirsin. Siteye istatistik veya reklam aracı eklenirse bu sayfa güncellenir ve kabul ile ret seçenekleri eşit biçimde sunularak onayın alınır.` },
  { slug: 'kunye', title: 'Künye ve iletişim', draft: true, body: `
Sürüm: ${D}

| | |
|---|---|
| Unvan | ${O.legalName} |
| Adres | ${O.address} |
| MERSİS | ${O.mersis} |
| Vergi dairesi ve numarası | ${O.taxOffice} |
| Telefon | ${O.phone} |
| E-posta | ${O.email} |
| KEP | ${O.kep} |
| Yer sağlayıcı | ${O.hostingProvider} |

## 5651 sayılı Kanun kapsamında uyar-kaldır / hukuka aykırı içerik bildirim usulü
Hukuka aykırı olduğu düşünülen içeriği [bildirim formuyla](/hukuka-aykiri-icerik) iletebilirsin. Başvuruda içeriğin adresi veya ilan numarası, ihlalin nedeni ve iletişim bilgilerin bulunmalıdır. Yer sağlayıcı olarak mevzuatın öngördüğü uyar-kaldır sürecini uygularız; resmî makam talepleri ve acil durumlar için [destek sayfasını](/destek) kullanabilirsin.

Destek için [destek sayfasını](/destek), yasal başvurular için [hukuka aykırı içerik formunu](/hukuka-aykiri-icerik) kullanabilirsin.` },
  { slug: 'ticari-ileti-metni', title: 'Ticari elektronik ileti izni', draft: true, body: `
Sürüm: ${D}

6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun ve Ticari Elektronik İleti ve Hizmet Sağlayıcılar Hakkında Yönetmelik kapsamında ticari elektronik ileti iznini nasıl kullandığımızı açıklarız.

## Hangi kanallardan ve hangi amaçla ileti gönderilir?
Yalnız senin açıkça izin verdiğin e-posta ve/veya SMS kanalından, kampanya, yenilik ve bülten amacıyla ileti gönderilebilir. Mevcut sürümde pazarlama gönderim özelliği etkin değildir; hizmet bildirimleri (güvenlik, doğrulama kodu, ilan durumu) pazarlama izninden bağımsız olarak gönderilir. İleride kampanya/bülten gönderimi açılırsa yalnız verdiğin izin kapsamındaki kanal ve amaçlar kullanılır.

## İzin isteğe bağlıdır
Pazarlama izni hizmetin şartı değildir; üyelik, ilan verme veya siteyi kullanmak için pazarlama izni vermek zorunda değilsin. İzni vermediğin durumda da temel hizmetlerden yararlanabilirsin.

## İzni geri alma
İZNİ Hesabım > Bilgilerim > Tercihler ekranından veya iletideki ret bağlantısından / İYS üzerinden her zaman, hiçbir gerekçe göstermeksizin ve ücretsiz olarak geri alabilirsin. Geri alma hizmet bildirimlerini (güvenlik, doğrulama kodu ve ilan durumu) etkilemez. Ret tercihinin kaydı, bir daha pazarlama iletisi gönderilmemesi için saklanır.` },
];
