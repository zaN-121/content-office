'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Store = require('../lib/store');
const { Orchestrator } = require('../lib/orchestrator');

const OUT = {
  brainstorm: '01-ide.md',
  script: '02-script.md',
  production: 'final.mp4',
  review: '04-publikasi.md',
};
const REVIEW = 'STATUS: SIAP UPLOAD\nSKOR_SINEMA: 12/30\n\n## Pelajaran Sutradara\n- Hook kurang tajam\n';

function fakeRunner(calls) {
  return ({ stage, cwd }) => {
    calls.push(stage);
    const file = OUT[stage];
    if (file) fs.writeFileSync(path.join(cwd, file), stage === 'review' ? REVIEW : '# Judul: Uji\n');
    return { cancel() {}, promise: Promise.resolve({ cost: 0, usage: null }) };
  };
}

test('skor sinema rendah mengulang Studio tepat sekali dan mencatat pelajaran', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'co-cinema-'));
  const store = new Store(dataDir);
  const calls = [];
  const cfg = {
    dataDir,
    cinemaAutoRedo: true,
    cinemaMinScore: 20,
    maxTurns: {},
    timeoutsMin: {},
    lightConcurrency: 1,
    heavyConcurrency: 1,
    maxTotalConcurrency: 2,
  };
  const orch = new Orchestrator(store, cfg, fakeRunner(calls));
  try {
    const div = orch.createDivision({ name: 'Uji', niche: 'sains' });
    const [job] = orch.createJobs(div.id, 'topik');
    for (let i = 0; i < 100 && job.status !== 'done'; i++) await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(job.status, 'done');
    assert.deepStrictEqual(calls.filter((s) => s !== 'thumbnail'), ['brainstorm', 'script', 'production', 'review', 'production', 'review']);
    assert.strictEqual(job.autoRedo, true);
    assert.strictEqual(job.cinemaScore, 12);
    assert.match(job.directives.production[0].text, /Skor sinema 12\/30/);
    assert.deepStrictEqual(store.division(div.id).directorNotes, ['Hook kurang tajam', 'Hook kurang tajam']);
  } finally {
    clearInterval(orch._tick);
    clearInterval(orch._flush);
  }
});
