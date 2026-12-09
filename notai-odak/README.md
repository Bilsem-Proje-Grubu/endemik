# NotAI & Odak (Expo)

## APK üretmek (bilgisayarda, Node.js 18+ gerekli)
1. Klasörü açıp terminalde: `npm install`
2. Sürüm uyumu için: `npx expo install --fix`
4. Expo hesabı ile giriş: `npx eas-cli login`
5. İlk kez: `npx eas-cli build:configure` (sorarsa Android seç)
6. APK: `npx eas-cli build -p android --profile preview`
   Bitince çıkan linkten APK'yı telefona indirip kur.

Notlar: Düzenleme motoru çevrimdışı çalışır (Claude gerekmez). PDF, telefonun paylaş menüsüyle kaydedilir.
Uygulama arayüzü `src/app.html` içindedir. Değiştirdikten sonra `node scripts/build-html.js` çalıştırın; bu komut `assets/html.js` dosyasını üretir.

**Nasıl çalışır:** Yaz sekmesinde söylenen metin cümlelere bölünür. "…lazım, …gerekiyor, pazartesi, sınav" gibi cümleler **Görevler**'e (tarihiyle), konu anlatımları **Dersler**'e gider. Ders, cümledeki sözcüklerden bulunur (fotosentez → Fen, gazel → Edebiyat); o dersin sekmesi yoksa kendiliğinden açılır. Konu başlığı anlatılan içerikten bulunur (klorofil, glikoz → Fotosentez); o derste aynı konu daha önce açıldıysa notlar oraya eklenir. Sağ üstteki ⚙️ ile tema (otomatik/açık/koyu, 8 hazır renk ya da kendi rengin, yazı boyutu) değiştirilebilir. Her şey telefonda saklanır, internet gerekmez.

**Önemli:** Mikrofon özelliği özel (native) modül kullanır, Expo Go'da ÇALIŞMAZ. Denemek için doğrudan APK üret (6. adım). Telefonda Google ses/konuşma servisi ve Türkçe dil paketi kurulu olmalı.

## Site sürümü
`node scripts/build-web.js` komutu `../public/notai` klasörüne tarayıcıda çalışan (PWA, çevrimdışı) sürümü üretir. Endemik sitesi gh-pages'e çıkınca uygulama `<site>/notai/` adresinde açılır. Tarayıcıda sesle yazma için Chrome/Edge gerekir; PDF'ler indirilir.

## 1.4.0
- **Haftalık program (Pzt–Paz):** "pazartesi sabah 8de uyanmam gerekiyor" gibi gün + saat içeren cümleler otomatik programa "Uyan" olarak yazılır. Program her pazartesi sıfırlanır (geçmiş haftalar silinir), gelecek haftalar 3 hafta ileriye kadar görülebilir.
- **Manzara arka planları:** 8 adet uygulamaya özel çizim (telifsiz) + isteğe bağlı kendi fotoğrafın + perde ayarı.
- **Yeni tema seçenekleri:** 20 renk, ikinci renk seçimi, köşe yuvarlaklığı, yazı tipi, kart stili (çerçeveli / gölgeli / cam).
