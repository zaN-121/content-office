'use strict';
// Gaya Lemo-Opuscar per divisi: katalog (public/lemo-styles/catalog.json, dibuat scripts/sync-lemo-styles.mjs),
// validasi pilihan, gaya untuk tiap video (rotasi / campur) dan kalimat prompt-nya.
const fs = require('fs');
const path = require('path');

const MAX_STYLES = 4;
// Perintah render untuk semua film: dititipkan ke laptop render kantor, jatuh ke server bila perlu.
const REMOTE_RENDER = path.join(__dirname, '..', 'scripts', 'jarak-jauh.mjs');
const ASR_ID = path.join(__dirname, '..', 'scripts', 'asr-id.py');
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
const ref = (slug) => (isCustom(slug) ? `${styleName(slug)} (gaya milik kantor, folder ~/lemo-my-styles/${slug})` : `${styleName(slug)} (folder styles/${slug})`);

// Semua langkah berat (WebGL, browser, ffmpeg) lewat laptop render kantor; argumennya sama dengan skrip core/render aslinya.
function renderLine() {
  const R = `node ${REMOTE_RENDER}`;
  return [
    '- Langkah berat Lemo-Opuscar dikerjakan laptop render kantor (GPU, kualitas penuh). Panggil skrip ini sebagai PENGGANTI skrip `core/render/` yang sama (argumen setelah nama tugas persis sama; jangan jalankan `core/render/*` langsung, juga bila build.sh gaya memanggilnya):',
    `  \`${R} video <folder-film> --fps 24 --size <WxH> --out <file.mp4>\` sebagai PENGGANTI \`core/render/video.mjs\`; \`${R} still|events|readcheck <folder-film> ...\` untuk still.mjs, events.mjs, readcheck.mjs; \`${R} mux <video.mp4> <mix.wav> <keluaran.mp4> [fps] [grain]\` untuk mux.sh.`,
    '  Perintah ini menitipkan tugas ke laptop render lalu menunggu hasilnya dan keluar dengan kode yang sama seperti skrip aslinya (readcheck: 0/1/2); bila laptop tidak aktif atau gagal, ia merender sendiri di server (mode ringan, lebih lama). Tunggu sampai selesai dalam satu perintah Bash dengan timeout besar.',
  ].join('\n');
}

// Langkah hemat untuk Sutradara. Biaya tiap langkah naik seiring panjang percakapan, jadi yang dihindari: membaca ulang berkas
// besar, mencari ke seluruh disk, menulis ulang alat yang sama tiap episode, dan putaran perbaikan visual satu per satu.
function efficiencyLines(div) {
  const lines = [
    '- Hemat langkah (tiap langkah membaca ulang seluruh percakapan, jadi makin panjang makin mahal):',
    '  * Lokasi sudah pasti: library ~/lemo-opuscar (AGENTS.md, DIRECTOR.md, TECHNIQUE.md, core/README.md) dan gaya kantor ~/lemo-my-styles/<slug>. Jangan mencari dengan `find /`. Baca tiap dokumen itu sekali.',
    '  * Folder demo/ gaya disalin ke folder film. Berkas engine/ tidak diubah: jangan `cat` seluruh isinya. Lihat API-nya dengan `grep -n "^export" engine/*.js` dan baca rentang tertentu dengan `sed -n` hanya bila perlu. Yang ditulis ulang untuk film ini: film.js (dan cast.js, props.js, actors.js bila perlu).',
    '  * `readcheck` hanya membaca film.js (tidak butuh video atau mix.wav, dan tidak menggambar apa pun), jadi jalankan SEBELUM render penuh: perbaiki semua baris BAD sekaligus, ulangi readcheck sampai lolos, baru render penuh dan mux SEKALI. Jangan menaruh readcheck setelah render penuh di build.sh: tiap BAD yang ketahuan di sana membuang render penuh 10 menit. Pembungkus render juga menjalankan readcheck sendiri dan menolak merender video bila ada BAD; itu bukan galat, perbaiki film.js lalu ulangi. Satu readcheck memakan sekitar 7 menit di laptop render, dan edit film.js apa pun setelah lolos membatalkannya (berkas turunan seperti events.json atau audio.py tidak). Jadi selesaikan semua perbaikan visual dan audio dulu, jalankan readcheck TERAKHIR, lalu langsung render. Putusan selalu baris terakhir keluarannya (LOLOS atau GAGAL, exit 1); jangan memotong keluaran dengan tail atau grep lalu mengulang hanya untuk melihat kode keluar.',
    '  * Periksa visual berkelompok: render semua still penting sekali (lembar kontak), catat SEMUA masalah dari lembar itu, lalu perbaiki sekaligus sebelum render ulang. Cek lebar, posisi, dan kelayakan teks layar pada still, bukan setelah render penuh (render penuh 10-20 menit).',
  ];
  if (!div.language || /indonesia/i.test(div.language)) {
    lines.push(`  * Cek bacaan suara berbahasa Indonesia: \`$LIB/.venv/bin/python ${ASR_ID} [lines.json] [out/voice]\` (hasil: baris LOW dan out/voice/words.json). Jangan pakai core/tts/asr_check.py untuk narasi Indonesia: ia tidak punya opsi bahasa dan menerjemahkan ke Inggris. Jangan menulis ulang skrip ASR sendiri.`);
  }
  return lines.join('\n');
}

// Baris "Gaya visual" untuk prompt Sutradara.
function styleLine(div, job) {
  const s = jobStyle(div, job);
  const tail = renderLine();
  if (!s) return [`- Gaya visual: ${div.style ? div.style : 'pilih gaya Lemo-Opuscar yang paling cocok untuk niche dan naskah ini'}.`, tail].join('\n');
  if (s.length === 1) return [`- Gaya visual: ${ref(s[0])}. Wajib memakai gaya ini; baca STYLE.md-nya.`, tail].filter(Boolean).join('\n');
  return [
    `- Gaya visual HYBRID: dasar ${ref(s[0])}, aksen dari ${s.slice(1).map(ref).join(', ')}.`,
    '  Baca STYLE.md masing-masing. Pakai teknik render dan palet gaya dasar, pinjam motif atau komposisi dari gaya aksen.',
    '  Jika keduanya bertabrakan, gaya dasar yang menang.',
    tail,
  ].filter(Boolean).join('\n');
}

module.exports = { MAX_STYLES, STYLE_MODES, REMOTE_RENDER, ASR_ID, efficiencyLines, catalog, styleName, cleanStyles, pickStyle, styleLabel, styleLine };
