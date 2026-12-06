# NotAI & Odak (Expo)

## APK üretmek (bilgisayarda, Node.js 18+ gerekli)
1. Klasörü açıp terminalde: `npm install`
2. Sürüm uyumu için: `npx expo install --fix`
4. Expo hesabı ile giriş: `npx eas-cli login`
5. İlk kez: `npx eas-cli build:configure` (sorarsa Android seç)
6. APK: `npx eas-cli build -p android --profile preview`
   Bitince çıkan linkten APK'yı telefona indirip kur.

Notlar: Düzenleme motoru çevrimdışı çalışır (Claude gerekmez). PDF, telefonun paylaş menüsüyle kaydedilir.
Uygulama arayüzü `assets/html.js` içindedir.

**Önemli:** Mikrofon özelliği özel (native) modül kullanır, Expo Go'da ÇALIŞMAZ. Denemek için doğrudan APK üret (6. adım). Telefonda Google ses/konuşma servisi ve Türkçe dil paketi kurulu olmalı.
