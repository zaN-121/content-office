// Orbit prop kit. Every prop is built from simple primitives with physically based materials, so anything new made the
// same way sits in the same world. Props take a role -> region map (from kit(palette)); generators take parameters.
// Per film: read the title, list the props it needs, use these (with parameters), build what is missing the same way,
// and add the ones other films will want back here.
import * as THREE from 'three';
import { region, mesh, imesh, recolor } from './engine/regions.js';
import { hash } from '/core/lib.js';

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
export const sph = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
export const put = (o, x, y, z, parent) => { o.position.set(x, y, z); parent.add(o); return o; };
export const grp = (x = 0, y = 0, z = 0, parent) => { const g = new THREE.Group(); g.position.set(x, y, z); parent?.add(g); return g; };

// Roles every world can colour. palette: { role: colour or [colour, unused] }. MATP: how each role's surface behaves.
const ROLES = ['floor', 'ceiling', 'wall', 'frame', 'desk', 'deskSide', 'chair', 'metal', 'screen', 'screenOn', 'cup', 'coffee', 'plant', 'pot',
  'cloud', 'core', 'slab', 'fin', 'cityA', 'cityB', 'cityC', 'ground', 'road', 'drone', 'droneGlow', 'paper', 'box', 'button', 'portal', 'liftWall', 'liftDoor', 'panel'];
const MATP = {
  floor: { rough: .32, clear: .3 }, ceiling: { rough: .9 }, wall: { rough: .8 }, frame: { rough: .3, metal: .85 },
  desk: { rough: .45, clear: .4 }, deskSide: { rough: .55 }, chair: { rough: .9, sheen: .6 }, metal: { rough: .28, metal: .9 },
  screen: { rough: .15, clear: 1 }, screenOn: { rough: .2, emit: 1.1 }, cup: { rough: .18, clear: .8 }, coffee: { rough: .05, clear: 1 },
  plant: { rough: .55, sheen: .3 }, pot: { rough: .85 }, cloud: { rough: 1, emit: .38, sheen: .4 }, core: { rough: .08, metal: .85 },
  slab: { rough: .75 }, fin: { rough: .3, metal: .8 }, cityA: { rough: .7 }, cityB: { rough: .6, metal: .3 }, cityC: { rough: .75 },
  ground: { rough: 1 }, road: { rough: .9 }, drone: { rough: .35, clear: .6 }, paper: { rough: .9, sheen: .2 }, box: { rough: .85 },
  liftWall: { rough: .32, metal: .55 }, liftDoor: { rough: .22, metal: .95 }, panel: { rough: .1, clear: 1 },
};
const colOf = v => Array.isArray(v) ? v[0] : v;
export function kit(palette) {
  const R = {};
  for (const k of ROLES) {
    const glow = palette.glow && (k === 'droneGlow' || k === 'portal' || k === 'button') ? { glow: palette.glow, glowK: k === 'portal' ? 2.2 : 4 } : {};
    R[k] = region({ col: colOf(palette[k] ?? palette.default), ...MATP[k], ...glow });
  }
  return R;
}
// swap a world's colours in place (the same regions, a new palette) — for a jump between worlds that share geometry
export function repaint(R, palette) { for (const k of ROLES) recolor(R[k], colOf(palette[k] ?? palette.default)); }

// ── furniture ──
export function desk(R, parent, { w = 1.6, d = .8, h = .75 } = {}) {
  const g = grp(0, 0, 0, parent);
  put(mesh(box(w, .06, d), R.desk), 0, h, 0, g);
  for (const s of [-1, 1]) put(mesh(box(.06, h, d * .9), R.deskSide), s * (w / 2 - .06), h / 2, 0, g);
  put(mesh(box(w - .2, .4, .03), R.deskSide), 0, h - .25, -d / 2 + .05, g);
  return g;
}
export function chair(R, parent) {
  const g = grp(0, 0, 0, parent);
  put(mesh(box(.5, .08, .5), R.chair), 0, .48, 0, g);
  put(mesh(box(.5, .6, .07), R.chair), 0, .85, .24, g).rotation.x = -.12;
  put(mesh(cyl(.035, .035, .42, 8), R.metal), 0, .25, 0, g);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, leg = put(mesh(box(.32, .04, .05), R.metal), Math.cos(a) * .16, .04, Math.sin(a) * .16, g); leg.rotation.y = -a; }
  return g;
}
export function monitor(R, parent, { on = true } = {}) {
  const g = grp(0, 0, 0, parent);
  put(mesh(box(.62, .38, .04), R.metal), 0, .32, 0, g);
  put(mesh(box(.56, .32, .01), on ? R.screenOn : R.screen), 0, .32, .022, g);
  put(mesh(box(.06, .16, .04), R.metal), 0, .08, -.02, g);
  put(mesh(box(.24, .02, .16), R.metal), 0, .01, -.02, g);
  return g;
}
export function cup(R, parent, s = 1) {
  const g = grp(0, 0, 0, parent);
  put(mesh(cyl(.045 * s, .038 * s, .11 * s, 16), R.cup), 0, .055 * s, 0, g);
  put(mesh(cyl(.04 * s, .04 * s, .005, 16), R.coffee), 0, .108 * s, 0, g);
  const h = put(mesh(new THREE.TorusGeometry(.028 * s, .009 * s, 6, 12), R.cup), .05 * s, .06 * s, 0, g);
  return g;
}
export function plant(R, parent, s = 1) {
  const g = grp(0, 0, 0, parent);
  put(mesh(cyl(.16 * s, .12 * s, .3 * s, 14), R.pot), 0, .15 * s, 0, g);
  for (const [x, y, z, r] of [[0, .55, 0, .22], [-.14, .45, .05, .16], [.15, .48, -.04, .17]]) put(mesh(sph(r * s), R.plant), x * s, y * s, z * s, g).scale.set(1, 1.25, 1);
  return g;
}
export function paper(R, parent) { return put(mesh(box(.21, .003, .297), R.paper), 0, 0, 0, parent); }

// ── a floor of an office tower, open on its window side: slab, ceiling, corner posts, mullions ──
export function officeFloor(R, parent, { w = 24, d = 16, h = 3.4, bays = 8 } = {}) {
  const g = grp(0, 0, 0, parent);
  put(mesh(box(w, .3, d), R.floor), 0, -.15, 0, g);
  put(mesh(box(w, .3, d), R.ceiling), 0, h + .15, 0, g);
  put(mesh(box(w, h, .2), R.wall), 0, h / 2, d / 2, g);                       // back wall (+z)
  for (const s of [-1, 1]) put(mesh(box(.2, h, d), R.wall), s * w / 2, h / 2, 0, g);
  for (let i = 0; i <= bays; i++) put(mesh(box(.12, h, .12), R.frame), -w / 2 + i * w / bays, h / 2, -d / 2, g);   // window mullions (-z, open)
  put(mesh(box(w, .1, .14), R.frame), 0, .5, -d / 2, g);                       // sill rail
  return g;
}

// ── tower of N floors: core + corner fins + one instanced slab per floor. update(cam) keeps only slabs big enough to draw ──
export function tower(R, parent, { floors = 1000, floorH = 4, w = 40, d = 30, top = 1 } = {}) {
  const g = grp(0, 0, 0, parent), H = (floors - top) * floorH;
  put(mesh(box(w - 1, H, d - 1), R.core), 0, H / 2, 0, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(mesh(box(1.6, H + 2, 1.6), R.fin), sx * w / 2, H / 2 + 1, sz * d / 2, g);
  const slabs = imesh(box(w + .6, .5, d + .6), R.slab, floors);
  g.add(slabs);
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  const tw = { g, floors, floorH, H, slabs, drawn: 0,
    update(cam, rh = 960) {   // a slab is drawn when it is at least ~1.4 analysis pixels tall: far slabs would only make noise
      const f = rh / 2 / Math.tan(cam.fov * Math.PI / 360); let n = 0;
      for (let i = 0; i < floors; i++) {
        const y = i * floorH; v.set(0, y, 0); g.localToWorld(v);
        const dist = Math.max(1, Math.hypot(cam.position.x - v.x, cam.position.y - v.y, cam.position.z - v.z) - Math.max(w, d) / 2);
        if (.5 * f / dist < 1.4) continue;
        m.makeTranslation(0, y, 0); slabs.setMatrixAt(n++, m);
      }
      slabs.count = n; slabs.instanceMatrix.needsUpdate = true; tw.drawn = n; return n;
    } };
  return tw;
}

// ── a city far below: instanced blocks in three colours, seeded ──
export function city(R, parent, { n = 900, radius = 6000, hole = 120, seed = 1, hmax = 160 } = {}) {
  const g = grp(0, 0, 0, parent);
  put(mesh(new THREE.CircleGeometry(radius * 1.6, 48), R.ground), 0, 0, 0, g).rotation.x = -Math.PI / 2;
  const regs = [R.cityA, R.cityB, R.cityC], meshes = regs.map(r => imesh(box(1, 1, 1), r, n)); meshes.forEach(m => { m.castShadow = false; g.add(m); });   // kilometres below: shadows never seen
  const cnt = [0, 0, 0], m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const h = k => hash(seed * 31.7 + i * 7.13 + k * 1.91);
    const r = hole + Math.pow(h(1), .7) * radius, a = h(2) * Math.PI * 2, k = Math.floor(h(3) * 3);
    const bw = 30 + h(4) * 60, bh = 12 + Math.pow(h(5), 2.5) * hmax * (1 + 2 * Math.exp(-r / 1500));
    m.compose(new THREE.Vector3(Math.cos(a) * r, bh / 2, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(bw, bh, bw * (.7 + .6 * h(6))));
    meshes[k].setMatrixAt(cnt[k]++, m);
  }
  meshes.forEach((mm, i) => { mm.count = cnt[i]; mm.instanceMatrix.needsUpdate = true; });
  return g;
}

// ── a sea of clouds: one instanced mesh of squashed spheres (one region, so neighbours merge into one outline) ──
export function cloudSea(R, parent, { n = 140, y = 2900, radius = 5000, hole = 70, seed = 3, size = 110, seg = [20, 14] } = {}) {
  const L = 7, sp = imesh(sph(1, ...seg), R.cloud, n * L); parent.add(sp);
  sp.castShadow = false;   // far below the sun's shadow box: its shadow is never seen, drawing it into the shadow map is pure cost
  const m = new THREE.Matrix4(); let c = 0;
  for (let i = 0; i < n; i++) {
    const h = k => hash(seed * 13.1 + i * 3.77 + k * 2.3);
    const r = hole + h(1) * radius, a = h(2) * Math.PI * 2, s = size * (.6 + h(3) * .9), cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = y + (h(4) - .5) * 160;
    for (let j = 0; j < L; j++) {   // lumpy cumulus: a wide flat base, smaller puffs piled on top
      const k = j / (L - 1), top = j >= 4, q = .55 + .6 * h(9 + j);
      const dx = top ? (h(20 + j) - .5) * s * 1.6 : (j - 1.5) * s * .95, dy = top ? s * (.35 + .3 * h(30 + j)) : 0;
      m.compose(new THREE.Vector3(cx + dx, cy + dy, cz + (h(5 + j) - .5) * s * 1.2), new THREE.Quaternion(), new THREE.Vector3(s * q, s * q * (top ? .75 : .45), s * q * .85));
      sp.setMatrixAt(c++, m);
    }
  }
  sp.count = c; sp.instanceMatrix.needsUpdate = true; return sp;
}
export function cloud(R, parent, s = 1) {
  const g = grp(0, 0, 0, parent);
  for (let i = 0; i < 4; i++) put(mesh(sph(s * (1 - .15 * (i % 2))), R.cloud), (i - 1.5) * s * 1.1, (i % 2) * s * .45, 0, g).scale.set(1, .7, .9);
  return g;
}

// ── delivery drone: body, four arms, rotors, glowing thrust pads (the only glowing thing besides the portal) ──
export function drone(R, parent, s = 1) {
  const g = grp(0, 0, 0, parent), rot = [];
  put(mesh(box(.5 * s, .18 * s, .5 * s), R.drone), 0, 0, 0, g);
  put(mesh(box(.36 * s, .3 * s, .3 * s), R.box), 0, -.26 * s, 0, g);          // the lunch box it carries
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, x = Math.cos(a) * .5 * s, z = Math.sin(a) * .5 * s;
    const arm = put(mesh(box(.6 * s, .05 * s, .06 * s), R.drone), x / 2, .03 * s, z / 2, g); arm.rotation.y = -a;
    const r = put(mesh(cyl(.2 * s, .2 * s, .015 * s, 16), R.metal), x, .1 * s, z, g); rot.push(r);
    put(mesh(cyl(.07 * s, .07 * s, .03 * s, 12), R.droneGlow), x, -.04 * s, z, g);
  }
  return { g, rot };
}

// ── lift car interior: a box seen from inside, doors, floor display panel ──
export function liftCar(R, parent, { w = 2, d = 1.8, h = 2.5 } = {}) {
  const g = grp(0, 0, 0, parent);
  put(mesh(box(w, h, d), R.liftWall, THREE.BackSide), 0, h / 2, 0, g);
  for (const s of [-1, 1]) put(mesh(box(w / 2 - .05, h - .2, .04), R.liftDoor), s * w / 4, (h - .2) / 2, -d / 2 + .03, g);
  const panel = put(mesh(box(.7, .22, .03), R.panel), 0, h - .25, -d / 2 + .04, g);
  put(mesh(box(.12, .5, .03), R.panel), w / 2 - .25, 1.2, -d / 2 + .04, g);
  return { g, panel };
}
