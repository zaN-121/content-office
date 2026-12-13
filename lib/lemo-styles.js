'use strict';
// Gaya Lemo-Opuscar per divisi: katalog (public/lemo-styles/catalog.json, dibuat scripts/sync-lemo-styles.mjs),
// validasi pilihan, gaya untuk tiap video (rotasi / campur) dan kalimat prompt-nya.
const fs = require('fs');
const path = require('path');

const MAX_STYLES = 4;
// Perintah render untuk gaya yang butuh GPU (catalog render: 'gpu'): dititipkan ke laptop render, jatuh ke server bila perlu.
const REMOTE_RENDER = path.join(__dirname, '..', 'scripts', 'render-jarak-jauh.mjs');
const STYLE_MODES = ['rotate', 'blend'];
const CATALOG_FILE = path.join(__dirname, '..', 'public', 'lemo-styles', 'catalog.json');

let cache = null;
function catalog() {
  if (!cache) cache = new Map(JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')).map((s) => [s.slug, s]));
  return cache;
}

const styleName = (slug) => catalog().get(slug)?.en || slug;

// Input dari form divisi → { styles, styleMode }. Slug tak dikenal atau terlalu banyak = error 400.
function cleanStyles(list, mode) {
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const styles = [...new Set([].concat(list || []).map((s) => String(s).trim()).filter(Boolean))];
  if (styles.length > MAX_STYLES) throw bad(`Maksimal ${MAX_STYLES} gaya per divisi`);
  const unknown = styles.find((s) => !catalog().has(s));
  if (unknown) throw bad(`Gaya "${unknown.slice(0, 40)}" tidak ada di katalog Lemo-Opuscar`);
  return { styles, styleMode: STYLE_MODES.includes(mode) ? mode : 'rotate' };
}

// Gaya video ke-n dari divisi: rotasi = satu gaya bergiliran, campur = semua (yang pertama jadi dasar).
// null = divisi tidak memilih gaya dari katalog (perilaku lama: div.style atau Sutradara memilih).
function pickStyle(div, n) {
  const styles = div.styles || [];
  if (!styles.length) return null;
  return div.styleMode === 'blend' ? [...styles] : [styles[n % styles.length]];
}

// Job lama (dibuat sebelum fitur ini) belum punya job.style: pakai pilihan divisi saat ini.
const jobStyle = (div, job) => job.style || pickStyle(div, 0);

function styleLabel(div, job) {
  const s = jobStyle(div, job);
  if (!s) return div.style || '';
  return s.length === 1 ? styleName(s[0]) : `${styleName(s[0])} + ${s.slice(1).map(styleName).join(' + ')}`;
}

// Gaya milik kantor ada di ~/lemo-my-styles/<slug>/ (disalin dari deploy/lemo-my-styles saat server mulai), bukan di styles/ library.
const isCustom = (slug) => Boolean(catalog().get(slug)?.custom);
const needsGpu = (slugs) => slugs.some((slug) => catalog().get(slug)?.render === 'gpu');
const ref = (slug) => (isCustom(slug) ? `${styleName(slug)} (gaya milik kantor, folder ~/lemo-my-styles/${slug})` : `${styleName(slug)} (folder styles/${slug})`);

// Untuk gaya GPU: render gambar lewat laptop render kantor, sama argumennya dengan core/render/video.mjs.
function renderLine(slugs) {
  if (!needsGpu(slugs)) return '';
  return [
    `- Render gambar gaya ini memakai \`node ${REMOTE_RENDER} <folder-film> --fps 24 --size <WxH> --out <file.mp4>\` sebagai PENGGANTI \`core/render/video.mjs\` (argumennya sama; jangan jalankan video.mjs langsung, juga bila build.sh gaya memanggilnya).`,
    '  Perintah ini menitipkan render ke laptop render kantor (GPU, kualitas penuh) lalu menunggu hasilnya; bila laptop tidak aktif atau gagal, ia merender sendiri di server (mode ringan, lebih lama). Tunggu sampai selesai dalam satu perintah Bash dengan timeout besar.',
  ].join('\n');
}

// Baris "Gaya visual" untuk prompt Sutradara.
function styleLine(div, job) {
  const s = jobStyle(div, job);
  if (!s) return `- Gaya visual: ${div.style ? div.style : 'pilih gaya Lemo-Opuscar yang paling cocok untuk niche dan naskah ini'}.`;
  const tail = renderLine(s);
  if (s.length === 1) return [`- Gaya visual: ${ref(s[0])}. Wajib memakai gaya ini; baca STYLE.md-nya.`, tail].filter(Boolean).join('\n');
  return [
    `- Gaya visual HYBRID: dasar ${ref(s[0])}, aksen dari ${s.slice(1).map(ref).join(', ')}.`,
    '  Baca STYLE.md masing-masing. Pakai teknik render dan palet gaya dasar, pinjam motif atau komposisi dari gaya aksen.',
    '  Jika keduanya bertabrakan, gaya dasar yang menang.',
    tail,
  ].filter(Boolean).join('\n');
}

module.exports = { MAX_STYLES, STYLE_MODES, REMOTE_RENDER, catalog, styleName, cleanStyles, pickStyle, styleLabel, styleLine };
