'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { validateCast, castFileFor, castPromptBlock, scriptCastLines, productionVoiceLine, GENRE_PRESETS } = require('../lib/cast');
const { prompts } = require('../lib/stages');

const VOICE = 'abcDEF1234567890';
const div = { id: 'd1', name: 'Horor', niche: 'cerita seram', language: 'Indonesia', format: '9:16', duration: 45 };
const job = { id: 'j1', topic: 'Rumah kosong' };
const narator = { key: 'narator', role: 'narator', name: 'Pak Dalang', persona: 'berat dan pelan', voiceId: VOICE };

test('validateCast mengisi bawaan dan membatasi pengaturan suara', () => {
  const [a] = validateCast([{ ...narator, settings: { stability: 5, speed: 0.1 } }]);
  assert.strictEqual(a.model, 'eleven_multilingual_v2');
  assert.deepStrictEqual(a.settings, { stability: 1, similarity: 0.75, style: 0, speed: 0.7 });
  assert.deepStrictEqual(validateCast(undefined), []);
});

test('validateCast menolak dua narator, tokoh berlebih, nama kembar, dan voice ID aneh', () => {
  assert.throws(() => validateCast([narator, { ...narator, key: 'n2', name: 'Lain' }]), /satu narator/);
  const tokoh = Array.from({ length: 5 }, (_, i) => ({ key: `t${i}`, role: 'tokoh', name: `T${i}` }));
  assert.throws(() => validateCast(tokoh), /Maksimal 4 tokoh/);
  assert.throws(() => validateCast([narator, { key: 'x', role: 'tokoh', name: 'pak dalang' }]), /kembar/);
  assert.throws(() => validateCast([{ ...narator, voiceId: '../etc' }]), /Voice ID/);
});

test('preset genre lolos validasi', () => {
  for (const [genre, cast] of Object.entries(GENRE_PRESETS)) assert.ok(validateCast(cast).length, genre);
});

test('tanpa voice ID: prompt tetap seperti lama (Kokoro)', () => {
  const d = { ...div, cast: validateCast([{ ...narator, voiceId: '' }]) };
  assert.strictEqual(castPromptBlock(d), '');
  assert.strictEqual(productionVoiceLine(d), null);
  assert.doesNotMatch(prompts.production(d, job, { rules: [] }), /cast\.json/);
  assert.match(prompts.production(d, job, { rules: [] }), /text-to-speech/);
});

test('narator saja: Penulis menulis dengan gaya narator, Sutradara memakai skrip ElevenLabs', () => {
  const d = { ...div, cast: validateCast([narator]) };
  const script = prompts.script(d, job, { rules: [] });
  assert.match(script, /PAK DALANG \(narator, speaker: narator\): berat dan pelan/);
  assert.match(script, /diucapkan Pak Dalang/);
  assert.doesNotMatch(script, /label pembicara/);
  const prod = prompts.production(d, job, { rules: [] });
  assert.match(prod, /tts-elevenlabs\.mjs/);
  assert.match(prod, /jangan pakai Kokoro/);
});

test('narator + tokoh: naskah berlabel pembicara, tag ekspresi hanya untuk eleven_v3', () => {
  const d = { ...div, cast: validateCast([narator, { key: 'sari', role: 'tokoh', name: 'Sari', voiceId: VOICE }]) };
  const lines = scriptCastLines(d).join('\n');
  assert.match(lines, /label pembicara/);
  assert.match(lines, /PAK DALANG, SARI/);
  assert.doesNotMatch(lines, /tag ekspresi/);
  const v3 = { ...d, cast: d.cast.map((a) => ({ ...a, model: 'eleven_v3' })) };
  assert.match(scriptCastLines(v3).join('\n'), /tag ekspresi/);
});

test('cast.json tidak memuat persona atau aktor tanpa suara', () => {
  const d = { ...div, cast: validateCast([narator, { key: 'sari', role: 'tokoh', name: 'Sari' }]) };
  const file = castFileFor(d);
  assert.strictEqual(file.actors.length, 1);
  assert.strictEqual(file.actors[0].persona, undefined);
  assert.strictEqual(file.actors[0].voiceId, VOICE);
});
