'use strict';
// Tugas render yang boleh dititipkan ke laptop render (Dell). Modul murni, tanpa I/O: dipakai server untuk menyusun
// permintaan dan oleh worker untuk memeriksa ulang (worker adalah batas kepercayaan: tidak pernah menjalankan perintah
// di luar tabel ini). Hanya skrip core/render milik Lemo-Opuscar; skrip bebas milik gaya (audio.py dll.) tetap di server.
const path = require('path');

const NUM = /^\d+(\.\d+)?$/;
const FLAG_RULES = {
  '--fps': NUM, '--size': /^\d{2,4}x\d{2,4}$/, '--q': /^[\w.,:=&%+\-/ ]{0,500}$/, '--prefix': /^[\w.-]{1,40}$/,
  '--range': /^\d+(\.\d+)?:\d+(\.\d+)?:\d+(\.\d+)?$/, '--step': NUM, '--latin-cps': NUM, '--cjk-cps': NUM, '--pad': NUM, '--min': NUM,
};
// Tidak boleh diawali - atau . (tar menganggapnya opsi), tanpa segmen . atau .. , tanpa jalur absolut.
const REL_PATH = /^(?![-.\/])(?!.*(^|\/)\.{1,2}(\/|$))[\w./-]{1,120}$/;
const EXT = /^(\.[a-z0-9]{1,5})?$/i;

// result: mp4 = satu file video, tgz = berkas keluaran (outDefault), none = hanya log dan kode keluar.
// verdict: kode keluar bukan nol adalah jawaban sah (readcheck: 1 gagal baca, 2 tidak bisa jalan), bukan kegagalan jarak jauh.
const TASKS = {
  video: { script: 'video.mjs', minutes: 40, flags: ['--fps', '--size', '--q'], result: 'mp4', gl: true },
  still: { script: 'still.mjs', minutes: 5, flags: ['--size', '--q', '--prefix', '--range'], result: 'tgz', outDefault: 'stills', times: true, gl: true },
  events: { script: 'events.mjs', minutes: 2, flags: ['--size', '--q'], result: 'tgz', outDefault: 'events.json' },
  readcheck: { script: 'readcheck.mjs', minutes: 10, flags: ['--size', '--q', '--step', '--latin-cps', '--cjk-cps', '--pad', '--min'], result: 'none', verdict: true },
  mux: { script: 'mux.sh', minutes: 10, flags: [], result: 'mp4', noFilm: true },
};

const bad = (msg) => Object.assign(new Error(msg), { code: 'REMOTE_TASK' });
const known = (name) => Object.hasOwn(TASKS, name);
const task = (name) => (known(name) ? TASKS[name] : (() => { throw bad(`tugas tidak dikenal: ${String(name).slice(0, 30)}`); })());

/**
 * Argv asli skrip (setelah nama tugas) -> bagian yang bisa dikirim. Melempar error bila ada yang tidak dikenal;
 * pemanggil lalu menjalankan skrip asli di server.
 * @returns {{ pos: string[], flags: Record<string,string>, out: string|null, times: string[], mux: null|{video:string,audio:string,out:string,fps:string,grain:string} }}
 */
function parseArgv(name, argv) {
  const t = task(name);
  const flags = {};
  const pos = [];
  let out = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const v = argv[++i];
    if (v === undefined) throw bad(`argumen ${a} butuh nilai`);
    if (a === '--out' && t.outDefault !== undefined) out = String(v ?? '');
    else if (a === '--out' && name === 'video') out = String(v ?? '');
    else if (t.flags.includes(a) && FLAG_RULES[a].test(v ?? '')) flags[a] = v;
    else throw bad(`argumen ${a} tidak dikenal oleh jalur jarak jauh`);
  }
  if (name === 'mux') {
    const [video, audio, o, fps = '24', grain = '2'] = pos;
    if (pos.length < 3 || pos.length > 5 || !NUM.test(fps) || !NUM.test(grain)) throw bad('argumen mux tidak lengkap');
    return { pos, flags, out, times: [], mux: { video, audio, out: o, fps, grain } };
  }
  const times = pos.slice(1);
  if (!pos.length || (!t.times && times.length)) throw bad('folder film wajib, dan hanya satu');
  if (t.times && !flags['--range'] && !times.length) throw bad('still butuh titik waktu atau --range');
  if (!times.every((x) => NUM.test(x))) throw bad('titik waktu harus angka');
  return { pos, flags, out, times, mux: null };
}

/** Periksa params dari request.json (di worker, tanpa mempercayai server). Mengembalikan params yang sudah bersih. */
function checkParams(name, params = {}) {
  const t = task(name);
  const flags = {};
  for (const [k, v] of Object.entries(params.flags || {})) {
    if (!t.flags.includes(k) || !FLAG_RULES[k].test(String(v))) throw bad(`flag ${k} tidak diizinkan`);
    flags[k] = String(v);
  }
  const times = (params.times || []).map(String);
  if (!times.every((x) => NUM.test(x)) || times.length > 200) throw bad('titik waktu tidak valid');
  const outRel = params.outRel === undefined ? t.outDefault : params.outRel;
  if (outRel !== undefined && !REL_PATH.test(outRel)) throw bad('jalur keluaran tidak valid');
  const m = params.mux;
  if (name === 'mux' && !(m && NUM.test(String(m.fps)) && NUM.test(String(m.grain)) && EXT.test(m.videoExt || '') && EXT.test(m.audioExt || ''))) throw bad('parameter mux tidak valid');
  return { flags, times, outRel, mux: name === 'mux' ? { fps: String(m.fps), grain: String(m.grain), videoExt: m.videoExt || '', audioExt: m.audioExt || '' } : undefined };
}

const flagArgs = (flags) => Object.entries(flags).flat();

/**
 * Perintah yang dijalankan worker. ctx: { lib, dir (folder kerja), workers }.
 * Film ada di <dir>/film, masukan mux di <dir>/inputs, hasil file di <dir>/result.mp4.
 * @returns {{ cmd: string, args: string[] }}
 */
function command(name, params, ctx) {
  const t = task(name);
  const p = checkParams(name, params);
  const film = path.join(ctx.dir, 'film');
  const script = path.join(ctx.lib, 'core', 'render', t.script);
  const result = path.join(ctx.dir, 'result.mp4');
  if (name === 'mux') return { cmd: 'sh', args: [script, path.join(ctx.dir, 'inputs', `video${p.mux.videoExt}`), path.join(ctx.dir, 'inputs', `audio${p.mux.audioExt}`), result, p.mux.fps, p.mux.grain] };
  const rest = [...flagArgs(p.flags)];
  if (name === 'video') rest.push('--workers', String(ctx.workers || 1), '--out', result);
  if (t.outDefault !== undefined) rest.push('--out', path.join(film, p.outRel));
  return { cmd: process.execPath, args: [script, film, ...p.times, ...rest] };
}

module.exports = { TASKS, known, parseArgv, checkParams, command, REL_PATH };
