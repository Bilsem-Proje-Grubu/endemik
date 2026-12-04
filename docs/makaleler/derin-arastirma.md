# Derin araştırma notları (Endemik)

Sadece doğrulanan kaynaklar. Doğrulanamayanlar en altta.

## 1. Benzer proje var mı?
Benzer uygulamalar var: iNaturalist, eBird, Kuşbank, GLOBE Observer, WhaleAlert, "Endemik Bitki ve Hayvanlar" (MobiRoller, 2021; özellikleri doğrulanamadı), GeoBotanik Pro. Bizim birleşimi (94 Türkiye endemik türü + yaklaşık lokalite haritası + yakınlık bildirimi + onaylı vatandaş kaydı + konum gizleme) birlikte sunan bir çalışma bulamadık. "İlk/tek" demeyin; "bulabildiğimiz kadarıyla" deyin.

## 2. Konum gizleme
- Chapman 2020, GBIF, doi:10.15468/doc-5jp4-5g10: hassas türlerde konumu genelleştirin.
- Beery & Bondi 2021, arXiv:2106.11236: rastgele ~1 km kaydırma yeterince korumaz (alan %87 azalabiliyor). Sabit ızgara daha güvenli.
- Contreras-Díaz ve ark. 2023, Biol. Conserv., doi:10.1016/j.biocon.2023.110042.
- iNaturalist yardım sayfası: gizli nokta 0,2°×0,2° kutuda.
→ Uygulamada: kullanıcı noktaları 0,1° ızgara hücresine yuvarlanıp ~8 km daire olarak gösteriliyor (src/privacy.js, supabase/privacy.sql).

## 3. Harita tasarımı
- Harrower & Brewer 2003, doi:10.1179/000870403235002042 (ColorBrewer): sıralı veride (CR>EN>VU) sıralı renk.
- Mace ve ark. 2008, doi:10.1111/j.1523-1739.2008.01044.x: IUCN kategorileri.
- Hurlbert & Jetz 2007, doi:10.1073/pnas.0704469104: tür dağılım haritalarında ölçek/alan etkisi.
- Shriner, Wilson & Flather 2006, Ecol. Appl. 16(5):1660–1673.
→ Uygulamada: dolgu rengi tehdit kategorisi; renk tek başına anlam taşımasın diye rozet metni (CR/EN/VU) de yazılıyor.

## 4. Vatandaş bilimi ve eğitim
- Dickinson ve ark. 2010, doi:10.1146/annurev-ecolsys-102209-144636
- Pocock ve ark. 2017, PLOS ONE, doi:10.1371/journal.pone.0172579
- Tulloch ve ark. 2013, doi:10.1016/j.biocon.2013.05.025
- Şekercioğlu ve ark. 2011, doi:10.1016/j.biocon.2011.06.025 (Türkiye)
- Médail & Quézel 1999, doi:10.1046/j.1523-1739.1999.98467.x (Akdeniz sıcak noktası)
- Boncu, Candel & Popa 2022, Sustainability 14(16):10400

## 5. Açık işler (bilinen eksikler)
- 94 türün sadece 5'inde IUCN kategorisi var. Haritadaki tehdit rengi o kadar türde görünür. Kalanları IUCN Red List'ten tek tek doğrulamak gerekir (uydurma veri eklenmedi).
- Fotoğraf 35/94, morfoloji 18/94.
- PWA bildirimi uygulama kapalıyken güvenilir değil; tam çözüm yerel (Android) uygulama.

## Doğrulanamadı (kullanmayın)
Ixmeier & Kranz 2024; Chapman & Grafton 2008; arXiv 2111.07274 ve 2005.00324 yazarları; AA haberi (akademik değil).
