// Orbit Toon cast: the shared actor kit (actors.js) with toon recipes (flat fill, a darker hard shadow, ink) and a 2D face
// drawn over the projected 3D head, shaped by spec.face (eye size and shape, brow weight, nose, mouth width, blush).
import * as THREE from 'three';
import { region, mesh, idAt } from './engine/npr.js';
import { eye, mouth, brow, path, fillP, ink } from './engine/toon.js';
import { makeActorKit, makeSpec, castFor, EXPR, POSES, ROLES, VIBES } from './actors.js';
export { makeSpec, castFor, EXPR, POSES, ROLES, VIBES };

const shade = col => { const c = new THREE.Color(col); const h = {}; c.getHSL(h); return '#' + new THREE.Color().setHSL((h.h + .98) % 1, Math.min(1, h.s * 1.05), h.l * .74).getHexString(); };
const look = (kind, col) => ({ col, sh: kind === 'glass' ? null : shade(col), ow: kind === 'glass' ? 5 : kind === 'metal' ? 6 : 9 });
export const { actor } = makeActorKit({ region, mesh, look });
export const person = (spec, parent) => actor(spec, parent);

const _v = new THREE.Vector3();
export function face(rig, cam, S, expr = {}) {
  const { head, hr, spec } = rig, F = spec.face;
  const pr = (x, y, z) => { _v.set(x, y, z).applyMatrix4(head.matrixWorld).project(cam); return [(_v.x * .5 + .5) * 1080, (.5 - _v.y * .5) * 1920, _v.z]; };
  const c = pr(0, 0, 0), top = pr(0, hr, 0);
  if (c[2] > 1 || c[2] < -1) return;
  const R = Math.hypot(top[0] - c[0], top[1] - c[1]); if (R < 7) return;
  _v.set(0, 0, 1).transformDirection(head.matrixWorld); const toCam = cam.position.clone().sub(head.getWorldPosition(new THREE.Vector3())).normalize();
  if (_v.dot(toCam) < .15) return;
  const seen = ([x, y]) => idAt(S, x, y) === rig.Rg.head;
  const lw = Math.max(4, Math.min(9, R * .07));
  if (F.blush) for (const s of [-1, 1]) { const b = pr(s * hr * .5, -hr * .15, hr * .8); if (seen(b)) { const P = new Path2D(); P.ellipse(b[0], b[1], R * .16, R * .08, 0, 0, Math.PI * 2); fillP(P, '#ef8f8f', .55); } }
  for (const s of [-1, 1]) {
    const e = pr(s * hr * .34, hr * .12, hr * .9); if (!seen(e)) continue;
    eye(e[0], e[1], R * .27 * F.eye, R * .33 * F.eye * F.eyeShape, { lid: expr.lid ?? .12, look: expr.look ?? [0, 0], pupil: Math.max(3, R * .065 * F.eye), skin: spec.skin, lw });
    const b = pr(s * hr * .36, hr * (.48 + .14 * F.eye * F.eyeShape), hr * .82); if (seen(b)) brow(b[0], b[1], R * .38, s * (expr.browTilt ?? 0) * R * .08, lw * F.brow);
  }
  const n = pr(0, -hr * .1, hr), nw = { button: [.1, .08], long: [.07, .16], wide: [.16, .08], small: [.06, .05] }[F.nose] ?? [.1, .08];
  if (seen(n)) ink(path([[n[0] - R * nw[0], n[1]], [n[0], n[1] + R * nw[1]], [n[0] + R * nw[0], n[1]]], false), lw * .8);
  const m = pr(0, -hr * .42, hr * .9); if (seen(m)) mouth(m[0], m[1], R * .55 * F.mouth, { o: expr.o ?? 0, w: expr.w ?? 1, sm: expr.sm ?? .3, lw });
}

// the test film's two leads, fixed (same people as in Orbit CG)
export const PRESETS = {
  dodi: makeSpec({ name: 'Dodi', role: 'pekerja kantor', height: 1.75, build: 'slim', head: 'round', headSize: 1.15, skin: '#e9b48a', hair: 'quiff', hairColor: '#2b1d16', headwear: 'none', facial: 'none',
    top: 'shirt', bottom: 'pants', tie: 1, accessories: ['lanyard'], colors: { top: '#f4f1ea', accent: '#ff5a4e', bottom: '#3d4fa8', shoe: '#6b3a22' }, face: { eye: 1, eyeShape: 1, brow: 1, nose: 'button', mouth: 1, blush: false, iris: '#4a2c1a' } }, 1),
  sari: makeSpec({ name: 'Sari', role: 'programmer', gender: 'wanita', height: 1.55, build: 'round', head: 'wide', headSize: 1.2, skin: '#c98a5e', hair: 'bun', hairColor: '#1a1414', headwear: 'none', facial: 'none',
    top: 'hoodie', bottom: 'pants', accessories: ['glasses', 'headset'], colors: { top: '#7ee0b5', accent: '#2fb5a0', bottom: '#4a3550', shoe: '#222' }, face: { eye: .9, eyeShape: .8, brow: 1.4, nose: 'small', mouth: .9, blush: true } }, 2),
};
