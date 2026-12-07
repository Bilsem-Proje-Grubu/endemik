// src/app.html dosyasını uygulamanın okuduğu assets/html.js dosyasına çevirir.
// Arayüzü değiştirdikten sonra: node scripts/build-html.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/app.html'), 'utf8');
fs.writeFileSync(path.join(root, 'assets/html.js'), 'export default ' + JSON.stringify(html) + ';\n');
console.log('assets/html.js güncellendi (' + html.length + ' karakter)');
