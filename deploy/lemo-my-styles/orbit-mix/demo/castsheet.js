// Actor kit check page: ?cast=1 drawn, ?cast=sil solid-black silhouettes, ?cast=poses one person in every pose.
import * as THREE from 'three';
import { makeNPR, snap, shapes } from './engine/npr.js';
import * as TN from './engine/toon.js';
import { person, face, castFor, POSES } from './cast.js';
export const ROLES12 = ['pekerja kantor', 'satpam', 'ibu rumah tangga', 'kurir', 'koki', 'kakek', 'siswa', 'dokter', 'tukang', 'anak', 'atlet', 'pedagang']
  .map((role, i) => ({ role, vibe: ['ramah', 'galak', 'santai', 'gugup', 'ramah', 'santai', 'gugup', 'datar', 'kaget', 'ramah', 'ramah', 'santai'][i] }));
export async function init(canvas, mode) {
  TN.init(canvas); const N = makeNPR(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1080 / 1920, .1, 200);
  cam.position.set(0, 3.0, 26); cam.lookAt(0, 3.0, 0);
  const cast = [];
  if (mode === 'poses') {
    cam.fov = 22; cam.position.set(0, 2.4, 24); cam.lookAt(0, 2.4, 0); cam.updateProjectionMatrix();
    const spec = castFor([{ role: 'pekerja kantor' }], { seed: 4 })[0];
    Object.keys(POSES).forEach((name, i) => { const r = person(spec, scene), row = Math.floor(i / 4), col = i % 4; r.g.position.set((col - 1.5) * 1.15, (2 - row) * 2.0, 0); r.g.rotation.y = .5; r.act(name, .9); cast.push(r); });
  } else castFor(ROLES12, { seed: 3 }).forEach((s, i) => {
    const r = person(s, scene), row = Math.floor(i / 4), col = i % 4;
    r.g.position.set((col - 1.5) * 1.35, (2 - row) * 2.35, -row * .01); r.act(['idle', 'armsCrossed', 'handsOnHips', 'wave', 'talk', 'idle', 'shrug', 'point', 'cheer', 'wave', 'cheer', 'talk'][i], 1.2); cast.push(r);
  });
  return t => {
    scene.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const S = snap(N, scene, cam), SH = shapes(S), g = TN.ctx();
    TN.begin(t); g.fillStyle = '#f4efe2'; g.fillRect(0, 0, 1080, 1920);
    if (mode === 'sil') { for (const r of Object.keys(SH)) for (const ring of SH[r].rings) TN.fillP(TN.path(ring, true, 0), '#000'); return; }
    TN.drawRegions(SH); cast.forEach(r => face(r, cam, S, r.expr()));
  };
}
