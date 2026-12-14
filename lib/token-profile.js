'use strict';
// Analisis token per bagian pekerjaan agen. Satu sesi Studio adalah satu sesi Claude yang sangat panjang; modul ini memecahnya
// per giliran agen ke "ember" (baca gaya, bangun dunia, tulis adegan, render, perbaikan, ...) supaya terlihat bagian mana
// yang paling boros. Murni: tanpa I/O. Dipakai runner (mengumpulkan), orchestrator (menyimpan di record sesi) dan server (laporan).

const BUCKETS = ['lewat-pintu', 'perbaikan', 'render', 'cek-hasil', 'suara', 'dunia', 'adegan', 'treatment', 'baca-gaya', 'lain'];
// Bobot harga relatif per jenis token (harga API Claude: keluaran 5x masukan, tulis cache 1.25x, baca cache 0.1x).
// Dipakai hanya untuk membagi biaya sesi yang sudah dilaporkan Claude Code, jadi tidak ada tabel harga yang bisa basi.
const WEIGHT = { in: 1, out: 5, cw: 1.25, cr: 0.1 };

// Hanya perintah yang benar-benar menjalankan skrip (node/sh/bash ...), bukan `cat core/render/mux.sh`.
const RAW_RENDER = /\b(node|sh|bash)\s+(-\S+\s+)*\S*(core\/render\/(video|still|events|readcheck)\.mjs|mux\.sh)/;
const REMOTE = /jarak-jauh\.mjs/;
const RENDERISH = /core\/render|video\.mjs|build\.sh|playwright/i;
// Memeriksa hasil (cuplikan, durasi, transkripsi): bukan render, tetapi juga bukan menulis aset.
const CHECKISH = /\b(ffmpeg|ffprobe|whisper)\b|node --check|--selftest/i;
const AUDIOISH = /tts|elevenlabs|audio\.py|voice\.py|lines\.json|\.(wav|mp3|flac)\b/i;
// Mencari/membaca dokumen gaya lewat Bash (agen sering memakai `find` atau `cat` bukan alat Read).
const STYLE_WORDS = /lemo|orbit|\.claude\/plugins|STYLE\.md|DIRECTOR\.md|TECHNIQUE\.md|AGENTS\.md|ACTORS\.md/i;
const READ_VERB = /\b(find|grep|ls|cat|sed|head|tail|wc)\b/;
// Berkas yang ditulis lewat Bash: `cat > f <<EOF`, `tee f`, `> f`, `sed -i ... f`, `cp ... f`.
const BASH_WRITE = /(?:\btee\s+(?:-a\s+)?|(?:^|[^>\d&-])>{1,2}\s*|\bsed\s+-i\S*\s+(?:'[^']*'|"[^"]*"|\S+)\s+)([\w./~-]+\.(?:json|mjs|js|html|css|py|sh|md))(?![\w.-])/g;
// Berkas yang ditulis lewat skrip Python di dalam Bash: `open('f.js', 'w')` dan `Path('f.js').write_text(...)`.
const PY_WRITE = /\bopen\(\s*(['"])([\w./~-]+\.(?:json|mjs|js|html|css|py|sh|md))\1\s*,\s*['"][wax]|(?:Path\(\s*)?(['"])([\w./~-]+\.(?:json|mjs|js|html|css|py|sh|md))\3\s*\)\.write_text\(/g;
// Penulisan lewat variabel: `p='film/film.js'; ... open(p, 'w')`. Bila ada open(<variabel>, 'w'), nama berkas diambil dari
// tugas string `x = 'f.js'` pada perintah yang sama.
const PY_WRITE_VAR = /\bopen\(\s*[A-Za-z_]\w*\s*,\s*['"][wax]/;
const PY_ASSIGN = /\b[A-Za-z_]\w*\s*=\s*(['"])([\w./~-]+\.(?:json|mjs|js|html|css|py|sh|md))\1/g;
// Mengintip hasil render: gambar (lembar kontak, still, strip frame).
const IMAGE_FILE = /\.(jpe?g|png|webp)$/i;
// Menunggu dengan polling: tidur lalu cek lagi. Satu perintah panjang dengan timeout besar bukan polling.
const POLL = /\bsleep\s+\d|\buntil\b[^\n]*;\s*do\b|\bwhile\b[^\n]*sleep|\btail\s+-f\b/;
const STYLE_DOC = /(STYLE|ACTORS|DIRECTOR|TECHNIQUE|DEMO|CHANGES)\.md|lemo-opuscar|lemo-my-styles|\/skills?\//i;
const WORLD_FILE = /(props|world|actors|cast|engine|kit)[^/]*\.(js|mjs|json)$|(^|\/)(engine|worlds?)\//i;
const SCENE_FILE = /(film|main|scene|timeline|index)[^/]*\.(js|mjs|html)$/i;
const WRITES = new Set(['Write', 'Edit', 'MultiEdit']);

const target = (t) => String((t && t.input && (t.input.file_path || t.input.path || t.input.pattern || t.input.command)) || '');

// Ember untuk satu penulisan berkas. Berkas yang sama ditulis ke-3 kali atau lebih = perbaikan berulang.
function writeBucket(file, seen) {
  const n = seen.get(file) || 0;
  seen.set(file, n + 1);
  if (n >= 2) return 'perbaikan';
  if (/TREATMENT\.md$/i.test(file)) return 'treatment';
  if (AUDIOISH.test(file)) return 'suara';
  if (WORLD_FILE.test(file)) return 'dunia';
  if (SCENE_FILE.test(file) || /\.(js|mjs|html|css)$/i.test(file)) return 'adegan';
  return 'lain';
}

// Ember satu giliran dari alat yang dipakainya. seen: hitungan penulisan per file di sesi ini (untuk mengenali perbaikan berulang).
function classifyTurn(tools, seen = new Map()) {
  const found = new Set();
  for (const t of tools) {
    const x = target(t);
    if (t.name === 'Bash') {
      const writes = [...x.matchAll(BASH_WRITE)].map((m) => m[1]).concat([...x.matchAll(PY_WRITE)].map((m) => m[2] || m[4]));
      if (PY_WRITE_VAR.test(x)) for (const m of x.matchAll(PY_ASSIGN)) writes.push(m[2]);
      for (const f of writes) found.add(writeBucket(f, seen));
      if (RAW_RENDER.test(x) && !REMOTE.test(x)) found.add('lewat-pintu');
      else if (REMOTE.test(x) || RENDERISH.test(x)) found.add('render');
      else if (CHECKISH.test(x)) found.add('cek-hasil');
      else if (!writes.length && AUDIOISH.test(x)) found.add('suara');
      else if (!writes.length && READ_VERB.test(x) && STYLE_WORDS.test(x)) found.add('baca-gaya');
    } else if (WRITES.has(t.name)) {
      found.add(writeBucket(x, seen));
    } else if (['Read', 'Glob', 'Grep', 'Skill'].includes(t.name)) {
      found.add(STYLE_DOC.test(x) || t.name === 'Skill' ? 'baca-gaya' : t.name === 'Read' && IMAGE_FILE.test(x) ? 'cek-hasil' : 'lain');
    }
  }
  return BUCKETS.find((b) => found.has(b)) || 'lain';
}

// Giliran yang memakai polling (tidur lalu cek lagi).
const isPoll = (tools) => tools.some((t) => t.name === 'Bash' && POLL.test(target(t)));

const num = (v) => Math.max(0, Number(v) || 0);
const weightOf = (u) => u.in * WEIGHT.in + u.out * WEIGHT.out + u.cw * WEIGHT.cw + u.cr * WEIGHT.cr;

// Pengumpul giliran dari event stream-json. Satu pesan asisten bisa tiba sebagai beberapa event (satu per blok isi) dengan
// message.id sama dan usage yang berulang: dedupe per id, pakai usage terakhir, gabungkan alatnya.
function createTurnTracker() {
  const byId = new Map();
  const order = [];
  return {
    add(evt) {
      if (!evt || evt.type !== 'assistant' || !evt.message) return;
      const m = evt.message;
      const id = m.id || `anon-${order.length}`;
      let turn = byId.get(id);
      if (!turn) { turn = { tools: [], usage: null }; byId.set(id, turn); order.push(id); }
      for (const c of Array.isArray(m.content) ? m.content : []) if (c.type === 'tool_use') turn.tools.push({ name: c.name, input: c.input || {} });
      if (m.usage) turn.usage = { in: num(m.usage.input_tokens), out: num(m.usage.output_tokens), cw: num(m.usage.cache_creation_input_tokens), cr: num(m.usage.cache_read_input_tokens) };
    },
    turns() { return order.map((id) => byId.get(id)); },
    // costUsd: biaya sesi dari Claude Code; dibagi ke ember berbanding bobot token. Tanpa biaya, cost = 0.
    profile(costUsd = 0) { return profileTurns(this.turns(), costUsd); },
  };
}

function profileTurns(turns, costUsd = 0) {
  const seen = new Map();
  const acc = {};
  let total = 0;
  let polls = 0;
  for (const t of turns) {
    if (!t.usage) continue;
    if (isPoll(t.tools)) polls++;
    const b = classifyTurn(t.tools, seen);
    const a = (acc[b] = acc[b] || { turns: 0, in: 0, out: 0, cw: 0, cr: 0, w: 0 });
    a.turns++; a.in += t.usage.in; a.out += t.usage.out; a.cw += t.usage.cw; a.cr += t.usage.cr;
    const w = weightOf(t.usage);
    a.w += w; total += w;
  }
  const buckets = {};
  for (const [b, a] of Object.entries(acc)) {
    buckets[b] = { turns: a.turns, in: a.in, out: a.out, cw: a.cw, cr: a.cr, cost: total > 0 ? Number(((costUsd * a.w) / total).toFixed(4)) : 0 };
  }
  return { turns: Object.values(acc).reduce((s, a) => s + a.turns, 0), polls, buckets };
}

// Ambang saran. Angka bisa disetel setelah ada data nyata.
const T = { dunia: 0.3, perbaikan: 0.2, bacaGaya: 0.25, polls: 3, minEpisodes: 3 };

function advise(latest, n) {
  const out = [];
  const share = (b) => (latest.buckets[b] ? latest.buckets[b].share : 0);
  const turns = (b) => (latest.buckets[b] ? latest.buckets[b].turns : 0);
  if (turns('lewat-pintu') > 0) out.push({ bucket: 'lewat-pintu', text: `Agen memanggil skrip core/render langsung ${turns('lewat-pintu')} kali, melewati laptop render. Perjelas aturan di prompt atau periksa build.sh gaya.` });
  if (n >= T.minEpisodes && share('dunia') > T.dunia) out.push({ bucket: 'dunia', text: `Membangun dunia masih ${Math.round(share('dunia') * 100)}% biaya Studio setelah ${n} episode: kit dunia divisi ini belum dipakai ulang.` });
  if (share('perbaikan') > T.perbaikan) out.push({ bucket: 'perbaikan', text: `Perbaikan berulang ${Math.round(share('perbaikan') * 100)}% biaya: file yang sama diedit tiga kali atau lebih. Tambahkan contoh atau pedoman yang mencegah kesalahan itu.` });
  if (latest.polls >= T.polls) out.push({ bucket: 'render', text: `${latest.polls} giliran dipakai untuk menunggu dengan sleep atau loop. Jalankan render sebagai satu perintah Bash dengan timeout besar.` });
  if (share('baca-gaya') > T.bacaGaya) out.push({ bucket: 'baca-gaya', text: `Membaca dokumen gaya ${Math.round(share('baca-gaya') * 100)}% biaya: ringkas STYLE.md atau sediakan daftar API satu halaman.` });
  return out;
}

// Satu episode = satu job. Percobaan ulang dan sesi gagal pada job yang sama dijumlahkan (biayanya memang terpakai), dan
// job yang tidak pernah berhasil tidak dihitung sebagai episode.
function mergeByJob(list) {
  const by = new Map();
  for (const s of list) {
    const key = s.jobId || s.id;
    const m = by.get(key);
    if (!m) { by.set(key, { ...s, ok: s.ok !== false, profile: { turns: s.profile.turns, polls: s.profile.polls || 0, buckets: structuredClone(s.profile.buckets) } }); continue; }
    m.costUsd = (m.costUsd || 0) + (s.costUsd || 0);
    m.endedAt = Math.max(m.endedAt, s.endedAt);
    m.ok = m.ok || s.ok !== false;
    m.profile.turns += s.profile.turns;
    m.profile.polls += s.profile.polls || 0;
    for (const [k, b] of Object.entries(s.profile.buckets)) {
      const t = (m.profile.buckets[k] = m.profile.buckets[k] || { turns: 0, in: 0, out: 0, cw: 0, cr: 0, cost: 0 });
      for (const f of ['turns', 'in', 'out', 'cw', 'cr', 'cost']) t[f] += b[f] || 0;
    }
  }
  return [...by.values()].filter((e) => e.ok);
}

/**
 * Laporan Studio satu divisi dari daftar sesi (store.data.sessions). Hanya sesi tahap production yang punya profil.
 * @returns {{ count: number, episodes: object[], top: object[], advice: object[] }|null} null bila belum ada data
 */
function report(sessions, divisionId, { limit = 10 } = {}) {
  const all = mergeByJob(sessions.filter((s) => s.kind === 'stage' && s.stage === 'production' && s.divisionId === divisionId && s.profile && s.profile.buckets));
  if (!all.length) return null;
  all.sort((a, b) => a.endedAt - b.endedAt);
  const episodes = all.slice(-limit).map((s) => {
    const raw = s.profile.buckets;
    const sum = Object.values(raw).reduce((x, b) => x + b.cost, 0);
    const buckets = Object.fromEntries(Object.entries(raw).map(([k, b]) => [k, { turns: b.turns, out: b.out, cost: b.cost, share: sum > 0 ? Number((b.cost / sum).toFixed(3)) : 0 }]));
    return { jobId: s.jobId, title: s.title || '', endedAt: s.endedAt, ok: s.ok !== false, costUsd: s.costUsd || 0, turns: s.profile.turns, polls: s.profile.polls || 0, buckets };
  });
  const latest = episodes[episodes.length - 1];
  const top = Object.entries(latest.buckets).sort((a, b) => b[1].cost - a[1].cost).slice(0, 3).map(([bucket, b]) => ({ bucket, ...b }));
  return { count: all.length, episodes, top, advice: advise(latest, all.length) };
}

module.exports = { BUCKETS, createTurnTracker, classifyTurn, profileTurns, report };
