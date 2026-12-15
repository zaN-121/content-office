'use strict';
// Antrean render jarak jauh: tahap Studio menitipkan render gambar sebuah film ke laptop render kantor (GPU), lewat folder
// antrean di server. Server tidak pernah menghubungi laptop: laptop yang menarik pekerjaan lewat SSH (rsync terbatas).
//
// Folder antrean (RENDER_SPOOL, bawaan /var/lib/kantor-render):
//   workers/<nama>.json            detak laptop: { at } (ditulis laptop tiap beberapa detik)
//   queue/<id>/request.json         permintaan dari server: { id, task, params, fps, size, out, lib, created }
//                                   task: video (bawaan) | still | events | readcheck | mux (lihat lib/remote-tasks.js)
//   queue/<id>/film/                salinan proyek film (tanpa render lama); tugas mux tidak punya film
//   queue/<id>/inputs/              masukan mux: video.<ext>, audio.<ext>
//   queue/<id>/claimed.json         laptop mengambil pekerjaan
//   queue/<id>/result.mp4|.tgz      hasil dari laptop (mp4 untuk video/mux, tgz untuk still/events, tanpa file untuk readcheck)
//   queue/<id>/done.json            ditulis TERAKHIR oleh laptop: { result: mp4|tgz|none, bytes, sha256, seconds, worker, exitCode, log }
//   queue/<id>/error.json           laptop gagal: { message }
//   queue/<id>/cancelled.json       server berhenti menunggu (laptop tidak boleh mengunggah lagi)
// Jika laptop tidak hidup, tidak mengambil, gagal, atau terlalu lama, server merender sendiri (mode ringan otomatis).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const os = require('os');
const { TASKS, known } = require('./remote-tasks');

const DEFAULTS = { spool: '/var/lib/kantor-render', aliveMs: 90e3, claimMs: 120e3, renderMs: 40 * 60e3, pollMs: 5e3 };
// Bagian proyek film yang tidak perlu dikirim: hasil render lama, frame, cache, dependensi.
const READCHECK_MARK = '.readcheck-ok';
const SKIP = new Set(['out', 'stills', 'frames', 'node_modules', '.venv', '.tts-cache', '.cache', READCHECK_MARK]);
const SKIP_EXT = /\.(mp4|mov|mkv|webm)$/i;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const writeJson = (f, v) => fs.writeFileSync(f, `${JSON.stringify(v, null, 1)}\n`, { mode: 0o664 });
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Laptop render hidup bila ada detak yang lebih baru dari aliveMs. Dengan `task`, laptop juga harus mengenal tugas itu:
// worker lama (tanpa daftar `tasks` di detaknya) hanya bisa merender video dan akan salah mengerjakan tugas lain.
function workerAlive(spool, aliveMs = DEFAULTS.aliveMs, now = Date.now(), task = 'video') {
  const dir = path.join(spool, 'workers');
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return null; }
  for (const f of names) {
    const hb = readJson(path.join(dir, f));
    if (hb && now - Date.parse(hb.at) < aliveMs && (task === 'video' || (hb.tasks || []).includes(task))) return f.replace(/\.json$/, '');
  }
  return null;
}

function copyFilm(src, dst) {
  fs.mkdirSync(dst, { recursive: true, mode: 0o775 });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP.has(ent.name) || SKIP_EXT.test(ent.name)) continue;
    const a = path.join(src, ent.name), b = path.join(dst, ent.name);
    if (ent.isDirectory()) copyFilm(a, b);
    else if (ent.isFile()) { fs.copyFileSync(a, b); fs.chmodSync(b, 0o664); }
  }
}

// Gerbang readcheck: render video penuh (10 menit lebih) hanya boleh jalan bila readcheck sudah lolos untuk isi film yang SAMA
// (readcheck cuma membaca halaman film, tanpa menggambar; 5-9 menit di Dell, tetap lebih murah daripada render penuh). Kunci = hash berkas film yang dikirim ke laptop + ukuran + --q.
// Berkas yang TIDAK dibaca halaman film (hasil turunan atau dokumen): mengubahnya tidak boleh membatalkan readcheck.
// Halaman membaca film.js, lines.json, voices/*.json, engine/, fonts/ dan skrip lain: itu tetap dihitung.
const HASH_SKIP = new Set(['events.json', 'audio.py', 'voice.py', 'build.sh', 'CREDITS', 'log.txt', 'publikasi.json', 'qc', 'poster.jpg', 'subtitles_id.srt']);
const HASH_SKIP_RE = /\.md$|^\.prompt-.*\.txt$|^thumbnail/;
const hashSkipped = (name) => SKIP.has(name) || HASH_SKIP.has(name) || HASH_SKIP_RE.test(name) || SKIP_EXT.test(name);

// Daftar { jalur: sha256 } berkas yang dihitung; jalur relatif, tanpa awalan "/".
function filmManifest(film) {
  const files = {};
  const walk = (dir, rel) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (hashSkipped(ent.name)) continue;
      const f = path.join(dir, ent.name), r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(f, r);
      else if (ent.isFile()) files[r] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    }
  };
  walk(film, '');
  return files;
}
const filmHash = (film, files = filmManifest(film)) => {
  const h = crypto.createHash('sha256');
  for (const [r, sha] of Object.entries(files)) h.update(r).update('\0').update(sha).update('\0');
  return h.digest('hex');
};
const readcheckKey = (film, size, q = '', files) => `${filmHash(film, files)} ${size} ${q}`.trim();
// Tanda: baris pertama = kunci, baris kedua = daftar hash per berkas (untuk menyebut berkas yang berubah). Format lama (satu baris) tetap terbaca.
function readMark(film) {
  try {
    const [key, json] = fs.readFileSync(path.join(film, READCHECK_MARK), 'utf8').split('\n');
    let files = null; try { files = json ? JSON.parse(json) : null; } catch { /* tanda lama */ }
    return { key: key.trim(), files };
  } catch { return null; }
}
// { passed, reason: 'lolos' | 'tanda-tidak-ada' | 'isi-berubah' | 'ukuran-atau-q-beda', changed: [berkas] }
function readcheckStatus(film, size, q = '') {
  const mark = readMark(film);
  if (!mark) return { passed: false, reason: 'tanda-tidak-ada', changed: [] };
  const files = filmManifest(film);
  if (mark.key === readcheckKey(film, size, q, files)) return { passed: true, reason: 'lolos', changed: [] };
  if (!mark.files) return { passed: false, reason: 'isi-berubah', changed: ['(tanda lama tanpa daftar berkas)'] };
  const changed = [...new Set([...Object.keys(files), ...Object.keys(mark.files)])].filter((r) => files[r] !== mark.files[r]).sort();
  return { passed: false, reason: changed.length ? 'isi-berubah' : 'ukuran-atau-q-beda', changed };
}
const readcheckPassed = (film, size, q) => readcheckStatus(film, size, q).passed;
function markReadcheck(film, size, q) {
  const files = filmManifest(film);
  fs.writeFileSync(path.join(film, READCHECK_MARK), `${readcheckKey(film, size, q, files)}\n${JSON.stringify(files)}\n`);
}

// Titipkan satu tugas (bawaan: render video). params dan inputs: lihat lib/remote-tasks.js. Mengembalikan id antrean.
function enqueue(spool, { task = 'video', film, fps = 24, size = '1920x1080', out, lib = '', params = {}, inputs = {} }) {
  const id = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
  const dir = path.join(spool, 'queue', id);
  const tmp = `${dir}.tmp`;
  // Bit setgid TIDAK boleh diminta lewat mkdir/chmod: layanan kantor berjalan dengan RestrictSUIDSGID=yes, jadi mode 2775
  // ditolak (EPERM). Folder antrean sudah setgid (grup kantor-render), dan folder baru mewarisinya. Yang perlu kita atur hanya
  // izin grup: UMask layanan 0027 membuang tulis grup, jadi umask dilonggarkan sebentar (semua panggilan di bawah sinkron).
  const oldMask = process.umask(0o002);
  try {
    fs.mkdirSync(tmp, { recursive: true, mode: 0o775 });
    if (!TASKS[task].noFilm) copyFilm(film, path.join(tmp, 'film'));
    if (Object.keys(inputs).length) {
      fs.mkdirSync(path.join(tmp, 'inputs'), { mode: 0o775 });
      for (const [name, src] of Object.entries(inputs)) {
        const dst = path.join(tmp, 'inputs', `${name}${path.extname(src)}`);
        fs.copyFileSync(src, dst);
        fs.chmodSync(dst, 0o664);
      }
    }
    writeJson(path.join(tmp, 'request.json'), { id, task, params, fps, size, out: path.basename(out || 'video.mp4'), lib, created: new Date().toISOString() });
    fs.renameSync(tmp, dir);   // laptop hanya melihat pekerjaan yang sudah lengkap
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });   // jangan tinggalkan folder setengah jadi di antrean
    throw e;
  } finally {
    process.umask(oldMask);
  }
  return id;
}

// Status satu pekerjaan: queued | claimed | done | error | bad (hasil rusak)
function status(spool, id) {
  const dir = path.join(spool, 'queue', id);
  const done = readJson(path.join(dir, 'done.json'));
  if (done) {
    if (done.result === 'none') return { state: 'done', file: null, done };
    const f = path.join(dir, done.result === 'tgz' ? 'result.tgz' : 'result.mp4');
    if (!fs.existsSync(f)) return { state: 'bad', reason: `done.json ada tetapi ${path.basename(f)} tidak ada` };
    const bytes = fs.statSync(f).size;
    if (bytes !== done.bytes || sha256(f) !== done.sha256) return { state: 'bad', reason: `hasil tidak utuh (${bytes} byte, diharapkan ${done.bytes})` };
    return { state: 'done', file: f, done };
  }
  const err = readJson(path.join(dir, 'error.json'));
  if (err) return { state: 'error', reason: err.message || 'laptop render gagal' };
  const claimed = readJson(path.join(dir, 'claimed.json'));
  if (claimed) return { state: 'claimed', worker: claimed.worker, at: claimed.at };
  return { state: 'queued' };
}

function cancel(spool, id, reason) {
  const dir = path.join(spool, 'queue', id);
  try { writeJson(path.join(dir, 'cancelled.json'), { at: new Date().toISOString(), reason }); } catch { /* folder sudah hilang */ }
}
function remove(spool, id) { fs.rmSync(path.join(spool, 'queue', id), { recursive: true, force: true }); }

// Ekstrak result.tgz ke folder film. Isi arsip berasal dari laptop, jadi diperiksa dulu: hanya berkas biasa dan folder
// di bawah relOut (tanpa path absolut, "..", symlink, atau hardlink).
const MAX_TGZ_BYTES = 200e6;
const MAX_TGZ_ENTRIES = 2000;
function extractTgz(srcFile, filmDir, relOut, expectedSha) {
  // Salin dulu ke folder pribadi: spool bisa ditulis laptop, jadi daftar, pemeriksaan, dan ekstraksi harus membaca
  // satu salinan yang isinya sudah dicocokkan dengan sha256 (tanpa celah ganti-berkas di antara langkah).
  if (fs.statSync(srcFile).size > MAX_TGZ_BYTES) throw new Error('arsip hasil terlalu besar');
  const priv = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-tgz-'));
  try {
    const file = path.join(priv, 'result.tgz');
    fs.copyFileSync(srcFile, file);
    if (expectedSha && sha256(file) !== expectedSha) throw new Error('hasil tidak utuh (sha256 arsip berubah)');
    extractChecked(file, filmDir, relOut);
  } finally { fs.rmSync(priv, { recursive: true, force: true }); }
}
function extractChecked(file, filmDir, relOut) {
  const ls = spawnSync('tar', ['-tvzf', file], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (ls.status !== 0) throw new Error(`arsip hasil rusak: ${(ls.stderr || '').trim().slice(0, 120)}`);
  const lines = ls.stdout.split('\n').filter(Boolean);
  const names = spawnSync('tar', ['-tzf', file], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).stdout.split('\n').filter(Boolean);
  const okName = (n) => !path.isAbsolute(n) && !n.split('/').includes('..') && (n.replace(/^\.\//, '').replace(/\/$/, '') === relOut || n.replace(/^\.\//, '').startsWith(`${relOut}/`));
  if (names.length > MAX_TGZ_ENTRIES) throw new Error('arsip hasil berisi terlalu banyak entri');
  if (lines.some((l) => !/^[-d]/.test(l)) || !names.every(okName)) throw new Error('arsip hasil berisi entri yang tidak diizinkan');
  fs.mkdirSync(filmDir, { recursive: true });
  const x = spawnSync('tar', ['-xzf', file, '-C', filmDir], { encoding: 'utf8' });
  if (x.status !== 0) throw new Error(`gagal mengekstrak hasil: ${(x.stderr || '').trim().slice(0, 120)}`);
}

// Seluruh alur di sisi server untuk satu tugas. Mengembalikan { remote: true, worker, seconds, exitCode, log } bila laptop berhasil
// (hasil sudah ditaruh: mp4 disalin ke `out`, tgz diekstrak ke `film`), atau { remote: false, reason } bila server harus
// mengerjakannya sendiri. log(teks) untuk aktivitas. Tugas selain video: lihat lib/remote-tasks.js.
async function runRemote({ task = 'video', film, fps, size, out, outRel, inputs, params, lib, log = () => {}, opts = {} }) {
  if (!known(task)) return { remote: false, reason: `tugas tidak dikenal: ${String(task).slice(0, 30)}` };
  const o = { ...DEFAULTS, ...opts, renderMs: opts.renderMs ?? TASKS[task].minutes * 60e3 };
  if (task === 'video' && !params) params = { flags: { '--fps': String(fps ?? 24), '--size': size || '1920x1080' } };
  if (!fs.existsSync(path.join(o.spool, 'queue'))) return { remote: false, reason: `folder antrean ${o.spool} belum disiapkan` };
  const worker = workerAlive(o.spool, o.aliveMs, Date.now(), task);
  if (!worker) return { remote: false, reason: task === 'video' ? 'laptop render tidak aktif' : `laptop render tidak aktif atau belum mengenal tugas ${task} (jalankan ulang pasang-dell.sh)` };
  let id;
  try { id = enqueue(o.spool, { task, film, fps, size, out, lib, params, inputs }); } catch (e) { return { remote: false, reason: `gagal menitipkan ke antrean (${e.code || e.message})` }; }
  log(`${task === 'video' ? 'Render' : `Tugas ${task}`} dititipkan ke laptop render "${worker}" (antrean ${id}).`);
  const t0 = Date.now();
  let claimedAt = null;
  const giveUp = (reason, why) => { cancel(o.spool, id, why || reason); remove(o.spool, id); return { remote: false, reason }; };
  for (;;) {
    const st = status(o.spool, id);
    if (st.state === 'done') {
      const spec = TASKS[task], want = spec.verdict ? 'none' : spec.result, got = st.done.result || 'mp4';   // worker lama tidak menulis result: berarti mp4
      if (got !== want) return giveUp(`laptop menjawab hasil ${got}, tugas ${task} butuh ${want}`);
      try {
        if (got === 'tgz') extractTgz(st.file, film, outRel, st.done.sha256);
        else if (st.file) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.copyFileSync(st.file, out); }
      } catch (e) { return giveUp(e.message); }
      remove(o.spool, id);
      log(`Laptop render selesai dalam ${Math.round(st.done.seconds || 0)} detik.`);
      // Log dari laptop memuat path kerja laptop; ganti dengan path server supaya agen bisa membuka berkasnya.
      let text = String(st.done.log || '');
      if (st.done.workDir) {
        text = text.split(`${st.done.workDir}/film`).join(film || '.');
        if (out) text = text.split(`${st.done.workDir}/result.mp4`).join(out);
      }
      const exitCode = Number.isInteger(st.done.exitCode) && st.done.exitCode >= 0 && st.done.exitCode < 256 ? st.done.exitCode : 0;
      return { remote: true, worker: st.done.worker || worker, seconds: st.done.seconds, exitCode, log: text };
    }
    if (st.state === 'error' || st.state === 'bad') return giveUp(st.reason);
    if (st.state === 'claimed' && !claimedAt) { claimedAt = Date.now(); log(`Laptop render mulai mengerjakan (${st.worker}).`); }
    if (!claimedAt && Date.now() - t0 > o.claimMs) return giveUp(`laptop render tidak mengambil pekerjaan dalam ${Math.round(o.claimMs / 1000)} detik`, 'tidak diambil');
    if (claimedAt && Date.now() - claimedAt > o.renderMs) return giveUp(`laptop render melewati batas ${Math.round(o.renderMs / 60000)} menit`, 'terlalu lama');
    await sleep(o.pollMs);
  }
}

// Render video: bentuk lama, dipertahankan untuk pemanggil yang sudah ada.
const renderRemote = (spec) => runRemote({ ...spec, task: 'video' });

// Ringkasan untuk tab Server: semua laptop render (dari detaknya) dan isi antrean. null bila antrean belum disiapkan.
function overview(spool = DEFAULTS.spool, aliveMs = DEFAULTS.aliveMs, now = Date.now()) {
  const ls = (d) => { try { return fs.readdirSync(path.join(spool, d)); } catch { return null; } };
  const ids = ls('queue');
  if (!ids) return null;
  const workers = (ls('workers') || []).filter((f) => f.endsWith('.json')).map((f) => {
    const hb = readJson(path.join(spool, 'workers', f)) || {};
    const ageSec = Math.round((now - Date.parse(hb.at)) / 1000);
    return { name: f.replace(/\.json$/, ''), alive: now - Date.parse(hb.at) < aliveMs, ageSec: Number.isFinite(ageSec) ? ageSec : null,
      busy: hb.busy || null, tempC: hb.tempC ?? null, cores: hb.cores ?? null, load: hb.load || null, mem: hb.mem || null,
      gpu: hb.gpu ?? null, progress: hb.progress || null, lib: hb.lib || '' };
  });
  const queue = ids.filter((id) => !id.endsWith('.tmp')).sort().map((id) => {
    const req = readJson(path.join(spool, 'queue', id, 'request.json')) || {};
    const claimed = readJson(path.join(spool, 'queue', id, 'claimed.json'));
    const state = fs.existsSync(path.join(spool, 'queue', id, 'cancelled.json')) ? 'cancelled'
      : fs.existsSync(path.join(spool, 'queue', id, 'done.json')) ? 'done'
        : fs.existsSync(path.join(spool, 'queue', id, 'error.json')) ? 'error' : claimed ? 'claimed' : 'queued';
    return { id, state, task: req.task || 'video', created: req.created || null, size: req.size || null, worker: claimed?.worker || null };
  });
  return { workers, queue };
}

module.exports = { filmHash, readcheckPassed, readcheckStatus, markReadcheck, DEFAULTS, overview, workerAlive, enqueue, status, cancel, remove, runRemote, renderRemote, extractTgz, copyFilm };
