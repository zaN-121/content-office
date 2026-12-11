'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { TTS_SCRIPT } = require('../lib/cast');

const VOICE = 'abcDEF1234567890';
const cast = {
  actors: [
    { key: 'narator', role: 'narator', name: 'Narator', voiceId: VOICE, model: 'eleven_multilingual_v2', settings: { stability: 0.5, similarity: 0.75, style: 0, speed: 1 } },
    { key: 'sari', role: 'tokoh', name: 'Sari', voiceId: VOICE, model: 'eleven_v3', settings: {} },
  ],
};

function setup(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'));
  fs.writeFileSync(path.join(dir, 'cast.json'), JSON.stringify(cast));
  fs.writeFileSync(path.join(dir, 'lines.json'), JSON.stringify(lines));
  return dir;
}
const env = { ...process.env, ELEVENLABS_MOCK: '1', ELEVENLABS_API_KEY: '' };
const run = (dir) => spawnSync(process.execPath, [TTS_SCRIPT, 'lines.json', 'out'], { cwd: dir, env, encoding: 'utf8' });

test('menulis WAV per baris + dur.json, dan baris yang sama diambil dari cache', () => {
  const dir = setup([
    { id: 's01', text: 'Rumah itu kosong sejak lama.' },
    { id: 's02', text: 'Siapa di sana?', speaker: 'sari' },
  ]);
  execFileSync(process.execPath, [TTS_SCRIPT, 'lines.json', 'out'], { cwd: dir, env });
  const dur = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'dur.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(dur), ['s01', 's02']);
  assert.ok(dur.s01 > dur.s02 && dur.s02 > 0);
  const wav = fs.readFileSync(path.join(dir, 'out', 's01.wav'));
  assert.strictEqual(wav.toString('ascii', 0, 4), 'RIFF');
  assert.strictEqual(wav.readUInt32LE(24), 24000);
  let usage = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'tts-usage.json'), 'utf8'));
  assert.strictEqual(usage.characters, 'Rumah itu kosong sejak lama.'.length + 'Siapa di sana?'.length);
  assert.strictEqual(usage.bySpeaker.sari, 'Siapa di sana?'.length);

  assert.strictEqual(run(dir).status, 0);
  usage = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'tts-usage.json'), 'utf8'));
  assert.strictEqual(usage.characters, 0);
  assert.strictEqual(usage.cachedLines, 2);
});

test('menolak speaker yang tidak ada di cast dan id yang bisa keluar folder', () => {
  let r = run(setup([{ id: 's01', text: 'Halo', speaker: 'budi' }]));
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /speaker "budi" tidak ada/);
  r = run(setup([{ id: '../x', text: 'Halo' }]));
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /id harus/);
});

test('tanpa kunci dan tanpa mode tiruan: berhenti dengan pesan jelas', () => {
  const dir = setup([{ id: 's01', text: 'Halo' }]);
  const r = spawnSync(process.execPath, [TTS_SCRIPT, 'lines.json', 'out'], { cwd: dir, env: { ...env, ELEVENLABS_MOCK: '' }, encoding: 'utf8' });
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /ELEVENLABS_API_KEY belum diisi/);
});
