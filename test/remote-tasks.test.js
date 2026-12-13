'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../lib/remote-tasks');

test('parseArgv: video menerima flag yang dikenal dan --out', () => {
  const r = T.parseArgv('video', ['film', '--fps', '24', '--size', '1080x1920', '--out', '/x/o.mp4']);
  assert.deepEqual(r.flags, { '--fps': '24', '--size': '1080x1920' });
  assert.equal(r.out, '/x/o.mp4');
  assert.deepEqual(r.pos, ['film']);
});

test('parseArgv: flag asing atau nilai berbahaya ditolak (pemanggil jatuh ke server)', () => {
  assert.throws(() => T.parseArgv('video', ['film', '--evil', '1']), /tidak dikenal/);
  assert.throws(() => T.parseArgv('video', ['film', '--size', '1080x1920; rm -rf /']), /tidak dikenal/);
  assert.throws(() => T.parseArgv('nope', ['film']), /tugas tidak dikenal/);
});

test('parseArgv: still butuh waktu atau --range; waktu harus angka', () => {
  assert.throws(() => T.parseArgv('still', ['film']), /titik waktu/);
  assert.deepEqual(T.parseArgv('still', ['film', '1', '2.5']).times, ['1', '2.5']);
  assert.equal(T.parseArgv('still', ['film', '--range', '0:50:2.5']).flags['--range'], '0:50:2.5');
  assert.throws(() => T.parseArgv('still', ['film', 'abc']), /angka/);
});

test('parseArgv: events dan readcheck hanya satu folder; mux 3 sampai 5 argumen', () => {
  assert.throws(() => T.parseArgv('events', ['a', 'b']), /satu/);
  assert.equal(T.parseArgv('readcheck', ['film', '--cjk-cps', '4.5']).flags['--cjk-cps'], '4.5');
  assert.deepEqual(T.parseArgv('mux', ['v.mp4', 'a.wav', 'o.mp4']).mux, { video: 'v.mp4', audio: 'a.wav', out: 'o.mp4', fps: '24', grain: '2' });
  assert.throws(() => T.parseArgv('mux', ['v.mp4', 'a.wav']), /mux/);
  assert.throws(() => T.parseArgv('mux', ['v', 'a', 'o', 'x']), /mux/);
});

test('checkParams: worker menolak flag di luar tugas dan jalur keluar dari folder kerja', () => {
  assert.throws(() => T.checkParams('events', { flags: { '--fps': '24' } }), /tidak diizinkan/);
  assert.throws(() => T.checkParams('still', { times: ['1'], outRel: '../etc' }), /jalur/);
  assert.throws(() => T.checkParams('still', { times: ['1'], outRel: '/etc/x' }), /jalur/);
  assert.throws(() => T.checkParams('mux', { mux: { fps: '24', grain: '2', videoExt: '.mp4; x', audioExt: '.wav' } }), /mux/);
  assert.equal(T.checkParams('still', { times: ['1'] }).outRel, 'stills');
});

test('command: argumen disusun dari params yang sudah bersih, bukan dari teks mentah', () => {
  const ctx = { lib: '/lib', dir: '/work/1', workers: 2 };
  const v = T.command('video', { flags: { '--fps': '24', '--size': '1080x1920' } }, ctx);
  assert.deepEqual(v.args, ['/lib/core/render/video.mjs', '/work/1/film', '--fps', '24', '--size', '1080x1920', '--workers', '2', '--out', '/work/1/result.mp4']);
  const s = T.command('still', { times: ['1', '2'], flags: { '--prefix': 't_' } }, ctx);
  assert.deepEqual(s.args, ['/lib/core/render/still.mjs', '/work/1/film', '1', '2', '--prefix', 't_', '--out', '/work/1/film/stills']);
  const m = T.command('mux', { mux: { fps: '24', grain: '0', videoExt: '.mp4', audioExt: '.wav' } }, ctx);
  assert.equal(m.cmd, 'sh');
  assert.deepEqual(m.args, ['/lib/core/render/mux.sh', '/work/1/inputs/video.mp4', '/work/1/inputs/audio.wav', '/work/1/result.mp4', '24', '0']);
  const r = T.command('readcheck', {}, ctx);
  assert.deepEqual(r.args, ['/lib/core/render/readcheck.mjs', '/work/1/film']);
});

test('tiap tugas punya skrip, batas waktu, dan jenis hasil', () => {
  for (const [name, t] of Object.entries(T.TASKS)) {
    assert.ok(t.script && t.minutes > 0 && ['mp4', 'tgz', 'none'].includes(t.result), name);
  }
});

test('REL_PATH menolak awalan - atau ., segmen titik, jalur absolut; nama biasa lolos', () => {
  for (const bad of ['--remove-files', '-x', '.', '..', '.hidden', 'a/./b', 'a/../b', '/etc/x', 'a b']) assert.equal(T.REL_PATH.test(bad), false, bad);
  for (const ok of ['stills', 'events.json', 'out/stills', 'a-b/c_d.jpg']) assert.equal(T.REL_PATH.test(ok), true, ok);
});

test('kunci prototipe bukan tugas; flag tanpa nilai ditolak', () => {
  for (const k of ['constructor', '__proto__', 'toString']) { assert.equal(T.known(k), false); assert.throws(() => T.parseArgv(k, ['f']), /tidak dikenal/); }
  assert.equal(T.known('still'), true);
  assert.throws(() => T.parseArgv('events', ['film', '--q']), /butuh nilai/);
});
