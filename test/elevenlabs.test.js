'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createElevenLabs, limiter } = require('../lib/elevenlabs');

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, opts) => {
    calls.push({ url, opts, body: opts.body ? JSON.parse(opts.body) : null });
    const { status = 200, json, bin } = handler(url, opts);
    return {
      ok: status < 300,
      status,
      json: async () => json,
      text: async () => JSON.stringify(json || {}),
      arrayBuffer: async () => bin || new ArrayBuffer(4),
    };
  };
  return { impl, calls };
}

test('tanpa kunci: permintaan ditolak 503 dengan pesan jelas', async () => {
  const el = createElevenLabs({});
  assert.strictEqual(el.enabled, false);
  await assert.rejects(el.listVoices(), (e) => e.status === 503 && /ELEVENLABS_API_KEY/.test(e.message));
});

test('daftar suara memakai /v2/voices dan memetakan field', async () => {
  const f = fakeFetch(() => ({ json: { voices: [{ voice_id: 'abcDEF12345', name: 'Budi', category: 'generated', preview_url: 'https://x' }] } }));
  const el = createElevenLabs({ apiKey: 'k', fetchImpl: f.impl });
  const list = await el.listVoices('budi');
  assert.match(f.calls[0].url, /\/v2\/voices\?.*search=budi/);
  assert.strictEqual(f.calls[0].opts.headers['xi-api-key'], 'k');
  assert.deepStrictEqual(list[0], { voiceId: 'abcDEF12345', name: 'Budi', category: 'generated', description: '', previewUrl: 'https://x' });
});

test('casting: teks pendek ditolak, teks kosong memakai auto_generate_text, model v3 dipetakan', async () => {
  const f = fakeFetch(() => ({ json: { text: 't', previews: [{ generated_voice_id: 'g1', audio_base_64: 'AA', media_type: 'audio/mpeg', duration_secs: 3 }] } }));
  const el = createElevenLabs({ apiKey: 'k', fetchImpl: f.impl });
  const persona = 'Pria 50-an, suara berat dan hangat, tempo pelan';
  await assert.rejects(el.design({ persona, text: 'terlalu pendek' }), /minimal 100/);
  await assert.rejects(el.design({ persona: 'pendek' }), /minimal 20/);
  const out = await el.design({ persona, model: 'eleven_v3' });
  assert.strictEqual(f.calls[0].body.auto_generate_text, true);
  assert.strictEqual(f.calls[0].body.model_id, 'eleven_ttv_v3');
  assert.deepStrictEqual(out.previews[0], { generatedVoiceId: 'g1', audio: 'AA', mediaType: 'audio/mpeg', durationSecs: 3 });
});

test('simpan suara hasil casting mengirim voice_name, voice_description, generated_voice_id', async () => {
  const f = fakeFetch(() => ({ json: { voice_id: 'NewVoice12345' } }));
  const el = createElevenLabs({ apiKey: 'k', fetchImpl: f.impl });
  const out = await el.create({ generatedVoiceId: 'g1', name: 'Pak Dalang', persona: 'berat', rejectedIds: ['g2', 'g3'] });
  assert.strictEqual(out.voiceId, 'NewVoice12345');
  assert.deepStrictEqual(
    { n: f.calls[0].body.voice_name, d: f.calls[0].body.voice_description, g: f.calls[0].body.generated_voice_id, r: f.calls[0].body.played_not_selected_voice_ids },
    { n: 'Pak Dalang', d: 'berat', g: 'g1', r: ['g2', 'g3'] },
  );
});

test('error API diterjemahkan: 401 kunci ditolak, 422 menyebut detail', async () => {
  let el = createElevenLabs({ apiKey: 'k', fetchImpl: fakeFetch(() => ({ status: 401, json: {} })).impl });
  await assert.rejects(el.listVoices(), /Kunci ElevenLabs ditolak/);
  el = createElevenLabs({ apiKey: 'k', fetchImpl: fakeFetch(() => ({ status: 422, json: { detail: [{ msg: 'text too short' }] } })).impl });
  await assert.rejects(el.preview({ voiceId: 'abcDEF12345', text: 'Halo' }), /text too short/);
});

test('401 karena izin kurang menyebut nama izin di dashboard', async () => {
  const body = { detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission voice_generation to execute this operation.' } };
  const el = createElevenLabs({ apiKey: 'k', fetchImpl: fakeFetch(() => ({ status: 401, json: body })).impl });
  await assert.rejects(el.design({ persona: 'Pria 50-an, suara berat dan hangat' }), /belum punya izin Voice Generation/);
});

test('contoh suara menolak voice ID aneh sebelum memanggil API', async () => {
  const f = fakeFetch(() => ({}));
  const el = createElevenLabs({ apiKey: 'k', fetchImpl: f.impl });
  await assert.rejects(el.preview({ voiceId: '../../v1/user', text: 'Halo' }), /Voice ID tidak valid/);
  assert.strictEqual(f.calls.length, 0);
});

test('batas panggilan per menit', () => {
  const check = limiter(2);
  check(1000);
  check(1001);
  assert.throws(() => check(1002), (e) => e.status === 429);
  check(70000);
});

test('mode simulasi bekerja tanpa kunci', async () => {
  const el = createElevenLabs({ mock: true });
  assert.strictEqual(el.enabled, true);
  assert.strictEqual((await el.design({ persona: 'Narator ceria untuk anak-anak' })).previews.length, 3);
  assert.ok((await el.create({ generatedVoiceId: 'mock-gen-1', name: 'Kak' })).voiceId);
});
