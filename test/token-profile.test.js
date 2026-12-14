'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../lib/token-profile');

const tool = (name, input) => ({ name, input });
const evt = (id, tools, usage, extra = {}) => ({
  type: 'assistant',
  message: { id, content: tools.map((t) => ({ type: 'tool_use', name: t.name, input: t.input })), usage: { input_tokens: 10, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, ...usage }, ...extra },
});

test('classifyTurn: alat dipetakan ke ember', () => {
  const c = (t, seen) => P.classifyTurn(t, seen);
  assert.equal(c([tool('Read', { file_path: '/h/lemo-my-styles/orbit-cg/STYLE.md' })]), 'baca-gaya');
  assert.equal(c([tool('Skill', { skill: 'lemo-opuscar' })]), 'baca-gaya');
  assert.equal(c([tool('Read', { file_path: '/job/02-script.md' })]), 'lain');
  assert.equal(c([tool('Write', { file_path: '/job/TREATMENT.md' })]), 'treatment');
  assert.equal(c([tool('Write', { file_path: '/job/film/props.js' })]), 'dunia');
  assert.equal(c([tool('Write', { file_path: '/job/film/film.js' })]), 'adegan');
  assert.equal(c([tool('Write', { file_path: '/job/film/voice.py' })]), 'suara');
  assert.equal(c([tool('Bash', { command: 'node /app/scripts/jarak-jauh.mjs video film --fps 24' })]), 'render');
  assert.equal(c([tool('Bash', { command: 'node core/render/video.mjs film' })]), 'lewat-pintu');
  assert.equal(c([tool('Bash', { command: 'sh core/render/mux.sh a b c' })]), 'lewat-pintu');
  assert.equal(c([tool('Bash', { command: 'cat core/render/mux.sh' })]), 'render');   // membaca skrip bukan melewati pintu
  assert.equal(c([tool('Bash', { command: 'python3 audio.py' })]), 'suara');
  assert.equal(c([]), 'lain');
});

test('classifyTurn: berkas yang ditulis lewat Bash dikenali (agen jarang memakai alat Write)', () => {
  const c = (command, seen) => P.classifyTurn([tool('Bash', { command })], seen);
  assert.equal(c("cat > props.js <<'EOF'\nexport const a = 1\nEOF"), 'dunia');
  assert.equal(c("cat > film.js <<'EOF'\n..."), 'adegan');
  assert.equal(c("cat > TREATMENT.md <<'EOF'\n..."), 'treatment');
  assert.equal(c("cat > lines.json <<'EOF'\n[...]"), 'suara');
  assert.equal(c('cd /job && cat > engine/cg.js <<EOF'), 'dunia');
  assert.equal(c('echo "x" > main.js'), 'adegan');
  assert.equal(c('ls && cat 01-ide.md'), 'lain');
  const seen = new Map();
  assert.deepEqual([c('cat > film.js <<EOF', seen), c('cat > film.js <<EOF', seen), c('cat > film.js <<EOF', seen)], ['adegan', 'adegan', 'perbaikan']);
});

test('classifyTurn: periksa hasil, cari gaya lewat Bash, render tetap render', () => {
  const c = (command) => P.classifyTurn([tool('Bash', { command })]);
  assert.equal(c('ffprobe -v error -show_entries format=duration final.mp4'), 'cek-hasil');
  assert.equal(c('mkdir -p qc && ffmpeg -v error -y -i final.mp4 -vf fps=1 qc/f_%03d.jpg'), 'cek-hasil');
  assert.equal(c('node --check film.js'), 'cek-hasil');
  assert.equal(c('find / -ipath "*lemo*" -iname "*orbit*" 2>/dev/null | head'), 'baca-gaya');
  assert.equal(c('cat ~/lemo-my-styles/orbit-mix/STYLE.md | head -80'), 'baca-gaya');
  assert.equal(c('cd ~/lemo-my-styles/orbit-mix/demo; cat engine/cg.js props.js'), 'baca-gaya');
  assert.equal(c('time node scripts/jarak-jauh.mjs still . 0 1.5 --size 1080x1920'), 'render');
  assert.equal(c('sh build.sh'), 'render');
});

test('classifyTurn: giliran campuran memakai prioritas, edit ke-3 file yang sama = perbaikan', () => {
  assert.equal(P.classifyTurn([tool('Read', { file_path: 'STYLE.md' }), tool('Write', { file_path: 'props.js' })]), 'dunia');
  const seen = new Map();
  const edit = () => P.classifyTurn([tool('Edit', { file_path: '/job/film.js' })], seen);
  assert.deepEqual([edit(), edit(), edit(), edit()], ['adegan', 'adegan', 'perbaikan', 'perbaikan']);
});

test('tracker: dedupe pesan yang sama, usage terakhir, alat digabung', () => {
  const t = P.createTurnTracker();
  t.add(evt('m1', [tool('Read', { file_path: 'STYLE.md' })], { output_tokens: 50 }));
  t.add(evt('m1', [tool('Write', { file_path: 'props.js' })], { output_tokens: 200 }));
  t.add({ type: 'user' });
  t.add(evt('m2', [tool('Edit', { file_path: 'film.js' })], {}));
  const turns = t.turns();
  assert.equal(turns.length, 2);
  assert.equal(turns[0].tools.length, 2);
  assert.equal(turns[0].usage.out, 200);
});

test('profile: biaya ember berjumlah sama dengan biaya sesi', () => {
  const t = P.createTurnTracker();
  t.add(evt('a', [tool('Read', { file_path: 'STYLE.md' })], { output_tokens: 20 }));
  t.add(evt('b', [tool('Write', { file_path: 'props.js' })], { output_tokens: 4000 }));
  t.add(evt('c', [tool('Bash', { command: 'node jarak-jauh.mjs video f' })], { output_tokens: 10 }));
  const p = t.profile(2);
  const sum = Object.values(p.buckets).reduce((s, b) => s + b.cost, 0);
  assert.ok(Math.abs(sum - 2) < 0.001, `jumlah ${sum}`);
  assert.equal(p.turns, 3);
  assert.ok(p.buckets.dunia.cost > p.buckets['baca-gaya'].cost);
  assert.equal(P.createTurnTracker().profile(1).turns, 0);
  assert.deepEqual(P.createTurnTracker().profile(1).buckets, {});
});

const sess = (n, buckets, extra = {}) => ({ kind: 'stage', stage: 'production', divisionId: 'd1', jobId: `j${n}`, title: `Ep ${n}`, endedAt: n, costUsd: 1, ok: true, profile: { turns: 10, buckets }, ...extra });
const B = (cost, turns = 5) => ({ turns, out: 0, in: 0, cw: 0, cr: 0, cost });

test('report: null tanpa data; abaikan divisi lain, tahap lain, sesi lama tanpa profil', () => {
  assert.equal(P.report([], 'd1'), null);
  const s = [sess(1, { dunia: B(1) }, { divisionId: 'd2' }), sess(2, { dunia: B(1) }, { stage: 'script' }), sess(3, { dunia: B(1) }, { profile: undefined })];
  assert.equal(P.report(s, 'd1'), null);
});

test('report: episode berurutan, porsi, 3 terboros; saran dunia hanya setelah 3 episode', () => {
  const heavy = { dunia: B(6), adegan: B(2), 'baca-gaya': B(1), render: B(1) };
  const two = P.report([sess(1, heavy), sess(2, heavy)], 'd1');
  assert.equal(two.advice.some((a) => a.bucket === 'dunia'), false);
  const three = P.report([sess(3, heavy), sess(1, heavy), sess(2, heavy)], 'd1');
  assert.deepEqual(three.episodes.map((e) => e.jobId), ['j1', 'j2', 'j3']);
  assert.equal(three.episodes[2].buckets.dunia.share, 0.6);
  assert.deepEqual(three.top.map((t) => t.bucket), ['dunia', 'adegan', 'baca-gaya']);
  assert.ok(three.advice.some((a) => a.bucket === 'dunia' && /3 episode/.test(a.text)));
});

test('report: saran perbaikan, render polling, lewat-pintu; episode ringan tanpa saran', () => {
  const r = P.report([sess(1, { perbaikan: B(3), adegan: B(5), render: B(1, 20), 'lewat-pintu': B(0.1, 2) }, { profile: { turns: 10, polls: 4, buckets: { perbaikan: B(3), adegan: B(5), render: B(1, 20), 'lewat-pintu': B(0.1, 2) } } })], 'd1');
  assert.deepEqual(r.advice.map((a) => a.bucket).sort(), ['lewat-pintu', 'perbaikan', 'render']);
  assert.deepEqual(P.report([sess(1, { adegan: B(5), render: B(1, 3) })], 'd1').advice, []);
  // banyak giliran render tanpa polling (loop still, lembar kontak, tambal) bukan alasan untuk saran polling
  assert.deepEqual(P.report([sess(1, { adegan: B(5), render: B(1, 25) })], 'd1').advice, []);
});

test('report: hanya limit episode terakhir, tetapi count menghitung semuanya', () => {
  const s = Array.from({ length: 12 }, (_, i) => sess(i + 1, { adegan: B(1) }));
  const r = P.report(s, 'd1', { limit: 5 });
  assert.equal(r.episodes.length, 5); assert.equal(r.count, 12); assert.equal(r.episodes[0].jobId, 'j8');
});

test('runner simulasi: sesi Studio membawa profil yang berjumlah sama dengan biayanya', async () => {
  const os = require('os'); const fs = require('fs'); const path = require('path');
  const { createMockRunner } = require('../lib/runner');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-'));
  const run = createMockRunner({ mockSpeed: 1000 });
  const res = await run({ stage: 'production', cwd, onActivity() {}, job: { id: 'j', title: 'T', topic: 'x' }, division: { name: 'D', format: '9:16', duration: 30 } }).promise;
  const p = res.usage.profile;
  assert.ok(p && p.turns === 10);
  const sum = Object.values(p.buckets).reduce((s, b) => s + b.cost, 0);
  assert.ok(Math.abs(sum - res.usage.costUsd) < 0.001);
  assert.ok(p.buckets.perbaikan && p.buckets.dunia && p.buckets.render);
  const script = await run({ stage: 'script', cwd, onActivity() {}, job: { id: 'j', title: 'T', topic: 'x' }, division: { name: 'D' } }).promise;
  assert.equal(script.usage.profile, undefined);
});

test('report: percobaan ulang pada job yang sama digabung; job yang tidak pernah berhasil tidak dihitung', () => {
  const heavy = { dunia: B(6), adegan: B(2) };
  const s = [
    sess(1, heavy), sess(2, heavy),
    sess(3, { dunia: B(1) }, { jobId: 'j3', ok: false, endedAt: 3 }),   // gagal lalu diulang
    sess(4, heavy, { jobId: 'j3', endedAt: 4 }),
    sess(5, { dunia: B(1) }, { jobId: 'j9', ok: false, endedAt: 5 }),   // tidak pernah berhasil
  ];
  const r = P.report(s, 'd1');
  assert.equal(r.count, 3);
  assert.deepEqual(r.episodes.map((e) => e.jobId), ['j1', 'j2', 'j3']);
  assert.equal(r.episodes[2].costUsd, 2);
  assert.equal(r.episodes[2].buckets.dunia.cost, 7);
});

test('classifyTurn: berkas yang ditulis lewat skrip Python di Bash dikenali sebagai penulisan (dan perbaikan bila berulang)', () => {
  const c = (command, seen) => P.classifyTurn([tool('Bash', { command })], seen);
  const patch = "python3 - <<'EOF'\ns=open('film.js').read()\ns=s.replace('a','b')\nopen('film.js','w').write(s)\nEOF";
  const seen = new Map();
  assert.equal(c(patch, seen), 'adegan');
  assert.equal(c(patch, seen), 'adegan');
  assert.equal(c(patch, seen), 'perbaikan');                     // ke-3 pada berkas yang sama
  assert.equal(c("python3 -c \"open('actors.js', 'w').write('x')\""), 'dunia');
  assert.equal(c("python3 -c \"from pathlib import Path; Path('TREATMENT.md').write_text('x')\""), 'treatment');
  assert.equal(c("python3 -c \"print(open('film.js').read()[:80])\""), 'lain');   // hanya membaca
});

test('classifyTurn: membaca gambar hasil (lembar kontak, still) adalah cek-hasil', () => {
  const c = (file) => P.classifyTurn([tool('Read', { file_path: file })]);
  assert.equal(c('/job/stills/sheet3.jpg'), 'cek-hasil');
  assert.equal(c('/job/qc/contact.jpg'), 'cek-hasil');
  assert.equal(c('/job/02-script.md'), 'lain');
});

test('profileTurns: polls menghitung giliran dengan sleep atau loop tunggu, bukan perintah panjang tunggal', () => {
  const u = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 1 };
  const tr = P.createTurnTracker();
  const cmds = ['sleep 30; ls out', 'until [ -f out/final.mp4 ]; do sleep 5; done', 'node jarak-jauh.mjs video film --fps 24', 'tail -f log.txt'];
  cmds.forEach((command, i) => tr.add(evt(`m${i}`, [tool('Bash', { command })], u)));
  assert.equal(tr.profile(1).polls, 3);
});

test('classifyTurn: tambalan Python dengan nama berkas di variabel dikenali; membaca lewat variabel bukan penulisan', () => {
  const c = (command, seen) => P.classifyTurn([tool('Bash', { command })], seen);
  const patch = "python3 - <<'E'\np='film/film.js'; s=open(p).read()\ns=s.replace('a','b')\nopen(p,'w').write(s)\nE";
  const seen = new Map();
  assert.equal(c(patch, seen), 'adegan');
  assert.equal(c(patch, seen), 'adegan');
  assert.equal(c(patch, seen), 'perbaikan');
  assert.equal(c("python3 -c \"p='film/film.js'; print(open(p).read()[:50])\""), 'lain');
  assert.equal(c("python3 - <<'E'\np='film/actors.js'; s=open(p).read()\nwith open(p, 'w') as f: f.write(s)\nE"), 'dunia');
});
