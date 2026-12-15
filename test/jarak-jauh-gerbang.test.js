'use strict';
// Gerbang readcheck di scripts/jarak-jauh.mjs: video penuh tidak boleh jalan sebelum readcheck lolos untuk isi film yang sama.
// Memakai library palsu (readcheck/video tiruan) dan antrean yang tidak ada, jadi semua tugas jatuh ke "server" (skrip tiruan itu).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { filmHash } = require('../lib/render-queue');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'jarak-jauh.mjs');

function setup(readcheckExit) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gerbang-'));
  const lib = path.join(root, 'lib'), film = path.join(root, 'film');
  fs.mkdirSync(path.join(lib, 'core', 'render'), { recursive: true });
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, 'film.js'), 'v1');
  const calls = path.join(root, 'calls');
  const stub = (code) => `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(calls)}, process.argv[1].split('/').pop() + '\\n'); process.exit(${code});`;
  fs.writeFileSync(path.join(lib, 'core', 'render', 'readcheck.mjs'), stub(readcheckExit));
  fs.writeFileSync(path.join(lib, 'core', 'render', 'video.mjs'), stub(0));
  const run = (task, ...a) => spawnSync(process.execPath, [SCRIPT, task, film, ...a], { env: { ...process.env, LIB: lib, RENDER_SPOOL: path.join(root, 'tidak-ada') }, encoding: 'utf8' });
  const log = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean) : []);
  return { film, run, log };
}

test('video ditolak bila readcheck menemukan BAD (exit 1): video.mjs tidak dijalankan', () => {
  const { run, log } = setup(1);
  const r = run('video', '--size', '1080x1920');
  assert.equal(r.status, 1);
  assert.deepEqual(log(), ['readcheck.mjs']);
  assert.match(r.stderr + r.stdout, /video TIDAK dirender/);
});

test('readcheck lolos lebih dulu, video jalan; film sama tidak dicek ulang; film berubah dicek ulang', () => {
  const { film, run, log } = setup(0);
  assert.equal(run('video', '--size', '1080x1920').status, 0);
  assert.deepEqual(log(), ['readcheck.mjs', 'video.mjs']);
  assert.equal(run('video', '--size', '1080x1920').status, 0);
  assert.deepEqual(log().slice(2), ['video.mjs'], 'isi film sama: readcheck tidak diulang');
  fs.writeFileSync(path.join(film, 'film.js'), 'v2');
  run('video', '--size', '1080x1920');
  assert.deepEqual(log().slice(3), ['readcheck.mjs', 'video.mjs'], 'film.js berubah: readcheck wajib ulang');
});

test('readcheck yang dijalankan agen sendiri membuka gerbang; ukuran berbeda tidak', () => {
  const { run, log } = setup(0);
  run('readcheck', '--size', '1080x1920');
  run('video', '--size', '1080x1920');
  assert.deepEqual(log(), ['readcheck.mjs', 'video.mjs']);
  run('video', '--size', '1920x1080');
  assert.deepEqual(log().slice(2), ['readcheck.mjs', 'video.mjs']);
});

test('readcheck tidak bisa memberi putusan (exit 2, gaya tanpa TEXTS): video tetap dirender', () => {
  const { run, log } = setup(2);
  assert.equal(run('video').status, 0);
  assert.deepEqual(log(), ['readcheck.mjs', 'video.mjs']);
});

test('hash film mengabaikan berkas yang tidak dibaca halaman (events.json, audio.py, poster, qc/) tetapi bukan film.js', () => {
  const { film, run, log } = setup(0);
  run('readcheck', '--size', '1080x1920');
  fs.writeFileSync(path.join(film, 'events.json'), '{}');
  fs.writeFileSync(path.join(film, 'audio.py'), 'x');
  fs.writeFileSync(path.join(film, 'poster.jpg'), 'x');
  fs.mkdirSync(path.join(film, 'qc')); fs.writeFileSync(path.join(film, 'qc', 'a.png'), 'x');
  run('video', '--size', '1080x1920');
  assert.deepEqual(log(), ['readcheck.mjs', 'video.mjs'], 'berkas turunan berubah: readcheck tidak diulang');
});

test('readcheck kedua untuk isi film yang sama langsung lolos tanpa menjalankan skrip; film berubah atau flag lain tetap jalan', () => {
  const { film, run, log } = setup(0);
  run('readcheck', '--size', '1080x1920');
  const r = run('readcheck', '--size', '1080x1920');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /readcheck LOLOS.*sebelumnya/);
  assert.deepEqual(log(), ['readcheck.mjs']);
  run('readcheck', '--size', '1080x1920', '--min', '3');
  assert.equal(log().length, 2, 'flag non-bawaan: dijalankan');
  fs.writeFileSync(path.join(film, 'film.js'), 'v2');
  run('readcheck', '--size', '1080x1920');
  assert.equal(log().length, 3, 'film.js berubah: dijalankan');
});

test('putusan readcheck selalu jadi baris terakhir keluaran', () => {
  const ok = setup(0).run('readcheck');
  assert.match(ok.stdout.trim().split('\n').pop(), /readcheck LOLOS/);
  const bad = setup(1).run('readcheck');
  assert.match(bad.stdout.trim().split('\n').pop(), /readcheck GAGAL.*exit 1/);
});

test('gerbang yang gagal menuliskan alasan dan berkas yang berubah ke data/render-gate.log', () => {
  const { film } = setup(0);
  const logFile = path.join(path.dirname(film), 'gate.log');
  const env = { RENDER_GATE_LOG: logFile };
  const go = () => spawnSync(process.execPath, [SCRIPT, 'video', film, '--size', '1080x1920'], { env: { ...process.env, ...env, LIB: path.join(path.dirname(film), 'lib'), RENDER_SPOOL: path.join(path.dirname(film), 'tidak-ada') }, encoding: 'utf8' });
  go();
  fs.writeFileSync(path.join(film, 'film.js'), 'v2');
  go();
  const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.task === 'video');
  assert.equal(lines[0].reason, 'tanda-tidak-ada');
  assert.equal(lines[1].reason, 'isi-berubah');
  assert.deepEqual(lines[1].changed, ['film.js']);
});

test('filmHash mengabaikan out/, stills, dan penanda; berubah bila isi berubah', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hash-'));
  fs.writeFileSync(path.join(dir, 'film.js'), 'a');
  const h = filmHash(dir);
  fs.mkdirSync(path.join(dir, 'out')); fs.writeFileSync(path.join(dir, 'out', 'video.mp4'), 'x');
  fs.writeFileSync(path.join(dir, '.readcheck-ok'), 'y');
  assert.equal(filmHash(dir), h);
  fs.writeFileSync(path.join(dir, 'film.js'), 'b');
  assert.notEqual(filmHash(dir), h);
});
