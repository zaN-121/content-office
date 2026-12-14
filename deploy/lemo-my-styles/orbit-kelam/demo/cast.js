// Orbit CG cast: the shared actor kit (actors.js) with physical materials and a 3D face that takes the scene's light.
import * as THREE from 'three';
import { region, mesh } from './engine/regions.js';
import { makeActorKit, makeSpec, castFor, EXPR, POSES, ROLES, VIBES } from './actors.js';
import { lerp, clamp } from '/core/lib.js';
export { makeSpec, castFor, EXPR, POSES, ROLES, VIBES };

const MAT = { skin: { rough: .55, sheen: .35, clear: .05 }, cloth: { rough: .88, sheen: .7 }, hair: { rough: .5, sheen: .5 }, shoe: { rough: .35, clear: .5 },
  metal: { rough: .28, metal: .9 }, glass: { rough: .05, clear: 1, metal: .3 }, eye: { rough: .15, clear: 1 }, iris: { rough: .1, clear: 1 }, mouth: { rough: .5 } };
const look = (kind, col) => ({ col, ...MAT[kind], look: kind === 'glass' || kind === 'eye' || kind === 'iris' || kind === 'mouth' ? 'cel' : 'cel', ink: kind === 'eye' || kind === 'iris' || kind === 'mouth' ? 0 : undefined });

// eyes with irises and lids, brows, a nose by shape, a mouth that opens with the voice; sizes from spec.face
function face3D(rig, R) {
  const { head, hr, spec: s } = rig, F = s.face, er = hr * .21 * F.eye;
  const white = R('eye', '#f7f5f0'), iris = R('iris', F.iris), mouthR = R('mouth', '#3a1220'), skin = rig.Rg.head, hair = rig.Rg.hair;
  const eyes = [-1, 1].map(k => {
    const e = new THREE.Group(); e.position.set(k * hr * .34, hr * .12, hr * .74); head.add(e); e.scale.y = F.eyeShape;
    e.add(mesh(new THREE.SphereGeometry(er, 24, 16), white));
    const ir = new THREE.Group(); e.add(ir); const ii = mesh(new THREE.SphereGeometry(er * .45, 16, 12), iris); ii.position.z = er * .78; ir.add(ii);
    const lid = mesh(new THREE.SphereGeometry(er * 1.08, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin); e.add(lid);
    const brow = mesh(new THREE.CapsuleGeometry(er * .16 * F.brow, er * 1.1, 4, 8), hair); brow.position.set(0, er * 1.55, er * .45); e.add(brow);
    return { e, ir, lid, brow, k };
  });
  const nose = mesh(new THREE.SphereGeometry(hr * .11, 16, 12), skin); nose.position.set(0, -hr * .08, hr * .95); head.add(nose);
  nose.scale.set(...{ button: [1, 1, 1], long: [.8, 1.5, 1.3], wide: [1.5, .9, .9], small: [.7, .7, .8] }[F.nose] ?? [1, 1, 1]);
  if (F.blush) for (const k of [-1, 1]) { const b = mesh(new THREE.SphereGeometry(hr * .14, 12, 8), R('skin', '#ef8f8f')); b.position.set(k * hr * .5, -hr * .15, hr * .78); b.scale.set(1, .55, .35); head.add(b); }
  const mouth = mesh(new THREE.SphereGeometry(1, 24, 12), mouthR); head.add(mouth);
  rig.face = ({ o = 0, w = 1, sm = .2, lid = .12, look: lk = [0, 0], browTilt = 0 } = {}) => {
    for (const E of eyes) {
      E.ir.rotation.set(-lk[1] * .45, lk[0] * .5, 0); E.lid.rotation.x = lerp(-1.05, 1.5, clamp(lid));
      E.brow.rotation.set(0, 0, Math.PI / 2 + E.k * browTilt * .35); E.brow.position.y = er * (1.55 - .15 * Math.abs(browTilt));
    }
    const open = clamp(o); mouth.scale.set(hr * .2 * w * F.mouth * (1 + .3 * sm), hr * (.035 + .2 * open), hr * .08);
    mouth.position.set(0, -hr * (.42 - .03 * sm - .06 * open), hr * .86);
  };
  rig.face();
}
export const { actor } = makeActorKit({ region, mesh, look, face3D });
export const person = (spec, parent) => actor(spec, parent);

// the test film's two leads, fixed (a division keeps its recurring cast like this, or in casts/<division>.json)
export const PRESETS = {
  dodi: makeSpec({ name: 'Dodi', role: 'pekerja kantor', height: 1.75, build: 'slim', head: 'round', headSize: 1.15, skin: '#e2a47c', hair: 'quiff', hairColor: '#2b1d16', headwear: 'none', facial: 'none',
    top: 'shirt', bottom: 'pants', tie: 1, accessories: ['lanyard'], colors: { top: '#f4f1ea', accent: '#e0463e', bottom: '#34459a', shoe: '#6b3a22' }, face: { eye: 1, eyeShape: 1, brow: 1, nose: 'button', mouth: 1, blush: false, iris: '#4a2c1a' } }, 1),
  sari: makeSpec({ name: 'Sari', role: 'programmer', gender: 'wanita', height: 1.55, build: 'round', head: 'wide', headSize: 1.2, skin: '#b87850', hair: 'bun', hairColor: '#1a1414', headwear: 'none', facial: 'none',
    top: 'hoodie', bottom: 'pants', accessories: ['glasses', 'headset'], colors: { top: '#6fd3a8', accent: '#2fb5a0', bottom: '#4a3550', shoe: '#222' }, face: { eye: .9, eyeShape: .8, brow: 1.4, nose: 'small', mouth: .9, blush: true } }, 2),
};
