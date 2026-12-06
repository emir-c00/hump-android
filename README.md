# Denge — Adaptif TDEE, trend kilo ve enerji dengesi

MacroFactor mantığıyla çalışan, yargısız (adherence-neutral), koyu temalı ve çevrimdışı çalışan bir PWA.
Yemek veritabanı yok: gün sonunda toplam kaloriyi (istersen protein/karb/yağ) tek seferde girersin; uygulama
tartı ve kalori kayıtlarından gerçek harcamanı (TDEE) öğrenir ve hedeflerini haftalık check-in'de günceller.

**Teknik yığın:** React 19 + Vite 8 + TypeScript (strict) + Tailwind CSS 4 + Recharts 3 + Lucide.
Harici sunucu yok; tüm veriler tarayıcıda (`localStorage`) tutulur.

## Hızlı başlangıç

Gereken: Node.js 20.19+ ya da 22.12+.

```bash
npm install
npm run dev        # geliştirme sunucusu (http://localhost:5173)
npm test           # algoritma testleri (vitest, Monte Carlo simülasyonu dahil)
npm run build      # tsc + üretim derlemesi → dist/
npm run preview    # dist/ klasörünü yerelde sun (service worker burada etkin)
```

Uygulamayı ilk açtığında **"Örnek 30 günlük veriyle dene"** düğmesiyle (kurulum ekranında ve sağ üstteki Ayarlar
penceresinde) algoritmayı, check-in akışını ve tüm grafikleri hemen test edebilirsin.

### Yayınlama (PWA)

`dist/` klasörü tamamen statiktir; Netlify, Vercel, Cloudflare Pages veya GitHub Pages'e olduğu gibi yüklenebilir.
`base: './'` kullanıldığı için alt dizinde de çalışır. Service worker yalnızca **HTTPS** (veya `localhost`) üzerinde
etkinleşir. Telefonda siteyi açıp "Ana ekrana ekle" dediğinde uygulama tam ekran ve çevrimdışı çalışır.
İkonları değiştirirsen `python3 scripts/make-icons.py` PNG'leri SVG'den yeniden üretir (Playwright gerekir).

## Android uygulaması (APK)

`android/` klasörü Capacitor 9 projesidir; web derlemesi (`dist/`) uygulamanın içine gömülür, internet gerekmez.
Gerekenler: Node.js 24+ (Capacitor CLI), JDK 21, Android SDK (platform 37, build-tools 37).

```bash
npm run android:apk      # vite build → cap sync android → gradlew assembleRelease
# çıktı: android/app/build/outputs/apk/release/app-release.apk
```

* **İmza:** `android/keystore/denge-release.jks` ve `android/keystore.properties`. Güncellemeler aynı anahtarla
  imzalanmazsa Android üstüne kurmaz (önce kaldırmak gerekir, veriler silinir). Bu iki dosyayı sakla, paylaşma.
* **Sürüm:** her güncellemede `android/app/build.gradle` içindeki `versionCode` bir artırılır, `versionName` ve
  `package.json` sürümü güncellenir.
* **Android'e özel davranış** (`src/lib/native.ts`): service worker kaydedilmez; JSON/CSV yedekleri Android'in
  "Farklı kaydet" penceresiyle kaydedilir (`SaveFilePlugin.java`); geri tuşu önce açık pencereyi kapatır, sonra
  sekme geçmişinde geri gider, en sonda uygulamayı arka plana alır; fotoğraf için ayrı Kamera ve Galeri düğmeleri.
  Sistem çubukları ve klavye boşlukları Capacitor `SystemBars` ile (`insetsHandling: native`) yönetilir.
* Simgeler ve açılış görselleri: `python3 scripts/make-android-icons.py`.

## Arayüz: 3 sekme

Altta sabit üç sekme var; hepsi aynı depodan beslenir, bir sekmedeki değişiklik diğerlerine anında yansır.
Sağ üstteki ayarlar simgesi: örnek veri, JSON/CSV dışa-içe aktarma, trend hassasiyeti, sıfırlama.

| Sekme | İçerik |
|---|---|
| **Hedef ve Kurulum** | Mezura ile yağ oranı (US Navy; boy, boyun, bel, kadında kalça) → yağ oranı, yağsız kütle, yağ kütlesi canlı; "Bu yağ oranını profile uygula". Profil (yaş, boy, başlangıç/hedef kilo, yağ oranı, aktivite: Sedanter / Haftada 1–2 / 3–4 / 5–6 gün / Yoğun sporcu) ve canlı BMR + TDEE, formülüyle hesap dökümü. Hedef tipi, diyet arası anahtarı, agresiflik slider'ı (%0,25–1,5, renkli risk bölgeleri), kalori tabanı ve açık/fazla hesabı. Makrolar: protein (g/kg güncel, hedef ya da yağsız kütle; sabit gram) önce ayrılır, kalan kalori karbonhidrat ve yağa bölünür: 4 hazır dağılım (Dengeli 50/50, Düşük yağ 70/30, Düşük karb 30/70, Ketojenik 10/90) ve ince ayar kaydırıcısı (solda yağ, sağda karbonhidrat; % ve gram canlı), yağ kilo başına 0,5 g'ın ya da kalorinin %15'inin altına inerse uyarı, döngüde normal/yüksek gün makroları, bu haftanın programının canlı önizlemesi. Yüksek kalorili günler, check-in günü. Yöntem ve kaynakça. |
| **Strateji** | "Hedefi düzenle" ve "Haftalık check-in" kısayolları. **İlerlemen** kartı (kilo vermede): şimdiye kadar yakılan tahmini yağ, yakılacak yağın tamamlanan yüzdesi, hedef kilona kalan ve hedef kilodaki tahmini yağ oranı tek cümlelik özelliğiyle; "Nasıl hesaplandı?" dökümü. **Bugün** kartı: günün planı ve gerçekte yenen kalori/protein/yağ/karbonhidrat (çubuklar), "Makrolarımı gir" ile makro bölümü açılır; kayıt penceresinde günün planı, "Plana göre doldur", plana göre fark ve "Plana uymasam hesap şaşar mı?" açıklaması. Aktif program kartı: Pazartesi–Pazar yığılmış sütunlar (protein mercan, yağ hardal, karbonhidrat yeşil; gramlar blok içinde, kalori mavi hapta; yüksek günler daha uzun). Güne dokununca makro payları, gerçekleşen kayıtla kıyas ve tek seferlik yüksek gün seçimi. "Yeni program" ve "Programı düzenle" (aynı makro düzenleyicisi; değişiklik grafiğe anında yansır, geçmiş günler kilitli). Etiketi sığmayan küçük bloklar (ör. ketojenik karb) okunabilir en küçük yüksekliğe büyütülür. Hedef kartı: hedef kilo, hedef hız (kg ve %), "Yeni hedef" / "Hedefi düzenle", ilerleme çubuğu, planlanan ve gerçek trend hızına göre iki tarih, hedef geçmişi. |
| **Takip ve Analiz** | Ortalama ve fark özeti, kilo grafiği (tartı koyu mor çizgi, trend açık mor çizgi + içi boş noktalar, isteğe bağlı kalori bazlı tahmini gerçek kilo), 1H/1A/3A/6A/1Y/Tümü ve günlük/haftalık görünüm. 30/90 günlük değişim ("Bekleniyor" durumu), beş metrik (trend kilo, tahmini gerçek kilo ve su farkı, haftalık değişim, enerji açığı, 30 günlük tahmin), adaptif TDEE + güven skoru + mini grafik. **Beslenme günlüğü:** her gün girilen P, Y, K, kalorisi ve tahmini açık (o günün en iyi harcama tahmini − yenen) tek tabloda; satıra dokununca o günün kaydı açılır, altta son 7 günün ortalama ve toplam açığı. Veri kaynakları: tarih seçmeli hızlı giriş (tartı + etiket; protein, yağ, karbonhidrat, kalori bunlardan; tahmini giriş, eksik say; haftalık mezura → yağ oranı geçmişi ve isteğe bağlı profil güncellemesi). İlerleme fotoğrafı (ön/yan/arka/diğer; telefonda kamera ya da galeri). **İlerleme günlüğü:** her tartı, ölçü (mezura ya da elle yağ oranı) ve fotoğraf aynı gün satırında, o günün trend kilosuyla eşlenmiş; ölçüsüz fotoğraf günü en son ölçüyle (tarihiyle) eşlenir. Tümü / Fotoğraflar / Ölçüler filtresi, aylara göre gruplu. Tam ekran fotoğraf görüntüleyici: trend, tartı, yağ oranı, bel; önce/sonra karşılaştırma (aynı pozdaki ilk fotoğrafla; gün, kg, yağ puanı ve bel farkı). |

## Hesap zinciri (kullanıcı örneği)

192 cm, 113,3 kg, %31 yağ, haftada 3–4 gün egzersiz (orta aktif):

```
yağsız kütle      = 113,3 × (1 − 0,31)            = 78,2 kg
BMR (Katch-McArdle) = 370 + 21,6 × 78,2            = 2.059 kcal   (Cunningham 1991)
TDEE              = 2.059 × 1,55                  = 3.191 kcal   (standart aktivite çarpanı)
hız %1,15/hafta   = 0,0115 × 113,3                = 1,30 kg/hafta
günlük açık       = 1,30 × 7.700 ÷ 7              = 1.433 kcal
günlük ortalama   = 3.191 − 1.433                 = 1.760 kcal
normal gün (Çar + Cmt yüksek, +%10) = 7 × 1.760 ÷ (7 + 2 × 0,10) = 1.711 → 1.710 kcal
yüksek gün        = 1.711 × 1,10 = 1.882        → 1.880 kcal (5’e yuvarlama artığı Pazar’a)
```

MacroFactor aynı kişi için 1.686 / 1.851 kcal (haftalık ortalama 1.733) ve −1,29 kg/hafta başlatmıştı; bu, onun
başlangıç harcama tahmininin ≈3.152 kcal olduğunu gösterir. Denge'nin 3.191 kcal'si bundan %1,2 farklıdır. 14 günden
sonra iki uygulama da başlangıç formülünü bırakıp tartı ve kalori kayıtlarından ölçülen harcamayı kullanır.

## Algoritma

Tüm hesaplar `src/lib/` altında, React'ten bağımsız saf fonksiyonlardır ve test edilir.

### 1. Ölçülen ve trend kilo — `engine.ts`

```
Trend_bugün = Trend_dün + α · (Ölçülen − Trend_dün)      α = 0,10 (Ayarlar'dan 0,05–0,25)
```

* Tartı olmayan günlerde girdi, iki tartı arasındaki doğrusal ara değerdir; böylece 2 günde bir tartılmak trendin
  zaman sabitini bozmaz. Son tartıdan sonra trend sabit kalır.

### 2. Adaptif TDEE ve güven skoru — `engine.ts`

* **İlk 14 gün:** başlangıç formülü (güncel trend kiloyla) × aktivite katsayısı.
* **14. günden itibaren:** son 14–21 günlük kayan pencere (pencere son tartı gününde biter):

  ```
  TDEE_ham = Ortalama_Alınan_Kalori − (Trend_Kilo_Değişimi · 7700) / Gün_Sayısı
  ```

  Ortalamaya yalnızca kalori girilen günler katılır; eksik/girilmemiş günler **0 sayılmaz**.
* **Gecikme düzeltmesi:** α = 0,1 olan EWMA gerçek kilonun ≈ (1−α)/α = 9 gün gerisinden gelir. Bu yüzden pencere
  içi değişim, trendin kendi eğimiyle düzeltilmiş trend üzerinden ölçülür: `TrendDüz = Trend + ((1−α)/α) · eğim₇`.
  Düzeltme olmadan (saf EWMA farkı) diyetin 3.–6. haftasında TDEE 110–180 kcal düşük çıkıyor ve diyet arası
  geçişlerinde ±80 kcal sapıyor (bkz. `simulation.test.ts`).
* **Yumuşatma:** günlük tahmin, ham pencere değerine güvene göre yaklaşır (yüksek 0,08 / orta 0,04; ilk günlerde
  formül zayıf bir önsel bilgi gibi davranır), günlük değişim en fazla ±100 kcal. Kilo değiştikçe tahmin, formülün
  kiloya duyarlılığıyla ölçeklenir.
* **Güven skoru** (son 14 gün): `skor = 100 · min(tartı/7, kalori_günü/14)`; tahmini giriş yarım gün sayılır.
  ≥85 Yüksek, ≥55 Orta, altı Düşük. **Düşük güvende TDEE güncellemesi otomatik durur** (check-in'de de TDEE sabit
  tutulur, hedef yalnızca güncel kiloya göre ayarlanır).

Monte Carlo doğrulaması (120 sentetik kullanıcı, AR(1) su gürültüsü, 2 günde bir tartı, ±200 kcal günlük oynama,
formül gerçeği 250 kcal fazla tahmin ediyor): 4. haftadan sonra ortalama sapma < 40 kcal, standart sapma ≈ 90–120 kcal;
diyet arası öncesinde ve sonrasında ortalama sapma < 45 kcal.

### Yargısız davranış: plana uymamak hesabı şaşırtmaz

Harcama tahmini plandan değil, girilen kaloriden ve trend kilodan hesaplanır; haftalık döngü de alınana göre değil
plana göre dengelenir. `adherence.test.ts` bunu uygulamanın kendi akışıyla (kurulum, günlük kayıt, check-in,
döngü) 8 haftalık simülasyonla sınar (8 tohum ortalaması, gerçek harcama formülün 150 kcal altında):

| Senaryo | İlk hedef | 8. hafta hedefi | Harcama hatası |
|---|---|---|---|
| Plan kadar yer, doğru girer | 1.945 | 1.761 | +41 kcal |
| Her gün 200 kcal az yer, doğru girer | 1.945 | 1.748 | +44 kcal |
| 200 kcal az yer, hedefi girer | 1.945 | 1.954 | +244 kcal |

Az yiyip doğru giren kişinin hedefi yükselmez; yalnızca yediği yerine hedefi yazan kişide harcama şişer.

### 3. Tahmini gerçek kilo (enerji dengesi)

```
Tahmini_Gerçek_bugün = Tahmini_Gerçek_dün + (Alınan_Kalori − TDEE) / 7700
```

* Başlangıç noktası ilk tartıdır. Sabah tartısıyla hizalıdır: bir günün değeri önceki günün kalorisini içerir.
* Her gün için o günün **en iyi TDEE tahmini** kullanılır (21 gün sonraki, daha çok veri görmüş tahmin; son
  21 günde güncel tahmin). Böylece ilk 2 haftanın formül hatası kalıcı bir kaymaya dönüşmez.
* Kaydı olmayan / eksik sayılan günler son 14 günün kayıtlı ortalamasıyla doldurulur (TDEE hesabıyla tutarlı varsayım).
* Takip ve Analiz sekmesi, son tartıyı aynı günün tahmini gerçek kilosuyla karşılaştırır: *"Tartıda 112,8 kg çıktın ama kalori açığına
  göre tahmini gerçek kilon 111,8 kg. Aradaki +1,0 kg büyük olasılıkla su tutumu (etiket: Tuzlu Yemek)."*

### Günlük giriş: yalnızca makrolar

Protein, yağ ve karbonhidrat girilir; kalori `4 × P + 9 × Y + 4 × K` ile hesaplanır. Kayıtlı bir günün (ör. MacroFactor'dan
gelen, lif ve etiket farklarını içeren) toplamı ya da "Plana göre doldur" ile gelen hedef, makrolar değişmedikçe korunur;
bir makro değişince kalori yeniden hesaplanır. Yalnızca toplam kalorisi olan eski kayıtlar makro girilmedikçe aynen kalır.

### İlerleme: yakılan yağ ve hedefteki yağ oranı — `bodyComp.ts`

```
Açık_gün        = o günün en iyi harcama tahmini (tdeeBest) − yenen     (bugün ve girilmeyen günler sayılmaz)
Yağ payı        = YK ÷ (YK + 10,4 × ρL ÷ ρF)                           ρF = 9.441, ρL = 1.816 kcal/kg (Hall 2008)
Yakılan yağ     = Σ Açık_gün × Yağ payı ÷ ρF                           (yağ kütlesi her gün güncellenir)
Hedefte yağ YK  : YK + YağsızKütle₀ + k × 10,4 × ln(YK ÷ YK₀) = Hedef kilo   (Forbes eğrisi; Forbes 1987, Hall 2007)
                  k = 1 yalnız diyet, k = 0,5 antrenmanla (yağsız kütle kaybı ≈ yarıya iner; Ballor ve Poehlman 1994)
```

Başlangıç noktası son yağ oranı ölçümü (elle ya da mezura), yoksa kurulumdaki yağ oranı, o da yoksa BMI'den kaba tahmin
(Deurenberg 1991). Örnek: 113,1 kg, %31, 5 günde 6.294 kcal açık → ≈0,63 kg yağ; 95 kg'da tahmini %21–23 (ACE: ortalama).

### 4. Hedefler — `targets.ts`

```
planlanan_değişim (kg/hafta) = ± hız% · trend_kilo
hedef_kalori = max(TDEE_kilitli + planlanan_değişim · 7700 / 7, kalori_tabanı)
```

Makrolar her gün o günün kalorisinden hesaplanır (döngüde normal ve yüksek gün ayrı):

```
protein_g   = g/kg × referans kilo        (ya da sabit gram; her gün aynı)
kalan_kcal  = günün_kalorisi − protein_g × 4
karb_g      = kalan_kcal × karb_payı ÷ 4
yağ_g       = kalan_kcal × (1 − karb_payı) ÷ 9
uyarı       : yağ_g < 0,5 × kilo   ya da   yağ_g × 9 < günün_kalorisi × 0,15
```

* TDEE her gün güncellenir ama **hedeflere yalnızca haftalık check-in'de yansır** (plan zaman çizelgesi:
  `PlanEntry`). Ayar değişiklikleri aynı kilitli TDEE ile bugünden itibaren geçerli yeni bir plan kaydı açar.
* **Haftalık bütçeli döngü** (`weekPlan.ts`): her Pazartesi–Pazar haftası bir bütçe bloğudur; bütçe, günlerin plan
  ortalamalarının toplamıdır (normalde 7 × günlük hedef). Her gün, o gün bilinenlerle hesaplanır:

  ```
  kalan_bütçe = kalan_gün · ortalama + Σ(geçmiş günlerin ortalaması − geçmiş günlerin hedefi)
  normal_gün  = kalan_bütçe / (kalan_gün + yüksek_gün_sayısı · X)
  yüksek_gün  = normal_gün · (1 + X)          (MacroFactor kuralı: yüksek gün, normal günün +%X'i)
  ```

  Geçmiş günler kilitlidir; seçim hafta ortasında değişirse fark kalan günlere yayılır. Yuvarlama artığını
  haftanın son günü alır, böylece toplam kcal'si kcal'sine korunur. Normal gün tabanın altına inecekse taban uygulanır
  ve yüksek günler buna göre küçülür. Tek seferlik seçimler seçildikleri günle birlikte saklanır (`cycleOverrides`),
  geçmiş haftalar o gün gösterilen değerlerle yeniden hesaplanabilir. Dengeleme alınan kaloriye göre değil plana göre
  yapılır: bir gün fazla yemek sonraki günlerin hedefini düşürmez (yargısız yaklaşım).

### 5. Dönemsel değişim, enerji dengesi, hedef tarihi — `analytics.ts`

* 3/7/30 günlük değişim: trend için gün farkı, tartı için son tartı ile ~N gün önceki en yakın tartı. Plan satırı,
  geçerli plandaki (taban sonrası) hızla beklenen değişimdir.
* Enerji dengesi: son 7/30 tam günde `ortalama(alınan − TDEE)` ve kg/hafta karşılığı.
* **Planlanan hıza göre tarih:** gün gün simülasyon; hız vücut ağırlığının yüzdesi olduğu için kilo düştükçe kg/hafta
  küçülür, TDEE formülün kiloya duyarlılığıyla azalır, taban her gün uygulanır, kalan diyet arası günleri eklenir.
* **Gerçekleşen trende göre tarih:** son 14 günlük trend eğimiyle doğrusal uzatma.

### 6. Haftalık check-in — `state.ts`

* Seçilen hafta gününde (önceki check-in'den en az 4 gün sonra) uygulama açıldığında otomatik çalışır: o sabahki
  adaptif TDEE kilitlenir, gelecek haftanın kalori/makro hedefleri yeniden hesaplanır ve önce → sonra özeti gösterilir.
* Uygulama haftalarca açılmadıysa tek bir check-in yapılır. Ayarlar'da "Şimdi check-in yap" ve geçmiş listesi var.

### 7. US Navy yağ oranı — `formulas.ts`

```
Erkek: %YO = 495 / (1,0324 − 0,19077·log10(bel − boyun) + 0,15456·log10(boy)) − 450
Kadın: %YO = 495 / (1,29579 − 0,35004·log10(bel + kalça − boyun) + 0,22100·log10(boy)) − 450
```

## Klasör yapısı

```
src/
  lib/                 Saf algoritma ve veri katmanı (React yok)
    engine.ts          Trend, gecikme düzeltmesi, adaptif TDEE, güven, tahmini gerçek kilo
    targets.ts         Kalori hedefi, taban, agresiflik bölgeleri, makrolar, plan zaman çizelgesi
    weekPlan.ts        Haftalık bütçeli kalori döngüsü (tekrarlayan + tek seferlik yüksek günler)
    analytics.ts       3/7/30 gün değişim, enerji dengesi, haftalık uyum, hedef tarihleri
    state.ts           Onboarding, günlük kayıt, check-in, diyet arası, bakım (maintenance), içe aktarma doğrulaması
    derive.ts          Arayüzün tek seferde ihtiyaç duyduğu türetilmiş görünüm
    formulas.ts        Mifflin-St Jeor, Katch-McArdle, aktivite çarpanları, US Navy, enerji dökümü
    explain.ts         Hesap dökümü satırları ve kaynakça
    trendView.ts       Takip grafiği aralıkları, haftalık toplama
    progressLog.ts     İlerleme günlüğü: tartı, ölçü, yağ oranı ve fotoğraf eşlemesi, önce/sonra farkı
    nutritionLog.ts    Beslenme günlüğü (günlük makro, kalori, tahmini açık), makrodan kalori
    bodyComp.ts        Yakılan yağ, Forbes eğrisiyle hedefteki yağ oranı, ACE sınıfları
    photos.ts          Fotoğraf küçültme, IndexedDB deposu, önizleme adresleri, yedek
    sample.ts          Örnek 30 günlük veri (bilinen "gerçek" modelden, deterministik)
    io.ts              JSON/CSV dışa-içe aktarma, dosya kaydetme, pano
    storage.ts         localStorage kalıcılığı (erişilemezse oturum belleği)
    date.ts format.ts labels.ts rng.ts
    __tests__/         Birim testleri + Monte Carlo simülasyonu
  store/               useSyncExternalStore tabanlı küçük depo, hash yönlendirme
  components/
    ui/                Kart, hap düğme, segment, çip, alan, hesap dökümü, alt sayfa (sheet), logo
    charts/            Recharts: Trend kilo, TDEE, Yağ oranı; güven ibresi
    setup/             Yağ oranı hesaplayıcı, profil, hedef, makro ve program kartları
    strategy/          MacroFactor tarzı haftalık program grafiği, makro renkleri
    sheets/            Hızlı giriş, check-in, ayarlar pencereleri
    photos/            Fotoğraf ekleme, önizleme, tam ekran görüntüleyici, ilerleme günlüğü
    dashboard/         Check-in sonuç penceresi
    log/               Günlük giriş düzenleyicisi, beslenme günlüğü
    settings/          Hedef tipi ve agresiflik kontrolleri
  pages/               Hedef ve Kurulum, Strateji, Takip ve Analiz
public/                manifest.webmanifest, ikonlar
vite.config.ts         Derlemede tüm dosyaları önbelleğe alan service worker'ı (sw.js) üreten küçük eklenti
```

## Veri biçimleri

* **JSON yedek:** uygulama durumunun tamamı (profil, ayarlar, kayıtlar, plan, check-in geçmişi). İsteğe bağlı
  `photoData` alanında fotoğraflar (kimlik → JPEG data URL) da yer alır; geri yüklemede önizlemeler yeniden üretilir.
* **Birleştirme dosyası** (`"kind": "denge-merge"`): yalnızca içindeki günlerin tartı, makro ve ölçülerini günceller;
  diğer günler, fotoğraflar, plan ve ayarlar değişmez. `scripts/macrofactor-pdf-to-denge.py` MacroFactor PDF
  dışa aktarımının günlük özetinden bu dosyayı üretir.
* **Fotoğraflar:** cihazda IndexedDB'de (`denge-photos`) tutulur; durumda yalnızca kimlik ve poz vardır. Yüklenen
  görüntü uzun kenarı 1.440 px JPEG'e küçültülür, liste için 320 px önizleme üretilir. Fotoğraflar sunucuya gitmez.
* **CSV:** `tarih, tarti_kg, etiketler, kalori_kcal, protein_g, karb_g, yag_g, durum, bel_cm, boyun_cm, kalca_cm, yag_orani_pct`
  (`yag_orani_pct`: elle girilen yağ oranı; + dışa aktarımda hesaplanan `trend_kg, tahmini_gercek_kg, tdee_kcal, hedef_kcal,
  yag_orani_hesap_pct, foto_sayisi`). `durum`: `girildi`, `tahmini`,
  `eksik`. Etiketler `|` ile ayrılır. Virgül ya da noktalı virgül ayırıcı kabul edilir; aynı tarihteki kayıtlar güncellenir.

## Tasarım notları

* Gece mavisi yüzeyler, tek marka vurgusu lavanta. Veri renkleri renk körlüğüne göre doğrulanmış sıradan:
  trend mavi, enerji/tahmini turuncu, ortalama su yeşili. Kırmızı/sarı/yeşil yalnızca agresiflik riskinde, ikon + etiketle.
* Günlük aşım/eksikler için uyarı rengi yok; vurgu haftalık ortalamada.
* Barlow / Barlow Semi Condensed (Latin + Latin Genişletilmiş alt kümeleri) uygulamayla birlikte paketlenir,
  dışarıdan font yüklenmez. Türkçe sayı biçimi: 112,4 kg · 2.215 kcal; girişlerde virgül ve nokta kabul edilir.

> Bu uygulama tıbbi tavsiye vermez. Hızlı kilo kaybı, düşük kalori ve sağlık durumları için bir uzmana danış.
