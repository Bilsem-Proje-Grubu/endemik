// Konum gizleme: hassas türlerin tam koordinatı herkese açık gösterilmez.
// Kaynak: Chapman 2020 (GBIF) ve Beery & Bondi 2021 — rastgele küçük kaydırma yetersizdir,
// bunun yerine sabit bir ızgara hücresine yuvarlamak (genelleştirme) önerilir.
export const GRID_DEG = 0.1;          // ~11 km'lik hücre
export const USER_RADIUS_KM = 8;      // hücreyi kapsayan daire yarıçapı

export function snapPoint(lat, lng, step = GRID_DEG) {
  const snap = (v) => (Math.floor(v / step) + 0.5) * step;
  return { lat: +snap(lat).toFixed(4), lng: +snap(lng).toFixed(4) };
}

// IUCN kategorisini mevcut statü metninden çıkarır (veri yoksa null).
const RE = /\b(CR|EN|VU|NT|LC)\b/;
export function threatCode(sp) {
  const t = `${sp.statusIntl || ''} ${sp.statusNational || ''}`;
  const m = t.match(RE);
  return m ? m[1] : null;
}
export const THREAT_COLOR = { CR: '#d7301f', EN: '#fc8d59', VU: '#fdcc8a', NT: '#b8d98a', LC: '#6fcf4f' };
export const THREAT_LABEL = { CR: 'CR Kritik', EN: 'EN Tehlikede', VU: 'VU Hassas', NT: 'NT Yakın tehdit', LC: 'LC Az endişe' };
