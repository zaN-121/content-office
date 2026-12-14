// Look-dev pages: ?dev=corridor (the set + one lamp + one person). Used to judge the look before any film is cut.
import * as THREE from 'three';
import { makeCG } from './engine/cgk.js';
import { setLens, setFog } from './engine/anime.js';
import { practical, moon } from './engine/practicals.js';
import { buildSet, SET } from './set.js';
import { person, castFor } from './cast.js';
import { animePerson } from './animeActor.js';
import { neutral, pose } from './engine/skel.js';
import { exprState } from './engine/face.js';
import { MOVES } from './engine/moves.js';
import { GAITS } from './engine/motion.js';
import { makePerformer } from './engine/perform.js';

export async function init(canvas, overlay, mode) {
  if (mode === 'cast') return castPage(canvas);
  if (mode === 'face') return facePage(canvas);
  if (mode === 'reel') return reelPage(canvas);
  const W = 1080, H = 1920, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, W / H, .05, 120);
  const CG = makeCG(canvas, W, H, scene, cam);
  const S = buildSet(scene, 'nikotin');
  scene.background = new THREE.Color('#030405');
  scene.fog = new THREE.FogExp2(S.P.fog, .085); setFog(scene.fog);
  scene.add(new THREE.HemisphereLight('#334055', '#0c0a08', .9));
  const lamp = practical(scene, { kind: 'oil', pos: [-1.05, 1.9, -11.5], power: 26, dist: 14, seed: 1, haloSize: 2.4 });
  const hand = practical(scene, { kind: 'oil', pos: [.2, 1.0, -4.1], power: 5, dist: 9, shadow: true, seed: 2, haloSize: 1.0 });
  moon(scene, { from: [8, 3.2, -6], to: [-1, .4, -6], power: 90 });
  const rani = person(castFor([{ role: 'siswa', gender: 'wanita', vibe: 'gugup' }], { seed: 5 })[0], scene);
  rani.g.position.set(.25, 0, -5.2); rani.g.rotation.y = Math.PI;
  rani.act('idle', 0);
  cam.position.set(0, 1.5, 0.4); cam.lookAt(0, 1.2, -9); setLens(cam, H);
  CG.post.dof.focus = 6; CG.post.dof.aper = 0;
  return t => { lamp.update(t); hand.update(t); scene.updateMatrixWorld(true); CG.post.film.uniforms.seed.value = Math.floor(t * 24) * 17.31; CG.render(); };
}

async function castPage(canvas) {
  const W = 1080, H = 1920, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .1, 80), CG = makeCG(canvas, W, H, scene, cam);
  scene.background = new THREE.Color('#0a0c10'); scene.fog = new THREE.FogExp2('#0a0c10', .02); setFog(scene.fog);
  scene.add(new THREE.HemisphereLight('#4a5a78', '#14100c', .35));
  const key = new THREE.PointLight('#ffb870', 22, 20, 1.6); key.position.set(-1.6, 1.8, 3.4); scene.add(key);
  const rim = new THREE.PointLight('#6f8fe0', 16, 20, 1.6); rim.position.set(2.4, 2.2, -2); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshToonMaterial({ color: '#1c1a18' })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const specs = castFor([{ role: 'siswa', gender: 'wanita', vibe: 'gugup', hair: 'long', top: 'dress', height: 1.58, headwear: 'none', hairColor: '#16110f', skin: '#d9a077', colors: { top: '#6a7a62', accent: '#d8d2c0', bottom: '#6a7a62', shoe: '#2a1a12' } }, { role: 'petani', gender: 'pria', hair: 'short', top: 'shirt', bottom: 'pants', height: 1.72, headwear: 'none', facial: 'none', hairColor: '#1b1613', skin: '#c98a5e', colors: { top: '#8a8470', bottom: '#2f3340', accent: '#b8b090', shoe: '#2a1a12' } }, { role: 'guru', gender: 'wanita', hair: 'bob', top: 'blouse', bottom: 'skirt', height: 1.64, headwear: 'none', hairColor: '#2b2420', skin: '#e9b48a', colors: { top: '#d8d4c4', bottom: '#4a3d34', accent: '#8a6a3c', shoe: '#1d1d25' } }], { seed: 7 });
  const who = specs.map((sp, i) => { const r = animePerson(sp, scene); r.g.position.set((i - 1) * .85, 0, 0); r.g.rotation.y = (1 - i) * .25; return r; });
  const names = ['neutral', 'afraid', 'terror', 'hollow', 'wrongSmile', 'cry'];
  cam.position.set(0, 1.3, 9.0); cam.lookAt(0, .95, 0); setLens(cam, H);
  const P = pose({ shoulderL: [.05, 0, -.08], shoulderR: [.05, 0, .08], elbowL: [-.25, 0, 0], elbowR: [-.25, 0, 0], kneeL: [.04, 0, 0], kneeR: [.04, 0, 0] });
  CG.post.dof.aper = 0;
  return t => { who.forEach((r, i) => { r.setPose(P); r.g.position.y = 0; r.g.updateMatrixWorld(true); r.g.position.y = -r.soleY(); r.setFace(exprState(names[(i * 2 + Math.floor(t)) % names.length]), t); });
    scene.updateMatrixWorld(true); CG.render(); };
}

async function facePage(canvas) {
  const W = 1080, H = 1920, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, W / H, .05, 40), CG = makeCG(canvas, W, H, scene, cam);
  const Q = new URLSearchParams(location.search), name = Q.get('e') ?? 'neutral', lightDir = Q.get('l') ?? 'side';
  scene.background = new THREE.Color('#07080a'); scene.fog = new THREE.FogExp2('#07080a', .03); setFog(scene.fog);
  scene.add(new THREE.HemisphereLight('#3a4560', '#100c0a', .45));
  const sp = castFor([{ role: 'siswa', gender: 'wanita', vibe: 'gugup', hair: 'long', top: 'dress', height: 1.58, headwear: 'none', hairColor: '#16110f', skin: '#d9a077', colors: { top: '#6a7a62', accent: '#d8d2c0', bottom: '#6a7a62', shoe: '#2a1a12' } }], { seed: 7 })[0];
  const r = animePerson(sp, scene); r.g.rotation.y = .28;
  const P = pose({ shoulderL: [.05, 0, -.08], shoulderR: [.05, 0, .08], elbowL: [-.25, 0, 0], elbowR: [-.25, 0, 0] }); r.setPose(P);
  const key = new THREE.PointLight('#ffb060', 9, 12, 1.6); scene.add(key);
  key.position.set(...({ side: [-.9, 1.4, .8], below: [.05, .95, .7], front: [0, 1.5, 1.6], back: [.4, 1.6, -1.0] }[lightDir]));
  const rim = new THREE.PointLight('#6f8fe0', 5, 12, 1.6); rim.position.set(1.2, 1.7, -.8); scene.add(rim);
  cam.position.set(0, 1.42, 1.75); cam.lookAt(0, 1.38, 0); setLens(cam, H); CG.post.dof.aper = 0;
  r.g.updateMatrixWorld(true); r.setFace(exprState(name), 0);
  return t => { scene.updateMatrixWorld(true); CG.render(); };
}

// ?dev=reel&m=<move>|g=<gait>&v=<m/s>&k=<stress>: one performer shown at 6 phases of the move side by side (a contact sheet)
async function reelPage(canvas) {
  const W = 1080, H = 1920, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .1, 80), CG = makeCG(canvas, W, H, scene, cam);
  const Q = new URLSearchParams(location.search), move = Q.get('m'), gaitName = Q.get('g'), v = +(Q.get('v') ?? 1.3), k = +(Q.get('k') ?? 0), N = +(Q.get('n') ?? 5);
  scene.background = new THREE.Color('#0a0c10'); scene.fog = new THREE.FogExp2('#0a0c10', .012); setFog(scene.fog);
  scene.add(new THREE.HemisphereLight('#8a9ab8', '#3c342c', 1.2));
  const key = new THREE.DirectionalLight('#ffd0a0', 1.6); key.position.set(-3, 6, 8); scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshToonMaterial({ color: '#25221e' })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const sp = castFor([{ role: 'siswa', gender: 'wanita', vibe: 'gugup', hair: 'long', top: 'dress', height: 1.58, headwear: 'none', hairColor: '#2a1d16', skin: '#d9a077', colors: { top: '#7a8a72', accent: '#d8d2c0', bottom: '#7a8a72', shoe: '#2a1a12' } }], { seed: 7 })[0];
  const who = Array.from({ length: N }, (_, i) => { const r = animePerson(sp, scene); r.g.position.set((i - (N - 1) / 2) * 1.0, 0, 0); r.g.rotation.y = .5; return r; });
  const dur = gaitName ? 1.2 : (MOVES[move]?.dur ?? 1);
  const seg = gaitName ? { t0: 0, t1: 99, gait: gaitName, v } : { t0: 0, t1: 99, move };
  const P = makePerformer({ segs: [{ t0: -5, t1: 0, move: 'idle' }, seg], H: 1.58, seed: 3, stress: () => k });
  cam.position.set(0, 1.1, 10.5); cam.lookAt(0, .85, 0); setLens(cam, H); CG.post.dof.aper = 0;
  return t => { who.forEach((r, i) => { const tt = .6 + (i / N) * dur + (gaitName ? 0 : 0); r.setPose(P.pose(tt)); r.setFace(exprState(k > .6 ? 'afraid' : 'neutral'), tt); r.g.position.y = 0; r.g.updateMatrixWorld(true); r.g.position.y = -r.soleY() + (P.pose(tt).pelvisPos[1] || 0) * 0; });
    scene.updateMatrixWorld(true); CG.render(); };
}
