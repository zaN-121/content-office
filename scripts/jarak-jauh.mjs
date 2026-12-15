#!/usr/bin/env node
// Pengganti skrip core/render Lemo-Opuscar yang berat (GPU/browser/ffmpeg). Argumen setelah nama tugas SAMA PERSIS dengan skrip aslinya:
//   node scripts/jarak-jauh.mjs video     <folder-film> [--fps 24] [--size 1080x1920] [--out file.mp4] [--q k=v]
//   node scripts/jarak-jauh.mjs still     <folder-film> <t> [<t>...] [--range a:b:step] [--prefix t_] [--out folder] [--size WxH] [--q k=v]
//   node scripts/jarak-jauh.mjs events    <folder-film> [--out file.json] [--size WxH] [--q k=v]
//   node scripts/jarak-jauh.mjs readcheck <folder-film> [--size WxH] [--q k=v] [--step s] [--latin-cps n] [--cjk-cps n] [--pad s] [--min s]
//   node scripts/jarak-jauh.mjs mux       <video.mp4> <mix.wav> <keluaran.mp4> [fps] [grain]
// Menitipkan tugas ke laptop render kantor (GPU, kualitas penuh) lewat antrean di server, lalu mencetak lognya dan keluar dengan kode
// yang sama seperti skrip aslinya (readcheck: 0/1/2). Bila laptop tidak aktif, tidak mengambil, gagal, atau terlalu lama, atau argumen
// tidak bisa dikirim, skrip asli dijalankan di server. Lingkungan: RENDER_SPOOL (bawaan /var/lib/kantor-render), LIB (bawaan
// ~/lemo-opuscar), RENDER_REMOTE_MINUTES (batas satu tugas, bawaan sesuai tugas: video 40).
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { runRemote, readcheckStatus, markReadcheck } = require('../lib/render-queue.js');
const { TASKS, known, parseArgv, REL_PATH } = require('../lib/remote-tasks.js');

const [name, ...args] = process.argv.slice(2);
const t = known(name) ? TASKS[name] : null;
if (!t) {
  console.error('pemakaian: node jarak-jauh.mjs <video|still|events|readcheck|mux> <argumen skrip core/render asli>');
  process.exit(2);
}
const LIB = process.env.LIB || path.join(os.homedir(), 'lemo-opuscar');
const script = path.join(LIB, 'core', 'render', t.script);

// Putusan readcheck selalu baris TERAKHIR keluaran: agen sering memotong keluaran dengan tail/grep dan tidak melihat exit code.
const verdict = (code, bad) => `[render] readcheck ${code === 0 ? 'LOLOS' : code === 1 ? `GAGAL${bad ? ` (${bad} BAD)` : ''}, exit 1` : `TIDAK BISA MEMBERI PUTUSAN, exit ${code}`}`;
// Satu baris JSON per keputusan gerbang: pesan di layar sering terpotong, berkas ini tidak.
const GATE_LOG = process.env.RENDER_GATE_LOG || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'render-gate.log');
const gateLog = (rec) => { try { fs.appendFileSync(GATE_LOG, `${JSON.stringify({ at: new Date().toISOString(), cwd: process.cwd(), ...rec })}\n`); } catch { /* log gagal tidak boleh menggagalkan render */ } };

function local(reason) {
  console.log(`[render] ${name} di server (mode ringan otomatis): ${reason}`);
  const r = spawnSync(name === 'mux' ? 'sh' : process.execPath, [script, ...args], { stdio: 'inherit' });   // cwd sama: path relatif tetap bekerja
  if (name === 'readcheck' && r.status === 0) {   // lolos di server: gerbang video juga harus tahu
    try { const q = parseArgv(name, args); markReadcheck(path.resolve(q.pos[0]), q.flags['--size'] || '1920x1080', q.flags['--q'] || ''); } catch { /* argumen tak terbaca: tanpa penanda */ }
  }
  if (name === 'readcheck') console.log(verdict(r.status ?? 1));
  process.exit(r.status ?? 1);
}

let p;
try { p = parseArgv(name, args); } catch (e) { local(e.message); }

const spec = { task: name, lib: spawnSync('git', ['-C', LIB, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim() };
if (name === 'mux') {
  const { video, audio, out, fps, grain } = p.mux;
  if (![video, audio].every((f) => fs.existsSync(f))) local('berkas masukan mux tidak ditemukan');
  Object.assign(spec, {
    out: path.resolve(out), inputs: { video: path.resolve(video), audio: path.resolve(audio) },
    params: { mux: { fps, grain, videoExt: path.extname(video), audioExt: path.extname(audio) } },
  });
} else {
  const film = path.resolve(p.pos[0]);
  if (!fs.existsSync(film)) { console.error(`folder film tidak ada: ${p.pos[0]}`); process.exit(2); }
  Object.assign(spec, { film, params: { flags: p.flags, times: p.times } });
  if (name === 'video') {
    Object.assign(spec, { out: path.resolve(p.out || path.join(film, 'out', 'video.mp4')), fps: Number(p.flags['--fps'] || 24), size: p.flags['--size'] || '1920x1080' });
  } else if (t.outDefault !== undefined) {
    const rel = path.relative(film, path.resolve(p.out || path.join(film, t.outDefault)));
    if (!REL_PATH.test(rel)) local('keluaran di luar folder film');
    spec.outRel = rel;
    spec.params.outRel = rel;
  }
}
// Readcheck yang sudah lolos untuk isi film yang sama: tidak perlu menitipkan 5-9 menit ke laptop lagi. Hanya bila tanpa flag selain
// --size dan --q, karena tanda lolos hanya mengingat keduanya.
if (name === 'readcheck' && Object.keys(p.flags).every((k) => k === '--size' || k === '--q')) {
  const st = readcheckStatus(spec.film, p.flags['--size'] || '1920x1080', p.flags['--q'] || '');
  if (st.passed) { console.log('[render] readcheck sudah lolos sebelumnya untuk isi film yang sama; tidak dijalankan ulang.'); console.log(`${verdict(0)} (sebelumnya)`); process.exit(0); }
}
// Gerbang: video penuh hanya dirender bila readcheck sudah lolos untuk isi film ini. Tanpa saklar pelewat (sama seperti REMOTE_RENDER).
if (name === 'video') {
  const size = p.flags['--size'] || '1920x1080', q = p.flags['--q'] || '';
  const st = readcheckStatus(spec.film, size, q);
  gateLog({ task: 'video', film: spec.film, size, q, reason: st.reason, changed: st.changed.slice(0, 20) });
  if (!st.passed) {
    console.log('[render] readcheck dijalankan lebih dulu (film ini belum lolos cek waktu baca; render penuh 10 menit lebih, readcheck sekitar 7 menit).');
    const rc = spawnSync(process.execPath, [process.argv[1], 'readcheck', spec.film, '--size', size, ...(q ? ['--q', q] : [])], { stdio: 'inherit' });
    gateLog({ task: 'gerbang-readcheck', film: spec.film, exit: rc.status });
    if (rc.status === 1) { console.error('[render] video TIDAK dirender: readcheck menemukan teks yang tampil terlalu singkat (baris BAD di atas). Perbaiki semuanya sekaligus di film.js lalu jalankan video lagi.'); process.exit(1); }
    if (rc.status !== 0) console.log(`[render] readcheck tidak bisa memberi putusan (kode ${rc.status}); render dilanjutkan tanpa gerbang.`);
  }
}
const res = await runRemote({
  ...spec, log: (m) => console.log(`[render] ${m}`),
  opts: {
    ...(process.env.RENDER_SPOOL ? { spool: process.env.RENDER_SPOOL } : {}),
    ...(name === 'video' && process.env.RENDER_REMOTE_MINUTES ? { renderMs: Number(process.env.RENDER_REMOTE_MINUTES) * 60e3 } : {}),
  },
});
if (!res.remote) local(res.reason);
if (res.log) console.log(res.log);
if (name === 'readcheck' && res.exitCode === 0) markReadcheck(spec.film, p.flags['--size'] || '1920x1080', p.flags['--q'] || '');
if (name === 'readcheck') console.log(verdict(res.exitCode, (String(res.log || '').match(/^BAD /gm) || []).length));
else console.log(`[render] ${name} selesai di laptop render${spec.out ? `: ${spec.out}` : ''}`);
process.exit(res.exitCode);
