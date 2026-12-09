// Site (PWA) sürümünü ../public/notai klasörüne üretir (Endemik sitesiyle birlikte GitHub Pages'e çıkar): node scripts/build-web.js
// Yayınlamak için public/notai klasörünün içeriğini herhangi bir statik siteye yükle.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, '..', 'public', 'notai');
let html = fs.readFileSync(path.join(root, 'src/app.html'), 'utf8');
const ver = require(path.join(root, 'app.json')).expo.version;
html = html.replace('<meta name="theme-color" content="#5b5bf0">',
  '<meta name="theme-color" content="#5b5bf0">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icon-192.png">\n<link rel="apple-touch-icon" href="icon-192.png">\n<meta name="apple-mobile-web-app-capable" content="yes">');
html = html.replace('</body>', "<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})</script>\n</body>");
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'NotAI & Odak', short_name: 'NotAI', lang: 'tr', start_url: './', scope: './', display: 'standalone',
  background_color: '#5b5bf0', theme_color: '#5b5bf0',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }]
}, null, 2));
fs.writeFileSync(path.join(out, 'sw.js'), `// Çevrimdışı çalışması için önbellek (sürüm ${ver})
const C='notai-${ver}',F=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(k=>k.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))))});
`);
console.log('public/notai hazır (sürüm ' + ver + ')');
