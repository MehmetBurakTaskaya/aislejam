# Aislejam

**Uçağa en hızlı hangi sırayla binilir?** Birbirinin aynısı üç kabin, aynı yolcular, üç farklı biniş sırası; tarayıcıda yan yana simüle ediliyor.

[English](README.md) | **Türkçe**

![Aynı anda dolan üç kabin: arkadan öne, rastgele ve Steffen yöntemi](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/aislejam](https://mehmetburaktaskaya.github.io/aislejam/)**

## Neden yaptım

Havayolları yolcuları arkadan öne doğru çağırır, çünkü kulağa mantıklı gelir: önce en uzak sıralar dolsun, kimse kimsenin önünden geçmek zorunda kalmasın. Bunun aslında hiç sıra gözetmeden binmekten daha yavaş olduğunu, hatta Jason Steffen adında bir fizikçinin ikisini de geçen bir sıralama bulduğunu okumuştum. Gözümle görmeden pek inanmadım; ben de içinde koridor, bagaj ve koltuk komşusu olan en küçük modeli yazıp üç kabini alt alta koydum.

Boş zaman projesi. Model bilerek basit tutuldu ve çıkan süreler gerçek bir uçak için tahmin değil. Asıl merak ettiğim sıralamanın _neden_ böyle çıktığıydı; bunu da kabinlerden çok, her kabinin altındaki şerit gösterdi.

## Ekranda ne var

- **Üç şerit, tek tohum (seed).** Her şeritte aynı insanlar biner: aynı koltuklar, aynı bagajlar, aynı yürüme hızları. Değişen tek şey kapıdaki sıra. Her şeridin açılır menüsünde yedi yöntem var: arkadan öne, rastgele, Steffen, önden arkaya, cam-orta-koridor (WilMA), ters piramit ve dönüşümlü bölgeler.
- **Yolcu durumları.** Dolu koyu nokta: yürüyor. İçi boş nokta: birinin arkasında bekliyor. Kehribar nokta: bagajını yerleştiriyor. Kehribar halka: oturan komşularının yol vermesini bekliyor. Gri koltuk: oturdu.
- **Koridor şeridi.** Her kabinin altında zaman soldan sağa, sıralar önden (üst) arkaya (alt) doğru akar. Kehribar, o sıranın tıkandığı anları; gri, arkasında biriken kuyruğu gösterir.
- **Monte Carlo paneli.** 100, 300 ya da 1000 tohumu bir Web Worker içinde çalıştırır ve her şerit için toplam biniş süresinin dağılımını medyanlarıyla gösterir.

![Çok sayıda tohum üzerinden biniş sürelerinin dağılımı](docs/media/montecarlo.gif)

## Model

Koridor, her sıraya bir hücre düşen bir hücre dizisidir. Bir hücrede tek yolcu durabilir.

1. Yolcular, seçilen yöntemin verdiği sırayla ön kapıda kuyruğa girer. İlk hücre boşalır boşalmaz sıradaki içeri adım atar.
2. Yolcu her seferinde bir hücre ilerler, o da ancak öndeki hücre boşsa. Adım atarken iki hücreyi birden tutar; yani yürüyen kuyruk duran kuyruktan daha çok yer kaplar. Kimse kimseyi geçemez.
3. Kendi sırasına gelen ve el bagajı olan yolcu durup bagajını yerleştirir. Süre normal dağılımdan çekilir (ortalama ve yayılım ayarlanabilir, alt sınır bir saniye). Bu sırada koridor hücresi doludur.
4. Ardından, koridor ile kendi koltuğu arasında oturmakta olan her yolcu için bir "yer açma" cezası öder. Koridor koltuğu dolu ve cam kenarına gidiyorsanız bir ceza; koridor ve orta doluysa iki. Hücre hâlâ doludur.
5. Yolcu oturur, hücre boşalır.

Zaman 0,1 saniyelik adımlarla ilerler ve bütün süreler tam adıma yuvarlanır; böylece aynı tohum her zaman birebir aynı koşuyu verir.

Kitaptaki sırayı iki şey bozabilir. Yolcuların bir kısmı **grubunu dinlemez** ve kuyrukta rastgele bir yere düşer. Bir kısmı da aynı sıranın aynı tarafında yan yana oturan iki üç kişilik **gruplar** hâlinde seyahat eder; grup, ilk üyesi çağrıldığında cam kenarındaki önde olacak şekilde birlikte biner.

Bir yolcuya dair rastgele olan her şey, sıra belirlenmeden önce tohumdan üretilir ve ayarlar ne olursa olsun koltuk başına aynı sayılar çekilir. Yani tek bir kaydırıcıyı oynatmak tek bir şeyi değiştirir.

### Modelde olmayanlar

- Baş üstü dolapları hiç dolmaz; kabin doldukça bagaj yerleştirmek de yavaşlamaz.
- Tek kapı, tek koridor; ters yönde yürüyen ya da yanlış koltuğa oturan yok.
- Kapıda darboğaz yok: sıradaki yolcu her zaman hazır bekliyor.
- Duran yolcu koridorda bir sıralık yer kaplar. Gerçekte bagaj kaldıran biri daha fazlasını kaplar.
- Steffen sıralaması, yolcuların kapıda tam istenen sıraya dizilebildiğini varsayar. Gerçekliğe tek selam "grubunu dinlemeyenler" kaydırıcısı.

## Bulduklarım

Aşağıdaki bütün sayılar `npm run measure -- 500` çıktısından: yöntem başına 500 tohum (1'den 500'e), varsayılan ayarlar (30 sıra, 3+3, 180 yolcu, %85'i el bagajlı, yerleştirme süresi 9 ± 4 sn, yürüme hızı 1 sıra/sn, oturan komşu başına 5 sn, 5 bölge, grubunu dinlemeyen yok, birlikte seyahat eden yok). Süreler medyan, dakika:saniye.

**1. Rastgele biniş arkadan öne binişi, Steffen ikisini de geçiyor. Hiç yakın bile değil.**

| Yöntem             | Medyan | %5–%95 aralığı | rastgeleye göre |
| ------------------ | -----: | -------------: | --------------: |
| Önden arkaya       |  21:32 |  20:09 – 22:59 |           1,46× |
| Arkadan öne        |  18:32 |  17:19 – 19:56 |           1,26× |
| Dönüşümlü bölgeler |  18:04 |  16:52 – 19:28 |           1,23× |
| Rastgele           |  14:43 |  13:38 – 15:52 |           1,00× |
| Ters piramit       |  13:08 |  12:12 – 14:02 |           0,89× |
| WilMA              |  12:25 |  11:36 – 13:17 |           0,84× |
| Steffen            |   8:48 |    8:28 – 9:10 |           0,60× |

Aynı tohumlar eşleştirildiğinde rastgele biniş 500 koşunun 500'ünde arkadan öne binişten, Steffen de 500'ünde rastgeleden hızlıydı. Steffen'in 500 koşudaki en yavaş sonucu (9:36) bile rastgele binişin en hızlısından (12:16) iki buçuk dakikadan fazla öndeydi.

**2. Bölge sayısı arttıkça arkadan öne biniş kötüleşiyor.** Aynı ayarlarla arkadan öne medyanı 2 bölgede 15:47, 3 bölgede 16:57, 5 bölgede 18:32, 10 bölgede 21:36, her sıra ayrı bir bölge olduğunda 28:11. Çağrı ne kadar düzenliyse herkesi o kadar aynı birkaç sıraya yığıyor; orada aynı anda ancak bir iki kişi bagaj yerleştirebiliyor, koridorun geri kalanı bekliyor. Tek bölge zaten rastgele biniş demek (14:43).

**3. Söz dinlemeyen yolcular arkadan öne binişi hızlandırıyor.** Yolcuların %20'si grubunu dinlemediğinde arkadan öne medyanı 18:32'den 16:59'a iniyor; %50'de 15:07. Steffen'de tersi oluyor: tam uyumla 8:48, %10'da 9:48, %20'de 10:44, %50'de 12:51. Kimse çağrıya uymayana kadar Steffen önde kalıyor, ama kırılgan bir üstünlük bu: %30'da hiçbir koreografi gerektirmeyen düz cam-orta-koridor yönteminin yalnızca 1:40 kadar önünde (11:30'a karşı 13:13).

**4. Bagaj ve yer açma olmayınca sıranın pek önemi kalmıyor.** El bagajı ve yer açma cezası sıfırlandığında arkadan öne, rastgele ve Steffen 6:55, 7:00 ve 6:46'da bitiyor. Bütün fark, biri koridorda durduğunda olanlardan geliyor.

Daha küçük gözlemler: yolcuların %60'ı grup hâlinde seyahat ettiğinde Steffen yaklaşık bir buçuk dakika kaybediyor (8:48'den 10:23'e), rastgele biniş ise neredeyse hiç etkilenmiyor (14:43'ten 15:00'a). 2+2 kabinde sıralama aynı, farklar daha küçük (arkadan öne 10:50, rastgele 9:14, Steffen 5:55).

## Kontroller

| Kontrol                            | Aralık                 |
| ---------------------------------- | ---------------------- |
| Sıra sayısı                        | 10 – 40                |
| Koltuk düzeni                      | 3+3 ya da 2+2          |
| Biniş bölgesi sayısı               | 2 – 10                 |
| El bagajı olan yolcular            | %0 – %100              |
| Bagaj yerleştirme süresi, yayılımı | 0 – 30 sn, ± 0 – 15 sn |
| Yürüme hızı                        | 0,4 – 2 sıra/sn        |
| Oturan komşunun önünden geçme      | kişi başı 0 – 20 sn    |
| Grubunu dinlemeyenler              | %0 – %100              |
| Birlikte seyahat edenler           | %0 – %80               |
| Zaman ölçeği                       | 1× – 128×              |
| Tohum                              | 0 – 999999             |

Bütün durum adres çubuğundaki sorgu dizgisinde tutulur; herhangi bir kurulum bağlantı olarak paylaşılabilir.

| Tuş     | İşlev                         |
| ------- | ----------------------------- |
| `Space` | Oynat / duraklat              |
| `R`     | Aynı tohumla baştan başlat    |
| `N`     | Yeni tohum                    |
| `S`     | Sona atla                     |
| `[` `]` | Yavaşlat, hızlandır           |
| `M`     | Monte Carlo koşularını başlat |
| `T`     | Açık / koyu tema              |
| `?`     | Kısayol listesi               |

`prefers-reduced-motion` açıksa simülasyon kendiliğinden başlamaz ve yolcular hücreden hücreye kaymadan geçer.

## Yerelde çalıştırma

Node 20.19 ya da üstü gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # simülasyonun birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki Monte Carlo sayılarını yazdırır
npm run capture    # GIF'leri yeniden kaydeder (Chrome ve ffmpeg ister, derlemeden sonra)
```

### Yayınlama

`.github/workflows/deploy.yml`, `main` dalına her gönderimde projeyi derleyip GitHub Pages'e yayınlar. Taban yol derleme sırasında depo adından alınır; depo yeniden adlandırılınca hiçbir şeyi elle değiştirmek gerekmez. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapmak yeterli. Başka bir yol için elle derleme: `BASE_PATH=/bir/yol/ npm run build`.

## Yol haritası

- Sınırlı kapasiteli baş üstü dolapları; geç binenler yer aramak zorunda kalsın
- Dolaplar doldukça uzayan yerleştirme süresi
- İki kapı ve çift koridorlu kabinler
- Kapı hızı sınırı; darboğazın ne zaman koridordan kapıya geçtiğini görmek için
- Uçaktan iniş; onu optimize etmeye kimse uğraşmıyor gibi

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya
