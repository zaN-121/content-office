#!/usr/bin/env node
// Suara pemeran ElevenLabs, pengganti core/tts/tts.py Lemo-Opuscar dengan antarmuka yang sama.
//   node tts-elevenlabs.mjs lines.json out_dir
//   lines.json = [{"id": "s01", "text": "...", "speaker": "narator"}, ...]
// Pemeran dibaca dari ./cast.json (ditulis kantor saat tahap Studio) atau CAST_FILE.
// Hasil: out_dir/<id>.wav (24 kHz mono, hening di awal/akhir dipangkas), out_dir/dur.json, out_dir/tts-usage.json.
// Baris yang sama tidak dibayar dua kali: cache di ./.tts-cache. ELEVENLABS_MOCK=1 membuat audio tiruan tanpa API.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const RATE = 24000;
const API = 'https://api.elevenlabs.io/v1/text-to-speech';
const RETRIES = 3;
const SILENCE = 100; // amplitudo int16 ≈ -50 dBFS
const PAD = Math.round(RATE * 0.05);
const SAFE_ID = /^[\w-]{1,64}$/;

const die = (msg) => {
  console.error(`tts-elevenlabs: ${msg}`);
  process.exit(1);
};

function readJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    die(`tidak bisa membaca ${what} (${file}): ${e.message}`);
  }
}

function loadInput(linesFile, castFile) {
  const lines = readJson(linesFile, 'lines.json');
  if (!Array.isArray(lines) || !lines.length) die('lines.json harus berupa daftar baris yang tidak kosong');
  const actors = (readJson(castFile, 'cast.json').actors || []).filter((a) => a.voiceId);
  if (!actors.length) die(`${castFile} tidak berisi pemeran yang punya voiceId`);
  const narrator = actors.find((a) => a.role === 'narator') || actors[0];
  return lines.map((L, i) => {
    if (!L || !SAFE_ID.test(String(L.id))) die(`baris ke-${i + 1}: id harus huruf/angka/_/- (maks. 64)`);
    if (!String(L.text || '').trim()) die(`baris ${L.id}: text kosong`);
    const actor = L.speaker ? actors.find((a) => a.key === L.speaker) : narrator;
    if (!actor) die(`baris ${L.id}: speaker "${L.speaker}" tidak ada di cast.json (tersedia: ${actors.map((a) => a.key).join(', ')})`);
    return { id: String(L.id), text: String(L.text).trim(), actor };
  });
}

// Konteks baris sebelum/sesudah dari pembicara yang sama, supaya intonasi menyambung.
// eleven_v3 tidak mendukung previous_text/next_text.
function withContext(lines) {
  return lines.map((L, i) => {
    if (L.actor.model === 'eleven_v3') return L;
    const same = (j) => lines[j] && lines[j].actor.key === L.actor.key;
    return { ...L, prev: same(i - 1) ? lines[i - 1].text : undefined, next: same(i + 1) ? lines[i + 1].text : undefined };
  });
}

function requestBody(L) {
  const s = L.actor.settings || {};
  return {
    text: L.text,
    model_id: L.actor.model || 'eleven_multilingual_v2',
    voice_settings: { stability: s.stability, similarity_boost: s.similarity, style: s.style, speed: s.speed, use_speaker_boost: true },
    ...(L.prev ? { previous_text: L.prev } : {}),
    ...(L.next ? { next_text: L.next } : {}),
  };
}

function apiError(status, body) {
  if (status === 401) return /missing the permission/.test(body) ? `kunci ElevenLabs belum punya izin yang dibutuhkan: ${body.slice(0, 200)}` : 'kunci ElevenLabs ditolak. Periksa ELEVENLABS_API_KEY di .env kantor.';
  if (status === 402 || /quota/i.test(body)) return 'kuota karakter ElevenLabs habis. Tambah kuota atau tunggu reset bulanan.';
  if (status === 404) return `voice ID tidak ditemukan di akun ElevenLabs. ${body.slice(0, 200)}`;
  return `API ElevenLabs gagal (HTTP ${status}): ${body.slice(0, 300)}`;
}

async function synthesize(L, key) {
  const url = `${API}/${encodeURIComponent(L.actor.voiceId)}?output_format=pcm_${RATE}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/pcm' },
      body: JSON.stringify(requestBody(L)),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const body = await res.text().catch(() => '');
    const retry = (res.status === 429 || res.status >= 500) && attempt < RETRIES;
    if (!retry) die(`baris ${L.id}: ${apiError(res.status, body)}`);
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
}

// Audio tiruan: nada pelan sepanjang ±60 ms per karakter.
function mockPcm(text) {
  const n = Math.round(RATE * Math.max(0.3, text.length * 0.06));
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * 220 * i) / RATE)), i * 2);
  return buf;
}

function trimSilence(pcm) {
  const n = pcm.length >> 1;
  const loud = (i) => Math.abs(pcm.readInt16LE(i * 2)) > SILENCE;
  let a = 0;
  while (a < n && !loud(a)) a++;
  if (a === n) return pcm;
  let b = n - 1;
  while (b > a && !loud(b)) b--;
  return pcm.subarray(Math.max(0, a - PAD) * 2, Math.min(n, b + 1 + PAD) * 2);
}

function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function main() {
  const [linesFile, outDir] = process.argv.slice(2);
  if (!linesFile || !outDir) die('pemakaian: node tts-elevenlabs.mjs lines.json out_dir');
  const mock = process.env.ELEVENLABS_MOCK === '1';
  const key = process.env.ELEVENLABS_API_KEY;
  if (!mock && !key) die('ELEVENLABS_API_KEY belum diisi di .env kantor.');

  const lines = withContext(loadInput(linesFile, process.env.CAST_FILE || 'cast.json'));
  const cacheDir = '.tts-cache';
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  const dur = {};
  const usage = { characters: 0, cachedLines: 0, lines: lines.length, bySpeaker: {} };
  for (const L of lines) {
    const hash = crypto.createHash('sha1').update(JSON.stringify([mock, requestBody(L), L.actor.voiceId])).digest('hex').slice(0, 20);
    const cached = path.join(cacheDir, `${hash}.pcm`);
    let pcm;
    if (fs.existsSync(cached)) {
      pcm = fs.readFileSync(cached);
      usage.cachedLines++;
    } else {
      pcm = mock ? mockPcm(L.text) : await synthesize(L, key);
      fs.writeFileSync(cached, pcm);
      usage.characters += L.text.length;
      usage.bySpeaker[L.actor.key] = (usage.bySpeaker[L.actor.key] || 0) + L.text.length;
    }
    const trimmed = trimSilence(pcm);
    fs.writeFileSync(path.join(outDir, `${L.id}.wav`), wav(trimmed));
    dur[L.id] = Number(((trimmed.length >> 1) / RATE).toFixed(3));
    console.log(`${L.id} [${L.actor.key}] ${dur[L.id]} s`);
  }
  fs.writeFileSync(path.join(outDir, 'dur.json'), JSON.stringify(dur, null, 1));
  fs.writeFileSync(path.join(outDir, 'tts-usage.json'), JSON.stringify(usage, null, 1));
  console.log(`selesai: ${lines.length} baris, ${usage.characters} karakter ditagih, ${usage.cachedLines} dari cache`);
}

main().catch((e) => die(e.message));
