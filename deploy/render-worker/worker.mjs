#!/usr/bin/env node
// Worker laptop render (Dell): menarik pekerjaan render dari antrean server lewat SSH terbatas (rrsync), merender dengan GPU
// (Vulkan, kualitas penuh), lalu mengunggah hasilnya. Server tidak pernah menghubungi laptop ini.
// Protokol: lihat lib/render-queue.js di repo aplikasi. Pengaturan di ~/.config/kantor-render/worker.env (lihat pasang-dell.sh).
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const E = process.env;
const HOST = E.RENDER_HOST || 'kantor-render';               // alias di ~/.ssh/config
const NAME = E.WORKER_NAME || os.hostname();
const LIB = E.LIB || path.join(os.homedir(), 'lemo-opuscar');
const WORK = E.WORK_DIR || path.join(os.homedir(), 'kantor-render-work');
const POLL_MS = Number(E.POLL_S || 15) * 1000;
const MAX_TEMP_C = Number(E.MAX_TEMP_C || 85);                // mulai render hanya bila CPU di bawah suhu ini
const WORKERS = String(E.RENDER_WORKERS || 1);               // 1: hampir secepat 2 di iGPU, ~8 °C lebih dingin
const log = (t) => console.log(`${new Date().toISOString()} ${t}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function rsync(args, { quiet = false } = {}) {
  const r = spawnSync('rsync', ['-e', 'ssh -o BatchMode=yes', ...args], { encoding: 'utf8', timeout: 10 * 60e3 });
  if (r.status !== 0 && !quiet) throw new Error(`rsync ${args.slice(-2).join(' ')}: ${(r.stderr || '').trim().slice(0, 300)}`);
  return r;
}
// Isi folder jarak jauh: nama entri (tanpa . dan ..)
function list(remoteDir) {
  const r = rsync(['--list-only', `${HOST}:${remoteDir}/`], { quiet: true });
  if (r.status !== 0) return null;
  return r.stdout.split('\n').map((l) => l.trim().split(/\s+/).slice(4).join(' ')).filter((n) => n && n !== '.' && n !== '..');
}
function put(remote, value) {
  const tmp = path.join(os.tmpdir(), `kr-${process.pid}-${path.basename(remote)}`);
  fs.writeFileSync(tmp, typeof value === 'string' ? value : `${JSON.stringify(value)}\n`);
  try { rsync(['--chmod=F664', tmp, `${HOST}:${remote}`]); } finally { fs.rmSync(tmp, { force: true }); }
}
const libVersion = () => spawnSync('git', ['-C', LIB, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
function tempC() {
  let max = 0;
  for (const z of fs.existsSync('/sys/class/thermal') ? fs.readdirSync('/sys/class/thermal') : []) {
    if (!z.startsWith('thermal_zone')) continue;
    const v = Number(fs.readFileSync(`/sys/class/thermal/${z}/temp`, 'utf8')) / 1000;
    if (v > max && v < 150) max = v;
  }
  return Math.round(max);
}
const sha256 = (f) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });

// Pemakaian GPU (%) dari driver yang menyediakannya (amdgpu, sebagian Intel Xe); null bila tidak ada.
function gpuPct() {
  for (const c of fs.existsSync('/sys/class/drm') ? fs.readdirSync('/sys/class/drm') : []) {
    const f = `/sys/class/drm/${c}/device/gpu_busy_percent`;
    if (/^card\d+$/.test(c) && fs.existsSync(f)) return Number(fs.readFileSync(f, 'utf8'));
  }
  return null;
}

let busy = null;
let progress = null;   // { frame, total, startedAt } untuk render yang sedang jalan
let lastBeat = 0;
function heartbeat() {
  lastBeat = Date.now();
  const mem = { used: os.totalmem() - os.freemem(), total: os.totalmem() };
  const load = os.loadavg().map((v) => Math.round(v * 100) / 100);
  try { put(`workers/${NAME}.json`, { at: new Date().toISOString(), lib: libVersion(), tempC: tempC(), busy, cores: os.cpus().length, load, mem, gpu: gpuPct(), progress }); } catch (e) { log(`detak gagal: ${e.message}`); }
}

function render(job, dir) {
  const film = path.join(dir, 'film'), out = path.join(dir, 'result.mp4');
  return new Promise((resolve, reject) => {
    const args = [path.join(LIB, 'core', 'render', 'video.mjs'), film, '--fps', String(job.fps || 24), '--size', job.size || '1920x1080', '--workers', WORKERS, '--out', out];
    const p = spawn(process.execPath, args, { cwd: LIB, env: { ...E, LEMO_ANGLE: E.LEMO_ANGLE || 'vulkan' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '';
    const keep = (d) => { tail = (tail + d).slice(-2000); };
    // video.mjs mencetak "w<n> <selesai>/<jatah>  <dtk>s" tiap 60 frame per worker render.
    const per = {};
    progress = { frame: 0, total: null, startedAt: new Date().toISOString() };
    const track = (d) => {
      for (const m of String(d).matchAll(/^w(\d+) (\d+)\/(\d+)/gm)) per[m[1]] = [Number(m[2]), Number(m[3])];
      const v = Object.values(per);
      if (!v.length) return;
      progress = { ...progress, frame: v.reduce((a, x) => a + x[0], 0), total: v.reduce((a, x) => a + x[1], 0) };
      if (Date.now() - lastBeat > 10e3) heartbeat();
    };
    p.stdout.on('data', (d) => { keep(d); track(d); process.stdout.write(d); });
    p.stderr.on('data', (d) => { keep(d); process.stderr.write(d); });
    p.on('close', (code) => {
      if (/software rendering/i.test(tail)) return reject(new Error('GPU tidak terpakai (render jatuh ke CPU): periksa grup render dan LEMO_ANGLE=vulkan'));
      code === 0 && fs.existsSync(out) ? resolve(out) : reject(new Error(`video.mjs keluar ${code}: ${tail.split('\n').filter(Boolean).slice(-3).join(' | ')}`));
    });
  });
}

async function take(id) {
  const remote = `queue/${id}`;
  const files = list(remote) || [];
  if (!files.includes('request.json') || ['claimed.json', 'cancelled.json', 'done.json', 'error.json'].some((f) => files.includes(f))) return;
  put(`${remote}/claimed.json`, { worker: NAME, at: new Date().toISOString() });
  busy = id; heartbeat();
  const dir = path.join(WORK, id);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  try {
    rsync(['-a', `${HOST}:${remote}/request.json`, `${HOST}:${remote}/film`, `${dir}/`]);
    const job = JSON.parse(fs.readFileSync(path.join(dir, 'request.json'), 'utf8'));
    const mine = libVersion();
    if (job.lib && mine && job.lib !== mine) throw new Error(`versi library laptop ${mine} berbeda dengan server ${job.lib}`);
    for (let waited = 0; tempC() > MAX_TEMP_C && waited < 5 * 60e3; waited += 15e3) { log(`menunggu dingin (${tempC()} °C > ${MAX_TEMP_C})`); await sleep(15e3); }
    log(`render ${id}: ${job.size} @ ${job.fps} fps`);
    const out = await render(job, dir);
    if ((list(remote) || []).includes('cancelled.json')) { log(`${id} dibatalkan server; hasil tidak diunggah`); return; }
    const bytes = fs.statSync(out).size, hash = await sha256(out), seconds = Math.round((Date.now() - t0) / 1000);
    rsync(['--chmod=F664', out, `${HOST}:${remote}/result.mp4`]);
    put(`${remote}/done.json`, { bytes, sha256: hash, seconds, worker: NAME, tempMaxC: tempC() });   // TERAKHIR: tanda hasil lengkap
    log(`selesai ${id} dalam ${seconds} detik (${(bytes / 1e6).toFixed(1)} MB)`);
  } catch (e) {
    log(`gagal ${id}: ${e.message}`);
    try { put(`${remote}/error.json`, { message: e.message.slice(0, 500), worker: NAME }); } catch (e2) { log(`lapor gagal juga gagal: ${e2.message}`); }
  } finally {
    busy = null; progress = null;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

log(`worker ${NAME} mulai: host ${HOST}, library ${libVersion() || '(tidak ditemukan)'}, LEMO_ANGLE=${E.LEMO_ANGLE || 'vulkan'}, ${WORKERS} worker render`);
setInterval(heartbeat, 20e3).unref();
for (;;) {
  heartbeat();
  const ids = list('queue');
  if (ids === null) log('antrean tidak bisa dibaca (SSH/koneksi?)');
  else for (const id of ids.filter((n) => !n.endsWith('.tmp')).sort()) await take(id);
  await sleep(POLL_MS);
}
