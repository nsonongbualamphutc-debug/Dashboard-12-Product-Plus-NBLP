/* =====================================================================
   tools/stamp.cjs — อัปเดตเลขเวอร์ชันไฟล์ (cache busting) ทุกครั้งที่แก้โค้ด
   ใช้:  node tools/stamp.cjs
   - เปลี่ยน ?v=xxxxxxxx ของ .js / .css ในไฟล์ .html ทุกไฟล์ ให้ตรงกับเนื้อไฟล์จริง (md5 8 ตัวแรก)
   - อัปเดต version.json และค่า B ในสคริปต์ตรวจเวอร์ชันของทุกหน้า
     เพื่อให้เบราว์เซอร์ที่เปิดเว็บค้างไว้โหลดไฟล์ใหม่เองหลัง push
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const md5 = buf => crypto.createHash('md5').update(buf).digest('hex').slice(0, 8);
const cache = {};
const hashOf = file => (cache[file] ??= fs.existsSync(path.join(root, file)) ? md5(fs.readFileSync(path.join(root, file))) : null);

const pages = fs.readdirSync(root).filter(f => f.endsWith('.html'));
const changed = [];
for (const page of pages) {
  const full = path.join(root, page);
  const before = fs.readFileSync(full, 'utf8');
  const after = before.replace(/((?:src|href)=")([\w./-]+\.(?:js|css))\?v=[0-9a-f]+(")/g, (m, a, file, z) => {
    const h = hashOf(file);
    return h ? `${a}${file}?v=${h}${z}` : m;
  });
  if (after !== before) { fs.writeFileSync(full, after); changed.push(page); }
}

// one version for the whole site = hash of every stamped file together
const all = [...new Set(pages.flatMap(p => [...fs.readFileSync(path.join(root, p), 'utf8').matchAll(/([\w./-]+\.(?:js|css))\?v=([0-9a-f]+)/g)].map(m => m[1] + m[2])))].sort();
const v = md5(Buffer.from(all.join('|'))).padEnd(10, '0').slice(0, 10);
fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify({ v }));
for (const page of pages) {
  const full = path.join(root, page);
  const s = fs.readFileSync(full, 'utf8');
  const t = s.replace(/var B="[0-9a-f]+"/, `var B="${v}"`);
  if (t !== s) { fs.writeFileSync(full, t); if (!changed.includes(page)) changed.push(page); }
}
console.log(`version ${v} · updated ${changed.length} page(s)${changed.length ? ': ' + changed.join(', ') : ''}`);
