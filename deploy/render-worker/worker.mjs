#!/usr/bin/env node
// Worker laptop render (Dell): menarik pekerjaan render dari antrean server lewat SSH terbatas (rrsync), merender dengan GPU
// (Vulkan, kualitas penuh), lalu mengunggah hasilnya. Server tidak pernah menghubungi laptop ini.
// Protokol: lihat lib/render-queue.js di repo aplikasi. Pengaturan di ~/.config/kantor-render/worker.env (lihat pasang-dell.sh).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { TASKS, known, checkParams, command } = createRequire(import.meta.url)('./remote-tasks.cjs');   // salinan lib/remote-tasks.js dari pasang-dell.sh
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
let current = null;   // proses tugas yang sedang jalan; dihentikan (beserta ffmpeg anaknya) bila server membatalkan
let progress = null;   // { frame, total, startedAt } untuk render yang sedang jalan
let lastBeat = 0;
function heartbeat() {
  lastBeat = Date.now();
  const mem = { used: os.totalmem() - os.freemem(), total: os.totalmem() };
  const load = os.loadavg().map((v) => Math.round(v * 100) / 100);
  try { put(`workers/${NAME}.json`, { at: new Date().toISOString(), lib: libVersion(), tempC: tempC(), busy, tasks: Object.keys(TASKS), cores: os.cpus().length, load, mem, gpu: gpuPct(), progress }); } catch (e) { log(`detak gagal: ${e.message}`); }
}

// Menjalankan satu tugas (lihat remote-tasks.cjs: video, still, events, readcheck, mux). Mengembalikan { result, file, exitCode, log }.
// result: mp4 (satu file), tgz (berkas keluaran), none (hanya log + kode keluar).
function runTask(job, dir) {
  const name = job.task || 'video', spec = known(name) ? TASKS[name] : null;
  if (!spec) throw new Error(`tugas tidak dikenal: ${String(name).slice(0, 30)}`);
  // permintaan lama (sebelum ada tugas umum) hanya membawa fps dan size
  const params = name === 'video' && !job.params ? { flags: { '--fps': String(job.fps || 24), '--size': job.size || '1920x1080' } } : job.params;
  const { cmd, args } = command(name, params, { lib: LIB, dir, workers: WORKERS });
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: LIB, env: { ...E, LEMO_ANGLE: E.LEMO_ANGLE || 'vulkan' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    current = p;
    let tail = '', full = '';
    const keep = (d) => { tail = (tail + d).slice(-2000); full = (full + d).slice(-60000); };
    // video.mjs mencetak "w<n> <selesai>/<jatah>  <dtk>s" tiap 60 frame per worker render.
    const per = {};
    progress = { frame: 0, total: null, startedAt: new Date().toISOString(), task: name };
    const track = (d) => {
      for (const m of String(d).matchAll(/^w(\d+) (\d+)\/(\d+)/gm)) per[m[1]] = [Number(m[2]), Number(m[3])];
      const v = Object.values(per);
      if (!v.length) return;
      progress = { ...progress, frame: v.reduce((a, x) => a + x[0], 0), total: v.reduce((a, x) => a + x[1], 0) };
      if (Date.now() - lastBeat > 10e3) heartbeat();
    };
    p.stdout.on('data', (d) => { keep(d); track(d); process.stdout.write(d); });
    p.stderr.on('data', (d) => { keep(d); process.stderr.write(d); });
    p.on('error', reject);
    p.on('close', (code) => {
      current = null;
      if (code === null) return reject(new Error(`${spec.script} dihentikan sinyal`));   // bukan jawaban sah, apalagi untuk readcheck
      if (spec.gl && /software rendering/i.test(tail)) return reject(new Error('GPU tidak terpakai (render jatuh ke CPU): periksa grup render dan LEMO_ANGLE=vulkan'));
      if (spec.verdict) return resolve({ result: 'none', exitCode: code ?? 1, log: full });   // kode keluar bukan nol = jawaban sah
      const fail = (why) => reject(new Error(`${spec.script} ${why}: ${tail.split('\n').filter(Boolean).slice(-3).join(' | ')}`));
      if (code !== 0) return fail(`keluar ${code}`);
      if (spec.result === 'mp4') return fs.existsSync(path.join(dir, 'result.mp4')) ? resolve({ result: 'mp4', file: path.join(dir, 'result.mp4'), exitCode: 0, log: full }) : fail('tidak menghasilkan file');
      const rel = checkParams(name, params).outRel, tgz = path.join(dir, 'result.tgz');
      const t = spawnSync('tar', ['-czf', tgz, '-C', path.join(dir, 'film'), '--', rel], { encoding: 'utf8' });
      t.status === 0 ? resolve({ result: 'tgz', file: tgz, exitCode: 0, log: full }) : fail(`gagal mengemas hasil (${(t.stderr || '').trim().slice(0, 100)})`);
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
    rsync(['-a', `${HOST}:${remote}/request.json`, `${dir}/`]);
    const job = JSON.parse(fs.readFileSync(path.join(dir, 'request.json'), 'utf8'));
    const spec = known(job.task || 'video') ? TASKS[job.task || 'video'] : null;
    if (!spec) throw new Error(`worker ini belum mengenal tugas "${String(job.task).slice(0, 30)}": jalankan ulang pasang-dell.sh`);
    if (!spec.noFilm) rsync(['-a', `${HOST}:${remote}/film`, `${dir}/`]);
    else rsync(['-a', `${HOST}:${remote}/inputs`, `${dir}/`]);
    const mine = libVersion();
    if (job.lib && mine && job.lib !== mine) throw new Error(`versi library laptop ${mine} berbeda dengan server ${job.lib}`);
    for (let waited = 0; tempC() > MAX_TEMP_C && waited < 5 * 60e3; waited += 15e3) { log(`menunggu dingin (${tempC()} °C > ${MAX_TEMP_C})`); await sleep(15e3); }
    log(`${job.task || 'video'} ${id}${job.size ? `: ${job.size} @ ${job.fps} fps` : ''}`);
    // Server yang sudah menyerah (batas waktu) menulis cancelled.json; hentikan tugas di sini, jangan biarkan ffmpeg jalan sampai habis.
    const watch = setInterval(() => {
      if (current && (list(remote) || []).includes('cancelled.json')) { log(`${id} dibatalkan server; menghentikan proses`); try { process.kill(-current.pid, 'SIGTERM'); } catch { /* sudah selesai */ } }
    }, 15e3);
    let res;
    try { res = await runTask(job, dir); } catch (e) { if ((list(remote) || []).includes('cancelled.json')) { log(`${id} dihentikan karena dibatalkan server`); return; } throw e; } finally { clearInterval(watch); }
    if ((list(remote) || []).includes('cancelled.json')) { log(`${id} dibatalkan server; hasil tidak diunggah`); return; }
    const seconds = Math.round((Date.now() - t0) / 1000);
    const done = { result: res.result, workDir: dir, seconds, worker: NAME, tempMaxC: tempC(), exitCode: res.exitCode, log: res.log.slice(-60000) };
    if (res.file) {
      done.bytes = fs.statSync(res.file).size; done.sha256 = await sha256(res.file);
      rsync(['--chmod=F664', res.file, `${HOST}:${remote}/result.${res.result}`]);
    }
    put(`${remote}/done.json`, done);   // TERAKHIR: tanda hasil lengkap
    log(`selesai ${id} dalam ${seconds} detik${done.bytes ? ` (${(done.bytes / 1e6).toFixed(1)} MB)` : ''}`);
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
