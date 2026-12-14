// "Rumah di Jalan Kenari, 1943": a 30 s horror test film in Orbit Kelam. One corridor, a stair, a boarded door.
// Every frame is a pure function of t. The shot list is at the bottom of frame(); the choreography is data (segments) fed to the Performer.
import * as THREE from 'three';
import { clamp, lerp, ss, vnoise, TAU } from '/core/lib.js';
import { makeCG } from './engine/cgk.js';
import { setLens, setFog } from './engine/anime.js';
import { practical, moon } from './engine/practicals.js';
import { buildSet, SET } from './set.js';
import { castFor } from './cast.js';
import { animePerson } from './animeActor.js';
import { exprState, mixState } from './engine/face.js';
import { makePerformer } from './engine/perform.js';
import { cycleLen } from './engine/motion.js';
import { huntedEye, hunterEye, exertionFx, pushOut } from './engine/pov.js';
import * as OV from './engine/overlay.js';

export const DUR = 30, W = 1080, H = 1920, HR = 1.58, HC = 2.15, PI = Math.PI;
const STAMP = 'SURABAYA, 1943', STAMP_T = [.3, 4.4];
export const ground = z => z >= SET.stairZ0 ? 0 : z <= SET.stairZ1 ? SET.UP : clamp(SET.RISE * (SET.stairZ0 - z) / SET.RUN + SET.RISE / 2, 0, SET.UP);

// ── tracks: [{t, x, z, yaw?, ease?}] linear between keys; 'in' eases out of a standstill ──
function track(kf) {
  const at = t => {
    let i = 0; while (i < kf.length - 2 && t >= kf[i + 1].t) i++;
    const a = kf[i], b = kf[i + 1] ?? a; let u = clamp((t - a.t) / Math.max(1e-6, b.t - a.t));
    if (b.ease === 'in') u = u * u * (3 - 2 * u) * .4 + u * .6; else if (b.ease === 'ss') u = ss(u);
    let dyaw = (b.yaw ?? a.yaw ?? 0) - (a.yaw ?? 0); while (dyaw > PI) dyaw -= TAU; while (dyaw < -PI) dyaw += TAU;
    const yu = b.yawEase === 'ss' || b.ease === 'ss' ? ss(clamp((t - a.t) / Math.max(1e-6, b.t - a.t))) : u;
    const x = lerp(a.x, b.x, u), z = lerp(a.z, b.z, u);
    return { x, z, y: ground(z), yaw: (a.yaw ?? 0) + dyaw * yu };
  };
  return at;
}
const raniTrack = track([
  { t: 0, x: .7, z: -5.6, yaw: PI }, { t: 8.4, x: .7, z: -5.6, yaw: PI }, { t: 9.3, x: .7, z: -5.6, yaw: 0, ease: 'ss' }, { t: 9.4, x: .7, z: -5.6, yaw: 0 },
  { t: 9.75, x: .7, z: -5.8, yaw: PI, ease: 'ss' }, { t: 12.1, x: 0, z: -15.9, yaw: PI }, { t: 15.2, x: 0, z: -18.9, yaw: PI },
  { t: 15.85, x: -.15, z: -21.4, yaw: PI }, { t: 16.6, x: -.5, z: -23.7, yaw: PI }, { t: 18.3, x: -.5, z: -23.7, yaw: PI }, { t: 19.2, x: -.5, z: -23.7, yaw: 0, ease: 'ss' }, { t: 30, x: -.5, z: -23.7, yaw: 0 },
]);
const chaserTrack = track([
  { t: 0, x: .1, z: -.5, yaw: PI }, { t: 6.5, x: .1, z: -.5, yaw: PI }, { t: 9, x: .1, z: -3, yaw: PI }, { t: 12.2, x: 0, z: -12.6, yaw: PI }, { t: 14.9, x: 0, z: -16, yaw: PI },
  { t: 17, x: -.1, z: -19.4, yaw: PI }, { t: 20.9, x: -.4, z: -22.4, yaw: PI }, { t: 30, x: -.4, z: -22.4, yaw: PI },
]);
const dist = (tr, t0) => t => { const a = tr(t0), b = tr(t); return Math.hypot(b.x - a.x, b.z - a.z); };
const STAIRS = SET.UP / (SET.STAIR_N * SET.RUN);

// ── choreography as data ──
const raniSegs = [
  { t0: 0, t1: 3, move: 'idle', p: { mood: 'fidget' } }, { t0: 3, t1: 4.4, move: 'listen' }, { t0: 4.4, t1: 8.4, move: 'freeze' },
  { t0: 8.4, t1: 9.3, move: 'turnInPlace', p: { angle: PI } }, { t0: 9.3, t1: 9.65, move: 'startFromStill' },
  { t0: 9.65, t1: 12.1, gait: 'runScared', v: 4.1, dist: dist(raniTrack, 9.65) }, { t0: 12.1, t1: 15.2, gait: 'stairsUp', v: .95, slope: STAIRS, dist: dist(raniTrack, 12.1) },
  { t0: 15.2, t1: 15.85, gait: 'runScared', v: 3.8, dist: dist(raniTrack, 15.2) }, { t0: 15.85, t1: 16.6, move: 'stumble' },
  { t0: 16.6, t1: 17.6, move: 'pushDoor' }, { t0: 17.6, t1: 18.3, move: 'shoulderDoor' }, { t0: 18.3, t1: 19.2, move: 'turnInPlace', p: { angle: PI } },
  { t0: 19.2, t1: 19.9, move: 'staggerBack' }, { t0: 19.9, t1: 21.7, move: 'cower' }, { t0: 21.7, t1: 30, move: 'slideDown' },
];
const raniStress = t => clamp(t < 3 ? .1 + t * .03 : t < 7 ? lerp(.25, .5, (t - 3) / 4) : t < 9 ? lerp(.5, .8, (t - 7) / 2) : t < 12 ? lerp(.8, 1, (t - 9) / 3) : 1);
const raniPerf = makePerformer({
  segs: raniSegs, H: HR, seed: 2.3, stress: raniStress, mood: 'calm', shiver: t => (t > 3 && t < 9 ? .6 : t > 19.9 ? 1 : 0),
  overlays: [{ t0: 0, t1: 3, move: 'carryLightLow', in: .01, out: .6 }, { t0: 3, t1: 9.4, move: 'carryLight', in: .6, out: .01 }, { t0: 9.3, t1: 16.7, move: 'carryLightPOV', in: .25, out: .3 }, { t0: 16.6, t1: 23.9, move: 'carryLight', in: .3, out: .2 }],
});
const chaserSegs = [
  { t0: 0, t1: 6.5, move: 'loom' }, { t0: 6.5, t1: 14.9, gait: 'stalk', v: 1.1, dist: dist(chaserTrack, 6.5) }, { t0: 14.9, t1: 17, gait: 'stairsUp', v: .9, slope: STAIRS, dist: dist(chaserTrack, 14.9) },
  { t0: 17, t1: 30, gait: 'stalk', v: .8, dist: dist(chaserTrack, 17) },
];
const chaserPerf = makePerformer({ segs: chaserSegs, H: HC, seed: 9, stress: () => 0, overlays: [{ t0: 19.4, t1: 30, move: 'reachLow', in: 1.4, out: .3 }, { t0: 12, t1: 14, move: 'headTilt', in: .8, out: .8 }] });

// Rani's face over time (name at time), mixed by linear blend between keys
const FACE = [[0, 'calm'], [2.5, 'worried'], [4.2, 'afraid'], [7, 'afraid'], [8.2, 'surprised'], [9, 'terror'], [11, 'afraid'], [12.8, 'terror'], [14.6, 'terror'], [16, 'afraid'], [17.5, 'pain'], [19.2, 'terror'], [21.2, 'terror'], [22.2, 'hollow'], [30, 'hollow']];
const GAZE = [[0, [.1, 0]], [3, [.1, 0]], [3.8, [.6, -.1]], [4.5, [0, 0]], [7.4, [-.15, .05]], [8.2, [.7, .1]], [9, [0, 0]], [30, [0, 0]]];
function faceAt(t) {
  let i = 0; while (i < FACE.length - 2 && t >= FACE[i + 1][0]) i++;
  const a = FACE[i], b = FACE[i + 1], w = ss(clamp((t - a[0]) / Math.max(.001, Math.min(b[0] - a[0], .5))));
  const st = mixState(exprState(a[1]), exprState(b[1]), w);
  let j = 0; while (j < GAZE.length - 2 && t >= GAZE[j + 1][0]) j++;
  const g0 = GAZE[j], g1 = GAZE[j + 1], gw = ss(clamp((t - g0[0]) / Math.max(.001, g1[0] - g0[0])));
  st.look = [lerp(g0[1][0], g1[1][0], gw) + (vnoise(t * 2.2) - .5) * .12 * (1 + raniStress(t)), lerp(g0[1][1], g1[1][1], gw) + (vnoise(t * 2.7 + 4) - .5) * .08];
  const blink = (() => { const ph = (t * (.26 + .4 * raniStress(t)) + .13) % 1; return ph < .035 ? Math.sin(ph / .035 * PI) : 0; })();
  st.lid = st.lid.map(l => l * (1 - .92 * blink)); st.sweat = Math.max(st.sweat, clamp((t - 8) / 3) * .8); return st;
}

// lamps
const kFar = t => t < 7 ? 1 : t < 8.4 ? lerp(1, .25, ss((t - 7) / 1.4)) : t < 24 ? .25 : t < 27 ? 0 : lerp(0, 1, ss((t - 27) / .9));
const kHand = t => t < 8 ? 1 : t < 8.6 ? lerp(1, .45, ss((t - 8) / .6)) : t < 9.4 ? lerp(.45, 1, ss((t - 8.6) / .8)) : t < 23.3 ? 1 : t < 23.95 ? .5 + .5 * Math.sin(t * 60) * .5 - (t - 23.3) * .75 : 0;
const kSconce = t => t < 27 ? 0 : lerp(0, 1, ss((t - 27.2) / .8));

let CG, cam, scene, S, rani, chaser, lamp, hand, sconce, ml, lampMid, lampHall;
export async function init(canvas, overlay) {
  OV.init(overlay);
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(40, W / H, .04, 90); CG = makeCG(canvas, W, H, scene, cam);
  S = buildSet(scene, 'lumut'); scene.background = new THREE.Color('#030405'); scene.fog = new THREE.FogExp2(S.P.fog, .085); setFog(scene.fog);
  scene.add(new THREE.HemisphereLight('#2c3648', '#0a0908', .55));
  lamp = practical(scene, { kind: 'oil', pos: [-1.05, 2.0, -2.2], power: 11, dist: 15, seed: 1, haloSize: 2.0 });
  sconce = practical(scene, { kind: 'oil', pos: [.98, 1.8, -6.4], power: 9, dist: 11, seed: 4, haloSize: 1.6 });
  lampMid = practical(scene, { kind: 'oil', pos: [-.98, 1.85, -11.2], power: 8, dist: 11, seed: 6, haloSize: 1.4 });
  lampHall = practical(scene, { kind: 'oil', pos: [.98, UPz(1.8), -20.8], power: 8, dist: 10, seed: 8, haloSize: 1.4 });
  moon(scene, { from: [8, UPz(3.2), -23], to: [-.5, SET.UP + .5, -22], power: 90 });
  const [sp] = castFor([{ role: 'siswa', gender: 'wanita', vibe: 'gugup', hair: 'long', top: 'dress', height: HR, headwear: 'none', hairColor: '#2a1d16', skin: '#d9a077', colors: { top: '#7a8a72', accent: '#d8d2c0', bottom: '#7a8a72', shoe: '#2a1a12' } }], { seed: 7 });
  rani = animePerson(sp, scene);
  const [ch] = castFor([{ role: 'guru', gender: 'netral', hair: 'long', top: 'coat', accessories: [], height: HC, headwear: 'none', hairColor: '#0b0a0a', skin: '#c9cbc0', colors: { top: '#17181b', accent: '#17181b', bottom: '#141518', shoe: '#0c0c0e' } }], { seed: 11 });
  chaser = animePerson(ch, scene, { look: 'real' }); chaser.face.mesh.visible = false;   // the thing has no face to read
  hand = practical(rani.hands.R.hold, { kind: 'oil', pos: [0, -.05, .02], power: 1.7, dist: 9, shadow: true, seed: 2, haloSize: .8, flameSize: .03 });
  const cold = new THREE.PointLight('#7f9fe8', .3, 3.5, 1.8); cold.position.set(0, 1.3, .6); chaser.g.add(cold);
  ml = { cold };
  window.__dbg = { rani, chaser };
}
const UPz = y => y + SET.UP;

function place(rig, tr, perf, t, H0) {
  const tk = tr(t), p = perf.pose(t); rig.setPose(p);
  rig.g.position.set(tk.x, tk.y, tk.z); rig.g.rotation.y = tk.yaw; rig.g.updateMatrixWorld(true);
  const gw = p.gaitW ?? 0;
  if (gw < 1) {   // not walking: sit the body on the floor by its lowest point (so lying poses rest on it)
    const lo = Math.min(...['ankleL', 'ankleR'].map(n => rig.world(n).y - rig.D.ankleH * .98), ...['kneeL', 'kneeR', 'wristL', 'wristR'].map(n => rig.world(n).y - .035 * H0), rig.headWorld().y - rig.hr * 1.05);
    rig.g.position.y = tk.y + (tk.y - lo) * (1 - gw); rig.g.updateMatrixWorld(true);
  }
  const t1 = tr(t + .08), t0 = tr(t - .08), v = Math.hypot(t1.x - t0.x, t1.z - t0.z) / .16;
  rig.sway(clamp(-.05 * v + .03 * Math.sin(t * 1.7), -.5, .6), .05 * Math.sin(t * 2.3) + (t1.yaw - t0.yaw) * .4);
  return { tk, p, v };
}

const FILM = () => CG.post.film.uniforms;
function setFx(o = {}) {
  const u = FILM(); u.tunnel.value = o.tunnel ?? 0; u.ca.value = o.ca ?? .004; u.blur.value = o.blur ?? 0; u.blurDir.value.set(o.bx ?? 0, o.by ?? 1); u.amt.value = o.vig ?? .55; u.fade.value = o.fade ?? 1;
}
function aim(o) {
  cam.position.set(...o.pos); cam.fov = o.fov; cam.updateProjectionMatrix(); setLens(cam, H);
  if (o.at) cam.lookAt(...o.at); else { cam.rotation.order = 'YXZ'; cam.rotation.set(o.pitch, o.yaw + PI, o.roll ?? 0); }
  if (o.at && o.roll) cam.rotateZ(o.roll);
  CG.post.dof.focus = o.focus ?? 6; CG.post.dof.aper = (o.aper ?? 0) * CG.scale;
}
const hm = (t, s) => (vnoise(t * .8 + s) - .5);   // handheld drift

export const shots = [[0, 3, 'wide'], [3, 7, 'push'], [7, 9, 'rack'], [9, 13, 'pov1'], [13, 14.5, 'face'], [14.5, 15.2, 'low'], [15.2, 17, 'pov2'], [17, 21, 'hunter'], [21, 24, 'dolly'], [24, 27, 'black'], [27, 30, 'orbit']];
export const shotAt = t => (shots.find(s => t >= s[0] && t < s[1]) ?? shots[shots.length - 1])[2];

export function frame(t) {
  const sh = shotAt(t), R = place(rani, raniTrack, raniPerf, t, HR), C = place(chaser, chaserTrack, chaserPerf, t, HC);
  rani.setFace(faceAt(t), t); chaser.setFace(exprState('hollow'), t);
  const povRani = sh === 'pov1' || sh === 'pov2', povChaser = sh === 'hunter';
  rani.J.head.visible = !povRani; chaser.J.head.visible = !povChaser; chaser.g.visible = t > 6.6 && sh !== 'dolly' && sh !== 'black' && sh !== 'orbit';
  lamp.update(t, kFar(t), 1 + .6 * (t > 7 && t < 9)); sconce.update(t, kSconce(t)); const km = t < 23.9 ? 1 : t < 27.4 ? 0 : ss((t - 27.4) / .8); lampMid.update(t, km); lampHall.update(t, km); hand.update(t, kHand(t), 1 + raniStress(t) * 1.2);
  const d = S.doors[-9.2]; if (d) { const aj = ss(clamp((t - 27.0) / 2.5)) * .95; d.piv.rotation.y = d.s * aj; d.dark.visible = aj > .05; }
  let cfg, fx = {};
  const head = rani.headWorld(new THREE.Vector3());
  if (sh === 'wide') { cfg = { pos: [.0 + hm(t, 1) * .04, 1.55, -15.4], at: [.35, 1.25, -3], fov: 32, focus: 10, aper: 0 }; fx = { vig: .6 }; }
  else if (sh === 'push') {
    const u = ss((t - 3) / 4); cfg = { pos: [lerp(.3, .52, u) + hm(t, 2) * .02, lerp(1.46, 1.38, u), lerp(-12.8, -8.6, u)], at: [.7 + hm(t, 3) * .01, lerp(1.4, 1.38, u), -5.6], fov: lerp(30, 24, u), roll: hm(t, 4) * .01, focus: Math.hypot(.7 - lerp(.3, .52, u), -5.6 - lerp(-12.8, -8.6, u)), aper: 2.6 * u }; fx = { vig: .62 };
  } else if (sh === 'rack') {
    const u = ss((t - 7) / 2), f0 = 3.0, f1 = 7.4, rk = ss(clamp((t - 7.5) / .9)); cfg = { pos: [.62 + hm(t, 5) * .015, 1.38, lerp(-8.6, -8.3, u)], at: [.32, 1.4, -4.6], fov: 26, focus: lerp(f0, f1, rk), aper: 7, roll: hm(t, 6) * .01 }; fx = { vig: .66, tunnel: .1 };
  } else if (sh === 'pov1' || sh === 'pov2') {
    const k = sh === 'pov1' ? clamp((t - 9.2) / 2.8) : 1, E = exertionFx(k), tk = R.tk, phi = ((t < 12.1 || t >= 15.2 ? dist(raniTrack, t < 12.1 ? 9.65 : 15.2)(t) : dist(raniTrack, 12.1)(t)) / cycleLen(t < 12.1 || t >= 15.2 ? 4 : .95, HR, t < 12.1 || t >= 15.2 ? 'runScared' : 'stairsUp')) % 1;
    const whip = ss(clamp((t - 11.0) / .22)) - ss(clamp((t - 11.45) / .25)), stum = t > 15.85 && t < 16.6 ? Math.sin((t - 15.85) / .75 * PI) : 0;
    const moving = (t > 9.7 && t < 16.6) ? 1 : 0;
    const eye = huntedEye({ body: tk, eyeH: HR * .93 - (t > 15.85 && t < 16.6 ? .12 * stum : 0), yawOff: whip * 2.55, pitch: (t > 12.2 && t < 15.2 ? .16 : -.04) - .55 * stum * (t < 16.2 ? 1 : .3) + (t > 9 && t < 9.5 ? .05 : 0), k, phi, moving, t });
    eye.pos = pushOut(eye.pos, S.solids, .16); eye.pos[0] = clamp(eye.pos[0], -1.1, 1.1);
    cfg = { pos: eye.pos, yaw: eye.yaw, pitch: eye.pitch, roll: eye.roll + .12 * stum, fov: E.fov + 10 * whip - 5 * stum, focus: whip > .3 ? 2.2 : 5, aper: t < 9.45 ? 3 : 2.2 };
    fx = { tunnel: E.tunnel, ca: E.ca, blur: E.blur + 6 * whip, bx: Math.cos(eye.yaw) * .3, by: 1, vig: .75 };
    if (t > 16.6 && t < 17) { cfg.fov = 52; cfg.focus = 1.3; }
  } else if (sh === 'face') {
    const tk = R.tk, hp = head; cfg = { pos: [hp.x + .06 + hm(t, 7) * .02, hp.y - .02 + hm(t, 8) * .02, hp.z - 1.15], at: [hp.x, hp.y - .01, hp.z], fov: 26, focus: 1.15, aper: 3.5, roll: hm(t, 9) * .02 }; fx = { vig: .7, ca: .008, tunnel: .15 }; void tk;
  } else if (sh === 'low') {
    const z = R.tk.z + 2.2; cfg = { pos: [.25, ground(z) + .34, z], at: [0, R.tk.y + 1.05, R.tk.z], fov: 44, focus: 3, aper: 0, roll: .04 }; fx = { vig: .7, ca: .007 };
  } else if (sh === 'hunter') {
    const tk = chaserTrack(t), tgt = raniTrack(t - .25), crouch = ss(clamp((t - 19.9) / .8)), E = exertionFx(.35);
    const eye = hunterEye({ from: [tk.x, tk.y + HC * .93, tk.z], at: [tgt.x, tgt.y + 1.35 - .45 * crouch, tgt.z], t });
    cfg = { pos: [eye.pos[0] + Math.sin(eye.yaw) * .12, eye.pos[1], eye.pos[2] + Math.cos(eye.yaw) * .12], yaw: eye.yaw, pitch: eye.pitch, roll: 0, fov: lerp(52, 44, ss((t - 17) / 4)), focus: Math.hypot(tgt.x - tk.x, tgt.z - tk.z), aper: 2.4 };
    fx = { tunnel: .35 + .3 * ss((t - 17) / 4), ca: .006, blur: 0, vig: .8 }; void E;
  } else if (sh === 'dolly') {
    const u = ss((t - 21) / 3), dd = lerp(1.1, 2.8, u), fov0 = 38, fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov0 / 2)) * 1.1 / dd) * 180 / PI;
    cfg = { pos: [head.x + .04, head.y + .03, head.z + dd], at: [head.x, head.y, head.z], fov, focus: dd, aper: 1.8, roll: hm(t, 10) * .008 }; fx = { vig: .8, tunnel: .1 + .2 * u, ca: .006 };
  } else if (sh === 'black') {
    cfg = { pos: [0, 1.5, -15.4], at: [0, 1.2, -3], fov: 32, focus: 10, aper: 0 }; fx = { fade: 0 };
  } else {
    const u = ss((t - 27) / 3); cfg = { pos: [-.7 + 1.4 * u, 1.5, -15.4 + 1.2 * u], at: [.5 - 1.0 * u, 1.3, -7.5], fov: 32, focus: 8, aper: 0, roll: .02 * (u - .5) }; fx = { vig: .62 };
  }
  aim(cfg); setFx(fx); CG.post.film.uniforms.seed.value = Math.floor(t * 24) * 17.31;
  scene.updateMatrixWorld(true); CG.render();
  // the archive stamp, on the 2D layer
  OV.clear(); const g = OV.g;
  if (t > STAMP_T[0] && t < STAMP_T[1]) {
    const n = Math.floor((t - STAMP_T[0]) * 14), s = STAMP.slice(0, Math.min(STAMP.length, n)), a = ss(clamp((STAMP_T[1] - t) / .6));
    g.save(); g.globalAlpha = .86 * a; g.font = '600 46px "Courier New", monospace'; g.textAlign = 'left'; g.fillStyle = '#c9b48a'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 8;
    g.translate(86, 1560); g.rotate(-.02); g.fillText(s, 0, 0); g.restore();
  }
}
export function texts(t) { return t > STAMP_T[0] + 1.05 && t < STAMP_T[1] - .6 ? [{ id: 'stamp', text: STAMP, x0: 80, y0: 1500, x1: 760, y1: 1580 }] : []; }
export const cues = () => [];
export const subBoxes = () => [];
// ── sound events for the mix (audio.py reads them through core/render/events.mjs) ──
// footsteps land where the planted foot meets the floor: the gait phase is a pure function of distance, so audio and picture agree to the frame
function stepsOf(segs, tr, H0, name, surf) {
  const out = [];
  for (const sg of segs.filter(x => x.gait)) {
    const dd = sg.dist, L = cycleLen(sg.v, H0, sg.gait); let last = Math.floor((dd(sg.t0) / L) * 2 + 1e-6);
    for (let t = sg.t0; t < sg.t1; t += 1 / 240) { const n = Math.floor((dd(t) / L) * 2); if (n > last) { out.push({ t: +t.toFixed(3), type: 'step', who: name, surf: tr(t).y > .05 && tr(t).z < SET.stairZ0 && tr(t).z > SET.stairZ1 ? 'stair' : surf(t), v: sg.gait === 'runScared' ? 1 : .6 }); last = n; } }
  }
  return out;
}
const hbBpm = t => t < 9 ? lerp(66, 90, ss(t / 9)) : lerp(100, 168, ss((t - 9) / 3));
function pulses() {
  const out = []; let t = 3.5;
  while (t < 23.9) { out.push({ t: +t.toFixed(3), type: 'beat', v: clamp(.25 + .75 * raniStress(t), 0, 1) }); t += 60 / hbBpm(Math.min(t, 12.5)) * (t > 12 ? 1 : 1); }
  return out;
}
function breaths() {
  const out = []; let t = .8;
  while (t < 26.7) { const k = t > 24 ? .05 : raniStress(t), per = lerp(3.6, .55, k); out.push({ t: +t.toFixed(3), type: 'breath', k: +k.toFixed(2), held: t > 4.4 && t < 8.4 }); t += t > 25.2 ? 2.8 : per; }
  return out;
}
export const EV = [
  { t: 0, type: 'cue', name: 'drone' }, { t: 24, type: 'silence', t1: 27 },
  ...stepsOf(raniSegs, raniTrack, HR, 'rani', () => 'tile'), ...pulses(), ...breaths().filter(b => !(b.held)),
  { t: .9, type: 'sfx', name: 'creak' }, { t: 2.2, type: 'sfx', name: 'woodTick' }, { t: 4.1, type: 'sfx', name: 'creak' },
  { t: 7.0, type: 'sfx', name: 'sub' }, { t: 7.7, type: 'sfx', name: 'whisperRev' }, { t: 8.4, type: 'sfx', name: 'lampDip' },
  { t: 9.35, type: 'sfx', name: 'gasp' }, { t: 11.05, type: 'sfx', name: 'cloth' }, { t: 12.1, type: 'sfx', name: 'stairHit' },
  { t: 15.85, type: 'sfx', name: 'stumble' }, { t: 16.6, type: 'sfx', name: 'doorJam' }, { t: 17.2, type: 'sfx', name: 'doorJam' }, { t: 17.65, type: 'sfx', name: 'doorBang' },
  { t: 17.0, type: 'sfx', name: 'stinger' }, { t: 19.3, type: 'sfx', name: 'whimper' }, { t: 23.35, type: 'sfx', name: 'lampDie' },
  { t: 27.3, type: 'sfx', name: 'doorOpen' }, { t: 28.4, type: 'sfx', name: 'lampLight' },
  { t: 3, type: 'cue', name: 'strings1' }, { t: 7, type: 'cue', name: 'strings2' }, { t: 9, type: 'cue', name: 'chase' }, { t: 17, type: 'cue', name: 'hunter' }, { t: 21, type: 'cue', name: 'hollow' }, { t: 27, type: 'cue', name: 'room' },
];
