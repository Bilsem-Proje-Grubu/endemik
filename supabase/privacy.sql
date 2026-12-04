-- İsteğe bağlı ama ÖNERİLİR: halka açık okumada koordinatı ~11 km ızgaraya yuvarlar.
-- Supabase > SQL Editor'da bir kez çalıştırın. Tam koordinat yalnızca yöneticide kalır.
create or replace view public.sightings_public as
select id, species_id, species_name, note, status, created_at,
       (floor(lat / 0.1) + 0.5) * 0.1 as lat,
       (floor(lng / 0.1) + 0.5) * 0.1 as lng
from public.sightings
where status = 'approved';
grant select on public.sightings_public to anon, authenticated;
-- Görünüm çalıştıktan sonra anonim kullanıcının ham tabloyu okumasını kapatın:
-- drop policy "herkes onaylıyı okur" on public.sightings;
