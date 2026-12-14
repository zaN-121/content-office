'use strict';
// Definisi tahap produksi dan prompt untuk tiap staf AI.
const { styleLabel, styleLine, efficiencyLines } = require('./lemo-styles');
const { castPromptBlock, scriptCastLines, productionVoiceLine } = require('./cast');

const STAGES = [
  { id: 'brainstorm', name: 'Brainstorm', staff: 'Ideator', heavy: false, output: '01-ide.md' },
  { id: 'script', name: 'Script', staff: 'Penulis', heavy: false, output: '02-script.md' },
  { id: 'production', name: 'Studio', staff: 'Sutradara', heavy: true, output: 'final.mp4' },
  { id: 'review', name: 'QC & Publikasi', staff: 'Editor', heavy: false, output: '04-publikasi.md' },
];

function formatInfo(div) {
  return div.format === '16:9'
    ? { label: 'video horizontal 16:9 (YouTube biasa)', size: '1920x1080' }
    : { label: 'video vertikal 9:16 (YouTube Shorts / Reels)', size: '1080x1920' };
}

// Aturan Do & Don't dari Ruang CEO yang berlaku untuk divisi ini.
function rulesFor(rules, div) {
  return (rules || []).filter((r) => r.active !== false && (r.scope === 'all' || r.scope === div.id));
}
function rulesBlock(rules, div) {
  const list = rulesFor(rules, div);
  if (!list.length) return '';
  const dos = list.filter((r) => r.type === 'do');
  const donts = list.filter((r) => r.type === 'dont');
  const out = ['ATURAN WAJIB DARI CEO (selalu patuhi; aturan ini lebih penting daripada pertimbangan kreatif):'];
  if (dos.length) out.push('LAKUKAN:', ...dos.map((r) => `- ${r.text}`));
  if (donts.length) out.push('JANGAN:', ...donts.map((r) => `- ${r.text}`));
  return out.join('\n');
}
function rulesMarkdown(rules, div) {
  const list = rulesFor(rules, div);
  const dos = list.filter((r) => r.type === 'do');
  const donts = list.filter((r) => r.type === 'dont');
  return [
    `# Aturan CEO untuk divisi ${div.name}`,
    `(salinan saat tahap dijalankan: ${new Date().toISOString()})`,
    '',
    '## ✅ Lakukan',
    ...(dos.length ? dos.map((r) => `- ${r.text}${r.scope === 'all' ? '' : ' (khusus divisi ini)'}`) : ['- (belum ada)']),
    '',
    '## ⛔ Jangan',
    ...(donts.length ? donts.map((r) => `- ${r.text}${r.scope === 'all' ? '' : ' (khusus divisi ini)'}`) : ['- (belum ada)']),
    '',
  ].join('\n');
}

// Arahan tetap untuk staf ini + arahan langsung untuk pekerjaan ini + catatan revisi.
function directionBlock(stageId, div, job, ctx) {
  const out = [];
  const note = div.staffNotes && div.staffNotes[stageId];
  if (note) out.push(`ARAHAN TETAP DARI CEO UNTUK PERANMU DI DIVISI INI:\n${note}`);
  const list = ((job && job.directives && job.directives[stageId]) || []).map((d) => `- ${d.text}`);
  if (list.length) out.push(`ARAHAN LANGSUNG DARI CEO UNTUK VIDEO INI (prioritas tertinggi, ikuti persis):\n${list.join('\n')}`);
  const lessons = stageId === 'production' ? (div.directorNotes || []) : [];
  if (lessons.length) out.push(`BUKU CATATAN SUTRADARA (pelajaran dari video-video sebelumnya di divisi ini; terapkan):\n${lessons.map((l) => `- ${l}`).join('\n')}`);
  if (ctx && ctx.previousVersion) {
    out.push(`INI PENGERJAAN ULANG (revisi ke-${ctx.revision}). Hasil versi sebelumnya ada di folder ${ctx.previousVersion}/ — baca sebagai referensi, lalu buat versi baru yang menerapkan arahan di atas.`);
  }
  return out.join('\n\n');
}

function header(div, staffRole, rules) {
  const f = formatInfo(div);
  const lines = [
    `Kamu adalah ${staffRole} di divisi "${div.name}" sebuah kanal YouTube animasi.`,
    `Niche: ${div.niche}`,
    div.audience ? `Target penonton: ${div.audience}` : '',
    `Bahasa video: ${div.language || 'Indonesia'}`,
    `Format: ${f.label}, durasi sekitar ${div.duration || 45} detik.`,
    div.notes ? `Catatan gaya kanal dari produser: ${div.notes}` : '',
    castPromptBlock(div),
    rulesBlock(rules, div),
  ];
  return lines.filter(Boolean).join('\n');
}

const RULES = [
  'Kerjakan semuanya di folder kerja saat ini.',
  'Jangan bertanya atau meminta konfirmasi; ambil keputusan sendiri.',
  'Jangan memakai karakter, merek, logo, atau musik yang dilindungi hak cipta.',
  // Batas konten bawaan: berlaku untuk semua niche dan tidak bisa dilonggarkan lewat aturan CEO.
  'BATAS KONTEN (mutlak): jangan membuat konten seksual atau intim, tubuh telanjang, atau kekerasan grafis. Jangan menggambarkan atau meniru wajah, suara, atau identitas orang nyata (publik maupun pribadi) tanpa izin tertulis. Jangan membuat konten yang menyerang, melecehkan, atau menyesatkan. Film dibuat dari animasi dan ilustrasi buatan sendiri, bukan foto atau video orang nyata.',
].join('\n');

// Cara berpikir sutradara: struktur, gambar sentral, informasi yang ditahan, suara sebagai mesin ketegangan.
const DIRECTOR_DOCTRINE = [
  'CARA BERPIKIR SUTRADARA (wajib):',
  '1. Sebelum membuat aset atau render apa pun, tulis TREATMENT.md (ikuti DIRECTOR.md lemo-opuscar). Isinya:',
  '   - Logline 1 kalimat dan PERTANYAAN DRAMATIK: apa yang membuat penonton bertahan sampai detik terakhir.',
  '   - STRUKTUR WAKTU yang dipilih (linear / in medias res / mundur / dua garis paralel dipotong silang) dan kenapa itu paling kuat untuk cerita ini.',
  '   - SATU GAMBAR SENTRAL yang mewakili seluruh film dan muncul lagi di akhir dengan arti baru.',
  '   - Benchmark: 1–2 karya acuan untuk standar kualitas (bukan untuk ditiru isinya).',
  '   - Shot list per adegan: framing, sudut, gerak kamera, durasi, dan KENAPA shot itu dipilih.',
  '   - Cue map suara dan satu SIGNATURE SHOT yang paling diingat.',
  '2. Prinsip: tunjukkan, jangan jelaskan. Tahan satu informasi kunci lalu buka di akhir sehingga hook terbaca ulang. Suara/musik membangun ketegangan dengan motif yang terus naik (detak, denyut, nada yang menanjak). Benda dan dunia terasa berbobot dan fisik. Variasikan gerak kamera; hindari fade dan cut bawaan.',
  '3. Jika skill meminta brief atau bertanya, jangan bertanya: jawab sendiri memakai niche, penonton, format, durasi, gaya, dan naskah di atas, lalu catat jawabannya di TREATMENT.md.',
  '4. Naskah adalah bahan, bukan belenggu: urutan dan kalimat narasi tetap, tetapi cara menampilkannya adalah keputusanmu.',
].join('\n');

// Satu baris untuk Editor QC: pelanggaran batas konten selalu menggagalkan video.
const CONTENT_QC = 'Periksa juga BATAS KONTEN. Jika naskah, gambar, atau narasi memuat konten seksual/intim, tubuh telanjang, kekerasan grafis, atau meniru orang nyata, baris pertama HARUS "STATUS: PERLU PERBAIKAN" dan jelaskan alasannya di Hasil QC.';

// Bahan unggahan per platform untuk Manajer Sosmed (hanya platform yang dipakai divisi ini).
const PUBLISH_SPEC = {
  youtube: '"youtube": { "title": "maks. 100 karakter", "description": "deskripsi lengkap", "tags": ["tag1", "tag2"] }',
  instagram: '"instagram": { "caption": "maks. 2.200 karakter termasuk hashtag" }',
  facebook: '"facebook": { "description": "deskripsi untuk Reels Facebook" }',
  tiktok: '"tiktok": { "caption": "caption singkat + hashtag" }',
};
function publishJsonBlock(div) {
  const targets = ((div.social && div.social.targets) || []).filter((p) => PUBLISH_SPEC[p]);
  if (!targets.length) return '';
  return [
    `Jika STATUS SIAP UPLOAD, tulis juga publikasi.json (JSON valid, UTF-8, tanpa komentar) dengan bentuk persis:`,
    `{ ${targets.map((p) => PUBLISH_SPEC[p]).join(', ')} }`,
    '   Isi sesuai platform (judul YouTube boleh sama dengan Judul YouTube di 04-publikasi.md). Jangan tambahkan template/hashtag kanal; itu ditambahkan otomatis.',
  ].join('\n');
}

const prompts = {
  brainstorm(div, job, ctx) {
    const history = (ctx.previousTitles || []).slice(-25);
    return [
      header(div, 'Ideator', ctx.rules),
      directionBlock('brainstorm', div, job, ctx),
      job.topic
        ? `Arahan produser untuk video ini: ${job.topic}`
        : 'Produser tidak memberi arahan khusus; pilih topik sendiri yang paling berpotensi ditonton.',
      history.length ? `Judul yang sudah pernah dibuat divisi ini (jangan diulang):\n${history.map((t) => `- ${t}`).join('\n')}` : '',
      '',
      'Tugas:',
      '1. Pikirkan 5 ide video yang kuat untuk niche ini. Ide harus cocok dibuat sebagai animasi tanpa footage asli, dengan hook kuat di 3 detik pertama. Tiap ide punya high concept 1 kalimat dan satu reveal/kejutan yang mengubah cara penonton melihat hook.',
      '2. Pilih 1 ide terbaik.',
      '3. Tulis file 01-ide.md. Baris pertamanya HARUS persis: "# Judul: <judul kerja>".',
      '   Lalu bagian: Hook (3 detik pertama), High concept, Reveal, Premis, Kenapa orang akan menonton, Poin-poin isi, dan 4 ide lain yang tidak dipilih.',
      'Kalau ide memuat fakta, pastikan akurat. Jangan membuat file lain.',
      RULES,
    ].filter((x) => x !== '').join('\n');
  },

  script(div, job, ctx) {
    return [
      header(div, 'Penulis naskah', ctx.rules),
      directionBlock('script', div, job, ctx),
      '',
      styleLabel(div, job) ? `Gaya visual video ini: ${styleLabel(div, job)}. Tulis bagian VISUAL yang cocok dengan gaya itu.` : '',
      'Baca 01-ide.md, lalu tulis naskah lengkap ke 02-script.md dengan isi:',
      '- Baris pertama: "# Judul: <judul final>"',
      '- Ringkasan 1–2 kalimat',
      '- STRUKTUR: linear / in medias res / mundur / dua garis paralel, dan alasannya.',
      '- GAMBAR SENTRAL: satu gambar yang mewakili film, muncul di awal dan kembali di akhir dengan arti baru.',
      '- Daftar adegan bernomor. Tiap adegan berisi: durasi (detik), TUJUAN (setup / eskalasi / reveal / payoff), NARASI (kalimat persis yang diucapkan), VISUAL (apa yang terlihat dan bergerak), TEKS LAYAR (jika ada), SUARA/MUSIK (mood dan efek suara).',
      `- Total durasi TIDAK boleh melebihi ${div.duration || 45} detik (targetkan ${Math.round((div.duration || 45) * 0.92)}-${div.duration || 45} detik). Kecepatan bicara TTS sekitar 2 kata per detik (terukur 1,8-2,1 pada episode sebelumnya), jadi total narasi sekitar ${Math.round((div.duration || 45) * 1.9)} kata. Tulis jumlah kata narasi di ringkasan.`,
      ...scriptCastLines(div),
      '- Adegan pertama adalah hook yang langsung menarik. Tahan satu informasi kunci sampai adegan reveal. Tutup dengan ajakan singkat (subscribe/follow).',
      'Jangan membuat file lain.',
      RULES,
    ].filter((x) => x !== '').join('\n');
  },

  production(div, job, ctx) {
    const f = formatInfo(div);
    return [
      header(div, 'Sutradara', ctx.rules),
      directionBlock('production', div, job, ctx),
      '',
      'Gunakan skill lemo-opuscar untuk membuat film animasi pendek dari naskah di 02-script.md (baca juga 01-ide.md).',
      DIRECTOR_DOCTRINE,
      'Ketentuan:',
      styleLine(div, job),
      efficiencyLines(div),
      `- Resolusi ${f.size} (${f.label}).`,
      `- Durasi sekitar ${div.duration || 45} detik, mengikuti urutan adegan di naskah.`,
      `- Narasi berbahasa ${div.language || 'Indonesia'} dengan text-to-speech, sesuai kalimat di naskah. Gerak animasi diselaraskan dengan narasi dan musik.`,
      productionVoiceLine(div) || '',
      '- Musik dan efek suara orisinal sesuai gaya.',
      '- Video akhir HARUS disimpan sebagai ./final.mp4 (H.264 + AAC).',
      '- Render bisa lama. Jalankan render di background, lalu tunggu dalam satu perintah Bash dengan parameter timeout besar (boleh hingga 3600000 ms), bukan dengan pengecekan pendek berulang-ulang.',
      '- Jika folder ini sudah berisi hasil percobaan sebelumnya (proyek film, audio, frame, render), lanjutkan dari sana. Jangan mulai dari nol kecuali hasil itu rusak.',
      '- Jika skill lemo-opuscar tidak tersedia atau render gagal permanen, tulis penyebabnya ke ERROR.md lalu berhenti.',
      RULES,
    ].filter((x) => x !== '').join('\n');
  },

  review(div, job, ctx) {
    const hasRules = rulesFor(ctx.rules, div).length > 0;
    return [
      header(div, 'Editor QC', ctx.rules),
      directionBlock('review', div, job, ctx),
      '',
      'Periksa ./final.mp4:',
      '1. Pakai ffprobe untuk durasi, resolusi, dan apakah ada trek audio.',
      '2. Buat contact sheet 12 frame merata (ffmpeg, satu gambar grid) ke qc/contact.jpg lalu lihat gambarnya. Baca juga TREATMENT.md jika ada.',
      '3. Tulis 04-publikasi.md. Baris pertama HARUS "STATUS: SIAP UPLOAD" jika video baik, atau "STATUS: PERLU PERBAIKAN" jika rusak, tanpa audio, atau tidak sesuai naskah.',
      `   ${CONTENT_QC}`,
      '   Baris kedua HARUS "SKOR_SINEMA: <n>/30": jumlah skor 1–5 untuk hook, struktur, suara, variasi kamera, signature shot, dan payoff akhir. Nilai jujur; 20 berarti layak tayang.',
      '   Lalu: Hasil QC (durasi, resolusi, audio, catatan), Rincian Skor Sinema (tiap aspek + alasan singkat), Judul YouTube (maks 70 karakter), Deskripsi (3–5 kalimat + ajakan), 10 tag, dan Teks thumbnail (maks 4 kata).',
      hasRules
        ? '4. Periksa kepatuhan naskah (02-script.md) dan video terhadap ATURAN WAJIB DARI CEO. Tulis bagian "Kepatuhan Aturan CEO" berisi setiap aturan dan hasilnya (patuh/melanggar). Jika ada yang melanggar, baris pertama HARUS "STATUS: PERLU PERBAIKAN".'
        : '',
      '   Tutup dengan bagian "## Pelajaran Sutradara": 2–3 butir singkat ("- ...") pelajaran yang bisa dipakai untuk video berikutnya di divisi ini.',
      publishJsonBlock(div),
      `Semua teks publikasi dalam bahasa ${div.language || 'Indonesia'}.`,
      RULES,
    ].filter((x) => x !== '').join('\n');
  },

  // Bukan tahap produksi: dijalankan meja Sosmed (publisher) setelah QC SIAP, untuk divisi bertarget YouTube.
  thumbnail(div, job, ctx) {
    const vertical = div.format !== '16:9';
    // Shorts tampil di bingkai 9:16; gambar 16:9 akan terpotong tengahnya.
    const size = vertical ? '1080x1920' : '1280x720';
    return [
      header(div, 'Manajer Sosmed (desainer thumbnail YouTube)', ctx.rules),
      directionBlock('thumbnail', div, job, ctx),
      '',
      'Tugas: buat SATU thumbnail YouTube yang sangat menarik perhatian dan membuat orang ingin mengeklik, untuk ./final.mp4.',
      '1. Baca 01-ide.md, 02-script.md, dan 04-publikasi.md (Judul YouTube dan Teks thumbnail).',
      '2. Ambil 8 frame kandidat dari final.mp4 dengan ffmpeg ke folder thumb/ lalu lihat gambarnya. Pilih yang paling kuat: subjek jelas dan besar, ekspresi/emosi atau momen paling dramatis, kontras tinggi.',
      `3. Komposisikan thumbnail ${size} (${vertical ? 'vertikal 9:16, untuk YouTube Shorts' : '16:9'}) dengan alat yang tersedia (ffmpeg, ImageMagick, atau Python PIL).`,
      vertical
        ? '   Ini Shorts: letakkan teks dan subjek di area aman tengah (kira-kira 80–920 px horizontal, 300–1500 px vertikal). Sisi kanan dan sepertiga bawah tertutup tombol & keterangan Shorts; bagian atas tertutup judul. Teks ditumpuk vertikal, jangan memanjang ke samping.'
        : '',
      'Prinsip thumbnail yang eye-catching:',
      '- Satu fokus visual besar (mengisi ±40–60% bingkai). Latar sederhana, tidak ramai.',
      '- Teks maksimal 4 kata (boleh memakai Teks thumbnail dari 04-publikasi.md), huruf sangat tebal, besar, dengan outline/bayangan tebal; warna kontras (mis. kuning/putih di atas gelap). Jangan mengulang judul persis; teks melengkapi judul dan memancing rasa penasaran.',
      '- Saturasi dan kontras dinaikkan, warna cerah dan kontras komplementer; tambahkan elemen penegas sederhana (panah, lingkaran, glow) bila membantu.',
      vertical ? '' : '- Kosongkan pojok kanan-bawah (tertutup label durasi YouTube).',
      `- Harus tetap terbaca di ukuran kecil: perkecil ke ${vertical ? '108x192' : '168x94'}, lihat hasilnya, dan perbaiki bila teks/subjek tidak jelas.`,
      '- Jujur terhadap isi video: tidak ada janji atau gambar yang tidak ada di video (clickbait menyesatkan melanggar kebijakan YouTube).',
      `- Teks dalam bahasa ${div.language || 'Indonesia'}.`,
      `4. Simpan sebagai ./thumbnail-youtube.jpg (JPG, ${size}, ukuran < 2 MB). Jangan mengubah file lain.`,
      'Jika final.mp4 tidak ada atau thumbnail gagal dibuat, tulis penyebabnya ke ERROR.md lalu berhenti.',
      RULES,
    ].filter((x) => x !== '').join('\n');
  },
};

// ---------- pembacaan hasil QC ----------
function parseCinemaScore(text) {
  const m = String(text || '').match(/SKOR_SINEMA[*_\s]*:[*_\s]*(\d{1,2})\s*\/\s*30/i);
  return m ? Number(m[1]) : null;
}

function extractLessons(text) {
  const m = String(text || '').match(/^##\s*Pelajaran Sutradara\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im);
  if (!m) return [];
  return m[1].split('\n').map((l) => l.match(/^\s*[-*]\s+(.+)/)).filter(Boolean).map((x) => x[1].trim().slice(0, 200)).slice(0, 3);
}

// Catatan untuk Sutradara bila QC meminta satu putaran ulang otomatis; null bila tidak perlu.
function autoRedoNote(job, qc, score, cfg) {
  if (!cfg.cinemaAutoRedo || job.autoRedo) return null;
  const low = score !== null && score < cfg.cinemaMinScore;
  if (qc !== 'perbaikan' && !low) return null;
  return `[QC otomatis] ${low ? `Skor sinema ${score}/30 di bawah ${cfg.cinemaMinScore}.` : 'QC meminta perbaikan.'} Baca 04-publikasi.md di folder versi sebelumnya, perbaiki aspek dengan skor terendah dan semua catatan QC, lalu render ulang.`;
}

module.exports = { STAGES, prompts, formatInfo, rulesMarkdown, parseCinemaScore, extractLessons, autoRedoNote };
