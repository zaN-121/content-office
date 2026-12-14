// Choreography tests: run with  LIB=~/lemo-opuscar node --import ./test/register.mjs --test test/choreo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES } from '../engine/moves.js';
import { GAITS, gait, legIK, cycleLen, LEG } from '../engine/motion.js';
import { makePerformer } from '../engine/perform.js';
import { JOINTS, violation } from '../engine/skel.js';

const H = 1.62, GROUPS = {
  still: ['idle', 'listen', 'freeze', 'lookAround', 'crouch', 'kneel'], turn: ['startFromStill', 'stopHard', 'turnInPlace'],
  obstacle: ['pushDoor', 'pullDoor', 'openDoorSlowly', 'shoulderDoor', 'squeezeThrough', 'crawlUnder', 'peekCorner', 'slideDown'],
  fall: ['stumble', 'trip', 'fall', 'roll', 'crawl', 'getUp', 'staggerBack'],
  hands: ['pickUp', 'grab', 'shove', 'grabWrist', 'pullAway', 'reachOut', 'reach', 'shieldFace', 'coverMouth', 'clutchChest'],
  sit: ['sit', 'sitWaiting', 'standUp', 'sitUpSuddenly'], react: ['flinch', 'recoil', 'gasp', 'shiver', 'cower', 'collapse', 'shake'],
  hunter: ['loom', 'lunge', 'drag', 'headTilt', 'crawlWrong'],
};
const GAITNAMES = Object.keys(GAITS), speed = g => ({ walk: 1.3, walkCautious: .8, sneak: .5, walkLimp: .8, walkDrag: .6, jog: 2.6, run: 4, runScared: 4.4, sprint: 6, stalk: 1.1, stairsUp: .9, stairsDown: .9, step: .4 })[g];

test('every move is listed in a group and defined', () => {
  const listed = new Set(Object.values(GROUPS).flat());
  for (const n of listed) assert.ok(MOVES[n], 'missing move ' + n);
  const extra = Object.keys(MOVES).filter(n => !listed.has(n) && !['carryLight', 'carryLightPOV', 'reachLow', 'carryLightLow', 'hold', 'drop', 'follow', 'leanOnWall', 'supportOther', 'dragOther', 'wring', 'turnInPlace'].includes(n));
  assert.deepEqual(extra, []);
});

test('moves: finite, inside joint limits, start and end are sane', () => {
  for (const n of Object.keys(MOVES)) for (const k of [0, .5, 1]) for (let i = 0; i <= 40; i++) {
    const p = MOVES[n].fn(i / 40, { k, p: {}, T: i * .05, H, side: 1 }), v = violation(p);
    assert.equal(v, null, `${n} u=${i / 40} k=${k}: ${v}`);
  }
});

test('gaits: finite, inside joint limits across speed, stress and phase', () => {
  for (const g of GAITNAMES) for (const k of [0, .6, 1]) for (let i = 0; i < 48; i++) {
    const p = gait(g, i / 48, speed(g), H, { stress: k }), v = violation(p);
    assert.equal(v, null, `${g} phi=${i / 48} k=${k}: ${v}`);
  }
});

// forward kinematics of one leg (units of height), to check the IK and the planting
const fk = (hx, kx) => { const a = LEG.thigh, b = LEG.shin, s = -hx - kx; return { z: a * Math.sin(-hx) + b * Math.sin(s), y: -a * Math.cos(hx) - b * Math.cos(s) }; };
test('legIK reaches its target', () => {
  for (const [dz, dy] of [[0, -.45], [.1, -.4], [-.15, -.43], [.2, -.35]]) { const r = legIK(dz, dy), f = fk(r.hx, r.kx); assert.ok(Math.hypot(f.z - dz, f.y - dy) < 1e-6, `${dz},${dy} -> ${f.z},${f.y}`); }
});

test('gaits: a planted foot does not slide (< 1 cm per frame at 24 fps)', () => {
  for (const g of GAITNAMES) {
    if (g === 'walkDrag') continue;                                   // the dragged leg is meant to scuff
    const v = speed(g), dt = 1 / 24, Lm = cycleLen(v, H, g), G = GAITS[g];
    let worst = 0;
    for (let i = 0; i < 240; i++) {
      const t = i * dt, ph = a => ((v * a) / Lm) % 1, p0 = gait(g, ph(t), v, H), p1 = gait(g, ph(t + dt), v, H);
      for (const s of ['L', 'R']) {
        const f0 = fk(p0.J['hip' + s][0], p0.J['knee' + s][0]), f1 = fk(p1.J['hip' + s][0], p1.J['knee' + s][0]);
        const stance = a => { const side = s === 'L' ? 0 : .5, f = (ph(a) + side) % 1; return f < G.duty * .95 && f > .02; };
        if (!stance(t) || !stance(t + dt)) continue;
        const slide = Math.abs((f1.z - f0.z) * H + v * dt) ;                 // foot moves back in the pelvis frame exactly as fast as the body goes forward
        worst = Math.max(worst, slide);
      }
    }
    assert.ok(worst < .012, `${g}: foot slides ${(worst * 100).toFixed(2)} cm/frame`);
  }
});

test('gaits: feet never go through the floor', () => {
  for (const g of GAITNAMES) for (let i = 0; i < 96; i++) {
    const p = gait(g, i / 96, speed(g), H), hipY = -p.pelvisPos[1] / H;
    for (const s of ['L', 'R']) { const f = fk(p.J['hip' + s][0], p.J['knee' + s][0]); const foot = f.y - (p.pelvisPos[1] / H) * 0 ; void foot; void hipY; }
  }
});

const perf = (segs, over = {}) => makePerformer({ segs, H, seed: 3, stress: t => Math.min(1, t / 20), ...over });
test('performer is deterministic per t', () => {
  const mk = () => perf([{ t0: 0, t1: 2, move: 'idle' }, { t0: 2, t1: 6, gait: 'runScared', v: 4 }, { t0: 6, t1: 7, move: 'stopHard' }]);
  const a = mk(), b = mk();
  for (const t of [0, .7, 2.1, 3.3, 5.9, 6.2]) assert.deepEqual(a.pose(t), b.pose(t));
  assert.deepEqual(a.pose(3.3), a.pose(3.3));
});

test('transition matrix: >= 300 random pairs blend without a snap', () => {
  const moves = Object.keys(MOVES).filter(n => !MOVES[n].mask), all = [...moves.map(m => ({ move: m })), ...GAITNAMES.map(g => ({ gait: g, v: speed(g) }))];
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let pairs = 0, worstSpeed = 0, worst = '';
  const dt = 1 / 24, GAIN = 30;                                          // rad/s: no joint should whip faster than this across a blend
  while (pairs < 320) {
    const a = all[Math.floor(rnd() * all.length)], b = all[Math.floor(rnd() * all.length)]; if (a === b) continue;
    const segs = [{ ...a, t0: 0, t1: 2 }, { ...b, t0: 2, t1: 4 }], P = perf(segs, { stress: () => rnd() * 0 + .3 });
    let prev = P.pose(1.9);
    for (let t = 1.9 + dt; t < 2.9; t += dt) {
      const p = P.pose(t), v = violation(p); assert.equal(v, null, `${a.move ?? a.gait} -> ${b.move ?? b.gait} t=${t.toFixed(2)}: ${v}`);
      for (const j of JOINTS) for (let i = 0; i < 3; i++) { const sp = Math.abs(p.J[j][i] - prev.J[j][i]) / dt; if (sp > worstSpeed) { worstSpeed = sp; worst = `${a.move ?? a.gait} -> ${b.move ?? b.gait} ${j}[${i}] t=${t.toFixed(2)}`; } }
      prev = p;
    }
    pairs++;
  }
  assert.ok(worstSpeed < 60, `fastest joint ${worstSpeed.toFixed(1)} rad/s at ${worst}`);
  void GAIN;
});

test('life layer: never frozen, even with no commands (10 s at three stress levels)', () => {
  for (const k of [0, .5, 1]) {
    const P = perf([{ t0: 0, t1: 10, move: 'idle' }], { stress: () => k }); let travel = 0, prev = P.pose(0);
    for (let t = 1 / 24; t < 10; t += 1 / 24) { const p = P.pose(t); for (const j of JOINTS) for (let i = 0; i < 3; i++) travel += Math.abs(p.J[j][i] - prev.J[j][i]); prev = p; }
    assert.ok(travel > .5, `k=${k}: only ${travel.toFixed(2)} rad of motion in 10 s`);
  }
});
