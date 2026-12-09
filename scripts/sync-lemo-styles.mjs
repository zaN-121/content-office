// Tulis ulang public/lemo-styles/catalog.json dari library Lemo-Opuscar lalu unduh poster yang belum ada.
// Jalankan manual saat library menambah gaya:  node scripts/sync-lemo-styles.mjs [path-library]
// (bawaan ~/lemo-opuscar). Hasilnya di-commit: app melayaninya sebagai file statis (lolos CSP img-src 'self').
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LIB = process.argv[2] || path.join(os.homedir(), 'lemo-opuscar');
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'lemo-styles');
const POSTER = (slug) => `https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/docs/readme/cards/${slug}-poster.webp`;
const KEYS = ['slug', 'en', 'cn', 'category_en', 'film', 'line', 'uses'];

const dir = path.join(LIB, 'styles');
if (!fs.existsSync(dir)) {
  console.error(`✗ library tidak ditemukan di ${LIB}`);
  process.exit(1);
}
const catalog = fs
  .readdirSync(dir)
  .filter((f) => !f.startsWith('_') && fs.existsSync(path.join(dir, f, 'style.json')))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f, 'style.json'), 'utf8')))
  .filter((s) => /^[a-z0-9-]+$/.test(s.slug || ''))
  .sort((a, b) => a.category_en.localeCompare(b.category_en) || a.en.localeCompare(b.en))
  .map((s) => Object.fromEntries(KEYS.map((k) => [k, s[k] ?? ''])));

fs.mkdirSync(OUT, { recursive: true });
let fetched = 0;
for (const s of catalog) {
  const file = path.join(OUT, `${s.slug}.webp`);
  if (fs.existsSync(file)) continue;
  const res = await fetch(POSTER(s.slug));
  if (!res.ok) {
    console.warn(`! poster ${s.slug}: HTTP ${res.status}`);
    continue;
  }
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  fetched++;
}
fs.writeFileSync(path.join(OUT, 'catalog.json'), `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`✓ ${catalog.length} gaya, ${fetched} poster baru → ${OUT}`);
