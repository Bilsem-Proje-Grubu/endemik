import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import './style.css';
import species from './data/species.json';
import gbif from './data/gbif.json';
import { hasBackend, addSighting, getApprovedSightings, getLocalSightings, adminLogin, adminLogout, adminSession, adminList, adminSetStatus, adminDelete, blurCoord, USER_RADIUS_KM, flushQueue, getSpeciesPhotos, submitScore, getTopScores, adminDeleteScore, validName } from './supabase.js';
import { startWatching, stopWatching, notifyEnabled, speciesNear, distanceKm } from './geo.js';
import { aiFillSpeciesInfo } from './ai.js';
import { chatAvailable, ask, preloadLM } from './chat.js';
import { makeQuiz } from './quiz.js';
import { visionMeta, loadVision, recognize } from './vision.js';
import { waitSeconds } from './ratelimit.js';
import * as offline from './offline.js';
import { prepareImage } from './photo.js';
import { initSwipe, swipeEnabled, setSwipeEnabled, swipeReverse, setSwipeReverse } from './swipe.js';
import { initTheme, getTheme, setTheme, getCustom, setCustomColor, resetTheme, customWarnings, PRESETS } from './theme.js';

const app = document.getElementById('app');
const LIST_PAGE = 'https://www.tarimorman.gov.tr/DKMP/Menu/49/Tur-Eylem-Planlari';
const byId = new Map(species.map((s) => [s.id, s]));
let approved = []; // Supabase'ten gelen onaylı kullanıcı kayıtları
let map = null;
let cleanup = null; // sayfadan çıkarken çalışır (kamerayı kapatır)
let dirtyCheck = null; // doluysa true döner (yazılmış form varken kaydırarak sayfadan çıkılmasın)
let slideDir = null;   // sekme geçişi animasyonunun yönü

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Resmi olmayan (veya yüklenemeyen) türler için hayvan grubuna uygun simge.
const FAUNA_ICON = {
  'agri-kertenkelesi': '🦎', 'iskenderun-kertenkelesi': '🦎', 'van-kertenkelesi': '🦎', 'col-varani': '🦎',
  'marmaris-semenderi': '🦎', 'kafkas-semenderi': '🦎',
  'anadolu-engeregi': '🐍', 'beyazbantli-dag-engeregi': '🐍', 'hopa-engeregi': '🐍',
  'firat-kaplumbagasi': '🐢', 'trakya-tosbagasi': '🐢',
  'tavas-kurbagasi': '🐸',
  'karadeniz-alabaligi': '🐟', 'siraz-baligi': '🐟',
  'akbez-geyik-bocegi': '🪲', 'avrupa-kirmizi-orman-karincasi': '🐜',
  'kelaynak': '🐦', 'tepeli-pelikan': '🐦', 'turna': '🐦', 'dag-horozu': '🐦', 'toy': '🐦',
  'alageyik': '🦌', 'hatay-dag-ceylani': '🦌',
  'mugla-ili-akdeniz-foku': '🦭', 'mersin-ili-akdeniz-foku': '🦭',
  'sakalli-yarasa': '🦇', 'saz-kedisi': '🐈', 'cizgili-sirtlan': '🐺',
  'igdir-col-faresi': '🐀', 'yer-yediuyuru': '🐭',
};
// Bitkiler cinse (bilimsel adın ilk sözcüğü) göre gruplanır.
const FLORA_ICON = {
  '🌷': ['Tulipa', 'Fritillaria'],
  '🪻': ['Iris', 'Crocus', 'Bellevalia', 'Hyacinthus', 'Scilla', 'Ornithogalum'],
  '🔔': ['Campanula'],
  '🌸': ['Lilium', 'Galanthus', 'Aubrieta', 'Alyssum', 'Iberis', 'Aethionema', 'Silene', 'Saponaria', 'Alkanna', 'Anchusa', 'Onosma', 'Tchihatchewia'],
  '🌼': ['Centaurea', 'Psephellus', 'Rhaponticoides', 'Senecio', 'Sonchus', 'Hypericum', 'Thermopsis', 'Gentiana'],
  '🌺': ['Rhodothamnus', 'Adonis'],
  '🌱': ['Astragalus', 'Dorycnium', 'Vicia', 'Glycyrrhiza'],
  '🌵': ['Salsola', 'Asparagus', 'Polygonum', 'Amphoricarpos', 'Acantholimon', 'Ekimia', 'Rosularia'],
  '🌾': ['Ferula', 'Prangos', 'Cephalaria', 'Pseudodelphinium', 'Physoptychis', 'Erodium'],
  '🍃': ['Verbascum', 'Stachys', 'Sideritis', 'Salvia', 'Ajuga'],
};
const FLORA_BY_GENUS = Object.fromEntries(Object.entries(FLORA_ICON).flatMap(([e, gs]) => gs.map((g) => [g, e])));
const icon = (s) => (s.group === 'fauna' ? FAUNA_ICON[s.id] || '🐾' : FLORA_BY_GENUS[(s.sci || '').split(' ')[0]] || '🌿');
const thumb = (s, cls = '') => `<div class="thumb ${cls}${s.imageCredit?.type === 'specimen' ? ' specimen' : ''}">${s.image ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(s.image)}" alt="${esc(s.name)}" onerror="this.replaceWith(document.createTextNode('${icon(s)}'))">` : icon(s)}</div>`;

function toast(msg, ms = 3500) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

function shell(inner, active, top = '') {
  if (map) { map.stop(); map.remove(); map = null; }
  app.innerHTML = `${top}<main class="view">${inner}</main>
  <nav class="nav">
    <a href="#/" class="${active === 'home' ? 'on' : ''}"><span>🏠</span>Türler</a>
    <a href="#/harita" class="${active === 'map' ? 'on' : ''}"><span>🗺️</span>Harita</a>
    <a href="#/ekle" class="${active === 'add' ? 'on' : ''}"><span>➕</span>Lokalite ekle</a>
    <a href="#/ayarlar" class="${active === 'set' ? 'on' : ''}"><span>🔔</span>Ayarlar</a>
  </nav>`;
  window.scrollTo(0, 0);
  if (cleanup) { cleanup(); cleanup = null; }
  dirtyCheck = null; // her sayfa kendi kilidini yeniden tanımlar
  if (slideDir) { document.querySelector('main.view')?.classList.add('slide-' + slideDir); slideDir = null; }
}

// ---------- Ana sayfa ----------
let filter = 'all';
let query = '';
function viewHome() {
  const top = `<header class="topbar">
    <div class="brand">🌿 <b>ENDEMİK</b><small>${species.length} tür</small></div>
    <div class="actions">${chatAvailable ? '<a class="askbtn" href="#/sohbet">💬 Sor</a>' : ''}<a class="askbtn" href="#/tani">📷 Tanı</a><a class="askbtn" href="#/yarisma">🏆 Yarışma</a><a class="askbtn gear" href="#/ayarlar" aria-label="Ayarlar" title="Ayarlar">⚙️</a></div>
    <input class="search" id="q" type="search" placeholder="Tür adı ara…" value="${esc(query)}" autocomplete="off">
    <div class="chips">
      ${[['all', 'Hepsi'], ['fauna', 'Fauna'], ['flora', 'Flora'], ['loc', 'Lokalitesi olanlar']].map(([k, l]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
    </div></header>`;
  shell('<div class="section-title" id="ttl"></div><div class="grid" id="grid"></div>', 'home', top);
  const draw = () => {
    const q = query.toLocaleLowerCase('tr');
    const list = species.filter((s) =>
      (filter === 'all' || (filter === 'loc' ? s.localities.length : s.group === filter)) &&
      (!q || s.name.toLocaleLowerCase('tr').includes(q) || s.sci.toLocaleLowerCase('tr').includes(q)));
    document.getElementById('ttl').textContent = `${list.length} tür`;
    document.getElementById('grid').innerHTML = list.length ? list.map((s) => `
      <a class="card" href="#/tur/${s.id}">${thumb(s)}<div class="nm">${esc(s.name)}</div><div class="sc">${esc(s.sci)}</div></a>`).join('')
      : '<div class="empty">Sonuç yok.</div>';
  };
  draw();
  document.getElementById('q').addEventListener('input', (e) => { query = e.target.value; draw(); });
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; viewHome(); }));
}


// Altlık seçici (OSM / Topografik / Uydu) – anahtar gerektirmez.
function addBaseLayers(m) {
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' });
  const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM | © OpenTopoMap (CC-BY-SA)' });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Tiles © Esri — Maxar, Earthstar Geographics' });
  let saved = 'Harita';
  try { saved = localStorage.getItem('endemik.base') || 'Harita'; } catch { /* yoksay */ }
  const bases = { 'Harita': osm, 'Topografik': topo, 'Uydu': sat };
  (bases[saved] || osm).addTo(m);
  L.control.layers(bases, null, { position: 'topright' }).addTo(m);
  m.on('baselayerchange', (e) => { try { localStorage.setItem('endemik.base', e.name); } catch { /* yoksay */ } });
}

// Tehlike düzeyi (CR/EN/VU) – statü metinlerinden çıkarılır.
const threatened = (s) => /\b(CR|EN|VU)\b|nesli tehlike|Kritik|Tehlike Altında/i.test(`${s.statusNational || ''} ${s.statusIntl || ''}`);

// Hassas türler: tam konum yerine ~10 km'lik ızgara hücresi gösterilir.
// `sensitive` alanı verilmemişse kritik tehlikedeki (CR) türler hassas sayılır.
const isSensitive = (s) => s.sensitive ?? /\bCR\b|Kritik|nesli tehlike/i.test(`${s.statusNational || ''} ${s.statusIntl || ''}`);
const CELL = 0.1;
// Haritada tür sembolü: hayvan için pati, bitki için yaprak; zemin rengi tehlike derecesi.
const SYM_SVG = {
  fauna: '<svg viewBox="3.6 2.4 16.8 18.8" fill="#fff"><ellipse cx="6" cy="9" rx="2.2" ry="3"/><ellipse cx="10" cy="5.5" rx="2.2" ry="3"/><ellipse cx="14" cy="5.5" rx="2.2" ry="3"/><ellipse cx="18" cy="9" rx="2.2" ry="3"/><path d="M12 11c-3 0-6.5 4.2-6.5 7 0 2 1.7 3 3.5 3 1.2 0 2-.6 3-.6s1.8.6 3 .6c1.8 0 3.5-1 3.5-3 0-2.8-3.5-7-6.5-7z"/></svg>',
  flora: '<svg viewBox="2.8 2.8 17.6 19.4" fill="#fff"><path d="M20 3C9 3 4 8.5 4 15c0 1.4.3 2.7.8 3.8L3 20.6 4.4 22l1.9-1.9C7.4 20.7 8.6 21 10 21c6.5 0 11-5 10-18zM8 17.6l-.3-.3C10 13 13.5 9.5 17 8c-3 2.3-6 5.6-9 9.6z"/></svg>',
};
function symIcon(s, color, size) {
  return L.divIcon({ className: 'sym', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2],
    html: `<span style="background:${color};width:${size}px;height:${size}px">${SYM_SVG[s.group === 'fauna' ? 'fauna' : 'flora']}</span>` });
}
// Lokalitenin sembolünün konacağı nokta: hassas türde gerçek nokta değil, hücrenin ortası.
function symPoint(s, l) {
  if (!isSensitive(s)) return [l.lat, l.lng];
  return [Math.floor(l.lat / CELL) * CELL + CELL / 2, Math.floor(l.lng / CELL) * CELL + CELL / 2];
}
function drawLocality(s, l, color, popup, target) {
  if (!isSensitive(s)) {
    return L.circle([l.lat, l.lng], { radius: (l.radiusKm || 5) * 1000, color, weight: 2 }).bindPopup(popup).addTo(target);
  }
  const la = Math.floor(l.lat / CELL) * CELL, lo = Math.floor(l.lng / CELL) * CELL;
  return L.rectangle([[la, lo], [la + CELL, lo + CELL]], { color, weight: 2, dashArray: '5 4', fillOpacity: 0.15 })
    .bindPopup(`${popup}<br><span class="note">Hassas tür: konum bilerek ~10 km'lik hücre olarak genelleştirilmiştir.</span>`).addTo(target);
}

// ---------- Tür detayı ----------
function allLocalities(s) {
  const extra = approved.filter((a) => a.species_id === s.id).map((a) => ({ name: 'Kullanıcı kaydı', lat: a.lat, lng: a.lng, radiusKm: USER_RADIUS_KM, user: true }));
  return [...s.localities, ...extra];
}
function viewSpecies(id) {
  const s = byId.get(id);
  if (!s) return viewHome();
  const locs = allLocalities(s);
  const row = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="badge">Bilgi eklenecek</span>'}</dd>`;
  shell(`<a class="back" href="#/">← Türler</a>
    ${thumb(s, 'hero')}
    ${s.imageCredit ? `<div class="sc" style="text-align:right">${s.imageCredit.type === 'specimen' ? 'Herbaryum örneği (müze taraması)' : 'Fotoğraf'}: ${esc(s.imageCredit.author || 'Wikimedia Commons')} · <a href="${esc(s.imageCredit.source)}" target="_blank" rel="noopener">${esc(s.imageCredit.license)}</a></div>` : ''}
    ${!s.imageCredit && hasBackend ? '<div class="panel"><b>📷 Bu türün fotoğrafı yok</b><p class="note">Serbest kullanılabilen bir fotoğrafı bulunamadı. Doğada gördüyseniz aşağıdan çekip gönderebilirsiniz; onaydan sonra burada gösterilir.</p><a class="btn" style="display:inline-block;text-decoration:none" href="#/ekle?tur=${s.id}">📷 Fotoğraf çek ve gönder</a></div>' : ''}
    <h1>${esc(s.name)}</h1>
    <div class="sci">${esc(s.sci)} · ${s.group === 'fauna' ? 'Fauna' : 'Flora'}</div>
    ${s.description ? `<p>${esc(s.description)}</p>` : s.morphology || s.statusNational || s.statusIntl ? '' : '<p class="note">Bu tür için ayrıntılı bilgi henüz eklenmedi. Kaynak: Tür Eylem Planı.</p>'}
    <dl class="kv">
      ${row('Morfolojik özellikler', s.morphology)}
      ${s.group === 'flora' ? row('Çiçeklenme tarihi', s.flowering) : ''}
      ${row('Ulusal statü', s.statusNational)}
      ${row('Uluslararası statü', s.statusIntl)}
    </dl>
    <h3 class="section-title">Beslenme</h3>
    <p>${s.diet ? esc(s.diet) : '<span class="badge">Bilgi eklenecek</span>'}</p>
    ${s.diet && s.dietSource && s.diet !== 'Bilgi eklenecek' ? `<div class="sc">Kaynak: ${/^https?:\/\//.test((s.dietSource.match(/https?:\/\/\S+/) || [''])[0]) ? esc(s.dietSource.replace(/\s*https?:\/\/\S+/, '')) + ' · <a href="' + esc(s.dietSource.match(/https?:\/\/\S+/)[0]) + '" target="_blank" rel="noopener">bağlantı</a>' : esc(s.dietSource)}</div>` : ''}
    <h3 class="section-title">Yayılış lokaliteleri</h3>
    ${locs.length ? `<div id="m" class="map"></div>
      <ul>${locs.map((l) => `<li>${esc(l.name)}${l.approx ? ' <span class="badge">yaklaşık</span>' : ''}${l.user ? ' <span class="badge loc">kullanıcı</span>' : ''}</li>`).join('')}</ul>`
      : '<div class="note">Bu tür için lokalite verisi henüz eklenmedi.</div>'}
    <div id="ph"></div>
    <p><a href="${esc(s.pdf || LIST_PAGE)}" target="_blank" rel="noopener">Tür eylem planı (DKMP) ↗</a></p>
    <div class="row"><a class="btn" style="display:inline-block;text-decoration:none" href="#/ekle?tur=${s.id}">Bu türü gördüm, lokalite ekle</a>
      <button class="btn ghost" id="share" type="button">↗ Paylaş</button></div>`, 'home');
  document.getElementById('share').onclick = async () => {
    const link = location.origin + location.pathname + '#/tur/' + s.id;
    const data = { title: s.name, text: `${s.name} (${s.sci}) — Türkiye'nin endemik türlerinden biri.`, url: link };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(link); toast('Bağlantı kopyalandı.'); }
    } catch (err) { if (err && err.name !== 'AbortError') toast('Paylaşılamadı: ' + link, 6000); }
  };
  if (hasBackend && navigator.onLine !== false) {
    getSpeciesPhotos(s.id).then((rows) => {
      const el = document.getElementById('ph');
      if (!el || !rows.length) return;
      el.innerHTML = `<h3 class="section-title">Kullanıcı fotoğrafları (${rows.length})</h3>
        <div class="note">Kullanıcı katkısıdır; uzman doğrulaması yapılmamıştır.</div>
        <div class="pgrid">${rows.map((r) => `<figure><img loading="lazy" alt="${esc(s.name)} – kullanıcı fotoğrafı" src="data:image/jpeg;base64,${r.photo_data}"><figcaption>Fotoğraf: ${esc(r.photo_author || 'Anonim')} · CC BY-SA 4.0</figcaption></figure>`).join('')}</div>`;
      el.querySelectorAll('.pgrid img').forEach((img) => img.onclick = () => {
        const o = document.createElement('div');
        o.className = 'lightbox'; o.innerHTML = `<img alt="" src="${img.src}">`;
        o.onclick = () => o.remove();
        document.body.appendChild(o);
      });
    }).catch(() => {});
  }
  if (locs.length) {
    map = L.map('m');
    addBaseLayers(map);
    locs.forEach((l) => drawLocality(s, l, l.user ? '#e8b84a' : '#6fcf4f', esc(l.name), map));
    // Daire sınırları harita görünümü olmadan hesaplanamaz; merkez noktalarına göre sığdır.
    map.fitBounds(L.latLngBounds(locs.map((l) => [l.lat, l.lng])).pad(0.5), { animate: false, maxZoom: 10 });
  }
}

// ---------- Genel harita ----------
// Tehlike derecesi: kayıttaki ulusal/uluslararası kodlardan en ağırı alınır; kod yoksa gri
const THREAT = {
  CR: { c: '#d62828', t: 'Kritik tehlikede (CR)' }, EN: { c: '#f77f00', t: 'Tehlikede (EN)' }, VU: { c: '#e9c46a', t: 'Hassas (VU)' },
  NT: { c: '#3b7dd8', t: 'Tehdide yakın (NT)' }, LC: { c: '#2a9d8f', t: 'Az endişe verici (LC)' },
};
const THREAT_ORDER = ['CR', 'EN', 'VU', 'NT', 'LC'];
const THREAT_NONE = { c: '#9aa0a6', t: 'Kategori belirtilmemiş' };
function threatOf(s) {
  const codes = new Set(`${s.statusNational || ''} ${s.statusIntl || ''}`.match(/\b(CR|EN|VU|NT|LC)\b/g) || []);
  const k = THREAT_ORDER.find((x) => codes.has(x));
  return k ? THREAT[k] : THREAT_NONE;
}
// Alanı geniş lokalite: yarıçapı bu değer ve üstü olanların sembolü uzaktan da görünür.
const WIDE_KM = 15;
let mapFilter = { group: 'all', threat: false };
function viewMap() {
  const chip = (k, v, label, on) => `<button class="chip${on ? ' on' : ''}" data-k="${k}" data-v="${v}">${label}</button>`;
  shell(`<h2 class="section-title">Yayılış haritası</h2>
    <div class="msearchbox"><input id="msearch" type="search" placeholder="Tür ara: Türkçe ya da bilimsel ad" autocomplete="off" class="msearch"><div id="msug" class="msug" hidden></div></div>
    <p class="note" id="msinfo"></p>
    <div class="chips" id="mf">
      ${chip('group', 'all', 'Tümü', mapFilter.group === 'all')}
      ${chip('group', 'fauna', '🐾 Hayvan', mapFilter.group === 'fauna')}
      ${chip('group', 'flora', '🍃 Bitki', mapFilter.group === 'flora')}
      ${chip('threat', 'toggle', '⚠ Tehlike altında', mapFilter.threat)}
    </div>
    <div id="m" class="map tall"></div><div id="mi" class="near"><p class="near-empty">Konumunuz alınıyor… İzin vermediyseniz tarayıcıdan konum iznini açın.</p></div>
    <div class="panel mlegend"><b>Renk = tehlike derecesi</b> (uygulamadaki kayıtlara göre; birden fazla kod varsa en ağırı)<br>
      ${THREAT_ORDER.map((k) => `<span class="lg"><i style="background:${THREAT[k].c}"></i>${THREAT[k].t}</span>`).join('')}<span class="lg"><i style="background:${THREAT_NONE.c}"></i>${THREAT_NONE.t}</span>
      <br><b>Sembol = tür grubu:</b> <span class="lg"><span class="sym"><span style="background:#666;width:16px;height:16px">${SYM_SVG.fauna}</span></span> Hayvan</span><span class="lg"><span class="sym"><span style="background:#666;width:16px;height:16px">${SYM_SVG.flora}</span></span> Bitki</span>
      <br>Uzaktan geniş alanlı bölgeler büyük, küçük alanlı bölgeler küçük sembolle görünür; yaklaştıkça semboller büyür.
      <br>Büyük daireler yaklaşık yayılış alanıdır, küçük noktalar GBIF (açık biyoçeşitlilik veri tabanı) gözlemleridir. Nadir türlerin korunması için konumlar yaklaşık 10 km’lik karelere yuvarlanmıştır.</div>`, 'map');
  map = L.map('m').setView([39, 35], 6);
  addBaseLayers(map);
  const layer = L.layerGroup().addTo(map), focus = L.layerGroup().addTo(map);
  // Uzaktan küçük renkli noktalar; yaklaştıkça pati/yaprak sembolleri görünür.
  const SYM_ZOOM = 7;
  let near = false;
  const draw = () => {
    near = map.getZoom() >= SYM_ZOOM;
    layer.clearLayers();
    for (const s of species) {
      if (mapFilter.group !== 'all' && s.group !== mapFilter.group) continue;
      if (mapFilter.threat && !threatened(s)) continue;
      const th = threatOf(s), ic = s.group === 'fauna' ? '🐾' : '🌿';
      for (const l of allLocalities(s)) {
        const pop = `${ic} <b>${esc(s.name)}</b><br>${esc(l.name)}<br>${th.t}<br><a href="#/tur/${s.id}">Detay</a>`;
        drawLocality(s, l, th.c, pop, layer);
        // Uzaktan: geniş alanlı lokalite büyük, küçük alanlı lokalite küçük sembolle gösterilir.
        const big = (l.radiusKm || 5) >= WIDE_KM;
        L.marker(symPoint(s, l), { icon: symIcon(s, th.c, near ? 26 : big ? 26 : 18), zIndexOffset: big ? 500 : 0 }).bindPopup(pop).addTo(layer);
      }
      for (const [lat, lng, n] of gbif[s.id] || []) {
        L.marker([lat, lng], { icon: symIcon(s, th.c, near ? 20 : 14) })
          .bindPopup(`${ic} <b>${esc(s.name)}</b><br><i>${esc(s.sci)}</i><br>${th.t}<br>${n} gözlem kaydı (GBIF)<br><a href="#/tur/${s.id}">Detay</a>`).addTo(layer);
      }
    }
  };
  draw();
  map.on('zoomend', () => { if ((map.getZoom() >= SYM_ZOOM) !== near) draw(); });
  document.querySelectorAll('#mf .chip').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === 'group') {
      mapFilter.group = b.dataset.v;
      document.querySelectorAll('#mf .chip[data-k="group"]').forEach((x) => x.classList.toggle('on', x === b));
    } else {
      mapFilter.threat = !mapFilter.threat;
      b.classList.toggle('on', mapFilter.threat);
    }
    draw(); reset();
  }));
  // Arama: Türkçe ad, bilimsel ad ya da bir parçası; seçilen türün noktaları öne çıkar, diğerleri gizlenir
  const fold = (t) => String(t || '').toLocaleLowerCase('tr').replace(/ı/g, 'i');
  const box = document.getElementById('msearch'), sug = document.getElementById('msug'), info = document.getElementById('msinfo');
  function reset() { focus.clearLayers(); layer.addTo(map); sug.hidden = true; info.textContent = ''; }
  const pick = (sp) => {
    focus.clearLayers(); map.removeLayer(layer); sug.hidden = true; box.value = sp.name;
    const pts = [...(gbif[sp.id] || []).map(([lat, lng]) => [lat, lng]), ...allLocalities(sp).map((l) => symPoint(sp, l))];
    const th = threatOf(sp);
    for (const [lat, lng] of pts) L.marker([lat, lng], { icon: symIcon(sp, th.c, 26) }).bindPopup(`<b>${esc(sp.name)}</b><br>${th.t}`).addTo(focus);
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 9 });
    const nb = (gbif[sp.id] || []).reduce((a, c) => a + c[2], 0);
    info.innerHTML = `<b>${esc(sp.name)}</b> (<i>${esc(sp.sci)}</i>): ${pts.length} konum noktası${nb ? `, ${nb >= 600 ? '600+' : nb} GBIF gözlemi` : ''}. <a href="#/tur/${sp.id}">Tür sayfası</a>`;
  };
  box.oninput = () => {
    const q = fold(box.value.trim());
    if (!q) { reset(); return; }
    const hits = species.filter((s) => fold(s.name).includes(q) || fold(s.sci).includes(q)).slice(0, 8);
    sug.innerHTML = hits.length ? hits.map((s) => `<button type="button" data-id="${s.id}">${esc(s.name)} <i>${esc(s.sci)}</i></button>`).join('') : '<div class="note">Bu adla kayıtlı tür yok.</div>';
    sug.hidden = false;
    sug.querySelectorAll('button').forEach((b) => b.onclick = () => pick(byId.get(b.dataset.id)));
  };
  navigator.geolocation?.getCurrentPosition((p) => {
    const me = { lat: p.coords.latitude, lng: p.coords.longitude };
    L.circleMarker([me.lat, me.lng], { radius: 8, color: '#4aa3e8', fillOpacity: 0.8 }).addTo(map).bindPopup('Buradasınız');
    showNearby(me);
  }, () => { document.getElementById('mi').innerHTML = '<p class="near-empty">Konum alınamadı. Yakınınızdaki türleri görmek için konum iznini açın.</p>'; }, { timeout: 8000 });
}

// Konuma göre yakın türler: dokununca kısa özet, uzaklık ve haritada göster seçeneği açılır.
function showNearby(me) {
  const box = document.getElementById('mi');
  if (!box) return;
  const rows = [];
  for (const sp of species) {
    let best = null;
    for (const l of allLocalities(sp)) {
      const d = distanceKm(me, l);
      if (!best || d < best.d) best = { l, d, inside: d <= (l.radiusKm || 5) };
    }
    if (best) rows.push({ sp, ...best });
  }
  rows.sort((a, b) => a.d - b.d);
  const inside = rows.filter((r) => r.inside);
  const list = inside.length ? inside : rows.slice(0, 3);
  const fmt = (r) => (r.inside ? 'bu bölgedesiniz' : `${r.d < 10 ? r.d.toFixed(1) : Math.round(r.d)} km uzakta`);
  const brief = (sp) => {
    const t = sp.description || sp.morphology || '';
    return t.length > 160 ? `${t.slice(0, 157).trimEnd()}…` : t;
  };
  box.innerHTML = `<h3 class="near-title">${inside.length ? '📍 Yakınınızdaki türler' : 'Yakınınızda kayıtlı tür yok · en yakın 3 tür'}</h3>
    ${list.map((r, i) => `<div class="near-item" data-i="${i}">
      <button type="button" class="near-row" aria-expanded="false">
        <span class="near-nm">${icon(r.sp)} ${esc(r.sp.name)}</span><span class="near-d">${fmt(r)}</span><span class="near-ch">▾</span>
      </button>
      <div class="near-more" hidden>
        <p>${brief(r.sp) ? esc(brief(r.sp)) : '<span class="note-inline">Bu tür için kısa özet henüz eklenmedi.</span>'}</p>
        <p class="near-loc">En yakın lokalite: ${esc(r.l.name)} · ${fmt(r)}</p>
        <div class="row"><a class="btn" style="text-decoration:none" href="#/tur/${r.sp.id}">Detaya git</a>
          <button type="button" class="btn ghost" data-show="${i}">Haritada göster</button></div>
      </div></div>`).join('')}`;
  box.querySelectorAll('.near-row').forEach((b) => b.addEventListener('click', () => {
    const more = b.nextElementSibling;
    const open = more.hidden;
    more.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    b.querySelector('.near-ch').textContent = open ? '▴' : '▾';
  }));
  box.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => {
    const r = list[+b.dataset.show];
    map.flyTo([r.l.lat, r.l.lng], 10);
    document.getElementById('m').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
}

// ---------- Lokalite ekle ----------
function viewAdd(preselect) {
  shell(`<h2 class="section-title">Yeni lokalite ekle</h2>
    ${hasBackend ? '' : '<div class="note">Sunucu bağlı değil. Kaydınız yalnızca bu cihazda saklanır.</div>'}
    <form class="f" id="f">
      ${hasBackend ? `<div class="panel" id="photobox"><b>📷 Fotoğraf (isteğe bağlı)</b>
        <p class="note">Gördüğünüz türün fotoğrafını ekleyebilirsiniz. Fotoğraftaki konum ve cihaz bilgisi (EXIF) silinir; yönetici onayından sonra türün sayfasında gösterilir.</p>
        <div class="row"><button type="button" class="btn" id="camopen">📷 Fotoğraf çek</button>
        <button type="button" class="btn ghost" id="galopen">🖼️ Galeriden seç</button></div>
        <input type="file" id="photo" accept="image/*" hidden>
        <input type="file" id="photocap" accept="image/*" capture="environment" hidden>
        <div id="camview" class="camview" hidden><video id="camvid" playsinline muted autoplay></video>
          <div class="row"><button type="button" class="btn" id="camshot">⚪ Çek</button><button type="button" class="btn ghost" id="camclose">Vazgeç</button></div></div>
        <div id="photoprev"></div>
        <div id="photoopts" hidden>
          <label>Fotoğraf sahibi adı (isteğe bağlı)<input name="pauthor" maxlength="60" placeholder="Boş bırakırsanız “Anonim” yazılır" autocomplete="off"></label>
          <label class="chk"><input type="checkbox" name="pconsent"> <span>Bu fotoğrafı ben çektim; CC BY-SA 4.0 lisansıyla, adım belirtilerek bu uygulamada gösterilmesine izin veriyorum.</span></label>
          <button type="button" class="btn ghost" id="photorm">Fotoğrafı kaldır</button>
        </div></div>` : ''}
      <label>Tür adı<input name="name" list="sp" required placeholder="Listeden seçin veya yeni tür yazın" value="${esc(preselect ? byId.get(preselect)?.name : '')}" autocomplete="off"></label>
      <datalist id="sp">${species.map((s) => `<option value="${esc(s.name)}">`).join('')}</datalist>
      <div class="row"><button type="button" class="btn ghost" id="gps">📍 Konumumu kullan</button></div>
      <div id="gpshelp"></div>
      <p class="note">Ya da türü gördüğünüz yere haritada dokunarak işaretleyin.</p>
      <div id="pm" class="map"></div>
      <input name="lat" type="hidden"><input name="lng" type="hidden">
      <p class="note" id="pick">Konum henüz seçilmedi.</p>
      <label>Not (isteğe bağlı)<textarea name="note" rows="3" maxlength="500"></textarea></label>
      <div class="row"><button type="button" class="btn ghost" id="ai">✨ Tür bilgisini yapay zekâ ile doldur (demo)</button></div>
      <div id="aiout"></div>
      <button class="btn" type="submit" id="send">Gönder</button>
      <p class="note">Kayıtlar yönetici onayından sonra yayınlanır. Spam'i önlemek için dakikada en fazla 5 kayıt gönderilebilir. Hangi bilgilerin toplandığını <a href="#/gizlilik">Gizlilik sayfasında</a> okuyabilirsiniz.</p>
    </form>`, 'add');
  const f = document.getElementById('f');
  dirtyCheck = () => !!(f.name.value.trim() || f.note.value.trim() || f.lat.value || document.getElementById('photoprev')?.innerHTML);
  let ai = null;
  // Konum, GPS ile ya da haritaya dokunarak seçilir (koordinat yazmak gerekmez).
  map = L.map('pm').setView([39, 35], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
  let marker = null;
  const setPoint = (lat, lng) => {
    f.lat.value = lat.toFixed(6); f.lng.value = lng.toFixed(6);
    if (marker) marker.setLatLng([lat, lng]); else marker = L.circleMarker([lat, lng], { radius: 9, color: '#e8b84a', fillOpacity: 0.8 }).addTo(map);
    document.getElementById('pick').textContent = `Kaydedilecek yaklaşık konum: ${blurCoord(lat).toFixed(3)}, ${blurCoord(lng).toFixed(3)} (gizlilik için ≈5 km'ye yuvarlanır; türün tam yeri paylaşılmaz).`;
  };
  map.on('click', (e) => setPoint(e.latlng.lat, e.latlng.lng));
  document.getElementById('gps').onclick = () => navigator.geolocation.getCurrentPosition((p) => {
    setPoint(p.coords.latitude, p.coords.longitude);
    map.setView([p.coords.latitude, p.coords.longitude], 13);
    document.getElementById('gpshelp').innerHTML = '';
  }, (err) => {
    const why = err.code === 1 ? 'Konum izni kapalı görünüyor.' : err.code === 3 ? 'Konum zamanında alınamadı.' : 'Konum alınamadı (telefonun konum/GPS özelliği kapalı olabilir).';
    document.getElementById('gpshelp').innerHTML = `<div class="panel"><b>${why}</b>
      <p class="note">Açmak için:<br>
      • <b>Android (Chrome):</b> adres çubuğunun solundaki simgeye (kilit) dokunun → <i>İzinler</i> → <i>Konum</i> → <i>İzin ver</i>, sonra sayfayı yenileyin.<br>
      • <b>iPhone (Safari):</b> Ayarlar → Gizlilik ve Güvenlik → Konum Servisleri → Safari Web Siteleri → <i>Uygulamayı Kullanırken</i>.<br>
      • Sayfa WhatsApp, Instagram gibi başka bir uygulamanın içinde açıldıysa izin menüsü çıkmaz: ⋮ menüsünden <i>Tarayıcıda aç</i> deyip Chrome/Safari'de açın.</p>
      <p class="note"><b>Hiçbiri olmadıysa sorun değil:</b> aşağıdaki haritaya dokunarak konumu seçebilirsiniz.</p></div>`;
  }, { enableHighAccuracy: true, timeout: 15000 });
  document.getElementById('ai').onclick = async (e) => {
    if (!f.name.value.trim()) return toast('Önce tür adını yazın.');
    e.target.disabled = true;
    ai = await aiFillSpeciesInfo(f.name.value, species);
    e.target.disabled = false;
    document.getElementById('aiout').innerHTML = `<div class="panel"><span class="badge">DEMO</span>
      <p>${esc(ai.description)}</p>
      <dl class="kv"><dt>Bilimsel ad</dt><dd>${esc(ai.sci || '—')}</dd><dt>Çiçeklenme</dt><dd>${esc(ai.flowering || '—')}</dd>
      <dt>Ulusal statü</dt><dd>${esc(ai.statusNational || '—')}</dd><dt>Uluslararası statü</dt><dd>${esc(ai.statusIntl || '—')}</dd></dl></div>`;
  };
  // Fotoğraf: seçilince küçültülür, EXIF silinir, önizleme gösterilir.
  let photo = null;
  const photoIn = document.getElementById('photo');
  if (photoIn) {
    const capIn = document.getElementById('photocap');
    const view = document.getElementById('camview'), vid = document.getElementById('camvid');
    let stream = null;
    const stopCam = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; vid.srcObject = null; view.hidden = true; };
    cleanup = stopCam;
    const useFile = async (file, input) => {
      if (!file) return;
      try {
        photo = await prepareImage(file);
        document.getElementById('photoprev').innerHTML = `<img class="pphoto" alt="Seçilen fotoğraf" src="${photo.dataUrl}">`;
        document.getElementById('photoopts').hidden = false;
      } catch (err) { photo = null; if (input) input.value = ''; toast(err.message || 'Fotoğraf işlenemedi.'); }
    };
    photoIn.onchange = () => useFile(photoIn.files[0], photoIn);
    capIn.onchange = () => { useFile(capIn.files[0], capIn); if (!f.lat.value) document.getElementById('gps').click(); };
    document.getElementById('galopen').onclick = () => photoIn.click();
    document.getElementById('camopen').onclick = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return capIn.click();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } }, audio: false });
        vid.srcObject = stream; view.hidden = false; await vid.play().catch(() => {});
        view.scrollIntoView({ block: 'center' });
        // Konumu şimdiden iste: çekim bitince hazır olsun.
        if (!f.lat.value) document.getElementById('gps').click();
      } catch (err) {
        stopCam();
        if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) toast('Kamera izni verilmedi; telefonun kamerasını açıyorum.', 4000);
        capIn.click();
      }
    };
    document.getElementById('camclose').onclick = stopCam;
    document.getElementById('camshot').onclick = () => {
      if (!vid.videoWidth) return toast('Kamera henüz hazır değil, bir saniye bekleyin.');
      const c = document.createElement('canvas'); c.width = vid.videoWidth; c.height = vid.videoHeight;
      c.getContext('2d').drawImage(vid, 0, 0);
      c.toBlob((b) => { stopCam(); if (b) useFile(new File([b], 'kamera.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.92);
    };
    document.getElementById('photorm').onclick = () => {
      photo = null; photoIn.value = ''; capIn.value = '';
      document.getElementById('photoprev').innerHTML = '';
      document.getElementById('photoopts').hidden = true;
    };
  }
  // Hak dolunca "Gönder" düğmesi 60 saniye geri sayım gösterir.
  let timer = null;
  const tick = () => {
    const btn = document.getElementById('send');
    if (!btn) { clearInterval(timer); return; }
    const w = waitSeconds();
    btn.disabled = w > 0;
    btn.textContent = w > 0 ? `Bekleyin: ${w} sn` : 'Gönder';
    if (w <= 0) { clearInterval(timer); timer = null; }
  };
  const startCountdown = () => { tick(); if (!timer && waitSeconds() > 0) timer = setInterval(tick, 500); };
  startCountdown();
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!f.lat.value) return toast('Önce konumu seçin: haritaya dokunun veya “Konumumu kullan”a basın.');
    if (photo && !f.pconsent.checked) return toast('Fotoğraf için izin kutusunu işaretleyin (fotoğrafı siz çektiniz ve paylaşılmasına izin veriyorsunuz).', 5000);
    const name = f.name.value.trim();
    const known = species.find((s) => s.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
    try {
      const r = await addSighting({ species_id: known ? known.id : 'yeni:' + name.toLocaleLowerCase('tr'), species_name: name, lat: +f.lat.value, lng: +f.lng.value, note: f.note.value.trim(), ai_info: ai, photo: photo ? { b64: photo.b64, author: f.pauthor.value } : null });
      toast(r.queued ? (photo ? 'İnternet yok: kayıt ve fotoğrafınız bu cihaza alındı, bağlantı gelince otomatik gönderilecek.' : 'İnternet yok: kayıt bu cihaza alındı, bağlantı gelince otomatik gönderilecek.') : photo ? 'Gönderildi. Kayıt ve fotoğrafınız onaydan sonra yayınlanacak.' : r.local ? 'Kaydedildi (yalnızca bu cihazda).' : 'Gönderildi. Onaydan sonra yayınlanacak.', 5000);
      location.hash = '#/';
    } catch (err) {
      if (err.rate) { toast(err.message, 5000); startCountdown(); return; }
      console.error(err); toast('Gönderilemedi: ' + (err.message || 'bilinmeyen hata'));
    }
  };
}

// ---------- Ayarlar ----------
let isAdmin = false; // yalnızca yönetici oturumu açıkken model çıktısı gösterilir
let chatLog = []; // {role:'user'|'assistant', text, ids}
function viewChat() {
  shell(`<a class="back" href="#/">← Türler</a>
    <h2 class="section-title">💬 Endemik'e sor</h2>
    <p class="note">Türün nerede yaşadığını, neye benzediğini, ne zaman çiçek açtığını, korunma durumunu ya da bir yerde hangi türlerin bulunduğunu sorabilirsiniz. Cevapları, proje grubumuzun sıfırdan yazıp eğittiği küçük bir dil modeli telefonunuzda yazar (ilk açılışta yaklaşık 2 MB model indirilir). Sorularınız hiçbir yere gönderilmez. Model bilgiyi kayıtlardan okur; kayıtta olmayan bir şeyi söylerse cevap hazır kalıba döner. Yalnızca uygulamadaki 94 türün kayıtlarını bilir.</p>
    <details class="panel chatset"><summary>⚙️ Sohbet ayarları</summary>
      <p class="note">Sohbet tamamen telefonunuzda çalışır; sorularınız hiçbir yere gönderilmez.</p>
      <p class="note"><a href="#/ayarlar">Tüm ayarlar →</a> · <a href="#/gizlilik">Gizlilik</a></p></details>
    <div class="chatbox" id="chat" aria-live="polite"></div>
    <form class="chatform" id="cf"><input id="cq" maxlength="400" placeholder="Örn. Kelaynak nerede yaşar?" autocomplete="off" required>
      <button class="btn" id="cs" type="submit">Gönder</button></form>`, 'home');
  const box = document.getElementById('chat'), inp = document.getElementById('cq'), btn = document.getElementById('cs');
  const bubble = (m) => `<div class="msg ${m.role}">${esc(m.text).replace(/\n/g, '<br>')}${m.source ? `<div class="src">${m.source === 'model' ? '🤖 Cevabı model yazdı' : m.source === 'karisik' ? '🤖 Kısmen model, kısmen hazır kalıp' : 'Hazır kalıp (model cevabı doğrulanamadı)'}</div>` : ''}${isAdmin && m.debug ? `<details class="dbg"><summary>🛠 Yönetici: model çıktısı</summary>${m.debug.map((d, i) => `<div class="dbgrow"><b>${m.debug.length > 1 ? `Parça ${i + 1}: ` : ''}${d.ok ? '✅ kabul edildi' : '❌ reddedildi, hazır kalıp gösterildi'}</b>${d.why ? `<div class="why">${esc(d.why)}</div>` : ''}<div><i>Modele verilen bilgi:</i> ${esc(d.prompt.slice(0, 500))}</div><div><i>Modelin yazdığı:</i> ${esc(d.raw || '(boş)')}</div>${d.fixed ? `<div><i>Harf onarımından sonra:</i> ${esc(d.fixed)}</div>` : ''}</div>`).join('')}</details>` : ''}${m.ids?.length ? `<div class="src">Kaynak: <a href="${esc(m.ids.length === 1 && byId.get(m.ids[0])?.pdf ? byId.get(m.ids[0]).pdf : LIST_PAGE)}" target="_blank" rel="noopener">T.C. Tarım ve Orman Bakanlığı, DKMP Tür Eylem Planı</a> · konum noktaları: <a href="https://www.gbif.org" target="_blank" rel="noopener">GBIF</a> (açık lisans)</div>` : ''}${m.ids?.length ? `<div class="refs">${m.ids.map((i) => byId.get(i)).filter(Boolean).map((t) => `<a href="#/tur/${t.id}">${esc(t.name)} ↗</a>`).join(' ')}</div>` : ''}</div>`;
  const draw = () => {
    box.innerHTML = chatLog.length ? chatLog.map(bubble).join('') : '<div class="msg assistant">Merhaba! Ben Endemik. Türkiye\'nin endemik türleri hakkında soru sorabilirsiniz.</div>';
    box.scrollTop = box.scrollHeight;
  };
  draw(); preloadLM();
  if (hasBackend) adminSession().then((ses) => { if (!!ses !== isAdmin) { isAdmin = !!ses; draw(); } }).catch(() => {});
  document.getElementById('cf').onsubmit = async (e) => {
    e.preventDefault();
    const q = inp.value.trim();
    if (!q) return;
    const lastIds = chatLog.slice().reverse().find((x) => x.ids?.length && !x.noCtx)?.ids || []; // "Nerede yaşar?" gibi devam soruları
    chatLog.push({ role: 'user', text: q });
    inp.value = ''; inp.disabled = btn.disabled = true;
    draw(); box.insertAdjacentHTML('beforeend', '<div class="msg assistant" id="typing">Yazıyor…</div>'); box.scrollTop = box.scrollHeight;
    const r = await ask(q, { lastIds });
    chatLog.push({ role: 'assistant', text: r.text, ids: r.ids, source: r.source, src: r.src, debug: r.debug, online: r.online, noCtx: r.noCtx });
    inp.disabled = btn.disabled = false;
    draw(); inp.focus();
  };
}

const QUIZ_KEY = 'endemik.quiz.best';
const NAME_KEY = 'endemik.quiz.name';
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const saveName = (n) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* yoksay */ } };
const bestScore = () => { try { return +localStorage.getItem(QUIZ_KEY) || 0; } catch { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(QUIZ_KEY, String(n)); } catch { /* yoksay */ } };
function viewQuiz() {
  let quiz = null, i = 0, score = 0, locked = false, started = false;
  shell(`<a class="back" href="#/">← Türler</a><h2 class="section-title">🏆 Bilgi yarışması</h2><div id="qz"></div>`, 'home');
  const box = () => document.getElementById('qz');
  dirtyCheck = () => started && !!quiz && i < quiz.length; // yarışma sürerken kaydırarak çıkılmasın
  const intro = () => {
    started = false;
    box().innerHTML = `<div class="panel"><p>10 soru: fotoğraftan tür tanıma, bilimsel ad, yaşadığı yer, çiçeklenme ayı, tanım ve görünüş. Sorular 94 türün kayıtlarından üretilir.</p>
      <p>En yüksek puanın: <b>${bestScore()}/10</b></p><div class="row"><button class="btn" id="qgo">Başla</button>${hasBackend ? '<button class="btn ghost" id="qboard">🏅 Sıralama</button>' : ''}</div></div>`;
    document.getElementById('qgo').onclick = () => { quiz = makeQuiz(species, 10); i = 0; score = 0; started = true; question(); };
    const bb = document.getElementById('qboard'); if (bb) bb.onclick = () => board(intro);
  };
  const question = () => {
    locked = false;
    const q = quiz[i];
    box().innerHTML = `<div class="qbar"><i style="width:${(i / quiz.length) * 100}%"></i></div>
      <p class="note">Soru ${i + 1}/${quiz.length} · Puan: ${score}</p>
      ${q.img ? `<img class="qimg" alt="Tür fotoğrafı" referrerpolicy="no-referrer" src="${esc(q.img)}">` : ''}
      <h3 class="qq">${esc(q.q)}</h3>${q.text ? `<div class="panel qtext">${esc(q.text)}</div>` : ''}
      <div id="qopts">${q.options.map((o, k) => `<button class="qopt" data-k="${k}">${esc(o)}</button>`).join('')}</div>
      <div id="qfb"></div>`;
    const im = box().querySelector('.qimg');
    if (im) im.onerror = () => { im.replaceWith(Object.assign(document.createElement('p'), { className: 'note', textContent: '(Fotoğraf yüklenemedi; cevabı tahmin edebilirsiniz.)' })); };
    box().querySelectorAll('.qopt').forEach((b) => (b.onclick = () => answer(+b.dataset.k)));
  };
  const answer = (k) => {
    if (locked) return; locked = true;
    const q = quiz[i], ok = k === q.answer; if (ok) score++;
    box().querySelectorAll('.qopt').forEach((b, n) => { b.disabled = true; if (n === q.answer) b.classList.add('ok'); else if (n === k) b.classList.add('bad'); });
    const last = i === quiz.length - 1;
    document.getElementById('qfb').innerHTML = `<div class="panel"><b>${ok ? '✅ Doğru!' : '❌ Yanlış.'}</b>${ok ? '' : ` Doğru cevap: <b>${esc(q.correct)}</b>.`}<p class="note">${esc(q.explain)} · <a href="#/tur/${esc(q.sid)}">Tür sayfası ↗</a></p></div>
      <button class="btn" id="qnext">${last ? 'Sonucu gör' : 'Sonraki soru'}</button>`;
    document.getElementById('qnext').onclick = () => { i++; if (i < quiz.length) question(); else result(); };
  };
  const board = async (back, me = savedName()) => {
    box().innerHTML = '<p class="note">Sıralama yükleniyor…</p>';
    try {
      const [rows, ses] = await Promise.all([getTopScores(), hasBackend ? adminSession().catch(() => null) : null]);
      const medal = (n) => (n === 0 ? '🥇' : n === 1 ? '🥈' : n === 2 ? '🥉' : `${n + 1}.`);
      box().innerHTML = `<h3 class="qq">🏅 En iyi 20</h3>${rows.length ? `<ol class="qboard">${rows.map((r, n) => `<li class="${me && r.name.trim().toLocaleLowerCase('tr') === me.toLocaleLowerCase('tr') ? 'me' : ''}"><span class="rk">${medal(n)}</span><span class="nm">${esc(r.name)}</span><b>${r.score}/10</b>${ses ? `<button class="x" data-id="${r.id}" title="Sil">✕</button>` : ''}</li>`).join('')}</ol>` : '<p class="note">Henüz kimse katılmadı. İlk sen ol!</p>'}
        <button class="btn ghost" id="qback">← Geri</button>`;
      document.getElementById('qback').onclick = () => back();
      box().querySelectorAll('.x').forEach((b) => (b.onclick = async () => { if (!confirm('Bu satır silinsin mi?')) return; try { await adminDeleteScore(b.dataset.id); board(back, me); } catch (e) { toast('Silinemedi: ' + (e.message || '')); } }));
    } catch (err) {
      box().innerHTML = `<div class="panel">${esc(err.message || 'Sıralama yüklenemedi.')}</div><button class="btn ghost" id="qback">← Geri</button>`;
      document.getElementById('qback').onclick = () => back();
    }
  };
  const result = () => {
    const prev = bestScore(), isBest = score > prev; if (isBest) saveBest(score);
    started = false;
    const msg = score >= 9 ? 'Harika! Gerçek bir doğa uzmanısın! 🌟' : score >= 7 ? 'Çok iyi! 🌿' : score >= 4 ? 'Fena değil, bir tur daha dene.' : 'Daha çok tür keşfetmeye ne dersin? 🔎';
    box().innerHTML = `<div class="panel qres"><div class="qscore">${score}/${quiz.length}</div><p>${msg}</p>${isBest ? '<p><b>🏅 Yeni rekor!</b></p>' : `<p class="note">En yüksek puanın: ${Math.max(prev, score)}/10</p>`}</div>
      ${hasBackend ? `<div class="panel" id="qsend"><b>🏅 Sıralamaya katıl</b><p class="note">Takma adını yaz (en çok 20 harf). Adın ve puanın herkese görünür; gerçek adını yazmak zorunda değilsin.</p>
        <input class="search" id="qname" maxlength="20" placeholder="Takma ad" autocomplete="off" value="${esc(savedName())}"><div class="row"><button class="btn" id="qsub">Sıralamaya gönder</button><button class="btn ghost" id="qboard2">Sıralamayı gör</button></div></div>` : ''}
      <div class="row"><button class="btn" id="qagain">Tekrar oyna</button><button class="btn ghost" id="qshare">↗ Paylaş</button><a class="btn ghost" style="text-decoration:none" href="#/">Türlere dön</a></div>`;
    document.getElementById('qagain').onclick = () => { quiz = makeQuiz(species, 10); i = 0; score = 0; started = true; question(); };
    const sub = document.getElementById('qsub');
    if (sub) {
      document.getElementById('qboard2').onclick = () => board(result);
      sub.onclick = async () => {
        const name = document.getElementById('qname').value;
        if (!validName(name)) return toast('Takma ad 1-20 harf olmalı; < > & " \' / \\ kullanılamaz.', 4500);
        sub.disabled = true;
        try { await submitScore(name, score); saveName(name.trim()); toast('Puanın sıralamaya gönderildi!'); board(result, name.trim()); }
        catch (err) { sub.disabled = false; toast(err.message || 'Gönderilemedi.', 5000); }
      };
    }
    document.getElementById('qshare').onclick = async () => {
      const link = location.origin + location.pathname + '#/yarisma';
      try { if (navigator.share) await navigator.share({ title: 'Endemik bilgi yarışması', text: `Endemik bilgi yarışmasında ${score}/${quiz.length} yaptım! Sen kaç yapabilirsin?`, url: link }); else { await navigator.clipboard.writeText(link); toast('Bağlantı kopyalandı.'); } }
      catch (err) { if (err && err.name !== 'AbortError') toast('Paylaşılamadı: ' + link, 6000); }
    };
  };
  intro();
}

function viewVision() {
  shell(`<a class="back" href="#/">← Türler</a><h2 class="section-title">📷 Fotoğraftan tanı</h2>
    <div class="panel" id="vinfo"><p class="note">Yükleniyor…</p></div>
    <div class="row"><button class="btn" id="vcam">📷 Fotoğraf çek</button><button class="btn ghost" id="vgal">🖼️ Galeriden seç</button></div>
    <input type="file" id="vfile" accept="image/*" hidden><input type="file" id="vfilec" accept="image/*" capture="environment" hidden>
    <div id="vprev"></div><div id="vres"></div>`, 'home');
  const names = (id) => id.split('+').map((i) => byId.get(i)).filter(Boolean);
  let meta = null, isAdmin = false;
  if (hasBackend) adminSession().then((s) => { isAdmin = !!s; }).catch(() => {});
  visionMeta().then((mm) => {
    meta = mm; const off = new Set(mm.disabled || []); const known = mm.head.classes.filter((c) => c !== 'diger' && !off.has(c)).flatMap(names), s = mm.sinama || {};
    document.getElementById('vinfo').innerHTML = `<p>Yapay zekâ, çektiğiniz fotoğrafın hangi türe ait olduğunu <b>tahmin eder</b>. Şu an yalnızca <b>${known.length} türü</b> tanır; başka bir canlıyı tanıyamaz. Emin olmazsa yanlış ad söylemek yerine <b>“tanıyamadım”</b> der. Fotoğrafınız telefonunuzdan çıkmaz.</p>
      <p class="note">Ölçüm (eğitimde hiç görmediği ${s.toplam_foto ?? ''} fotoğrafta): cevap verdiği <b>${s.cevap ?? ''}</b> durumun <b>${s.yanlis_sayi ?? 0}</b>'ı yanlıştı; ama tür fotoğraflarının yalnızca yaklaşık <b>%${Math.round(100 * (s.kapsam ?? 0))}</b>'ine cevap verir, geri kalanında “tanıyamadım” der. Tür olmayan fotoğraflarda (başka canlılar, sokak, bina, araç…) yanlışlıkla bir tür sandığı: <b>${s.diger_sayi ?? ''}</b> (gündelik sahnelerde <b>${s.gunluk_sayi ?? ''}</b>) Bu, hiç yanılmayacağı anlamına gelmez; ölçüm sınırlı sayıda fotoğrafla yapıldı.</p>
      <details><summary>Tanıdığı türler (${known.length})</summary><ul>${known.map((t) => `<li><a href="#/tur/${t.id}">${esc(t.name)}</a></li>`).join('')}</ul></details>
      <p class="note">Eğitim fotoğrafları iNaturalist'ten, CC lisanslı; sahipleri <a href="https://github.com/Bilsem-Proje-Grubu/endemik/blob/main/ml/vision/credits.csv" target="_blank" rel="noopener">bu listede</a>.</p>`;
  }).catch(() => { document.getElementById('vinfo').innerHTML = '<p class="note">Tanıma modeli şu an yüklenemedi (internet gerekebilir).</p>'; });
  const run = async (file) => {
    if (!file) return;
    const prev = document.getElementById('vprev'), res = document.getElementById('vres'); res.innerHTML = '<p class="note">Model hazırlanıyor… (ilk seferde ~6 MB iner)</p>';
    try {
      const ph = await prepareImage(file); prev.innerHTML = `<img class="pphoto" alt="Seçilen fotoğraf" src="${ph.dataUrl}">`;
      const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('Fotoğraf açılamadı.')); im.src = ph.dataUrl; });
      const mdl = await loadVision(); res.innerHTML = '<p class="note">Fotoğraf inceleniyor…</p>';
      const rr = await recognize(mdl, im, (i, n) => { res.innerHTML = `<p class="note">Fotoğraf inceleniyor… (${i + 1}/${n})</p>`; });
      const top = rr.top, best = rr.best, ok = rr.ok;
      const pct = (p) => Math.round(p * 100);
      const label = (n) => (n === 'diger' ? 'diğer (tanınan türlerden hiçbiri)' : names(n).map((t) => t.name).join(' / '));
      const dbg = isAdmin ? `<details class="dbg" open><summary>🛠 Yönetici: modelin iç olasılıkları</summary>
        <div><b>Karar: ${ok ? 'cevap verildi' : 'tanıyamadım'}</b> (${rr.viewsUsed}/${mdl.views.length} görünüm incelendi)</div>
        ${top.slice(0, 5).map((t) => `<div>${esc(label(t.name))}: %${(100 * t.p).toFixed(1)}</div>`).join('')}
        <div class="note">Bu yüzdeler “eşleşme” değildir; modelin ilk görünümdeki olasılık dağılımıdır ve alakasız bir fotoğrafta da bir türe birkaç yüzde dağılabilir. Cevap verilmesi için tüm görünümlerin aynı türü en az %${(100 * mdl.tau).toFixed(0)} güvenle söylemesi gerekir.</div></details>` : '';
      if (ok) {
        const ts = names(best.name);
        res.innerHTML = `<div class="panel qres"><p>Büyük olasılıkla:</p><h3 class="qq">${ts.map((t) => esc(t.name)).join(' / ')}</h3><p class="note">${ts.map((t) => esc(t.sci)).join(' · ')} · güven %${pct(best.p)}</p>
          <p class="note">Bu bir <b>tahmindir</b>; yapay zekâ yanılabilir. Emin olmak için türün sayfasındaki fotoğraflara bakın.</p>
          <div class="row">${ts.map((t) => `<a class="btn" style="text-decoration:none" href="#/tur/${t.id}">${esc(t.name)} sayfası</a>`).join('')}<a class="btn ghost" style="text-decoration:none" href="#/ekle?tur=${ts[0].id}">Bu türü gördüm, lokalite ekle</a></div></div>${dbg}`;
      } else {
        const other = best.name === 'diger';
        res.innerHTML = `<div class="panel"><b>🤷 Tanıyamadım</b><p>${other ? 'Bu fotoğraf, tanıdığım türlerden biri gibi görünmüyor.' : 'Tanıdığım bir türe benziyor olabilir, ama yanlış bir ad söylememek için yeterince emin değilim.'}</p>
          <p class="note">İpucu: canlı fotoğrafın ortasında ve büyük görünsün, ışık yeterli olsun. Unutmayın, yalnızca ${meta ? meta.head.classes.filter((c) => c !== 'diger' && !(meta.disabled || []).includes(c)).flatMap(names).length : 'birkaç'} türü tanıyorum; tanımadığım bir tür “tanıyamadım” sonucunu verir.</p></div>${dbg}`;
      }
    } catch (err) { res.innerHTML = `<div class="panel">${esc(err.message || 'Fotoğraf işlenemedi.')}</div>`; }
  };
  const fi = document.getElementById('vfile'), fc = document.getElementById('vfilec');
  document.getElementById('vgal').onclick = () => fi.click(); document.getElementById('vcam').onclick = () => fc.click();
  fi.onchange = () => run(fi.files[0]); fc.onchange = () => run(fc.files[0]);
}

function viewPrivacy() {
  shell(`<a class="back" href="#/ayarlar">← Ayarlar</a>
    <h2 class="section-title">Gizlilik ve veri kullanımı</h2>
    <div class="panel"><b>Kısaca</b>
      <p>Hesap açmanız ya da adınızı, e-postanızı vermeniz gerekmez. Yalnızca siz gönderirseniz bir tür kaydı, isteğe bağlı bir not ve fotoğraf paylaşılır. Konumunuz tam olarak değil, yaklaşık olarak saklanır.</p></div>
    <div class="panel"><b>Kayıt gönderirseniz neler saklanır?</b>
      <ul><li><b>Tür adı ve notunuz.</b> Notu siz yazarsınız; kişisel bilgi yazmamanızı öneririz.</li>
      <li><b>Yaklaşık konum.</b> Gördüğünüz yer, yaklaşık 5 km'lik bir karenin ortasına yuvarlanır. Tam nokta ne sunucuya kaydedilir ne de haritada görünür. Amaç, nadir türlerin tam yerinin öğrenilmemesidir.</li>
      <li><b>Fotoğraf (isteğe bağlı).</b> Fotoğrafı eklemek sizin kararınızdır. Fotoğraftaki konum, tarih ve cihaz bilgisi gönderilmeden önce silinir.</li>
      <li><b>İnternet adresiniz (IP), geçici.</b> Sistemin kötüye kullanılmaması için (kısa sürede çok kayıt gönderilmesini sınırlamak amacıyla) tutulur. 10 dakikadan eski adresler sistemin bir sonraki işleminde silinir; kaydınızla ilişkilendirilmez.</li>
      <li><b>Fotoğraf sahibi adı (isteğe bağlı).</b> Yazarsanız fotoğrafın altında herkese görünür. Boş bırakırsanız “Anonim” yazılır.</li></ul>
      <p><b>Fotoğrafta kişi olmasın.</b> Lütfen yüzü, arabanın plakasını, evin içini ya da kişileri tanıtan bir şeyi gösteren fotoğraf göndermeyin. Yönetici böyle bir fotoğraf görürse yayınlamaz ya da siler.</p></div>
    <div class="panel"><b>Veriyi kim işliyor, neden?</b>
      <p>Verileri işleyen (veri sorumlusu): BİLSEM Proje Grubu (öğrenci projesi). İletişim: <a href="mailto:bilsemprojegrubu@gmail.com">bilsemprojegrubu@gmail.com</a>.</p>
      <p><b>Amaç:</b> endemik ve korunan türlerin gözlemlerini toplamak, haritada göstermek ve eğitim amaçlı bilgi vermek. Veriler başka bir amaçla kullanılmaz, satılmaz, reklam için paylaşılmaz.</p>
      <p><b>Dayanak:</b> verileri siz kendi isteğinizle gönderirsiniz (açık rıza). İsterseniz hiçbir şey göndermeden uygulamayı kullanabilirsiniz.</p>
      <p><b>Ne kadar saklanır?</b> Gönderilen kayıtlar ve sıralama puanları proje sürdüğü sürece saklanır; silinmesini isterseniz kaldırılır. Onaylanmayan kayıtlar yayınlanmaz.</p></div>
    <div class="panel"><b>18 yaşından küçükler</b>
      <p>Uygulamayı çocuklar da kullanabilir. 18 yaşından küçükseniz kayıt, fotoğraf ya da takma ad göndermeden önce bir ebeveyninize ya da öğretmeninize danışın. Gerçek adınızı, okulunuzu ya da adresinizi yazmanıza gerek yok; lütfen yazmayın.</p></div>
    <div class="panel"><b>Kimler görür?</b>
      <p>Kaydınız önce yalnızca proje yöneticisine görünür. Onaylanırsa tür sayfasında ve haritada herkese gösterilir. Onaylanmayan kayıtlar yayınlanmaz.</p>
      <p>Fotoğraf göndermek için, fotoğrafı sizin çektiğinizi ve <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr" target="_blank" rel="noopener">CC BY-SA 4.0</a> lisansıyla, adınız belirtilerek bu uygulamada gösterilmesine izin verdiğinizi onaylarsınız. Bu lisans, yayınlanmış kopyalar için geri alınamaz; fotoğrafı bizden kaldırtabilirsiniz ama başkalarının daha önce lisansla aldığı kopyalar kalabilir.</p></div>
    <div class="panel"><b>Fotoğraftan tanıma</b>
      <p>“Tanı” bölümünde seçtiğiniz fotoğraf yalnızca telefonunuzda incelenir; hiçbir yere yüklenmez ve saklanmaz. Model ilk kullanımda sitemizden indirilir.</p></div>
    <div class="panel"><b>Kamera</b>
      <p>Kamera yalnızca “Fotoğraf çek” düğmesine bastığınızda açılır ve fotoğrafı çektiğinizde ya da vazgeçtiğinizde kapanır. Görüntü kaydedilmez. Çekilen fotoğraf, siz “Gönder”e basmadıkça cihazınızdan çıkmaz.</p></div>
    <div class="panel"><b>Konumunuz ve bildirimler</b>
      <p>“Konumumu kullan” ve yakındaki tür bildirimi için konumunuz yalnızca telefonunuzda kullanılır. Bildirim için konumunuz sunucuya gönderilmez. Konum iznini tarayıcı ayarlarından istediğiniz zaman kapatabilirsiniz.</p></div>
    <div class="panel"><b>Yarışma sıralaması</b>
      <p>Sıralamaya katılırsan yazdığın takma ad ve puanın herkese görünür (ve sunucuda saklanır). Gerçek adını yazmak zorunda değilsin. Katılmazsan hiçbir şey gönderilmez; en yüksek puanın yalnızca telefonunda durur. Uygunsuz bir ad görürsen yönetici siler.</p></div>
    <div class="panel"><b>Sohbet botu</b>
      <p>“Sor” bölümündeki sohbet botu telefonunuzda çalışır. Yazdığınız sorular saklanmaz, hiçbir yere gönderilmez; sayfayı kapatınca sohbet silinir.</p></div>

    <div class="panel"><b>Başka kimler veri alır?</b>
      <ul><li><b>Supabase:</b> Kayıtlar bu hizmette saklanır.</li>
      <li><b>OpenStreetMap:</b> Harita açıldığında harita parçaları OpenStreetMap sunucularından indirilir; bu sunucular internet adresinizi görebilir.</li>
      <li><b>GitHub:</b> Site GitHub Pages üzerinde yayınlanır.</li></ul>
      <p>Reklam ya da izleme (analitik) aracı kullanmıyoruz.</p>
      <p><b>Yurt dışı:</b> Bu hizmetlerin sunucuları Türkiye dışında olabilir (Supabase, GitHub ve OpenStreetMap yurt dışı kuruluşlardır). Kayıt göndermeniz ve izin verdiğiniz özellikleri kullanmanız, verinin bu hizmetlere aktarılmasını kabul etmeniz anlamına gelir.</p></div>
    <div class="panel"><b>Haklarınız</b>
      <p>6698 sayılı KVKK kapsamında; verinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltilmesini ya da silinmesini isteme, işlenmesine itiraz etme ve Kişisel Verileri Koruma Kurumu'na başvurma hakkınız vardır. Başvuru için yukarıdaki e-posta adresine yazabilirsiniz. Verdiğiniz izni istediğiniz zaman geri alabilirsiniz.</p></div>
    <div class="panel"><b>Cihazınızda saklananlar</b>
      <p>Tema ve ayarlarınız, indirilen fotoğraflar ve internet yokken gönderdiğiniz bekleyen kayıtlar yalnızca cihazınızda tutulur.</p></div>
    <div class="panel"><b>Kaydımı sildirmek istiyorum</b>
      <p>Hesap olmadığı için kayıtlar kişiye bağlanmaz. Gönderdiğiniz bir kaydın ya da fotoğrafın kaldırılmasını istiyorsanız, hangi tür ve yaklaşık hangi tarihte gönderdiğinizi <a href="mailto:bilsemprojegrubu@gmail.com">bilsemprojegrubu@gmail.com</a> adresine yazın ya da <a href="https://github.com/Bilsem-Proje-Grubu/endemik/issues" target="_blank" rel="noopener">proje sayfasından</a> bildirin; yönetici kaldırır.</p></div>
    <p class="note">Bu sayfa projenin çalışma biçimini açıklar; hukuki danışmanlık değildir. Bu bir öğrenci projesidir ve ticari amaç taşımaz.</p>`, 'set');
}

function viewSettings() {
  const on = notifyEnabled();
  const local = getLocalSightings();
  shell(`<h2 class="section-title">Ayarlar</h2>
    <div class="panel"><b>Yakındaki tür bildirimi</b>
      <p class="note">Bir türün yayılış lokalitesine girdiğinizde bildirim gönderilir. Tarayıcı tabanlı (PWA) olduğu için güvenilir çalışması uygulama açıkken ya da kısa süre arka plandayken mümkündür.</p>
      <button class="btn ${on ? 'ghost' : ''}" id="nt">${on ? 'Bildirimi kapat' : 'Bildirimi aç'}</button>
      <div id="st" class="sci"></div></div>
    <div class="panel"><b>Çevrimdışı kullanım</b>
      <p class="note">Tür bilgileri ve harita daireleri uygulama bir kez açıldıktan sonra internetsiz de çalışır. Fotoğrafları da telefona indirmek için aşağıdaki düğmeyi kullanın. Harita zemini (yol/arazi çizimi) yalnızca daha önce görüntülediğiniz bölgelerde görünür.</p>
      <div id="offst" class="sci"></div>
      <label class="chk"><input type="checkbox" id="offauto"> Wi‑Fi'deyken fotoğrafları otomatik indir <small>(mobil veride önce size sorulur)</small></label>
      <div class="row"><button class="btn" id="offdl">📥 Fotoğrafları indir</button></div></div>
    <div class="panel"><b>Gezinme</b>
      <label class="chk"><input type="checkbox" id="swon"> Ekranı yana kaydırarak sekme değiştir</label>
      <label class="chk"><input type="checkbox" id="swnat"> Yönü ters çevir <small>(kapalıyken: sola kaydırınca sağdaki sekmeye, sağa kaydırınca soldaki sekmeye geçilir)</small></label>
      <p class="note">Harita, metin kutuları ve yana kayan düğme satırları üzerinde kaydırma o öğeye aittir; sekme değişmez. Lokalite ekle sayfasında yazdığınız bir şey varsa kaydırarak çıkılmaz.</p></div>
    <div class="panel"><b>Tema</b>
      <div class="themes" id="theme">${[['auto', '🌓 Otomatik', null], ...Object.entries(PRESETS).map(([k, p]) => [k, p.label, p.swatch])].map(([k, l, sw]) => `<button class="tbtn ${getTheme() === k ? 'on' : ''}" data-t="${k}"><span class="sw">${(sw || []).map((c) => `<i style="background:${c}"></i>`).join('')}</span>${l}</button>`).join('')}</div>
      <p class="note">Otomatik: telefonunuzun koyu/açık ayarını izler. WhatsApp, Valorant ve Duolingo temaları yalnızca renk paletlerinden esinlenmiştir; bu markalarla bağlantımız yoktur.</p>
      <details class="custom" ${getTheme() === 'custom' ? 'open' : ''}><summary>🎨 Kendi temanı oluştur</summary>
        ${[['bg', 'Arka plan'], ['bg2', 'Kartlar ve paneller'], ['accent', 'Düğmeler / vurgu'], ['text', 'Yazılar']].map(([k, l]) => `<div class="pick"><span>${l}</span><input type="color" data-c="${k}" value="${getCustom()[k]}"></div>`).join('')}
        <div id="twarn"></div>
        <div class="row"><button class="btn ghost" id="treset">Sıfırla</button></div>
      </details></div>
    <div id="srv"></div>
    ${local.length ? `<div class="panel"><p>Bu cihazda gönderilmemiş ${local.length} kayıt var.</p></div>` : ''}
    <div class="panel"><b>Hakkında</b><p>Veriler Doğa Koruma ve Milli Parklar Genel Müdürlüğü <a href="${LIST_PAGE}" target="_blank" rel="noopener">Tür Eylem Planları</a> sayfasından alınmıştır. Lokaliteler yaklaşık konumdur.</p>
      <p><a href="#/gizlilik">Gizlilik ve veri kullanımı</a></p>
      <p><a href="#/yonetim">Yönetici girişi</a></p></div>`, 'set');
  const swon = document.getElementById('swon'), swnat = document.getElementById('swnat');
  swon.checked = swipeEnabled(); swnat.checked = swipeReverse(); swnat.disabled = !swon.checked;
  swon.onchange = () => { setSwipeEnabled(swon.checked); swnat.disabled = !swon.checked; };
  swnat.onchange = () => setSwipeReverse(swnat.checked);
  const offStatus = async () => {
    const el = document.getElementById('offst'), btn = document.getElementById('offdl');
    if (!el) return;
    if (!offline.supported()) { el.textContent = 'Bu tarayıcı çevrimdışı önbelleği desteklemiyor.'; btn.disabled = true; return; }
    const { have, need } = await offline.counts(species);
    el.textContent = have >= need ? `Fotoğraflar indirildi (${have}/${need}) ✓` : `Fotoğraflar: ${have}/${need} indirildi.`;
    btn.textContent = have >= need ? '✓ Hazır, tekrar kontrol et' : '📥 Fotoğrafları indir (~6 MB)';
  };
  const auto = document.getElementById('offauto');
  auto.checked = offline.autoEnabled();
  auto.onchange = () => offline.setAutoEnabled(auto.checked);
  document.getElementById('offdl').onclick = async (e) => {
    if (!offline.supported()) return;
    if (navigator.onLine === false) return toast('İndirmek için internet gerekir.');
    e.target.disabled = true;
    await offline.download(species, (done, total) => { const el = document.getElementById('offst'); if (el) el.textContent = `İndiriliyor… ${done}/${total}`; });
    await offStatus();
    const btn = document.getElementById('offdl'); if (btn) btn.disabled = false;
  };
  offStatus();
  // Sunucu durumu yalnızca yönetici oturumu açıkken görünür.
  if (hasBackend) adminSession().then((ses) => {
    const el = document.getElementById('srv');
    if (ses && el) el.innerHTML = '<div class="panel"><b>Sunucu durumu</b><p>Supabase bağlı.</p>' + (import.meta.env.VITE_PR_NUMBER ? `<p class="note">Site sürümü: PR #${esc(import.meta.env.VITE_PR_NUMBER)}</p>` : '') + '</div>';
  }).catch(() => {});
  const warn = () => { document.getElementById('twarn').innerHTML = customWarnings(getCustom()).map((m) => `<div class="note">${m}</div>`).join(''); };
  const mark = () => document.querySelectorAll('#theme button').forEach((x) => x.classList.toggle('on', x.dataset.t === getTheme()));
  document.querySelectorAll('#theme button').forEach((b) => b.onclick = () => {
    setTheme(b.dataset.t); mark();
    document.querySelectorAll('[data-c]').forEach((i) => { i.value = getCustom()[i.dataset.c]; });
    warn();
  });
  document.querySelectorAll('[data-c]').forEach((i) => i.oninput = () => { setCustomColor(i.dataset.c, i.value); mark(); warn(); });
  document.getElementById('treset').onclick = () => {
    resetTheme(); mark();
    document.querySelectorAll('[data-c]').forEach((i) => { i.value = getCustom()[i.dataset.c]; });
    warn();
  };
  if (getTheme() === 'custom') warn();
  document.getElementById('nt').onclick = async () => {
    if (notifyEnabled()) { stopWatching(); return viewSettings(); }
    try {
      await startWatching(() => species, () => approved, (pos, hits) => {
        const el = document.getElementById('st');
        if (el) el.textContent = hits.length ? `Yakınınızda: ${hits.map((h) => h.sp.name).join(', ')}` : 'Yakınınızda kayıtlı tür lokalitesi yok.';
      });
      viewSettings();
    } catch (err) { toast(err.message); }
  };
}

// ---------- Yönetici ----------
async function viewAdmin() {
  if (!hasBackend) return shell('<a class="back" href="#/ayarlar">←</a><p class="note">Yönetim için Supabase bağlantısı gerekir.</p>', 'set');
  const ses = await adminSession();
  if (!ses) {
    shell(`<a class="back" href="#/ayarlar">←</a><h2 class="section-title">Yönetici girişi</h2>
      <form class="f" id="lf"><label>E-posta<input name="e" type="email" required></label><label>Şifre<input name="p" type="password" required></label><button class="btn">Giriş</button></form>`, 'set');
    document.getElementById('lf').onsubmit = async (e) => {
      e.preventDefault();
      try { await adminLogin(e.target.e.value, e.target.p.value); viewAdmin(); } catch (err) { toast('Giriş başarısız.'); }
    };
    return;
  }
  const [pending, live] = await Promise.all([adminList('pending'), adminList('approved')]);
  const card = (p, btns) => `<div class="panel"><b>${esc(p.species_name)}</b>${p.photo_consent ? ' <span class="badge loc">📷 fotoğraflı</span>' : ''}<div class="sci">${p.lat.toFixed(4)}, ${p.lng.toFixed(4)} · ${new Date(p.created_at).toLocaleDateString('tr')}</div>
      <p>${esc(p.note)}</p>
      ${p.photo_data ? `<img class="pphoto" alt="Kullanıcı fotoğrafı" src="data:image/jpeg;base64,${esc(p.photo_data)}"><div class="sci">Fotoğraf sahibi: ${esc(p.photo_author || 'Anonim')} · CC BY-SA 4.0 izni onaylandı</div>` : ''}
      <div class="row">${btns}</div></div>`;
  const del = (p) => `<button class="btn danger" data-del="${esc(p.id)}" data-name="${esc(p.species_name)}">Sil</button>`;
  shell(`<a class="back" href="#/ayarlar">←</a><h2 class="section-title">Onay bekleyenler (${pending.length})</h2>
    ${pending.map((p) => card(p, `<button class="btn" data-a="approved" data-id="${esc(p.id)}">Onayla</button><button class="btn ghost" data-a="rejected" data-id="${esc(p.id)}">Reddet</button>${del(p)}`)).join('') || '<div class="empty">Bekleyen kayıt yok.</div>'}
    <h2 class="section-title">Yayındaki kayıtlar (${live.length})</h2>
    ${live.map((p) => card(p, del(p))).join('') || '<div class="empty">Yayında kullanıcı kaydı yok.</div>'}
    <button class="btn ghost" id="lo">Çıkış</button>`, 'set');
  document.querySelectorAll('[data-a]').forEach((b) => b.onclick = async () => {
    try { await adminSetStatus(b.dataset.id, b.dataset.a); approved = await getApprovedSightings(); viewAdmin(); } catch (err) { toast('İşlem başarısız: ' + (err.message || 'bilinmeyen hata')); }
  });
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm(`“${b.dataset.name}” kaydı kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`)) return;
    try { await adminDelete(b.dataset.del); approved = await getApprovedSightings(); toast('Kayıt silindi.'); viewAdmin(); } catch (err) { toast('Silinemedi: ' + (err.message || 'bilinmeyen hata')); }
  });
  document.getElementById('lo').onclick = async () => { await adminLogout(); viewAdmin(); };
}

// ---------- Yönlendirme ----------
function route() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  const m = path.match(/^\/tur\/(.+)$/);
  if (m) return viewSpecies(decodeURIComponent(m[1]));
  if (path === '/harita') return viewMap();
  if (path === '/ekle') return viewAdd(new URLSearchParams(qs || '').get('tur'));
  if (path === '/ayarlar') return viewSettings();
  if (path === '/gizlilik') return viewPrivacy();
  if (path === '/yarisma') return viewQuiz();
  if (path === '/tani') return viewVision();
  if (path === '/sohbet') return viewChat();
  if (path === '/yonetim') return viewAdmin();
  viewHome();
}
window.addEventListener('hashchange', route);

// Sekme sırası (alt menüyle aynı): Türler, Harita, Lokalite ekle, Ayarlar.
const TABS = ['#/', '#/harita', '#/ekle', '#/ayarlar'];
function currentTab() {
  const path = location.hash.replace(/^#/, '').split('?')[0];
  if (path === '/harita') return 1;
  if (path === '/ekle') return 2;
  if (path === '/ayarlar' || path === '/yonetim' || path === '/gizlilik') return 3;
  return 0; // ana sayfa ve tür sayfaları
}
initSwipe({
  tabs: TABS,
  current: currentTab,
  blocked: () => { if (dirtyCheck && dirtyCheck()) { toast('Formda yazdıklarınız var; alt menüden geçebilirsiniz.', 2500); return true; } return false; },
  go: (i, dir) => {
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) slideDir = dir;
    location.hash = TABS[i];
  },
});

initTheme();
window.addEventListener('offline', () => toast('İnternet bağlantısı yok. Kayıtlar bu cihaza alınır.', 4000));
window.addEventListener('online', async () => {
  const n = await flushQueue().catch(() => 0);
  toast(n ? `Bağlantı geldi: bekleyen ${n} kayıt gönderildi.` : 'İnternet bağlantısı geri geldi.', 4000);
});
flushQueue().catch(() => {});

// Mobil veride fotoğraf indirmek için izin kartı (ekranın altında, bildirim gibi).
function askDownload(cb) {
  if (document.getElementById('askcard')) return;
  // Form doldururken (Lokalite ekle) veya yönetici sayfasında kart çıkmaz; sayfadan ayrılınca gösterilir.
  const busy = () => /^#\/(ekle|yonetim|sohbet|yarisma)/.test(location.hash);
  if (busy()) {
    const again = () => { if (!busy()) { window.removeEventListener('hashchange', again); askDownload(cb); } };
    window.addEventListener('hashchange', again);
    return;
  }
  const d = document.createElement('div');
  d.id = 'askcard'; d.className = 'askcard';
  d.innerHTML = `<b>Fotoğraflar internetsiz de görünsün mü?</b>
    <p>Mobil veri kullanıyorsunuz. Tür fotoğraflarını telefona indirmek yaklaşık 6 MB veri harcar.</p>
    <div class="row"><button class="btn" id="askyes">İndir</button><button class="btn ghost" id="askno">Şimdi değil</button></div>`;
  document.body.appendChild(d);
  const done = (yes) => { d.remove(); cb(yes); };
  d.querySelector('#askyes').onclick = () => done(true);
  d.querySelector('#askno').onclick = () => done(false);
}
offline.initAuto({ species, toast, ask: askDownload });
getApprovedSightings().then((a) => {
  approved = a;
  // Harita/tür sayfası kayıtlar gelmeden çizilmiş olabilir; yeniden çiz (form sayfalarına dokunma).
  if (/^#\/(harita|tur\/)/.test(location.hash)) route();
});
route();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
}
// Bildirim açıksa uygulama yeniden açıldığında izlemeyi sürdür.
if (notifyEnabled()) startWatching(() => species, () => approved).catch(() => {});
