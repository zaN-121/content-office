// Motion engine: pose shorthand, an IK-driven gait (feet planted, stairs and slopes for free), the always-on life layer, the emotion layer,
// and the Performer that turns a timeline of moves into a pose for any t (stateless: the same t gives the same pose in every render worker).
import { clamp, lerp, hash, vnoise, ss, TAU } from '/core/lib.js';
import { JOINTS, neutral, blend, clonePose, addInto } from './skel.js';

// ── pose shorthand ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const KEY = { pel: 'pelvis', spn: 'spine', cst: 'chest', nck: 'neck', hd: 'head', shL: 'shoulderL', shR: 'shoulderR', elL: 'elbowL', elR: 'elbowR', wrL: 'wristL', wrR: 'wristR',
  hpL: 'hipL', hpR: 'hipR', knL: 'kneeL', knR: 'kneeR', anL: 'ankleL', anR: 'ankleR' };
const BOTH = { sh: ['shL', 'shR'], el: ['elL', 'elR'], wr: ['wrL', 'wrR'], hp: ['hpL', 'hpR'], kn: ['knL', 'knR'], an: ['anL', 'anR'] };
export const STAND = { spn: [.02], cst: [.02], nck: [-.03], hd: [.02], shL: [.06, 0, .1], shR: [.06, 0, -.1], elL: [-.18], elR: [-.18], hpL: [-.02, 0, .02], hpR: [-.02, 0, -.02], knL: [.04], knR: [.04], cu: [.2, .2], th: [.2, .2] };
// S(spec): a full pose from the standing default plus overrides. 'sh','el','wr','hp','kn','an' set both sides (y and z mirror); 'shL' etc. one side.
export function S(o = {}) {
  const m = { ...STAND }; for (const k in o) { if (BOTH[k]) { const [l, r] = BOTH[k], v = o[k]; m[l] = [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]; m[r] = [v[0] ?? 0, -(v[1] ?? 0), -(v[2] ?? 0)]; } else m[k] = o[k]; }
  const p = neutral();
  for (const k in m) { if (k === 'pp') p.pelvisPos = [...m.pp]; else if (k === 'cu') p.curl = [...m.cu]; else if (k === 'th') p.thumb = [...m.th]; else { if (!KEY[k]) throw new Error('bad pose key ' + k); const v = m[k]; p.J[KEY[k]] = [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]; } }
  return p;
}
export const STANCE = S();

// piecewise key poses over u in 0..1: keys [[u, pose, ease?]], ease 's' smooth (default), 'o' overshoot, 'i' accelerate, 'e' decelerate, 'l' linear
const EASE = { s: ss, o: t => { t = clamp(t) - 1; return 1 + t * t * (2.4 * t + 1.4); }, i: t => clamp(t) ** 2.2, e: t => 1 - (1 - clamp(t)) ** 2.2, l: t => clamp(t) };
export function KF(keys) {
  return u => {
    if (u <= keys[0][0]) return keys[0][1]; const n = keys.length; if (u >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (u > keys[i + 1][0]) i++;
    const [u0, a] = keys[i], [u1, b, e = 's'] = keys[i + 1]; return blend(a, b, EASE[e]((u - u0) / (u1 - u0)));
  };
}

// ── legs by IK, in the sagittal plane (everything in units of the character's height) ──────────────────────────────────────────────────
export const LEG = { thigh: .245, shin: .235, ankle: .035 };
// the ankle target (dz forward, dy up, from the hip joint) -> { hx, kx, ax } with the foot flat to the world
export function legIK(dz, dy, a = LEG.thigh, b = LEG.shin) {
  let d = Math.hypot(dz, dy); d = clamp(d, Math.abs(a - b) + 1e-4, a + b - 1e-4);
  const kx = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const delta = Math.atan2(dz, -dy), eps = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const hx = -(delta + eps); return { hx, kx, ax: -(hx + kx) };
}

// ── gait: foot paths in the pelvis frame, one cycle = two steps ────────────────────────────────────────────────────────────────────────
// P: { L (metres per cycle, from the speed), duty (stance fraction), lift (swing clearance, fraction of height), drop (how much the legs are bent, fraction of leg length),
//      lean, arm (swing), elb (elbow bend), twist, head, hunch, bob, slope (rise per metre), flight (run: both feet off the ground) }
export const GAITS = {
  walk: { duty: .62, lift: .045, drop: .035, lean: .05, arm: .42, elb: .25, twist: .13, bob: 1, head: .0, hunch: 0 },
  walkCautious: { duty: .66, lift: .03, drop: .09, lean: .02, arm: .12, elb: .85, twist: .06, bob: .5, head: .0, hunch: .1, toe: .5 },
  sneak: { duty: .7, lift: .035, drop: .17, lean: .14, arm: .08, elb: .9, twist: .04, bob: .3, hunch: .22, toe: .7 },
  walkLimp: { duty: .66, lift: .03, drop: .05, lean: .08, arm: .22, elb: .4, twist: .1, bob: 1, hunch: .08, limp: 1 },
  walkDrag: { duty: .72, lift: .012, drop: .06, lean: .2, arm: .1, elb: .5, twist: .05, bob: .4, hunch: .25, drag: 1 },
  jog: { duty: .45, lift: .08, drop: .07, lean: .1, arm: .62, elb: 1.2, twist: .16, bob: 1.4, flight: .02 },
  run: { duty: .36, lift: .12, drop: .09, lean: .16, arm: .85, elb: 1.35, twist: .2, bob: 1.7, flight: .045 },
  runScared: { duty: .37, lift: .11, drop: .1, lean: .2, arm: .6, elb: 1.2, twist: .26, bob: 1.5, flight: .04, panic: 1 },
  sprint: { duty: .3, lift: .15, drop: .11, lean: .3, arm: 1.0, elb: 1.45, twist: .24, bob: 2, flight: .06 },
  stalk: { duty: .64, lift: .03, drop: .02, lean: .04, arm: .02, elb: .15, twist: .02, bob: 0, hunch: .05, eerie: 1 },
  stairsUp: { duty: .6, lift: .07, drop: .05, lean: .1, arm: .12, elb: .4, twist: .08, bob: .3, rail: 1 },
  stairsDown: { duty: .6, lift: .05, drop: .08, lean: -.02, arm: .12, elb: .4, twist: .06, bob: .3, rail: 1 },
  step: { duty: .7, lift: .03, drop: .04, lean: 0, arm: .05, elb: .2, twist: .08, bob: .3 },
};
// cycle length (metres per cycle) as a function of speed (m/s) and height
export const cycleLen = (v, H, gait) => H * (gait === 'step' ? .5 : clamp(.45 + .5 * v / H * 1.0, .5, 3.1 + v * .02)) * ((GAITS[gait]?.duty ?? .5) > .5 ? .78 : 1);   // anime legs are short for a long stride: walks take shorter steps

// the gait pose for cycle phase phi (0..1), speed v (m/s)
export function gait(name, phi, v, H, o = {}) {
  const G = { hunch: 0, panic: 0, toe: 0, eerie: 0, ...GAITS[name], ...(o.tweak ?? {}) }, k = clamp(o.stress ?? 0), L = cycleLen(v, H, name) / H;   // L in heights
  const legLen = LEG.thigh + LEG.shin, hipH0 = legLen * (1 - G.drop), aMax = L * G.duty / 2, hipH = Math.min(hipH0, Math.sqrt(Math.max(.01, (legLen * .985) ** 2 - aMax * aMax)));   // long strides crouch a little so the foot can always reach               // how high the hip rides above the ground plane (in heights)
  const p = clonePose(STANCE);
  const slope = o.slope ?? G.slope ?? 0, bobA = .012 * G.bob * (1 + .5 * k);
  const th = TAU * phi, pelvisY = bobA * (Math.cos(2 * th) - 1) / 2 + (G.flight ? G.flight * Math.max(0, Math.sin(2 * th + .6)) * 1 : 0);
  p.pelvisPos = [0, (pelvisY + hipH - legLen) * H, 0];   // the pelvis rides lower when the stride makes the legs bend
  const foot = side => {
    let f = (phi + (side > 0 ? 0 : .5)) % 1;                     // that foot's cycle phase: stance first (0 .. duty), then swing
    const st = G.duty, a = L * st / 2, hz = (G.flight ? 0 : 0);
    let dz, dy;
    if (f < st) { const u = f / st; dz = a - 2 * a * u; dy = -(hipH) - pelvisY + (slope ? -slope * (dz - a) * 0 : 0); dy += slope * dz; }
    else { const u = (f - st) / (1 - st), e = u * u * (3 - 2 * u); dz = -a + 2 * a * e; dy = -(hipH) - pelvisY + G.lift * Math.sin(Math.PI * u) ** .8 + slope * dz; if (G.flight) dy += G.flight * .5 * Math.sin(Math.PI * u); }
    if (o.limp && side > 0 && G.limp) dy += .02;
    return { dz, dy, f, swing: f >= st };
  };
  for (const side of [1, -1]) {
    const k2 = side > 0 ? 'L' : 'R', F = foot(side), ik = legIK(F.dz, F.dy), toe = (G.toe ?? 0) * .25;
    p.J['hip' + k2] = [ik.hx, 0, side * (.02 + .02 * (F.swing ? 1 : 0))]; p.J['knee' + k2] = [ik.kx, 0, 0];
    p.J['ankle' + k2] = [ik.ax - (F.swing ? toe : 0) - (F.f < .08 ? -.12 : 0) + (F.f > G.duty * .8 && F.f < G.duty ? -.2 : 0), 0, 0];
    p.J['ankle' + k2][0] = clamp(p.J['ankle' + k2][0], -.75, .75);   // in the air the foot need not stay flat
    if (G.drag && side < 0) { p.J.hipR = [ik.hx * .35 + .1, 0, -.03]; p.J.kneeR = [.1 + ik.kx * .2, 0, 0]; p.J.ankleR = [.5, 0, 0]; }
  }
  // pelvis and torso: counter-rotation, lean, sway
  const sw = Math.sin(th), lean = G.lean + (o.lean ?? 0), tw = G.twist * (1 + .5 * k) * (v < .2 ? .3 : 1);
  p.J.pelvis = [0, tw * .55 * sw * (G.eerie ? 0 : 1), G.eerie ? 0 : -.035 * Math.cos(th) * (1 + k)];
  p.J.spine = [lean * .5 + G.hunch * .5, -tw * .55 * sw * (G.eerie ? 0 : 1), 0];
  p.J.chest = [lean * .5 + G.hunch * .6, -tw * .5 * sw * (G.eerie ? 0 : 1), .03 * Math.cos(th)];
  p.J.neck = [-(lean + G.hunch) * .55, 0, 0]; p.J.head = [-(lean + G.hunch) * .35, 0, 0];
  // arms swing against the legs, the elbows bend with speed
  const A = G.arm * (1 + .25 * k), E = G.elb * (1 + .12 * k);
  p.J.shoulderL = [A * sw * .75 - .05, 0, .1 + .05 * (G.panic ?? 0)]; p.J.shoulderR = [-A * sw * .75 - .05, 0, -.1 - .05 * (G.panic ?? 0)];
  p.J.elbowL = [-E - .15 * (1 - Math.cos(th)) * .3, 0, 0]; p.J.elbowR = [-E - .15 * (1 + Math.cos(th)) * .3, 0, 0];
  if (G.panic) { p.J.shoulderL = [A * sw * .8 - .4, .25 * Math.sin(th * 1.7), .35 + .2 * Math.sin(th * 2.3)]; p.J.shoulderR = [-A * sw * .8 - .4, -.25 * Math.sin(th * 1.3), -.35 - .2 * Math.cos(th * 1.9)]; p.J.head = [.05, .3 * Math.sin(th * .5 + 1), .08 * Math.sin(th * 1.1)]; p.curl = [.8, .8]; }
  if (G.eerie) { p.J.shoulderL = [.05, 0, .04]; p.J.shoulderR = [.05, 0, -.04]; p.J.elbowL = [-.06, 0, 0]; p.J.elbowR = [-.06, 0, 0]; p.J.neck = [.05, 0, .04]; p.J.head = [.1, 0, .22]; p.curl = [.05, .05]; }
  if (G.rail) { p.J.shoulderR = [-.55, 0, -.4]; p.J.elbowR = [-.3, 0, 0]; p.curl[1] = .55; }
  if (G.run !== undefined) { /* reserved */ }
  if (name === 'jog' || name === 'run' || name === 'sprint') p.curl = [.65, .65];
  p.air = !!G.flight; p.gait = true; return p;
}

// ── the life layer: always on, never zero ──────────────────────────────────────────────────────────────────────────────────────────────
// breath (rate and depth from stress), weight shifting, micro motion; `hold` in 0..1 holds the breath. Returns a delta pose.
export function lifeLayer(t, k, seed = 0, o = {}) {
  const d = { pelvisPos: [0, 0, 0], J: {} }, set = (j, x, y = 0, z = 0) => { d.J[j] = [x, y, z]; };
  const rate = lerp(.27, .85, k) , depth = lerp(1, .65, k) * (1 - (o.hold ?? 0)), ph = t * rate * TAU + seed;
  const br = Math.sin(ph) * .5 + .5 * Math.sin(ph * 2) * .15, brA = .018 * depth * (1 + 1.5 * k);
  set('chest', -br * brA * 2.2, 0, 0); set('spine', -br * brA, 0, 0); set('shoulderL', 0, 0, br * brA * 1.4); set('shoulderR', 0, 0, -br * brA * 1.4);
  // weight shifting between the feet: slow, irregular; faster when nervous. Held less when moving (the caller scales `o.still`)
  const still = o.still ?? 1, sh = (vnoise(t * lerp(.12, .5, k) + seed * 3) - .5) * 2 * still;
  d.pelvisPos[0] = sh * .012; d.J.pelvis = [0, sh * .05, sh * .035 * still]; d.J.spine = [d.J.spine[0], -sh * .03, -sh * .03 * still]; d.J.hipL = [0, 0, -sh * .03]; d.J.hipR = [0, 0, -sh * .03];
  // the head floats; a nervous one flicks; the hands tremble with fear
  const hn = (vnoise(t * .7 + seed) - .5) * 2, hn2 = (vnoise(t * .45 + seed * 5 + 9) - .5) * 2;
  d.J.head = [.02 * hn2 + .015 * k * Math.sin(t * 7.3 + seed), .045 * hn * (1 + k), .02 * hn];
  d.J.neck = [0, .02 * hn, 0];
  const tr = k > .35 ? (k - .35) * .02 : 0; d.J.wristL = [tr * Math.sin(t * 37 + seed), 0, tr * Math.sin(t * 31 + 1)]; d.J.wristR = [tr * Math.sin(t * 41), 0, tr * Math.sin(t * 29 + 2)];
  if (o.shiver) { const s = o.shiver * .03; d.J.shoulderL = [(d.J.shoulderL[0] ?? 0) + s * Math.sin(t * 43), 0, d.J.shoulderL[2] + s]; d.J.shoulderR = [d.J.shoulderR[0] + s * Math.sin(t * 43 + 1), 0, d.J.shoulderR[2] - s]; d.J.head[1] += s * Math.sin(t * 37); }
  return d;
}
// emotion posture: stress and mood shape every move without its own clip (shoulders, chest, neck, how straight the arms hang)
export function emotionLayer(k, mood = 'calm', gaitOn = false) {
  const d = { pelvisPos: [0, 0, 0], J: {} };
  const hunch = k * .1 + (mood === 'tired' ? .12 : 0), up = k * .12;
  d.J.spine = [hunch * .6, 0, 0]; d.J.chest = [hunch * .8, 0, 0]; d.J.neck = [hunch * .4 - (mood === 'alert' ? .05 : 0), 0, 0];
  d.J.shoulderL = [0, 0, up * .6]; d.J.shoulderR = [0, 0, -up * .6];
  if (!gaitOn) { d.J.elbowL = [-k * .25, 0, 0]; d.J.elbowR = [-k * .25, 0, 0]; d.J.kneeL = [k * .06, 0, 0]; d.J.kneeR = [k * .06, 0, 0]; }
  if (mood === 'tired') { d.J.head = [.1, 0, .04]; }
  return d;
}

// ── tracks: where the character is, as a function of time ─────────────────────────────────────────────────────────────────────────────────
// waypoints [{t, x, y, z, yaw?}] -> position by Catmull-Rom on x,z (y linear), yaw from the heading unless given
export function makeTrack(wp, { holdYaw = false } = {}) {
  const n = wp.length, at = (i) => wp[clamp(i, 0, n - 1)];
  const pos = t => {
    if (t <= wp[0].t) return { x: wp[0].x, y: wp[0].y ?? 0, z: wp[0].z }; if (t >= wp[n - 1].t) return { x: wp[n - 1].x, y: wp[n - 1].y ?? 0, z: wp[n - 1].z };
    let i = 0; while (t > wp[i + 1].t) i++; const a = at(i), b = at(i + 1), p0 = at(i - 1), p3 = at(i + 2), u = (t - a.t) / (b.t - a.t);
    // eased tangents scaled to the segment time (Hermite from Catmull-Rom with time-aware slopes)
    const h = (q0, q1, q2, q3, t0, t1, t2, t3) => { const m1 = (q2 - q0) / Math.max(1e-6, t2 - t0) * (t2 - t1), m2 = (q3 - q1) / Math.max(1e-6, t3 - t1) * (t2 - t1), u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * q1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * q2 + (u3 - u2) * m2; };
    const stop = b.hold || a.hold;   // a hold segment stays put
    return { x: h(p0.x, a.x, b.x, p3.x, p0.t, a.t, b.t, p3.t), y: lerp(a.y ?? 0, b.y ?? 0, u * u * (3 - 2 * u)), z: h(p0.z, a.z, b.z, p3.z, p0.t, a.t, b.t, p3.t) };
  };
  const yaw = t => {
    // an explicit yaw at the nearest waypoints wins; otherwise face the direction of travel (looking a little ahead so the turn is anticipated)
    let i = 0; while (i < n - 1 && t >= wp[i + 1].t) i++;
    const a = wp[i], b = wp[Math.min(i + 1, n - 1)];
    if (a.yaw !== undefined && (b === a || b.yaw === undefined || b.yawOnly === undefined) && a.hold) return a.yaw;
    if (a.yaw !== undefined && b.yaw !== undefined && b !== a) { const u = clamp((t - a.t) / Math.max(1e-6, b.t - a.t)); let d = b.yaw - a.yaw; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a.yaw + d * ss(u); }
    const e = .12, p0 = pos(t - e), p1 = pos(t + e), dx = p1.x - p0.x, dz = p1.z - p0.z;
    if (Math.hypot(dx, dz) < 1e-3) return a.yaw ?? 0; return Math.atan2(dx, dz);   // facing +z at yaw 0, turning toward +x
  };
  const smoothYaw = t => { let y = yaw(t); return y; };
  return { pos, yaw: smoothYaw, t0: wp[0].t, t1: wp[n - 1].t };
}
