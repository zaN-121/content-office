'use strict';
// Antrean render jarak jauh: tahap Studio menitipkan render gambar sebuah film ke laptop render kantor (GPU), lewat folder
// antrean di server. Server tidak pernah menghubungi laptop: laptop yang menarik pekerjaan lewat SSH (rsync terbatas).
//
// Folder antrean (RENDER_SPOOL, bawaan /var/lib/kantor-render):
//   workers/<nama>.json            detak laptop: { at } (ditulis laptop tiap beberapa detik)
//   queue/<id>/request.json         permintaan dari server: { id, fps, size, out, lib, created }
//   queue/<id>/film/                salinan proyek film (tanpa render lama)
//   queue/<id>/claimed.json         laptop mengambil pekerjaan
//   queue/<id>/result.mp4           hasil render dari laptop
//   queue/<id>/done.json            ditulis TERAKHIR oleh laptop: { bytes, sha256, seconds, worker }
//   queue/<id>/error.json           laptop gagal: { message }
//   queue/<id>/cancelled.json       server berhenti menunggu (laptop tidak boleh mengunggah lagi)
// Jika laptop tidak hidup, tidak mengambil, gagal, atau terlalu lama, server merender sendiri (mode ringan otomatis).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULTS = { spool: '/var/lib/kantor-render', aliveMs: 90e3, claimMs: 120e3, renderMs: 40 * 60e3, pollMs: 5e3 };
// Bagian proyek film yang tidak perlu dikirim: hasil render lama, frame, cache, dependensi.
const SKIP = new Set(['out', 'stills', 'frames', 'node_modules', '.venv', '.tts-cache', '.cache']);
const SKIP_EXT = /\.(mp4|mov|mkv|webm)$/i;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const writeJson = (f, v) => fs.writeFileSync(f, `${JSON.stringify(v, null, 1)}\n`, { mode: 0o664 });
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Laptop render hidup bila ada detak yang lebih baru dari aliveMs.
function workerAlive(spool, aliveMs = DEFAULTS.aliveMs, now = Date.now()) {
  const dir = path.join(spool, 'workers');
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return null; }
  for (const f of names) {
    const hb = readJson(path.join(dir, f));
    if (hb && now - Date.parse(hb.at) < aliveMs) return f.replace(/\.json$/, '');
  }
  return null;
}

function copyFilm(src, dst) {
  fs.mkdirSync(dst, { recursive: true, mode: 0o2775 });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP.has(ent.name) || SKIP_EXT.test(ent.name)) continue;
    const a = path.join(src, ent.name), b = path.join(dst, ent.name);
    if (ent.isDirectory()) copyFilm(a, b);
    else if (ent.isFile()) { fs.copyFileSync(a, b); fs.chmodSync(b, 0o664); }
  }
}

// Titipkan satu render. Mengembalikan id antrean.
function enqueue(spool, { film, fps = 24, size = '1920x1080', out, lib = '' }) {
  const id = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
  const dir = path.join(spool, 'queue', id);
  const tmp = `${dir}.tmp`;
  fs.mkdirSync(tmp, { recursive: true, mode: 0o2775 });
  fs.chmodSync(tmp, 0o2775);
  copyFilm(film, path.join(tmp, 'film'));
  writeJson(path.join(tmp, 'request.json'), { id, fps, size, out: path.basename(out || 'video.mp4'), lib, created: new Date().toISOString() });
  fs.renameSync(tmp, dir);   // laptop hanya melihat pekerjaan yang sudah lengkap
  return id;
}

// Status satu pekerjaan: queued | claimed | done | error | bad (hasil rusak)
function status(spool, id) {
  const dir = path.join(spool, 'queue', id);
  const done = readJson(path.join(dir, 'done.json'));
  if (done) {
    const f = path.join(dir, 'result.mp4');
    if (!fs.existsSync(f)) return { state: 'bad', reason: 'done.json ada tetapi result.mp4 tidak ada' };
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

// Seluruh alur di sisi server. Mengembalikan { remote: true, worker, seconds } bila laptop berhasil (hasil sudah disalin ke out),
// atau { remote: false, reason } bila harus render sendiri. log(teks) untuk aktivitas.
async function renderRemote({ film, fps, size, out, lib, log = () => {}, opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  if (!fs.existsSync(path.join(o.spool, 'queue'))) return { remote: false, reason: `folder antrean ${o.spool} belum disiapkan` };
  const worker = workerAlive(o.spool, o.aliveMs);
  if (!worker) return { remote: false, reason: 'laptop render tidak aktif' };
  const id = enqueue(o.spool, { film, fps, size, out, lib });
  log(`Render dititipkan ke laptop render "${worker}" (antrean ${id}).`);
  const t0 = Date.now();
  let claimedAt = null;
  for (;;) {
    const st = status(o.spool, id);
    if (st.state === 'done') {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(st.file, out);
      remove(o.spool, id);
      log(`Laptop render selesai dalam ${Math.round(st.done.seconds || 0)} detik.`);
      return { remote: true, worker: st.done.worker || worker, seconds: st.done.seconds };
    }
    if (st.state === 'error' || st.state === 'bad') { cancel(o.spool, id, st.reason); remove(o.spool, id); return { remote: false, reason: st.reason }; }
    if (st.state === 'claimed' && !claimedAt) { claimedAt = Date.now(); log(`Laptop render mulai merender (${st.worker}).`); }
    const waited = Date.now() - t0;
    if (!claimedAt && waited > o.claimMs) { cancel(o.spool, id, 'tidak diambil'); remove(o.spool, id); return { remote: false, reason: `laptop render tidak mengambil pekerjaan dalam ${Math.round(o.claimMs / 1000)} detik` }; }
    if (claimedAt && Date.now() - claimedAt > o.renderMs) { cancel(o.spool, id, 'terlalu lama'); remove(o.spool, id); return { remote: false, reason: `laptop render melewati batas ${Math.round(o.renderMs / 60000)} menit` }; }
    await sleep(o.pollMs);
  }
}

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
    return { id, state, created: req.created || null, size: req.size || null, worker: claimed?.worker || null };
  });
  return { workers, queue };
}

module.exports = { DEFAULTS, overview, workerAlive, enqueue, status, cancel, remove, renderRemote, copyFilm };
