'use strict';
// Klien ElevenLabs di server untuk form pemeran: daftar suara, contoh suara, dan casting (Voice Design).
// Kunci API tidak pernah dikirim ke browser. Mode simulasi mengembalikan data tiruan yang jelas berlabel.
const API = 'https://api.elevenlabs.io';
const PREVIEW_MAX = 200;
const DESIGN_TEXT_MIN = 100; // syarat API: teks contoh casting 100–1000 karakter
const DESIGN_TEXT_MAX = 1000;
const CALLS_PER_MIN = 20;
const VOICE_ID = /^[A-Za-z0-9]{8,40}$/;
const DESIGN_MODELS = { eleven_v3: 'eleven_ttv_v3' };

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, max) => String(v ?? '').trim().slice(0, max);

// ponytail: batas panggilan global per menit di memori; cukup untuk satu CEO, ganti per-sesi bila penggunanya banyak.
function limiter(max = CALLS_PER_MIN) {
  let windowStart = 0;
  let n = 0;
  return (now = Date.now()) => {
    if (now - windowStart > 60000) {
      windowStart = now;
      n = 0;
    }
    if (++n > max) throw fail('Terlalu banyak permintaan suara. Tunggu satu menit.', 429);
  };
}

// Izin kunci ElevenLabs yang dipakai fitur pemeran, dengan nama yang tampil di dashboard ElevenLabs.
const PERMISSION_LABEL = { text_to_speech: 'Text to Speech', voices_read: 'Voices (Read)', voices_write: 'Voices (Write)', voice_generation: 'Voice Generation' };

function apiMessage(status, body) {
  if (status === 401) {
    const perm = (String(body).match(/missing the permission (\w+)/) || [])[1];
    if (perm) return `Kunci ElevenLabs belum punya izin ${PERMISSION_LABEL[perm] || perm}. Tambahkan izin itu di elevenlabs.io (Developers, API Keys, edit kunci), lalu coba lagi.`;
    return 'Kunci ElevenLabs ditolak. Periksa ELEVENLABS_API_KEY di .env kantor.';
  }
  if (status === 402 || /quota/i.test(body)) return 'Kuota karakter ElevenLabs habis.';
  if (status === 404) return 'Voice ID tidak ditemukan di akun ElevenLabs.';
  if (status === 409) return 'ElevenLabs masih membuat contoh sebelumnya. Coba lagi sebentar.';
  let detail = '';
  try {
    const j = JSON.parse(body);
    detail = (j.detail && (j.detail.message || (Array.isArray(j.detail) ? j.detail.map((d) => d.msg).join('; ') : String(j.detail)))) || '';
  } catch {
    detail = body.slice(0, 200);
  }
  return `ElevenLabs menolak permintaan (HTTP ${status})${detail ? `: ${detail}` : ''}`;
}

// WAV hening 1 detik untuk mode simulasi.
function silentWavBase64() {
  const rate = 8000;
  const data = Buffer.alloc(rate * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]).toString('base64');
}

function cleanSettings(s = {}) {
  const num = (v, min, max, def) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : def);
  return {
    stability: num(s.stability, 0, 1, 0.5),
    similarity_boost: num(s.similarity, 0, 1, 0.75),
    style: num(s.style, 0, 1, 0),
    speed: num(s.speed, 0.7, 1.2, 1),
    use_speaker_boost: true,
  };
}

/**
 * @param {{ apiKey?: string, mock?: boolean, fetchImpl?: typeof fetch }} opts
 */
function createElevenLabs({ apiKey, mock = false, fetchImpl = globalThis.fetch } = {}) {
  const check = limiter();
  const enabled = mock || !!apiKey;

  async function call(path, { method = 'GET', body, binary = false } = {}) {
    if (!apiKey) throw fail('ELEVENLABS_API_KEY belum diisi di .env kantor.', 503);
    check();
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers: { 'xi-api-key': apiKey, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    // 401 dari ElevenLabs tidak diteruskan sebagai 401: browser membacanya sebagai sesi kantor habis.
    if (!res.ok) throw fail(apiMessage(res.status, await res.text().catch(() => '')), res.status === 402 ? 402 : 502);
    return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
  }

  async function listVoices(search = '') {
    if (mock) return [{ voiceId: 'MockVoice000001', name: 'Suara simulasi', category: 'simulasi', description: 'Hanya untuk mode simulasi', previewUrl: null }];
    const q = new URLSearchParams({ page_size: '100', include_total_count: 'false' });
    if (search) q.set('search', str(search, 60));
    const data = await call(`/v2/voices?${q}`);
    return (data.voices || []).map((v) => ({
      voiceId: v.voice_id,
      name: v.name,
      category: v.category || '',
      description: str(v.description, 200),
      previewUrl: v.preview_url || null,
    }));
  }

  async function preview({ voiceId, model, settings, text }) {
    const id = str(voiceId, 40);
    if (!VOICE_ID.test(id)) throw fail('Voice ID tidak valid');
    const say = str(text, PREVIEW_MAX);
    if (!say) throw fail('Teks contoh wajib diisi');
    if (mock) return { audio: silentWavBase64(), mediaType: 'audio/wav' };
    const audio = await call(`/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`, {
      method: 'POST',
      binary: true,
      body: { text: say, model_id: model || 'eleven_multilingual_v2', voice_settings: cleanSettings(settings) },
    });
    return { audio: audio.toString('base64'), mediaType: 'audio/mpeg' };
  }

  async function design({ persona, text, model }) {
    const description = str(persona, 1000);
    if (description.length < 20) throw fail('Tulis persona minimal 20 karakter: usia, karakter suara, tempo, logat.');
    const sample = str(text, DESIGN_TEXT_MAX);
    if (sample && sample.length < DESIGN_TEXT_MIN) throw fail(`Teks contoh casting minimal ${DESIGN_TEXT_MIN} karakter, atau kosongkan agar dibuat otomatis.`);
    if (mock) {
      return { text: sample || 'Teks contoh simulasi.', previews: [1, 2, 3].map((i) => ({ generatedVoiceId: `mock-gen-${i}`, audio: silentWavBase64(), mediaType: 'audio/wav', durationSecs: 1 })) };
    }
    const data = await call('/v1/text-to-voice/design?output_format=mp3_44100_128', {
      method: 'POST',
      body: {
        voice_description: description,
        model_id: DESIGN_MODELS[model] || 'eleven_multilingual_ttv_v2',
        ...(sample ? { text: sample } : { auto_generate_text: true }),
      },
    });
    return {
      text: data.text,
      previews: (data.previews || []).map((p) => ({ generatedVoiceId: p.generated_voice_id, audio: p.audio_base_64, mediaType: p.media_type || 'audio/mpeg', durationSecs: p.duration_secs })),
    };
  }

  async function create({ generatedVoiceId, name, persona, rejectedIds }) {
    const gid = str(generatedVoiceId, 80);
    if (!/^[\w-]{1,80}$/.test(gid)) throw fail('Pilih salah satu contoh suara dulu');
    const voiceName = str(name, 40);
    if (!voiceName) throw fail('Nama pemeran wajib diisi');
    if (mock) return { voiceId: 'MockVoice000002' };
    const data = await call('/v1/text-to-voice', {
      method: 'POST',
      body: {
        voice_name: voiceName,
        voice_description: str(persona, 1000) || voiceName,
        generated_voice_id: gid,
        labels: { sumber: 'kantor-digital' },
        played_not_selected_voice_ids: (Array.isArray(rejectedIds) ? rejectedIds : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 5),
      },
    });
    return { voiceId: data.voice_id };
  }

  return { enabled, mock, listVoices, preview, design, create };
}

module.exports = { createElevenLabs, limiter };
