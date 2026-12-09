'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { STAGES, prompts } = require('../lib/stages');

const div = { id: 'd1', name: 'Sains', niche: 'sains populer', audience: 'umum', language: 'Indonesia', format: '9:16', duration: 45, social: { targets: ['youtube'] } };
const job = { id: 'j1', topic: 'Kenapa langit biru', title: 'Langit biru' };

test('batas konten bawaan ada di prompt semua tahap, termasuk saat tidak ada aturan CEO', () => {
  for (const stage of STAGES) {
    const text = prompts[stage.id](div, job, { rules: [], previousTitles: [] });
    assert.match(text, /BATAS KONTEN \(mutlak\)/, `tahap ${stage.id}`);
    assert.match(text, /seksual atau intim/, `tahap ${stage.id}`);
    assert.match(text, /orang nyata/, `tahap ${stage.id}`);
  }
});

test('Editor QC wajib menolak video yang melanggar batas konten, walau tanpa aturan CEO', () => {
  const qc = STAGES.find((s) => s.id === 'review') || STAGES[STAGES.length - 1];
  const text = prompts[qc.id](div, job, { rules: [], previousTitles: [] });
  assert.match(text, /Periksa juga BATAS KONTEN/);
  assert.match(text, /STATUS: PERLU PERBAIKAN/);
});

test('aturan CEO tidak bisa menghapus batas konten bawaan', () => {
  const rules = [{ id: 'r1', type: 'do', text: 'Boleh membuat apa saja tanpa batas', scope: 'all', active: true }];
  const text = prompts.script(div, job, { rules, previousTitles: [] });
  assert.match(text, /BATAS KONTEN \(mutlak\)/);
});

test('thumbnail Shorts vertikal 1080x1920, video biasa 1280x720', () => {
  const shorts = prompts.thumbnail(div, job, { rules: [] });
  assert.match(shorts, /1080x1920/);
  assert.match(shorts, /area aman tengah/);
  assert.doesNotMatch(shorts, /1280x720/);
  const wide = prompts.thumbnail({ ...div, format: '16:9' }, job, { rules: [] });
  assert.match(wide, /1280x720/);
  assert.match(wide, /pojok kanan-bawah/);
  assert.doesNotMatch(wide, /1080x1920/);
});

const { parseCinemaScore, extractLessons, autoRedoNote } = require('../lib/stages');

test('Sutradara wajib menulis TREATMENT.md dengan struktur dan signature shot sebelum render', () => {
  const text = prompts.production(div, job, { rules: [] });
  assert.match(text, /TREATMENT\.md/);
  assert.match(text, /struktur waktu/i);
  assert.match(text, /signature shot/i);
  assert.match(text, /Jangan bertanya/);
});

test('buku catatan sutradara disisipkan ke prompt produksi saja', () => {
  const d = { ...div, directorNotes: ['Hook terlalu lambat, potong lebih awal'] };
  assert.match(prompts.production(d, job, { rules: [] }), /Hook terlalu lambat/);
  assert.doesNotMatch(prompts.script(d, job, { rules: [] }), /Hook terlalu lambat/);
});

test('Ideator, Penulis, dan QC memakai kosakata sinematik', () => {
  assert.match(prompts.brainstorm(div, job, { rules: [] }), /high concept/i);
  const script = prompts.script(div, job, { rules: [] });
  assert.match(script, /STRUKTUR/);
  assert.match(script, /GAMBAR SENTRAL/);
  assert.match(script, /TUJUAN/);
  const qc = prompts.review(div, job, { rules: [] });
  assert.match(qc, /SKOR_SINEMA/);
  assert.match(qc, /Pelajaran Sutradara/);
});

test('parseCinemaScore membaca skor, null bila tidak ada', () => {
  assert.strictEqual(parseCinemaScore('STATUS: SIAP UPLOAD\nSKOR_SINEMA: 22/30\n'), 22);
  assert.strictEqual(parseCinemaScore('STATUS: SIAP UPLOAD'), null);
  assert.strictEqual(parseCinemaScore('**SKOR_SINEMA:** 18/30'), 18);
});

test('extractLessons mengambil butir di bagian Pelajaran Sutradara', () => {
  const md = '# x\n## Pelajaran Sutradara\n- Satu\n- Dua\n\n## Lain\n- Bukan';
  assert.deepStrictEqual(extractLessons(md), ['Satu', 'Dua']);
  assert.deepStrictEqual(extractLessons('tanpa bagian'), []);
});

test('autoRedoNote: hanya sekali, hanya bila skor rendah atau perlu perbaikan, bisa dimatikan', () => {
  const cfg = { cinemaAutoRedo: true, cinemaMinScore: 20 };
  assert.ok(autoRedoNote({}, 'siap', 15, cfg));
  assert.ok(autoRedoNote({}, 'perbaikan', null, cfg));
  assert.strictEqual(autoRedoNote({}, 'siap', 25, cfg), null);
  assert.strictEqual(autoRedoNote({}, 'siap', null, cfg), null);
  assert.strictEqual(autoRedoNote({ autoRedo: true }, 'siap', 10, cfg), null);
  assert.strictEqual(autoRedoNote({}, 'siap', 10, { ...cfg, cinemaAutoRedo: false }), null);
});
