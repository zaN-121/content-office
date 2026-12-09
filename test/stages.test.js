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
