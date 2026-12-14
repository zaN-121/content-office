'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { stageModel } = require('../lib/orchestrator');

test('model per tahap menang atas model Staf', () => {
  const models = { staff: 'claude-sonnet-5-5', byStage: { script: 'claude-haiku-5-5' } };
  assert.strictEqual(stageModel(models, 'script'), 'claude-haiku-5-5');
});

test('tahap tanpa pilihan ikut model Staf', () => {
  const models = { staff: 'claude-sonnet-5-5', byStage: { script: 'claude-haiku-5-5' } };
  assert.strictEqual(stageModel(models, 'production'), 'claude-sonnet-5-5');
});

test('tanpa pengaturan apa pun mengembalikan undefined (pakai bawaan runner)', () => {
  assert.strictEqual(stageModel({ staff: '', byStage: {} }, 'review'), undefined);
  assert.strictEqual(stageModel(undefined, 'review'), undefined);
});

test('state lama tanpa byStage tetap jalan', () => {
  assert.strictEqual(stageModel({ staff: 'claude-opus-5-5' }, 'brainstorm'), 'claude-opus-5-5');
});
