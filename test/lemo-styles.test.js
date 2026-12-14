'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { catalog, cleanStyles, pickStyle, styleLine, efficiencyLines, ASR_ID, MAX_STYLES } = require('../lib/lemo-styles');
const { prompts } = require('../lib/stages');

const div = { id: 'd1', name: 'Sains', niche: 'sains populer', language: 'Indonesia', format: '9:16', duration: 45 };
const ctx = { rules: [], previousTitles: [] };

test('setiap gaya di katalog punya poster', () => {
  assert.ok(catalog().size >= 90);
  for (const slug of catalog().keys()) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'lemo-styles', `${slug}.webp`)), slug);
});

test('rotasi: tiap video satu gaya, bergiliran', () => {
  const d = { styles: ['watercolor', 'ukiyoe'], styleMode: 'rotate' };
  assert.deepStrictEqual([0, 1, 2].map((n) => pickStyle(d, n)), [['watercolor'], ['ukiyoe'], ['watercolor']]);
});

test('campur: semua gaya, yang pertama jadi dasar', () => {
  const d = { ...div, styles: ['watercolor', 'ukiyoe'], styleMode: 'blend' };
  const line = styleLine(d, { style: pickStyle(d, 5) });
  assert.match(line, /HYBRID: dasar Watercolor Brush \(folder styles\/watercolor\), aksen dari Ukiyo-e/);
});

test('divisi lama tanpa daftar gaya: prompt sama seperti dulu', () => {
  assert.match(prompts.production({ ...div, style: 'cat air' }, {}, ctx), /- Gaya visual: cat air\./);
  assert.match(prompts.production(div, {}, ctx), /pilih gaya Lemo-Opuscar yang paling cocok/);
  assert.equal(pickStyle(div, 0), null);
});

test('prompt naskah dan studio memakai gaya milik job', () => {
  const d = { ...div, styles: ['watercolor', 'chalkboard'], styleMode: 'rotate' };
  const job = { style: ['chalkboard'] };
  assert.match(prompts.production(d, job, ctx), /Gaya visual: Chalkboard \(folder styles\/chalkboard\)\. Wajib/);
  assert.match(prompts.script(d, job, ctx), /Gaya visual video ini: Chalkboard\./);
});

test('validasi: slug tak dikenal dan terlalu banyak gaya ditolak', () => {
  assert.throws(() => cleanStyles(['bukan-gaya']), { status: 400 });
  assert.throws(() => cleanStyles([...catalog().keys()].slice(0, MAX_STYLES + 1)), { status: 400 });
  assert.deepStrictEqual(cleanStyles(['ukiyoe', 'ukiyoe'], 'aneh'), { styles: ['ukiyoe'], styleMode: 'rotate' });
  assert.deepStrictEqual(cleanStyles(undefined), { styles: [], styleMode: 'rotate' });
});

test('gaya milik kantor: menunjuk ~/lemo-my-styles, bukan styles/ library', () => {
  const line = styleLine(div, { style: ['orbit-toon'] });
  assert.match(line, /Orbit Toon \(gaya milik kantor, folder ~\/lemo-my-styles\/orbit-toon\)/);
  assert.match(line, /jarak-jauh/);
  assert.ok(catalog().get('orbit-toon').custom);
});

test('semua gaya: langkah berat dititipkan ke laptop render lewat jarak-jauh', () => {
  for (const slug of ['orbit-cg', 'orbit-mix', 'orbit-kelam']) {
    const line = styleLine(div, { style: [slug] });
    assert.match(line, /jarak-jauh\.mjs video <folder-film> --fps 24 --size <WxH> --out <file\.mp4>` sebagai PENGGANTI `core\/render\/video\.mjs`/);
    assert.match(line, /still\|events\|readcheck <folder-film>/);
    assert.match(line, /mux <video\.mp4> <mix\.wav> <keluaran\.mp4>/);
    assert.match(line, /bila laptop tidak aktif atau gagal, ia merender sendiri di server/);
    assert.match(line, /jangan jalankan `core\/render\/\*` langsung/);
  }
  assert.match(styleLine({ ...div, styleMode: 'blend' }, { style: ['watercolor', 'orbit-mix'] }), /jarak-jauh/);
  assert.match(styleLine(div, { style: ['watercolor'] }), /jarak-jauh/);
  assert.match(styleLine(div, {}), /jarak-jauh/);   // divisi tanpa gaya pilihan pun ke laptop render
});

test('gaya milik kantor ada di katalog paling atas dan lolos validasi divisi', () => {
  const slugs = [...catalog().keys()];
  assert.deepStrictEqual(slugs.slice(0, 4).sort(), ['orbit-cg', 'orbit-kelam', 'orbit-mix', 'orbit-toon']);
  assert.deepStrictEqual(cleanStyles(['orbit-mix', 'orbit-toon'], 'rotate').styles, ['orbit-mix', 'orbit-toon']);
});

test('prompt Sutradara memuat langkah hemat: lokasi pasti, engine tidak di-cat, tinjau visual berkelompok, ASR Indonesia tetap', () => {
  const text = prompts.production(div, { style: ['orbit-mix'] }, ctx);
  assert.match(text, /Jangan mencari dengan `find \/`/);
  assert.match(text, /jangan `cat` seluruh isinya/);
  assert.match(text, /perbaiki sekaligus sebelum render ulang/);
  assert.match(text, /readcheck.*SEBELUM render penuh/);
  assert.ok(text.includes(ASR_ID) && fs.existsSync(ASR_ID), 'skrip ASR harus ada di repo');
  // narasi bukan Indonesia: skrip ASR berbahasa Indonesia tidak disebut
  assert.equal(efficiencyLines({ ...div, language: 'English' }).includes(ASR_ID), false);
  assert.equal(efficiencyLines({ ...div, language: undefined }).includes(ASR_ID), true);
});

test('prompt Penulis naskah: durasi tidak boleh melebihi target dan memberi jumlah kata dari kecepatan bicara terukur', () => {
  const text = prompts.script({ ...div, duration: 105 }, {}, ctx);
  assert.match(text, /TIDAK boleh melebihi 105 detik \(targetkan 97-105 detik\)/);
  assert.match(text, /sekitar 200 kata/);
  assert.doesNotMatch(text, /±10%/);
});
