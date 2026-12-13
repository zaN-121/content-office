#!/usr/bin/env node
// Pengganti core/render/video.mjs untuk gaya yang butuh GPU (Orbit CG, Orbit Mix). Argumen sama persis:
//   node scripts/render-jarak-jauh.mjs <folder-film> [--fps 24] [--size 1080x1920] [--out <file.mp4>] [opsi video.mjs lain]
// Menitipkan render ke laptop render kantor (kualitas penuh, GPU) lewat antrean di server. Bila laptop tidak aktif, tidak
// mengambil, gagal, atau terlalu lama, render dijalankan di server dengan video.mjs (mode ringan otomatis tanpa GPU).
// Lingkungan: RENDER_SPOOL (bawaan /var/lib/kantor-render), REMOTE_RENDER=0 untuk selalu render di server,
// LIB (bawaan ~/lemo-opuscar), RENDER_REMOTE_MINUTES (batas render laptop, bawaan 40).
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { renderRemote } = require('../lib/render-queue.js');

const args = process.argv.slice(2);
const film = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!film || !fs.existsSync(film)) {
  console.error('pemakaian: node render-jarak-jauh.mjs <folder-film> [--fps 24] [--size WxH] [--out file.mp4]');
  process.exit(2);
}
const LIB = process.env.LIB || path.join(os.homedir(), 'lemo-opuscar');
const out = path.resolve(opt('--out', path.join(film, 'out', 'video.mp4')));
const libVersion = spawnSync('git', ['-C', LIB, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();

function local(reason) {
  console.log(`[render] di server (mode ringan otomatis): ${reason}`);
  const r = spawnSync(process.execPath, [path.join(LIB, 'core', 'render', 'video.mjs'), ...args], { stdio: 'inherit' });   // same cwd: relative paths keep working
  process.exit(r.status ?? 1);
}

if (process.env.REMOTE_RENDER === '0') local('REMOTE_RENDER=0');
const res = await renderRemote({
  film: path.resolve(film), fps: Number(opt('--fps', 24)), size: opt('--size', '1920x1080'), out, lib: libVersion,
  log: (t) => console.log(`[render] ${t}`),
  opts: {
    ...(process.env.RENDER_SPOOL ? { spool: process.env.RENDER_SPOOL } : {}),
    ...(process.env.RENDER_REMOTE_MINUTES ? { renderMs: Number(process.env.RENDER_REMOTE_MINUTES) * 60e3 } : {}),
  },
});
if (!res.remote) local(res.reason);
console.log(`[render] selesai di laptop render: ${out}`);
