'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { catalog, cleanStyles, pickStyle, styleLine, MAX_STYLES } = require('../lib/lemo-styles');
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
