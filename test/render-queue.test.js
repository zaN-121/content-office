'use strict';
// Antrean render jarak jauh: laptop dipalsukan dengan menulis file di folder antrean, seperti yang dilakukan worker lewat rsync.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const Q = require('../lib/render-queue');

const FAST = { aliveMs: 5000, claimMs: 300, renderMs: 600, pollMs: 20 };
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rq-'));
  const spool = path.join(root, 'spool');
  fs.mkdirSync(path.join(spool, 'queue'), { recursive: true });
  fs.mkdirSync(path.join(spool, 'workers'), { recursive: true });
  const film = path.join(root, 'film');
  fs.mkdirSync(path.join(film, 'out'), { recursive: true });
  fs.mkdirSync(path.join(film, 'engine'));
  fs.writeFileSync(path.join(film, 'index.html'), '<!doctype html>');
  fs.writeFileSync(path.join(film, 'engine', 'cg.js'), '// engine');
  fs.writeFileSync(path.join(film, 'out', 'old.mp4'), 'old render');
  fs.writeFileSync(path.join(film, 'final.mp4'), 'old final');
  return { root, spool, film, out: path.join(film, 'out', 'video.mp4') };
}
const beat = (spool, name = 'dell', extra = { tasks: ['video', 'still', 'events', 'readcheck', 'mux'] }) => fs.writeFileSync(path.join(spool, 'workers', `${name}.json`), JSON.stringify({ at: new Date().toISOString(), ...extra }));
// laptop palsu: ambil pekerjaan pertama, lalu selesaikan dengan perilaku tertentu
function fakeWorker(spool, behave) {
  const iv = setInterval(() => {
    const q = path.join(spool, 'queue');
    for (const id of fs.readdirSync(q).filter((d) => !d.endsWith('.tmp'))) {
      const dir = path.join(q, id);
      if (fs.existsSync(path.join(dir, 'claimed.json'))) continue;
      fs.writeFileSync(path.join(dir, 'claimed.json'), JSON.stringify({ worker: 'dell', at: new Date().toISOString() }));
      clearInterval(iv);
      setTimeout(() => behave(dir), 30);
    }
  }, 10);
  return () => clearInterval(iv);
}
const finish = (dir, body = 'rendered frames', lie = false) => {
  fs.writeFileSync(path.join(dir, 'result.mp4'), body);
  const sha = crypto.createHash('sha256').update(body).digest('hex');
  fs.writeFileSync(path.join(dir, 'done.json'), JSON.stringify({ bytes: Buffer.byteLength(body) + (lie ? 1 : 0), sha256: sha, seconds: 181, worker: 'dell' }));
};

test('enqueue tidak pernah meminta bit setgid/setuid (layanan memakai RestrictSUIDSGID) dan memberi izin grup lewat umask', () => {
  const { spool, film } = setup();
  const modes = [];
  const mk = fs.mkdirSync, ch = fs.chmodSync, wf = fs.writeFileSync;
  fs.mkdirSync = (p, o) => { modes.push(['mkdir', typeof o === 'object' ? o.mode : o]); return mk(p, o); };
  fs.chmodSync = (p, m) => { modes.push(['chmod', m]); return ch(p, m); };
  const oldMask = process.umask(0o027);   // seperti UMask=0027 di unit systemd
  let id, after;
  try { id = Q.enqueue(spool, { film, out: 'v.mp4' }); after = process.umask(); } finally { fs.mkdirSync = mk; fs.chmodSync = ch; fs.writeFileSync = wf; process.umask(oldMask); }
  assert.ok(modes.length > 0);
  for (const [op, m] of modes) assert.equal((m ?? 0) & 0o7000, 0, `${op} meminta bit khusus: ${m?.toString(8)}`);
  const st = fs.statSync(path.join(spool, 'queue', id));
  assert.ok(st.mode & 0o020, 'grup harus bisa menulis di folder antrean');
  assert.ok(fs.statSync(path.join(spool, 'queue', id, 'film')).mode & 0o020);
  assert.equal(after, 0o027, 'umask dikembalikan ke nilai sebelum enqueue');
});

test('gagal menitipkan (mis. EPERM): jatuh ke server, tidak melempar, tidak meninggalkan folder .tmp', async () => {
  const { spool, film, out } = setup(); beat(spool);
  const mk = fs.mkdirSync;
  fs.mkdirSync = (p, o) => { if (String(p).endsWith('.tmp')) { throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); } return mk(p, o); };
  let r;
  try { r = await Q.runRemote({ film, out, opts: { ...FAST, spool } }); } finally { fs.mkdirSync = mk; }
  assert.equal(r.remote, false); assert.match(r.reason, /gagal menitipkan.*EPERM/);
  assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
});

test('tanpa folder antrean: render di server', async () => {
  const r = await Q.renderRemote({ film: '/x', out: '/x/o.mp4', opts: { ...FAST, spool: '/tidak/ada' } });
  assert.equal(r.remote, false); assert.match(r.reason, /belum disiapkan/);
});

test('laptop tidak berdetak: render di server tanpa menunggu', async () => {
  const { spool, film, out } = setup();
  const t0 = Date.now();
  const r = await Q.renderRemote({ film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /tidak aktif/); assert.ok(Date.now() - t0 < 200);
  assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
});

test('detak kedaluwarsa dianggap mati', () => {
  const { spool } = setup();
  fs.writeFileSync(path.join(spool, 'workers', 'dell.json'), JSON.stringify({ at: new Date(Date.now() - 10 * 60e3).toISOString() }));
  assert.equal(Q.workerAlive(spool, 90e3), null);
  beat(spool); assert.equal(Q.workerAlive(spool, 90e3), 'dell');
});

test('laptop berhasil: hasil disalin ke out, antrean dibersihkan, film dikirim tanpa render lama', async () => {
  const { spool, film, out } = setup(); beat(spool);
  let sent;
  fakeWorker(spool, (dir) => { sent = { film: fs.readdirSync(path.join(dir, 'film')).sort(), req: JSON.parse(fs.readFileSync(path.join(dir, 'request.json'))) }; finish(dir); });
  const logs = [];
  const r = await Q.renderRemote({ film, out, fps: 24, size: '1080x1920', lib: '439b98a', log: (t) => logs.push(t), opts: { ...FAST, spool } });
  assert.equal(r.remote, true); assert.equal(r.worker, 'dell');
  assert.equal(fs.readFileSync(out, 'utf8'), 'rendered frames');
  assert.deepEqual(sent.film, ['engine', 'index.html']);
  assert.equal(sent.req.size, '1080x1920'); assert.equal(sent.req.lib, '439b98a'); assert.equal(sent.req.out, 'video.mp4');
  assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
  assert.ok(logs.some((l) => /dititipkan/.test(l)) && logs.some((l) => /selesai/.test(l)));
});

test('laptop melaporkan gagal: render di server', async () => {
  const { spool, film, out } = setup(); beat(spool);
  fakeWorker(spool, (dir) => fs.writeFileSync(path.join(dir, 'error.json'), JSON.stringify({ message: 'versi library berbeda' })));
  const r = await Q.renderRemote({ film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /versi library berbeda/); assert.ok(!fs.existsSync(out));
});

test('hasil tidak utuh (ukuran tidak cocok): ditolak, render di server', async () => {
  const { spool, film, out } = setup(); beat(spool);
  fakeWorker(spool, (dir) => finish(dir, 'rendered frames', true));
  const r = await Q.renderRemote({ film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /tidak utuh/); assert.ok(!fs.existsSync(out));
});

test('tidak diambil dalam batas: dibatalkan, render di server', async () => {
  const { spool, film, out } = setup(); beat(spool);
  const r = await Q.renderRemote({ film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /tidak mengambil/);
  assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
});

test('diambil tapi terlalu lama: dibatalkan, render di server', async () => {
  const { spool, film, out } = setup(); beat(spool);
  fakeWorker(spool, () => {});   // mengambil lalu diam
  const r = await Q.renderRemote({ film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /melewati batas/);
});

test('overview: detak segar/basi dan status antrean untuk tab Server', () => {
  const { spool, film } = setup();
  const now = Date.now();
  const hb = (name, ageMs, extra = {}) => fs.writeFileSync(path.join(spool, 'workers', `${name}.json`), JSON.stringify({ at: new Date(now - ageMs).toISOString(), ...extra }));
  hb('dell', 1000, { tempC: 70, busy: 'x', progress: { frame: 120, total: 480 }, load: [1.5, 1, 1], gpu: 64 });
  hb('lama', 10 * 60e3);
  const a = Q.enqueue(spool, { film, out: 'v.mp4' });
  const b = Q.enqueue(spool, { film, out: 'v.mp4' });
  fs.writeFileSync(path.join(spool, 'queue', b, 'claimed.json'), JSON.stringify({ worker: 'dell', at: new Date().toISOString() }));

  const o = Q.overview(spool, 90e3, now);
  const byName = Object.fromEntries(o.workers.map((w) => [w.name, w]));
  assert.strictEqual(byName.dell.alive, true);
  assert.strictEqual(byName.dell.ageSec, 1);
  assert.deepStrictEqual(byName.dell.progress, { frame: 120, total: 480 });
  assert.strictEqual(byName.dell.gpu, 64);
  assert.strictEqual(byName.lama.alive, false);
  assert.strictEqual(byName.lama.gpu, null);
  const st = Object.fromEntries(o.queue.map((q) => [q.id, q]));
  assert.strictEqual(st[a].state, 'queued');
  assert.strictEqual(st[b].state, 'claimed');
  assert.strictEqual(st[b].worker, 'dell');
  assert.strictEqual(Q.overview(path.join(spool, 'tidak-ada')), null);
});

// ---- tugas jarak jauh selain video ----
const { execFileSync } = require('child_process');
const tgzOf = (dir, relOut, files) => {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tgz-'));
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(stage, f)), { recursive: true }); fs.writeFileSync(path.join(stage, f), body); }
  execFileSync('tar', ['-czf', path.join(dir, 'result.tgz'), '-C', stage, relOut]);
  return stage;
};
const doneTgz = (dir, extra = {}) => {
  const f = path.join(dir, 'result.tgz');
  fs.writeFileSync(path.join(dir, 'done.json'), JSON.stringify({ result: 'tgz', bytes: fs.statSync(f).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'), seconds: 5, worker: 'dell', exitCode: 0, log: 'ok', ...extra }));
};

test('still: hasil tgz diekstrak ke folder film, request membawa task dan params', async () => {
  const { spool, film } = setup(); beat(spool);
  let req;
  fakeWorker(spool, (dir) => { req = JSON.parse(fs.readFileSync(path.join(dir, 'request.json'))); tgzOf(dir, 'stills', { 'stills/t_1.00.jpg': 'jpg1' }); doneTgz(dir); });
  const r = await Q.runRemote({ task: 'still', film, outRel: 'stills', params: { times: ['1'] }, opts: { ...FAST, spool } });
  assert.equal(r.remote, true);
  assert.equal(req.task, 'still'); assert.deepEqual(req.params.times, ['1']);
  assert.equal(fs.readFileSync(path.join(film, 'stills', 't_1.00.jpg'), 'utf8'), 'jpg1');
});

test('readcheck: tanpa file hasil, kode keluar dan log dibawa ke pemanggil', async () => {
  const { spool, film } = setup(); beat(spool);
  fakeWorker(spool, (dir) => fs.writeFileSync(path.join(dir, 'done.json'), JSON.stringify({ result: 'none', seconds: 3, worker: 'dell', exitCode: 1, log: 'teks X terlalu singkat' })));
  const r = await Q.runRemote({ task: 'readcheck', film, params: {}, opts: { ...FAST, spool } });
  assert.equal(r.remote, true); assert.equal(r.exitCode, 1); assert.match(r.log, /terlalu singkat/);
});

test('mux: tanpa film, masukan disalin ke inputs dan hasil mp4 ke out', async () => {
  const { root, spool } = setup(); beat(spool);
  const v = path.join(root, 'v.mp4'), a = path.join(root, 'mix.wav'), out = path.join(root, 'final', 'f.mp4');
  fs.writeFileSync(v, 'v'); fs.writeFileSync(a, 'a');
  let seen;
  fakeWorker(spool, (dir) => { seen = { inputs: fs.readdirSync(path.join(dir, 'inputs')).sort(), film: fs.existsSync(path.join(dir, 'film')) }; finish(dir, 'muxed'); });
  const r = await Q.runRemote({ task: 'mux', out, inputs: { video: v, audio: a }, params: { mux: { fps: '24', grain: '0', videoExt: '.mp4', audioExt: '.wav' } }, opts: { ...FAST, spool } });
  assert.equal(r.remote, true);
  assert.deepEqual(seen, { inputs: ['audio.wav', 'video.mp4'], film: false });
  assert.equal(fs.readFileSync(out, 'utf8'), 'muxed');
});

test('tgz dari laptop dengan path keluar folder atau symlink ditolak, render jatuh ke server', async () => {
  const { spool, film } = setup(); beat(spool);
  const evil = fs.mkdtempSync(path.join(os.tmpdir(), 'evil-'));
  fs.mkdirSync(path.join(evil, 'stills'));
  fs.symlinkSync('/etc/passwd', path.join(evil, 'stills', 'x.jpg'));
  fakeWorker(spool, (dir) => { execFileSync('tar', ['-czf', path.join(dir, 'result.tgz'), '-C', evil, 'stills']); doneTgz(dir); });
  const r = await Q.runRemote({ task: 'still', film, outRel: 'stills', params: { times: ['1'] }, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /tidak diizinkan/);
  assert.ok(!fs.existsSync(path.join(film, 'stills')));
});

test('worker lama (detak tanpa daftar tugas) tidak dipakai untuk tugas selain video', async () => {
  const { spool, film } = setup(); beat(spool, 'dell', {});   // detak lama: hanya { at }
  assert.equal(Q.workerAlive(spool, 90e3), 'dell');
  assert.equal(Q.workerAlive(spool, 90e3, Date.now(), 'still'), null);
  const r = await Q.runRemote({ task: 'still', film, outRel: 'stills', params: { times: ['1'] }, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /belum mengenal tugas still/);
  assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
  fs.writeFileSync(path.join(spool, 'workers', 'dell.json'), JSON.stringify({ at: new Date().toISOString(), tasks: ['video', 'still'] }));
  assert.equal(Q.workerAlive(spool, 90e3, Date.now(), 'still'), 'dell');
});

test('jenis hasil yang tidak cocok dengan tugas ditolak (tgz untuk video)', async () => {
  const { spool, film, out } = setup(); beat(spool);
  fakeWorker(spool, (dir) => { tgzOf(dir, 'stills', { 'stills/a.jpg': 'x' }); doneTgz(dir); });
  const r = await Q.runRemote({ task: 'video', film, out, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /butuh mp4/);
  assert.ok(!fs.existsSync(path.join(film, 'undefined')));
});

test('arsip yang berubah setelah sha256 dicatat ditolak (salinan pribadi dicocokkan)', async () => {
  const { spool, film } = setup(); beat(spool);
  fakeWorker(spool, (dir) => {
    tgzOf(dir, 'stills', { 'stills/a.jpg': 'x' }); doneTgz(dir, { sha256: 'deadbeef'.repeat(8) });
  });
  const r = await Q.runRemote({ task: 'still', film, outRel: 'stills', params: { times: ['1'] }, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.match(r.reason, /tidak utuh|bad|sha256/);
});

test('log dari laptop: path kerja laptop diganti path server; exitCode tak valid jadi 0', async () => {
  const { spool, film } = setup(); beat(spool);
  fakeWorker(spool, (dir) => fs.writeFileSync(path.join(dir, 'done.json'), JSON.stringify({ result: 'none', worker: 'dell', seconds: 1, exitCode: 'x', workDir: '/home/dell/work/abc', log: 'tulis /home/dell/work/abc/film/stills/t_1.0.jpg' })));
  const r = await Q.runRemote({ task: 'readcheck', film, params: {}, opts: { ...FAST, spool } });
  assert.equal(r.log, `tulis ${film}/stills/t_1.0.jpg`); assert.equal(r.exitCode, 0);
});

test('tugas tidak dikenal: jatuh ke server tanpa menyentuh antrean', async () => {
  const { spool, film } = setup(); beat(spool);
  const r = await Q.runRemote({ task: 'constructor', film, opts: { ...FAST, spool } });
  assert.equal(r.remote, false); assert.deepEqual(fs.readdirSync(path.join(spool, 'queue')), []);
});
