// "Bagaimana jika kita bekerja di lantai 1000?" — Orbit Mix test film, 30 s, 1080x1920: the world in semi-realistic CG,
// the people drawn over it as inked toon (traced from the same 3D scene, so props in front still hide them).
// A worker on the 1000th floor. The camera pulls out and orbits the tower above the clouds; a lift that takes twenty minutes;
// one frozen moment the camera circles while two what-ifs play out on either side (the wind, the lunch drone); a cold silence;
// the only glowing thing, a portal home, drops him at street level in a suspiciously normal beige world, coffee still cold.
import * as THREE from 'three';
import { mesh as meshOf, region } from './engine/regions.js';
import { makeCG, bakeSky, aimSun } from './engine/cg.js';
import * as OV from './engine/overlay.js';
import { kit, repaint, desk, chair, monitor, cup, plant, paper, officeFloor, tower, city, cloudSea, drone, liftCar, put, grp, box, cyl } from './props.js';
import { person, face, PRESETS, castFor } from './cast.js';
import { makeNPR, snap, shapes, mat as nprMat } from './engine/npr.js';
import * as TN from './engine/toon.js';
import { clamp, lerp, seg, eio, eo, ei, back, hash, track, TAU } from '/core/lib.js';

export const DUR = 30;
const FW = 1080, FH = 1920;
export const GLOW = '#3de8ff';   // the slot: the one glowing colour (travel device). A division may swap in its brand colour.

// ── palettes, one per world ──
const SKYW = {
  default: '#cccccc', glow: GLOW,
  floor: ['#e9dcc0', '#c9b894'], ceiling: '#f6eedc', wall: ['#3c4a9e', '#2b3778'], frame: ['#2b3778', '#1d2758'],
  desk: ['#ff8a3d', '#d4652a'], deskSide: ['#e06a2c', '#b8501d'], chair: ['#2fb5a0', '#208877'], metal: ['#9aa3b8', '#727a90'],
  screen: '#273050', screenOn: '#fff2a8', cup: ['#ffffff', '#d8d8e8'], coffee: '#5a3622', plant: ['#3fbf6f', '#2a8f50'], pot: ['#c2563a', '#97402a'],
  cloud: ['#ffffff', '#c3d2f2'], core: ['#5b6bd6', '#3e4cae'], slab: ['#e9e4f5', '#b9b2d1'], fin: ['#2b3778', '#1d2758'],
  cityA: ['#8a96c8', '#6a76a8'], cityB: ['#a7b4de', '#8592bd'], cityC: ['#6f7bb2', '#545f94'], ground: '#7d89bd', road: '#59639a',
  drone: ['#ff8a3d', '#d4652a'], droneGlow: GLOW, paper: ['#ffffff', '#dcdcec'], box: ['#ffd24a', '#d9a92a'], button: GLOW, portal: GLOW,
  liftWall: ['#ff4fa3', '#c8327c'], liftDoor: ['#ffe14d', '#d4b52a'], panel: '#2a1240',
  desk: '#ffffff', deskSide: '#6b4a32', floor: '#d9d2c3', ceiling: '#f2eee6', wall: '#2f3c86', frame: '#2a2f45', core: '#4d6fb8', slab: '#e6e2da', fin: '#2a2f45',
  cityA: '#9aa4bf', cityB: '#b8c0d4', cityC: '#7f8aa6', ground: '#8a93a8',
  sky: { elev: 26, azim: 200, turbidity: 3.5, rayleigh: 1.4, mie: .004 }, fog: ['#b9cde6', 6.5e-5], exposure: 1,
};
const LIFTW = { ...SKYW, floor: '#3a1d55', sky: null, fog: null, exposure: 1 };
const GROUNDW = {   // the suspiciously normal world: beige
  ...SKYW, core: ['#b8a58a', '#8f7d64'], slab: ['#ddd0b8', '#b3a58b'], fin: ['#8f7d64', '#6e5f4a'], wall: ['#a89276', '#857158'], frame: ['#8f7d64', '#6e5f4a'],
  cityA: ['#c9b79c', '#a3917a'], cityB: ['#d8c8ae', '#b3a38a'], cityC: ['#a89276', '#857158'], ground: '#cbbd9f', road: '#a3957a',
  cloud: ['#f3eee4', '#d9d0c0'], sky: { elev: 34, azim: 200, turbidity: 10, rayleigh: .35, mie: .02, g: .7 }, fog: ['#d8ccb4', 2.2e-4], exposure: .95,
};

// ── timeline (seconds). Voice starts come from here; durations from voices/dur.json ──
export const SHOTS = [
  { id: 'desk', t0: 0, t1: 3.4, world: SKYW },
  { id: 'orbit', t0: 3.4, t1: 9.0, world: SKYW },
  { id: 'lift', t0: 9.0, t1: 12.8, world: LIFTW },
  { id: 'whatif', t0: 12.8, t1: 19.4, world: SKYW },
  { id: 'silence', t0: 19.4, t1: 22.6, world: SKYW },
  { id: 'portal', t0: 22.6, t1: 26.4, world: SKYW },
  { id: 'street', t0: 26.4, t1: 30.0, world: GROUNDW },
];
export const VO = { n1: .55, n2: 3.6, n3: 9.15, d1: 11.62, n4: 13.1, n5: 15.9, d2: 21.0, n6: 22.8, d3: 27.6 };
export const SILENCE = [19.55, 21.0];
const shotAt = t => SHOTS.find(s => t >= s.t0 && t < s.t1) ?? SHOTS[SHOTS.length - 1];
export const THUMB = .45;   // the thumbnail moment: the question fully in, over him and the clouds, before the first subtitle

let SHADOW_RT, N, CHARS, PROPS, OCC, extras, fill, LINES, DURS, LIPS, CG, SKIES, scene, cam, R, dodi, sari, tw, office, Y0, deskCup, handCup, remote, papers, dr, lift, portal, liftLamp, disp, world;
const J = async f => { try { const r = await fetch(f); if (r.ok) return await r.json(); } catch (e) { } return null; };
const TITLE = ['BAGAIMANA JIKA', 'KITA BEKERJA DI', 'LANTAI 1000?'];
const TITLE_T = [.08, 4.9];

export async function init(canvas, overlay) {
  LINES = await J('lines.json'); DURS = await J('voices/dur.json') ?? {}; LIPS = await J('voices/lips.json') ?? {};
  await document.fonts.load('400 92px "Titan One"'); await document.fonts.load('800 60px "Baloo 2"'); await document.fonts.load('400 80px "VT323"');
  OV.init(overlay); TN.init(overlay); N = makeNPR();
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(50, FW / FH, .05, 40000);
  CG = makeCG(canvas, FW, FH, scene, cam);
  SKIES = new Map([SKYW, GROUNDW].map(w => [w, bakeSky(CG.r, w.sky)]));
  R = kit(SKYW);
  // the desk top: CC0 walnut veneer from the library (Poly Haven)
  const tl = new THREE.TextureLoader(), wal = await tl.loadAsync('/core/assets/polyhaven/walnut_diff.jpg'); wal.colorSpace = THREE.SRGBColorSpace; wal.wrapS = wal.wrapT = THREE.RepeatWrapping;
  const { material } = await import('./engine/regions.js'); material(R.desk).map = wal;
  // the tower: 1000 floors of 4 m, the 1000th is the open office on top
  tw = tower(R, scene, { floors: 1000, floorH: 4, w: 40, d: 30 });
  Y0 = tw.H + .3;
  office = officeFloor(R, scene, { w: 40, d: 30, h: 3.4, bays: 8 }); office.position.y = Y0;
  const mast = put(new THREE.Group(), 0, Y0 + 3.7, 6, scene); put(meshOf(cyl(.4, .6, 40, 8), R.fin), 0, 20, 0, mast); put(meshOf(cyl(.15, .15, 30, 6), R.metal), 0, 55, 0, mast);
  city(R, scene, { n: 1100, radius: 7000, hole: 90, seed: 4 });
  cloudSea(R, scene, { n: 300, y: 2900, radius: 9500, hole: 160, seed: 7, size: 130, seg: CG.lite ? [10, 7] : [20, 14] });   // lite: 4x fewer triangles in 2100 puffs
  // furniture: his desk at the window, hers further in
  const D = put(grp(), 0, Y0, -12.4, scene); D.rotation.y = Math.PI; desk(R, D);
  const mon = put(grp(), .55, .78, .1, D); monitor(R, mon);
  deskCup = put(grp(), -.45, .78, .15, D); cup(R, deskCup);
  const pl = put(grp(), -14, Y0, -12, scene); plant(R, pl, 1.6);
  const pl2 = put(grp(), 12, Y0, 10, scene); plant(R, pl2, 1.8);
  const ch = put(grp(), 0, Y0, -13.25, scene); chair(R, ch); ch.rotation.y = Math.PI;
  const D2 = put(grp(), -4.2, Y0, -10.6, scene); D2.rotation.y = -Math.PI / 2; desk(R, D2); const m2 = put(grp(), .3, .78, .1, D2); monitor(R, m2); m2.rotation.y = Math.PI;
  // cast
  dodi = person(PRESETS.dodi, scene); sari = person(PRESETS.sari, scene);
  // extras cast from role words (the actor kit picks the rest from the seed; silhouettes never repeat)
  const ex = castFor([{ role: 'kurir', vibe: 'datar' }, { role: 'ibu rumah tangga', vibe: 'santai' }, { role: 'bos', vibe: 'galak' }, { role: 'satpam', vibe: 'galak' }, { role: 'pedagang', vibe: 'ramah' }], { seed: 11 });
  extras = Object.fromEntries(['kurir', 'ibu', 'bos', 'satpam', 'pedagang'].map((k, i) => [k, person(ex[i], scene)]));
  handCup = put(grp(), 0, -.05, .05, dodi.arms[1].hand); cup(R, handCup, 1.1);
  remote = put(grp(), 0, -.05, .06, dodi.arms[0].hand); put(meshOf(box(.06, .14, .03), R.metal), 0, 0, 0, remote); put(meshOf(cyl(.022, .022, .02, 12), R.button), 0, .03, .02, remote).rotation.x = Math.PI / 2;
  // papers that leave by the window, the drone that brings lunch
  papers = Array.from({ length: 12 }, (_, i) => { const g = put(grp(), 0, 0, 0, scene); paper(R, g); g.scale.setScalar(1.4); return g; });
  dr = drone(R, scene, 1.2);
  // the lift car, far below everything (nothing else is near it)
  lift = liftCar(R, scene); lift.g.position.set(0, -5000, 0);
  fill = new THREE.PointLight('#fff2e2', 0, 14, 1.2); scene.add(fill);   // a soft fill from the camera side for interiors (the window backlights him)
  liftLamp = new THREE.PointLight('#ffe6f2', 6, 6, 1.6); liftLamp.position.set(0, -5000 + 2.35, .1); scene.add(liftLamp);
  disp = canvasPlane(256, 80, .62, .19); disp.mesh.position.set(0, -5000 + 2.25, .86); disp.mesh.rotation.y = Math.PI; scene.add(disp.mesh);
  // the portal: a glowing rim, a spiral drawn each frame on a disk, and its own light
  portal = { g: grp(0, 0, 0, scene), tex: canvasPlane(512, 512, 2, 2, true) };
  portal.g.add(portal.tex.mesh); portal.tex.mesh.rotation.x = -Math.PI / 2;
  const rim = meshOf(new THREE.TorusGeometry(1, .055, 12, 64), R.portal); rim.rotation.x = Math.PI / 2; portal.g.add(rim);
  portal.light = new THREE.PointLight(GLOW, 0, 9, 1.4); portal.light.position.y = .5; portal.g.add(portal.light);
  // two layers: people (layer 1) are seen only by the sun's shadow camera in the CG pass and by the toon pass;
  // props (layer 0) are drawn in CG and become plain occluders (region 0) in the toon pass
  CHARS = []; for (const r of [dodi, sari, ...Object.values(extras)]) r.g.traverse(o => { if (o.isMesh) { o.layers.set(1); o.castShadow = true; CHARS.push(o); } });
  const isChar = new Set(CHARS); PROPS = []; scene.traverse(o => { if (o.isMesh && !isChar.has(o)) PROPS.push([o, o.material]); });
  OCC = { [THREE.FrontSide]: nprMat(0), [THREE.BackSide]: nprMat(0, THREE.BackSide), [THREE.DoubleSide]: nprMat(0, THREE.DoubleSide) };
  // three draws into the shadow map only what the MAIN camera's layers see: so the shadow map is updated in a 1x1 render
  // that sees both layers, then the real CG pass (layer 0) reuses it without updating it
  CG.r.shadowMap.autoUpdate = false; SHADOW_RT = new THREE.WebGLRenderTarget(1, 1);
}
// a plane showing a canvas, unlit and bright enough to bloom (displays, the portal's spiral)
function canvasPlane(w, h, mw, mh, additive = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive });
  m.color.setScalar(additive ? 1.05 : 1.4);
  return { c, g: c.getContext('2d'), tex, mesh: new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), m) };
}

// ── voice helpers ──
const line = id => LINES.find(l => l.id === id);
const vdur = id => DURS[id] ?? 2;
function talking(who, t) {
  for (const [id, t0] of Object.entries(VO)) {
    if (line(id).speaker !== who) continue;
    if (t >= t0 && t < t0 + vdur(id)) { const k = Math.floor((t - t0) * 24), lp = LIPS[id]; const o = lp ? lp.o[k] ?? 0 : .4, b = lp ? lp.b[k] ?? .5 : .5; return { o, w: .8 + .45 * b - .2 * o }; }
  }
  return null;
}
const blink = t => { const k = Math.floor(t * 12); return k % 41 === 20 || k % 41 === 21 || k % 67 === 40; };   // never on the thumbnail moment

// ── camera ──
function lookAt(p, l) { cam.position.set(...p); cam.lookAt(...l); }
const orbitPos = (c, r, a, y) => [c[0] + Math.sin(a) * r, y, c[2] + Math.cos(a) * r];
const DODI_WIN = [1.5, 0, -14.1];

function poseScene(t, tq) {
  const S = shotAt(t), y0 = Y0;
  repaint(R, S.world); world = S.world;
  dodi.g.visible = true; sari.g.visible = true; deskCup.visible = true; handCup.visible = false; remote.visible = false;
  papers.forEach(p => p.visible = false); dr.g.visible = false; portal.g.visible = false; portal.light.intensity = 0;
  let sunAt = [1, y0 + 1, -12.5], sunHalf = 9, focus = 2.5, aper = 0;
  dodi.g.rotation.set(0, 0, 0); dodi.g.scale.set(1, 1, 1);
  // Sari: always at her desk, typing, never looking up
  sari.g.position.set(-3.45, y0 + .5 - sari.spec.height * .44, -10.6); sari.g.rotation.y = -Math.PI / 2;
  sari.act('typing', tq);
  // extras: where each one is in this shot (hidden unless placed)
  for (const e of Object.values(extras)) e.g.visible = false;
  const place = (e, x, y, z, ry, pose, pt = tq, ex = {}) => { e.g.visible = true; e.g.position.set(x, y, z); e.g.rotation.set(0, ry, 0); e.act(pose, pt); e.look = e.expr(undefined, ex); };
  let expr = {}, near = .05;
  const sitY = y0 + .5 - dodi.spec.height * .44;
  const breathe = .01 * Math.sin(tq * 2.4);

  if (['desk', 'orbit', 'whatif', 'portal'].includes(S.id)) place(extras.bos, 6.5, y0, -7.5, -2.3, 'handsOnHips');
  if (S.id === 'desk') {
    dodi.g.position.set(0, sitY, -13.25);
    dodi.pose({ arm: [[-1.1, .15, -.6], [-1.1, -.15, -.6]], legs: [-Math.PI / 2, -Math.PI / 2], knees: [Math.PI / 2, Math.PI / 2], squash: breathe, nod: .05 });
    expr = { sm: .25, look: [0, .1], lid: blink(tq) ? 1 : .15 };
    const k = eio(seg(t, 0, 3.4));
    lookAt([lerp(-.25, -.15, k), y0 + 1.55, lerp(-10.5, -11.0, k)], [0, y0 + 1.12, -13.6]);
    focus = lerp(2.85, 2.35, k); aper = 22;
  }
  else if (S.id === 'orbit') {
    dodi.g.position.set(0, sitY, -13.25);
    dodi.pose({ arm: [[-1.1, .15, -.6], [-1.1, -.15, -.6]], legs: [-Math.PI / 2, -Math.PI / 2], knees: [Math.PI / 2, Math.PI / 2], squash: breathe, nod: -.1 });
    expr = { sm: .1, look: [0, -.3], lid: .1 };
    const u = seg(t, 3.4, 9.0), r = lerp(8.5, 420, eio(u) ** 1.35), y = lerp(y0 + 1.5, y0 + 260, eio(seg(t, 4.2, 9.0)) ** 1.3);
    const a = lerp(Math.PI - .42, Math.PI + 2.3, eio(seg(t, 4.0, 9.0)));   // start outside the window (-z), swing round the tower
    const c = [0, 0, lerp(-13.3, 0, eio(seg(t, 3.4, 6.0)))];
    const look = [0, lerp(y0 + 1.2, y0 - 420, eio(seg(t, 6.2, 9.0))), c[2]];
    lookAt(orbitPos(c, r, a, y), look); near = r > 40 ? 1 : .05;
    sunAt = [0, y0 - lerp(0, 120, u), 0]; sunHalf = lerp(30, 320, eio(u)); focus = r; aper = r < 30 ? 10 : 0;
  }
  else if (S.id === 'lift') {
    const ly = -5000;
    dodi.g.position.set(.1, ly, .35); dodi.g.rotation.y = Math.PI;   // facing the doors (and the camera)
    place(extras.kurir, -.1, ly, .85, Math.PI + .1, 'idle', tq, { lid: .55 }); place(extras.ibu, .62, ly, .75, Math.PI - .35, 'armsCrossed', tq, { look: [-.6, 0] });   // behind him on the right, clear of the camera's line to him
    handCup.visible = true; deskCup.visible = false;
    const sip = env(t, 10.6, 11.35);
    dodi.pose({ arm: [[0, .12, 0], [-.4 - 1.5 * sip, -.15, -1.6 * sip - .4]], squash: breathe, nod: -.12 * sip + .05 });
    const tk = talking('dodi', t);
    expr = { sm: tk ? -.4 : -.2, o: tk?.o ?? 0, w: tk?.w ?? 1, look: [0, -.6 + .6 * seg(t, 9.4, 9.9)], lid: blink(tq) ? 1 : .45, browTilt: -.6 };
    const k = eio(seg(t, 9.0, 12.8));
    lookAt([lerp(-.72, -.6, k), ly + 1.75, lerp(-.8, -.68, k)], [.1, ly + 1.45, .5]); cam.fov = 66;
    focus = 1.25; aper = 12;
  }
  else if (S.id === 'whatif' || S.id === 'silence' || S.id === 'portal') {
    dodi.g.position.set(DODI_WIN[0], y0, DODI_WIN[2]); dodi.g.rotation.y = Math.PI;   // standing at the window, facing out
    if (S.id === 'whatif') {
      // one moment, frozen: him reaching for the window latch. The camera circles; the what-ifs play on either side.
      dodi.pose({ arm: [[0, .15, 0], [-1.45, -.1, -.2]], lean: .08, nod: .05 });
      expr = { sm: -.1, look: [.2, -.2], lid: .05, o: .15 };
      const a = lerp(.7, 3.55, eio(seg(t, 12.8, 19.4)));
      lookAt(orbitPos([DODI_WIN[0], 0, DODI_WIN[2]], 2.1, a, y0 + 1.45), [DODI_WIN[0], y0 + 1.25, DODI_WIN[2] - .2]); focus = 2.1; aper = 18;
      // what-if A: open it a little, and the papers leave
      papers.forEach((p, i) => {
        const s = 13.3 + i * .16, u = clamp((t - s) / 2.8); p.visible = t < 17.2;
        const h = k => hash(i * 7.7 + k);
        p.position.set(lerp(.3 + h(1) * .9, -4 + h(2) * 10, u), y0 + .85 + u * (1.5 + 4 * h(3)) + Math.sin(u * 9 + i) * .3, lerp(-12.6, -30 - 14 * h(4), u ** 1.6));
        p.rotation.set(u * 9 * h(5), u * 7, u * 11 * h(6));
      });
      // what-if B: order lunch, and the drone arrives (it has been flying for three hours)
      dr.g.visible = t > 15.6;
      const v = eo(seg(t, 15.6, 18.6));
      dr.g.position.set(lerp(9, 2.9, v), y0 + lerp(-3, 2.3, v) + .05 * Math.sin(t * 7), lerp(-34, -13.2, v)); dr.g.rotation.y = .4;
      dr.rot.forEach((r, i) => r.rotation.y = tq * 40 + i);
    } else if (S.id === 'silence') {
      dodi.pose({ arm: [[0, .12, 0], [0, -.12, 0]], nod: 0 });
      const tk = talking('dodi', t);
      expr = { sm: tk ? -.2 : -.55, o: tk?.o ?? 0, w: tk?.w ?? 1, look: [0, 0], lid: blink(tq) && t > 21.2 ? 1 : 0, browTilt: .8 };
      const k = seg(t, 19.4, 22.6);
      lookAt([DODI_WIN[0] - .08, y0 + 1.68, lerp(-15.25, -15.05, k)], [DODI_WIN[0], y0 + 1.6, DODI_WIN[2]]);   // just outside the window, at his face
      focus = lerp(1.15, .95, k); aper = 9;
      dr.g.visible = true; dr.g.position.set(2.9, y0 + 2.3 + .05 * Math.sin(t * 7), -13.2); dr.rot.forEach((r, i) => r.rotation.y = tq * 40 + i);
    } else {
      // the shortcut: the remote, the glowing button, a portal on the floor
      remote.visible = true;
      const press = env(t, 22.9, 23.4), hop = seg(t, 24.55, 25.15);
      dodi.pose({ arm: [[-1.2 + .2 * press, .2, -.4], [0, -.12, 0]], nod: .25 * seg(t, 23.2, 23.6), squash: hop > 0 && hop < .35 ? .18 : 0 });
      const open = popOpen(t - 23.3), P = [1.5, y0 + .02, -12.2];
      portal.g.visible = t > 23.3; portal.g.position.set(...P); portal.g.rotation.set(0, 0, 0); portal.g.scale.setScalar(Math.max(.001, .95 * open)); portal.light.intensity = 5 * Math.min(1, open);
      // he turns, hops in, gets sucked down
      dodi.g.rotation.y = lerp(Math.PI, 0, eio(seg(t, 23.6, 24.2)));
      const hx = lerp(DODI_WIN[2], P[2], eio(hop));
      dodi.g.position.set(1.5, y0 + Math.sin(Math.PI * Math.min(hop, 1)) * .6 - 1.8 * ei(seg(t, 25.0, 25.35)), hx);
      const suck = seg(t, 25.0, 25.35); dodi.g.scale.set(1 - suck * .7, 1 + suck * .6, 1 - suck * .7); dodi.g.visible = t < 25.35;
      expr = { sm: .45, look: [0, .3], lid: .05 };
      const rush = ei(seg(t, 25.2, 26.4));
      const from = [3.9, y0 + 2.5, -9.2], to = [P[0] + .01, y0 + .6, P[2] + .01];
      lookAt([lerp(from[0], to[0], rush), lerp(from[1], to[1], rush), lerp(from[2], to[2], rush)], [lerp(1.2, P[0], rush), lerp(y0 + .7, y0, rush), lerp(-13.2, P[2], rush)]);
      cam.fov = lerp(50, 70, rush); focus = lerp(5.2, .6, rush); aper = lerp(12, 0, rush);
    }
  }
  else if (S.id === 'street') {
    // street level, same tower, everything beige. He drops out of a portal in the sky
    const G = [0, 0, -40];
    { // placed off the camera's line to him: 8° right at 10 m (guard), crossing at 7 m (trader)
      const d = [-.447, .894], q = [.894, .447], c = [1.7, -43.4], u = lerp(3, -3, seg(t, 26.4, 30));
      place(extras.satpam, c[0] + 10 * d[0] + 1.4 * q[0], 0, c[1] + 10 * d[1] + 1.4 * q[1], 2.68, 'armsCrossed');
      place(extras.pedagang, c[0] + 7 * d[0] + u * q[0], 0, c[1] + 7 * d[1] + u * q[1], -2.03, 'walk', tq); }
    handCup.visible = true; deskCup.visible = false;
    const fall = seg(t, 26.4, 26.58), land = t - 26.58;
    const sq = land > 0 ? .25 * Math.exp(-land * 6) * Math.cos(land * 22) : -.15;
    dodi.g.position.set(G[0], lerp(2.4, 0, ei(fall)), G[2]); dodi.g.rotation.y = 2.45;
    const sip = env(t, 28.4, 29.1);
    dodi.pose({ arm: [[0, .15, 0], [-.4 - 1.5 * sip, -.15, -1.6 * sip - .4]], squash: sq });
    const tk = talking('dodi', t);
    expr = { sm: tk ? -.3 : -.5, o: tk?.o ?? 0, w: tk?.w ?? 1, lid: .55, look: [-.2, 0], browTilt: -.5 };
    const tilt = eio(seg(t, 29.0, 30.0));
    lookAt([1.7, 1.05, -43.4], [lerp(.1, 0, tilt), lerp(1.15, 900, tilt ** 1.5), lerp(-40.2, -15, tilt)]);
    near = .1; sunAt = [0, 2, -36]; sunHalf = 30; focus = 3.75; aper = lerp(18, 0, tilt);
    const pk = 1 - seg(t, 26.5, 27.0); portal.g.visible = pk > 0; portal.g.position.set(0, 2.7, -40); portal.g.rotation.set(Math.PI, 0, 0); portal.g.scale.setScalar(Math.max(.001, .9 * pk)); portal.light.intensity = 9 * pk;
  }
  if (S.id !== 'portal' && S.id !== 'lift') cam.fov = S.id === 'silence' ? 38 : 50;
  cam.near = near; cam.far = 40000; cam.updateProjectionMatrix();
  dodi.look = expr; sari.look = { sm: 0, look: [0, .5], lid: .5 };
  CG.post.dof.focus = focus; CG.post.dof.aper = aper * CG.scale;   // aperture in render pixels (lite renders smaller)
  return { sunAt, sunHalf };
}
const env = (t, a, b) => Math.min(seg(t, a, a + .25), 1 - seg(t, b - .25, b));
const popOpen = x => x <= 0 ? 0 : back(clamp(x / .32), .9);   // gentle overshoot (~12 %)

// ── per-frame textures ──
function drawPortal(t) {
  const { g, c, tex } = portal.tex, r = c.width / 2; g.clearRect(0, 0, c.width, c.height);
  const grd = g.createRadialGradient(r, r, 0, r, r, r); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(.35, 'rgba(120,240,255,.9)'); grd.addColorStop(1, 'rgba(0,140,200,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(r, r, r, 0, TAU); g.fill();
  g.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) { g.beginPath(); for (let i = 0; i <= 40; i++) { const s = i / 40, a = arm / 4 * TAU + s * 4.4 - t * 5; const x = r + Math.cos(a) * s * r * .95, y = r + Math.sin(a) * s * r * .95; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineWidth = 26; g.strokeStyle = 'rgba(255,255,255,.55)'; g.stroke(); }
  tex.needsUpdate = true;
}
let lastFloor = -1;
function liftDisplay(t) {
  const n = Math.max(1, Math.min(1000, Math.round(1 + 999 * eio(seg(Math.floor(t * 12) / 12, 9.2, 12.5)))));
  if (n === lastFloor) return; lastFloor = n;
  const { g, c, tex } = disp; g.fillStyle = '#120818'; g.fillRect(0, 0, c.width, c.height);
  g.font = '400 84px "VT323"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#c8ff4d'; g.fillText(String(n).padStart(4, '0'), c.width / 2, c.height / 2 + 4);
  tex.needsUpdate = true;
}
// swirl wipe into the portal (screen space): soft light arms grow until they fill the frame
function swirl(t, k, P) {
  if (k <= 0) return;
  const v = new THREE.Vector3(...P).project(cam), g = OV.g, cx = (v.x * .5 + .5) * FW, cy = (.5 - v.y * .5) * FH, Rmax = Math.hypot(FW, FH) * 1.05;
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, Rmax * k); grd.addColorStop(0, '#ffffff'); grd.addColorStop(.6, '#bff7ff'); grd.addColorStop(1, 'rgba(61,232,255,0)');
  g.save(); g.globalAlpha = Math.min(1, k * 1.8); g.fillStyle = grd; g.fillRect(0, 0, FW, FH); g.restore();
  for (let arm = 0; arm < 5; arm++) {
    const pts = []; for (let i = 0; i <= 40; i++) { const s = i / 40, a = arm / 5 * TAU + s * 5 - t * 9; pts.push([cx + Math.cos(a) * s * Rmax * k, cy + Math.sin(a) * s * Rmax * k]); }
    OV.stroke(OV.path(pts, false), 30 + 50 * k, arm % 2 ? GLOW : '#ffffff', .7);
  }
}

// title: stacked Titan One, pop-in one line per drawing, wobble while held, pop-out
function title(t) {
  const [a, b] = TITLE_T; if (t < a || t > b + .2) return;
  const g = OV.g, step = Math.floor(t * 12);
  TITLE.forEach((s, i) => {
    const k = Math.floor((t - a) * 12) - i; if (k < 0) return;
    const POP = [.5, 1.2, .93, 1.03, 1], sc = (POP[k] ?? 1) * (t > b ? Math.max(0, 1 - (t - b) * 6) : 1); if (sc <= 0) return;
    const y = 420 + i * 112, rot = ((step + i) % 3 - 1) * .012;
    g.save(); g.translate(FW / 2, y); g.rotate(rot); g.scale(sc * (2 - (POP[k] ?? 1)) ** .3, sc);
    g.font = '400 98px "Titan One"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = OV.INK; g.strokeText(s, 0, 4);
    g.fillStyle = i === 2 ? '#ffe14d' : '#ffffff'; g.fillText(s, 0, 0); g.restore();
  });
}

// subtitles: Baloo 2 ExtraBold, white with a thick ink outline, speaker pill; pop-in squash, outline boil, a little sway
export const SUB = { y: 1418, maxW: 860, size: 62 };
export function cues() {
  const out = [];
  for (const [id, t0] of Object.entries(VO)) {
    const L = line(id), d = vdur(id), parts = L.text.match(/[^.?!]+[.?!…]*\s*/g).map(s => s.trim()).filter(Boolean);
    const total = parts.reduce((s, p) => s + p.length, 0); let tt = t0;
    parts.forEach((p, i) => { const dd = d * p.length / total; out.push({ id: `${id}.${i}`, who: L.speaker, text: p, t0: tt, t1: i === parts.length - 1 ? tt + dd + .35 : tt + dd }); tt += dd; });
  }
  // never into the next cue or across the silence
  out.sort((a, b) => a.t0 - b.t0); for (let i = 0; i < out.length - 1; i++) out[i].t1 = Math.min(out[i].t1, out[i + 1].t0 - .04);
  return out;
}
function wrap(g, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const s = cur ? cur + ' ' + w : w; if (g.measureText(s).width > maxW && cur) { lines.push(cur); cur = w; } else cur = s; }
  if (cur) lines.push(cur); return lines;
}
export function subBoxes(t) {
  const g = OV.g, out = []; g.save(); g.font = `800 ${SUB.size}px "Baloo 2"`;
  for (const c of cues()) if (t >= c.t0 && t < c.t1) {
    const ls = wrap(g, c.text, SUB.maxW), lh = SUB.size * 1.08, w = Math.max(...ls.map(l => g.measureText(l).width));
    const y0 = SUB.y - (ls.length - 1) * lh / 2;
    out.push({ c, ls, lh, w, x0: FW / 2 - w / 2 - 14, y0: y0 - lh / 2 - 46, x1: FW / 2 + w / 2 + 14, y1: y0 + (ls.length - .5) * lh + 10 });
  }
  g.restore(); return out;
}
function subtitles(t) {
  const g = OV.g, step = Math.floor(t * 12);
  for (const B of subBoxes(t)) {
    const k = Math.floor((t - B.c.t0) * 12), POP = [.55, 1.16, .94, 1.02, 1], s = POP[k] ?? 1;
    const sway = ((step + B.c.id.length) % 3 - 1) * .01, jx = ((step * 7) % 3 - 1) * .8, jy = ((step * 5) % 3 - 1) * .8;
    g.save(); g.translate(FW / 2, SUB.y); g.rotate(sway); g.scale(s * (k < 3 ? (2 - s) ** .5 : 1), s); g.translate(-FW / 2, -SUB.y);
    // speaker pill
    const name = B.c.who === 'dodi' ? 'DODI' : 'NARATOR', pc = B.c.who === 'dodi' ? '#ff5a4e' : '#5b6bd6';
    g.font = '800 30px "Baloo 2"'; const pw = g.measureText(name).width + 34, px = FW / 2 - B.w / 2, py = B.y0 + 8;
    const pill = new Path2D(); pill.roundRect(px, py, pw, 40, 20);
    OV.fillP(pill, pc); OV.stroke(pill, 5);
    g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, px + 17, py + 22);
    g.font = `800 ${SUB.size}px "Baloo 2"`; g.textAlign = 'center'; g.lineJoin = 'round';
    const top = SUB.y - (B.ls.length - 1) * B.lh / 2;
    B.ls.forEach((l, i) => { const y = top + i * B.lh + 18; g.lineWidth = 10; g.strokeStyle = OV.INK; g.strokeText(l, FW / 2 + jx, y + jy); g.fillStyle = '#ffffff'; g.fillText(l, FW / 2, y); });
    g.restore();
  }
}

// ── one frame ──
export function frame(t) {
  const tq = Math.floor(t * 12 + 1e-6) / 12;   // characters on twos; the camera moves on ones
  OV.clear();
  const { sunAt, sunHalf } = poseScene(t, tq);
  const id = shotAt(t).id, sky = world.sky && SKIES.get(world);
  scene.background = sky ? sky.background : new THREE.Color('#000');
  scene.environment = (sky ?? SKIES.get(SKYW)).env; scene.environmentIntensity = sky ? world.envK ?? .3 : .25; scene.backgroundIntensity = world.bgK ?? .5;
  scene.fog = world.fog ? new THREE.FogExp2(world.fog[0], world.fog[1]) : null;
  CG.r.toneMappingExposure = world.exposure ?? 1;
  CG.sun.intensity = sky ? world.sunK ?? 2.4 : 0; aimSun(CG.sun, (sky ?? SKIES.get(SKYW)).sunDir, new THREE.Vector3(...sunAt), sunHalf);
  liftLamp.intensity = id === 'lift' ? 6 : 0; disp.mesh.visible = id === 'lift';
  const inside = ['desk', 'whatif', 'silence', 'portal'].includes(id);
  fill.intensity = inside ? (id === 'silence' ? 1.6 : 7) : 0;   // the close-up is a metre from the lamp fill.position.copy(cam.position).add(new THREE.Vector3(0, .4, 0));
  if (inside) scene.backgroundIntensity = .32;
  if (id === 'lift') liftDisplay(t);
  if (portal.g.visible) drawPortal(t);
  scene.updateMatrixWorld(true); cam.updateMatrixWorld(true);
  tw.update(cam, FH);
  cam.layers.enable(1); CG.r.shadowMap.needsUpdate = true; CG.r.setRenderTarget(SHADOW_RT); CG.r.render(scene, cam); CG.r.setRenderTarget(null);
  cam.layers.set(0); CG.render();   // the world, with the people's shadows
  // the people: an id render where every prop is an occluder, then traced and inked on the 2D layer
  const bg = scene.background, fog = scene.fog; scene.background = null; scene.fog = null;
  for (const [m] of PROPS) m.material = OCC[m.material.side] ?? OCC[0];
  cam.layers.enable(1); const S = snap(N, scene, cam); cam.layers.set(0);
  for (const [m, c] of PROPS) m.material = c;
  scene.background = bg; scene.fog = fog;
  TN.begin(t); TN.drawRegions(shapes(S));
  for (const r of [dodi, sari, ...Object.values(extras)]) if (r.g.visible) face(r, cam, S, r.look ?? r.expr());
  if (id === 'portal') swirl(t, seg(t, 25.55, 26.38), [1.5, Y0, -12.2]);
  title(t);
  subtitles(t);
}

// Reading check: the printed words (not the subtitle bar, whose hold the cues set)
export function texts(t) {
  const out = [];
  if (t >= TITLE_T[0] + 3 / 12 && t <= TITLE_T[1]) out.push({ id: 'title', text: TITLE.join(' '), x0: 60, y0: 350, x1: FW - 60, y1: 700 });
  if (shotAt(t).id === 'lift') out.push({ id: 'floor', text: '1000', x0: 380, y0: 200, x1: 700, y1: 360, pass: true });
  return out;
}
// Sound events for the mix (core/render/events.mjs exports them)
export const EV = [
  ...Object.entries(VO).map(([id, t]) => ({ t, type: 'vo', id })),
  { t: .08, type: 'sfx', name: 'pop' }, { t: .17, type: 'sfx', name: 'pop' }, { t: .25, type: 'sfx', name: 'pop' },
  { t: 3.4, type: 'sfx', name: 'whoosh' }, { t: 3.4, type: 'amb', name: 'wind', t1: 9.0 },
  { t: 9.0, type: 'amb', name: 'liftHum', t1: 12.8 }, { t: 9.05, type: 'sfx', name: 'ding' }, { t: 12.45, type: 'sfx', name: 'ding' },
  { t: 10.7, type: 'sfx', name: 'slurp' },
  { t: 12.8, type: 'amb', name: 'room', t1: 26.4 }, { t: 13.35, type: 'sfx', name: 'gust' }, { t: 13.5, type: 'sfx', name: 'flutter' },
  { t: 15.6, type: 'amb', name: 'drone', t1: 22.6 },
  { t: SILENCE[0], type: 'silence', t1: SILENCE[1] },
  { t: 22.95, type: 'sfx', name: 'beep' }, { t: 23.3, type: 'sfx', name: 'portalOpen' }, { t: 24.6, type: 'sfx', name: 'boing' },
  { t: 25.0, type: 'sfx', name: 'suck' }, { t: 25.55, type: 'sfx', name: 'swirl' },
  { t: 26.4, type: 'amb', name: 'street', t1: 30 }, { t: 26.58, type: 'sfx', name: 'thud' }, { t: 28.5, type: 'sfx', name: 'slurp' },
  // music cues: the theme on the floor, magenta lift muzak, the what-if, cut for the silence, the portal, the beige street
  { t: 0, type: 'cue', name: 'theme' }, { t: 9.0, type: 'cue', name: 'lift' }, { t: 12.8, type: 'cue', name: 'whatif' },
  { t: 22.6, type: 'cue', name: 'portal' }, { t: 26.4, type: 'cue', name: 'street' },
];
