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
const beat = (spool, name = 'dell') => fs.writeFileSync(path.join(spool, 'workers', `${name}.json`), JSON.stringify({ at: new Date().toISOString() }));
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
