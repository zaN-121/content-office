// Tulis ulang public/lemo-styles/catalog.json dari library Lemo-Opuscar lalu unduh poster yang belum ada.
// Gaya milik kantor (deploy/lemo-my-styles/*) ikut masuk di kategori sendiri; posternya dibuat dari test.jpg (butuh ffmpeg).
// Jalankan manual saat library menambah gaya:  node scripts/sync-lemo-styles.mjs [path-library]
// (bawaan ~/lemo-opuscar). Hasilnya di-commit: app melayaninya sebagai file statis (lolos CSP img-src 'self').
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const LIB = process.argv[2] || path.join(os.homedir(), 'lemo-opuscar');
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'lemo-styles');
const POSTER = (slug) => `https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/docs/readme/cards/${slug}-poster.webp`;
const KEYS = ['slug', 'en', 'cn', 'category_en', 'film', 'line', 'uses'];
const MINE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'deploy', 'lemo-my-styles');
const MINE_CATEGORY = 'Gaya milik kantor';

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
const mine = (fs.existsSync(MINE) ? fs.readdirSync(MINE) : [])
  .filter((f) => fs.existsSync(path.join(MINE, f, 'style.json')))
  .map((f) => JSON.parse(fs.readFileSync(path.join(MINE, f, 'style.json'), 'utf8')))
  .filter((s) => /^[a-z0-9-]+$/.test(s.slug || '') && !catalog.some((c) => c.slug === s.slug))
  .sort((a, b) => a.en.localeCompare(b.en))
  .map((s) => ({ ...Object.fromEntries(KEYS.map((k) => [k, s[k] ?? ''])), category_en: MINE_CATEGORY, film: s.film || 'Bagaimana jika kita bekerja di lantai 1000?', uses: [], custom: true, ...(s.render ? { render: s.render } : {}) }));
catalog.unshift(...mine);   // gaya kantor tampil paling atas di pemilih gaya

fs.mkdirSync(OUT, { recursive: true });
let fetched = 0;
for (const s of mine) {   // poster gaya kantor: dari test.jpg-nya, selalu dibuat ulang
  const src = path.join(MINE, s.slug, 'test.jpg'), dst = path.join(OUT, `${s.slug}.webp`);
  // ffmpeg bila punya encoder webp, kalau tidak Python Pillow dari venv library
  const ok = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'scale=360:-2', '-q:v', '80', dst]).status === 0
    || spawnSync(path.join(LIB, '.venv', 'bin', 'python'), ['-c', 'import sys; from PIL import Image; im=Image.open(sys.argv[1]); im.thumbnail((360, 9999)); im.save(sys.argv[2], "WEBP", quality=80)', src, dst]).status === 0;
  if (!ok) console.warn(`! poster ${s.slug}: perlu ffmpeg dengan webp atau Pillow (${LIB}/.venv)`);
}
for (const s of catalog) {
  if (s.custom) continue;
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
console.log(`✓ ${catalog.length} gaya (${mine.length} milik kantor), ${fetched} poster baru → ${OUT}`);
