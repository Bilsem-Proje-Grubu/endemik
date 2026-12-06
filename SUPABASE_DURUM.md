# Supabase Proje Durumu (2026-12-06)

Zaman aşımı nedeniyle duraklatılan projeleri geri yükleme denemesi.

| Proje | ID | Bölge | Durum |
|---|---|---|---|
| Odakhane | yfnrprhjpljwybtwbkjx | ap-southeast-1 | Geri yükleme başlatıldı (COMING_UP) |
| medar | hbucdbboodmwleuesgjt | eu-west-1 | Zaten açıktı (ACTIVE_HEALTHY) |
| endemik | pabjrrdyevnpknxjgxjo | eu-west-2 | KAPALI (INACTIVE), açılamadı |

## endemik neden açılmadı?
Ücretsiz planda aynı anda en fazla 2 aktif proje olabilir. `medar` ve `Odakhane`
bu hakkı doldurdu. Supabase `free_project_limit` hatası döndürdü.

## Seçenekler
- Pro plana geçmek: https://supabase.com/dashboard/org/zknxhwuuaopagxrcttez/billing
- `medar` veya `Odakhane`'den birini duraklatıp `endemik`'i geri yüklemek.

## Yapılacaklar
- [ ] Supabase > Account > Access Tokens sayfasından `Claude2` token'ını sil
      (token sohbette paylaşıldı).
- [ ] `endemik` için karar ver (Pro plan ya da başka bir projeyi duraklatma).
- [ ] İstenirse ücretsiz projelerin tekrar duraklanmaması için haftalık
      zamanlanmış istek kur.
