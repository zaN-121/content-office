'use strict';
// Pemeran suara (ElevenLabs) per divisi: 1 narator, opsional beberapa tokoh. Modul murni: tanpa I/O.
const path = require('path');

const MODELS = ['eleven_multilingual_v2', 'eleven_v3', 'eleven_flash_v2_5'];
const DEFAULT_MODEL = MODELS[0];
const MAX_TOKOH = 4;
const KEY = /^[a-z0-9-]{1,32}$/;
const VOICE_ID = /^[A-Za-z0-9]{8,40}$/;
const TTS_SCRIPT = path.join(__dirname, '..', 'scripts', 'tts-elevenlabs.mjs');

// [min, max, bawaan] sesuai rentang voice_settings ElevenLabs.
const SETTINGS = {
  stability: [0, 1, 0.5],
  similarity: [0, 1, 0.75],
  style: [0, 1, 0],
  speed: [0.7, 1.2, 1],
};

// Template awal form per genre. Voice ID diisi CEO (tempel atau casting).
const GENRE_PRESETS = {
  dokumenter: [{ key: 'narator', role: 'narator', name: 'Narator', persona: 'Suara dewasa yang tenang dan berwibawa, tempo sedang, jeda sebelum fakta penting.' }],
  drama: [
    { key: 'narator', role: 'narator', name: 'Narator', persona: 'Pencerita yang hangat, sedikit misterius, menurunkan suara saat ketegangan naik.' },
    { key: 'tokoh-1', role: 'tokoh', name: 'Tokoh 1', persona: 'Tokoh utama: muda, penasaran, emosinya mudah terbaca.' },
    { key: 'tokoh-2', role: 'tokoh', name: 'Tokoh 2', persona: 'Lawan bicara: lebih tua, tenang, menyimpan rahasia.' },
  ],
  horor: [
    { key: 'narator', role: 'narator', name: 'Narator', persona: 'Suara berat dan pelan, nyaris berbisik, jeda panjang sebelum reveal.' },
    { key: 'tokoh-1', role: 'tokoh', name: 'Korban', persona: 'Ketakutan, napas cepat, kalimat pendek.' },
  ],
  anak: [
    { key: 'narator', role: 'narator', name: 'Kak Narator', persona: 'Ceria, ekspresif, tempo sedikit lambat dan artikulasi jelas untuk anak-anak.' },
    { key: 'tokoh-1', role: 'tokoh', name: 'Maskot', persona: 'Maskot lucu bersuara tinggi, suka bertanya.' },
  ],
  berita: [{ key: 'narator', role: 'narator', name: 'Pembawa Fakta', persona: 'Tegas, jelas, cepat, nada penyiar berita.' }],
};

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const str = (v, max) => String(v ?? '').trim().slice(0, max);

function cleanSettings(s = {}) {
  return Object.fromEntries(
    Object.entries(SETTINGS).map(([k, [min, max, def]]) => {
      const n = Number(s[k]);
      return [k, Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def];
    }),
  );
}

/** Validasi daftar pemeran dari input CEO. Mengembalikan array baru; melempar error 400 bila tidak valid. */
function validateCast(input) {
  if (input === undefined || input === null || input === '') return [];
  if (!Array.isArray(input)) throw bad('Pemeran harus berupa daftar');
  const out = input.map((a, i) => {
    const key = str(a && a.key, 32).toLowerCase() || `aktor-${i + 1}`;
    if (!KEY.test(key)) throw bad(`Kunci pemeran "${key}" hanya boleh huruf kecil, angka, dan tanda minus`);
    const role = a.role === 'tokoh' ? 'tokoh' : 'narator';
    const name = str(a.name, 40);
    if (!name) throw bad('Nama pemeran wajib diisi');
    const voiceId = str(a.voiceId, 40);
    if (voiceId && !VOICE_ID.test(voiceId)) throw bad(`Voice ID untuk ${name} tidak valid`);
    const model = MODELS.includes(a.model) ? a.model : DEFAULT_MODEL;
    return { key, role, name, persona: str(a.persona, 400), voiceId, model, settings: cleanSettings(a.settings) };
  });
  if (out.filter((a) => a.role === 'narator').length > 1) throw bad('Hanya boleh ada satu narator');
  if (out.filter((a) => a.role === 'tokoh').length > MAX_TOKOH) throw bad(`Maksimal ${MAX_TOKOH} tokoh`);
  if (new Set(out.map((a) => a.key)).size !== out.length) throw bad('Kunci pemeran tidak boleh kembar');
  if (new Set(out.map((a) => a.name.toUpperCase())).size !== out.length) throw bad('Nama pemeran tidak boleh kembar');
  return out;
}

/** Pemeran yang sudah punya suara. Kosong berarti divisi memakai TTS bawaan Lemo (Kokoro). */
function activeCast(div) {
  return ((div && div.cast) || []).filter((a) => a.voiceId);
}

function castPromptBlock(div) {
  const cast = activeCast(div);
  if (!cast.length) return '';
  return [
    'PEMERAN SUARA TETAP DIVISI INI (tulis dan arahkan sesuai karakter mereka):',
    ...cast.map((a) => `- ${a.name.toUpperCase()} (${a.role}, speaker: ${a.key})${a.persona ? `: ${a.persona}` : ''}`),
  ].join('\n');
}

/** Baris tambahan untuk Penulis: label pembicara bila ada tokoh, tag ekspresi bila model mendukung. */
function scriptCastLines(div) {
  const cast = activeCast(div);
  if (!cast.length) return [];
  const out = [];
  if (cast.some((a) => a.role === 'tokoh')) {
    const names = cast.map((a) => a.name.toUpperCase()).join(', ');
    out.push(`- NARASI ditulis per baris dengan label pembicara, misal "${cast[0].name.toUpperCase()}: ...". Hanya pakai pembicara: ${names}. Tidak semua tokoh wajib muncul; pilih yang dibutuhkan cerita.`);
  } else {
    out.push(`- Seluruh NARASI diucapkan ${cast[0].name}; tulis dengan gaya bicara sesuai karakternya.`);
  }
  if (cast.some((a) => a.model === 'eleven_v3')) {
    out.push('- Boleh menyisipkan tag ekspresi suara dalam kurung siku di NARASI (misal [berbisik], [tertawa], [menghela napas]) seperlunya, maksimal satu per kalimat.');
  }
  return out;
}

/** Instruksi suara untuk Sutradara. null bila divisi tidak punya pemeran aktif (instruksi lama berlaku). */
function productionVoiceLine(div) {
  if (!activeCast(div).length) return null;
  return [
    '- SUARA: jangan pakai Kokoro atau TTS lain. Divisi ini punya pemeran tetap di ./cast.json.',
    '  Tulis lines.json berisi [{"id": "...", "text": "...", "speaker": "<key pemeran>"}] sesuai NARASI dan label pembicara di naskah (tanpa label di text; angka ditulis dengan huruf).',
    `  Jalankan: node "${TTS_SCRIPT}" lines.json out/voice   (hasil: out/voice/<id>.wav dan out/voice/dur.json, format sama seperti tts.py).`,
    '  Lalu tetap periksa setiap baris dengan asr_check.py dan lanjutkan mix seperti biasa. Jika skrip gagal (kunci, kuota), tulis pesannya ke ERROR.md lalu berhenti.',
  ].join('\n');
}

/** Isi cast.json yang ditulis ke folder job (tanpa kunci API). */
function castFileFor(div) {
  return { actors: activeCast(div).map(({ key, role, name, voiceId, model, settings }) => ({ key, role, name, voiceId, model, settings })) };
}

module.exports = { MODELS, GENRE_PRESETS, validateCast, activeCast, castPromptBlock, scriptCastLines, productionVoiceLine, castFileFor, TTS_SCRIPT };
