// Actor kit check page: ?cast=1 lit, ?cast=sil solid-black silhouettes. Twelve people cast from role words, in three rows.
import * as THREE from 'three';
import { makeCG, bakeSky, aimSun } from './engine/cg.js';
import { person, castFor } from './cast.js';
export const ROLES12 = ['pekerja kantor', 'satpam', 'ibu rumah tangga', 'kurir', 'koki', 'kakek', 'siswa', 'dokter', 'tukang', 'anak', 'atlet', 'pedagang']
  .map((role, i) => ({ role, vibe: ['ramah', 'galak', 'santai', 'gugup', 'ramah', 'santai', 'gugup', 'datar', 'kaget', 'ramah', 'ramah', 'santai'][i] }));
export async function init(canvas, mode) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1080 / 1920, .1, 200);
  cam.position.set(0, 3.0, 26); cam.lookAt(0, 3.0, 0);
  const CG = makeCG(canvas, 1080, 1920, scene, cam), sky = bakeSky(CG.r, { elev: 35, azim: 160 });
  if (mode === 'poses') {   // one person in every pose, close
    cam.fov = 22; cam.position.set(0, 2.4, 24); cam.lookAt(0, 2.4, 0); cam.updateProjectionMatrix();
    const { POSES } = await import('./cast.js'); const spec = castFor([{ role: 'pekerja kantor' }], { seed: 4 })[0];
    Object.keys(POSES).forEach((name, i) => { const r = person(spec, scene), row = Math.floor(i / 4), col = i % 4; r.g.position.set((col - 1.5) * 1.15, (2 - row) * 2.0, 0); r.g.rotation.y = .5; r.act(name, .9); r.face?.(r.expr()); });
  } else castFor(ROLES12, { seed: 3 }).forEach((s, i) => {
    const r = person(s, scene), row = Math.floor(i / 4), col = i % 4;
    r.g.position.set((col - 1.5) * 1.35, (2 - row) * 2.35, -row * .01); r.act(['idle', 'armsCrossed', 'handsOnHips', 'wave', 'talk', 'idle', 'shrug', 'point', 'cheer', 'wave', 'cheer', 'talk'][i], 1.2);
    r.face?.(r.expr());
  });
  scene.background = new THREE.Color('#f4efe2'); scene.environment = sky.env; scene.environmentIntensity = .5;
  aimSun(CG.sun, sky.sunDir, new THREE.Vector3(0, 3, 0), 6); CG.sun.intensity = 2.2;
  if (mode === 'sil') scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: '#000' });
  return () => { scene.updateMatrixWorld(true); if (mode === 'sil') CG.r.render(scene, cam); else { CG.post.dof.aper = 0; CG.post.composer.render(); } };
}
