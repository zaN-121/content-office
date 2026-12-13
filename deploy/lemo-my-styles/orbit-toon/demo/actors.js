// Actor kit (shared by Orbit Toon and Orbit CG): characters from a spec, cast from role words, posed from a library.
// Engine-agnostic: the style passes its own region() / mesh() and a look(kind, colour) that turns a surface kind into its
// recipe (toon: fill + shadow + ink; CG: physical material). Faces are drawn by the style (2D toon, 3D CG).
// Original designs only: never a known show's character, silhouette or colour combination.
import * as THREE from 'three';
import { clamp, lerp, mulberry } from '/core/lib.js';

// ── vocabulary ──
export const SKIN = ['#f3d2b5', '#e9b48a', '#d9a077', '#c98a5e', '#b87850', '#9e6440', '#7a4a30', '#5e3824'];
const HAIRC = ['#1a1414', '#2b1d16', '#3d2a1e', '#5a3a22', '#7a5230', '#b07a3c', '#d8b070'];
const GREY = ['#bdb8b0', '#d8d2c8', '#efece6'];
const CLOTH = ['#f4f1ea', '#2f3c86', '#e0463e', '#2fb5a0', '#ffd24a', '#6fd3a8', '#ff8a3d', '#5b6bd6', '#4a3550', '#8a5a3c', '#ff4fa3', '#3a7d44', '#c2563a', '#9aa3b8', '#1d1d25'];
const BOTTOM = ['#34459a', '#2e2e38', '#4a3550', '#6b5a48', '#3a3f4a', '#5a6b3a', '#1d1d25', '#8a7a6a'];
export const BUILDS = { slim: [.82, .9, 0], average: [1, 1, 0], stocky: [1.18, 1.05, .05], round: [1.22, 1.15, .22], athletic: [1.15, .88, 0] };   // girth, hips, belly
export const HAIR = ['quiff', 'bun', 'flat', 'bald', 'long', 'ponytail', 'curly', 'side', 'crop', 'afro'];
export const HEADWEAR = ['none', 'hijab', 'peci', 'cap', 'helmet', 'hardhat', 'beanie'];
export const TOPS = ['shirt', 'tshirt', 'jacket', 'hoodie', 'blouse', 'uniform', 'batik', 'vest', 'apron', 'dress'];
export const BOTTOMS = ['pants', 'shorts', 'skirt', 'sarong'];
export const HEADS = ['round', 'oval', 'square', 'egg', 'wide', 'long'];

// Role words (Indonesian) -> what the role wears and carries. Anything not given stays seeded-random.
export const ROLES = {
  'pekerja kantor': { top: 'shirt', tie: .6, accessories: ['lanyard'] },
  'bos': { top: 'jacket', tie: 1, build: ['stocky', 'round'], accessories: ['watch'] },
  'programmer': { top: 'hoodie', accessories: ['glasses', 'headset'] },
  'satpam': { top: 'uniform', headwear: 'cap', build: ['stocky', 'athletic'], colors: { top: '#2e3a4a', bottom: '#2e3a4a' } },
  'kurir': { top: 'jacket', headwear: 'helmet', accessories: ['backpack'] },
  'ojek': { top: 'jacket', headwear: 'helmet', colors: { top: '#3a7d44' } },
  'guru': { top: 'batik', accessories: ['glasses'] },
  'siswa': { age: 'teen', top: 'shirt', colors: { top: '#f4f1ea', bottom: '#8a1f2a' }, accessories: ['backpack'] },
  'anak': { age: 'child', top: 'tshirt', bottom: 'shorts' },
  'dokter': { top: 'labcoat', accessories: ['glasses'] },
  'perawat': { top: 'uniform', headwear: 'hijab', colors: { top: '#f4f1ea', head: '#f4f1ea' } },
  'koki': { top: 'apron', headwear: 'beanie', colors: { head: '#f4f1ea', top: '#f4f1ea' } },
  'petani': { top: 'tshirt', headwear: 'cap', bottom: 'pants', colors: { bottom: '#6b5a48' } },
  'nelayan': { top: 'vest', bottom: 'shorts', headwear: 'cap' },
  'pedagang': { top: 'apron', bottom: 'sarong' },
  'tukang': { top: 'tshirt', headwear: 'hardhat', accessories: ['vest'], colors: { head: '#ffd24a' } },
  'ilmuwan': { top: 'labcoat', accessories: ['glasses'] },
  'astronaut': { top: 'uniform', headwear: 'helmet', colors: { top: '#f4f1ea', bottom: '#f4f1ea', head: '#f4f1ea' }, accessories: ['backpack'] },
  'ibu rumah tangga': { gender: 'wanita', top: 'blouse', bottom: 'skirt', headwear: 'hijab' },
  'kakek': { age: 'elder', top: 'batik', headwear: 'peci', accessories: ['glasses'] },
  'nenek': { age: 'elder', gender: 'wanita', top: 'blouse', bottom: 'sarong', hair: 'bun' },
  'atlet': { top: 'tshirt', bottom: 'shorts', build: ['athletic'] },
  'presenter': { top: 'jacket', tie: .5 },
  'narator': { top: 'shirt' },
};
// vibe -> resting expression and posture
export const VIBES = {
  ramah: { expr: 'happy', lean: -.02 }, galak: { expr: 'angry', lean: -.05 }, gugup: { expr: 'nervous', lean: .06 },
  santai: { expr: 'smug', lean: -.08 }, sedih: { expr: 'sad', lean: .1 }, kaget: { expr: 'surprised', lean: -.04 }, datar: { expr: 'neutral', lean: 0 },
};
export const EXPR = {
  neutral: { sm: .1, lid: .15, browTilt: 0 }, happy: { sm: .8, lid: .2, browTilt: -.2 }, sad: { sm: -.7, lid: .35, browTilt: -.8 },
  angry: { sm: -.5, lid: .3, browTilt: .9 }, surprised: { sm: 0, o: .55, lid: 0, browTilt: -.9 }, smug: { sm: .5, lid: .45, browTilt: .3 },
  nervous: { sm: -.3, lid: .05, browTilt: -.6 }, sleepy: { sm: 0, lid: .6, browTilt: 0 },
};

// ── spec: fill what is missing from a seed. Same seed, same person. ──
export function makeSpec(given = {}, seed = 1) {
  const rnd = mulberry(Math.floor(seed * 9973) + 17), pick = a => a[Math.floor(rnd() * a.length)], chance = p => rnd() < p;
  const role = ROLES[given.role] ?? {};
  const g = { ...role, ...given, colors: { ...(role.colors ?? {}), ...(given.colors ?? {}) } };
  const age = g.age ?? 'adult', gender = g.gender ?? pick(['pria', 'wanita', 'netral']);
  const build = given.build ?? (Array.isArray(role.build) ? pick(role.build) : pick(Object.keys(BUILDS)));
  const H = g.height ?? { child: lerp(.95, 1.3, rnd()), teen: lerp(1.45, 1.7, rnd()), adult: lerp(1.5, 1.95, rnd()), elder: lerp(1.45, 1.75, rnd()) }[age];
  const headwear = g.headwear ?? (chance(.18) ? pick(['cap', 'beanie', 'peci', 'hijab']) : 'none');
  const hair = g.hair ?? (age === 'elder' && chance(.3) ? 'bald' : pick(HAIR));
  const top = g.top ?? pick(TOPS), bottom = g.bottom ?? (top === 'dress' ? 'skirt' : pick(gender === 'wanita' ? BOTTOMS : ['pants', 'pants', 'shorts', 'sarong']));
  const acc = new Set(g.accessories ?? []), extra = [chance(age === 'elder' ? .6 : .25), chance(.15)];   // draw both always, so the seed's sequence never shifts
  if (given.accessories === undefined) { if (extra[0]) acc.add('glasses'); if (extra[1]) acc.add('watch'); }   // a locked list stays exactly as given
  return {
    role: g.role ?? null, name: g.name ?? null, age, gender, build, height: H,
    head: g.head ?? pick(HEADS), headSize: g.headSize ?? { child: 1.45, teen: 1.15, adult: lerp(.95, 1.2, rnd()), elder: 1.05 }[age],
    skin: g.skin ?? pick(SKIN), hair, hairColor: g.hairColor ?? (age === 'elder' ? pick(GREY) : pick(HAIRC)), headwear,
    facial: g.facial ?? (gender !== 'wanita' && age !== 'child' && chance(.3) ? pick(['mustache', 'beard', 'goatee']) : 'none'),
    top, bottom, tie: g.tie != null ? rnd() < g.tie : false, accessories: [...acc],
    colors: { top: g.colors.top ?? pick(CLOTH), accent: g.colors.accent ?? pick(CLOTH), bottom: g.colors.bottom ?? pick(BOTTOM), shoe: g.colors.shoe ?? pick(['#2a1a12', '#6b3a22', '#222', '#f4f1ea', '#3b4f9a']), head: g.colors.head ?? pick(CLOTH) },
    face: { eye: g.face?.eye ?? lerp(.8, 1.25, rnd()), eyeShape: g.face?.eyeShape ?? pick([1, 1, .8, 1.2, .65]), brow: g.face?.brow ?? pick([.7, 1, 1.4]), nose: g.face?.nose ?? pick(['button', 'long', 'wide', 'small']), mouth: g.face?.mouth ?? lerp(.8, 1.3, rnd()), blush: g.face?.blush ?? chance(.3), iris: g.face?.iris ?? pick(['#2a1a12', '#4a2c1a', '#1a120c', '#3a4a2a']) },
    vibe: g.vibe ?? 'datar', stoop: age === 'elder' ? .14 : 0,
  };
}
// a coarse silhouette signature: two cast members should never share it
export const signature = s => [Math.round(s.height / .15), s.build, s.headwear !== 'none' ? s.headwear : s.hair, s.top === 'dress' || s.bottom === 'skirt' || s.bottom === 'sarong' ? 'skirt' : 'legs'].join('|');

// roles: [{ role, age, gender, vibe, ...any spec field }] -> specs with distinct silhouettes (re-rolls the seed on a clash)
export function castFor(roles, { seed = 1 } = {}) {
  const seen = new Set(), out = [];
  roles.forEach((r, i) => {
    let k = 0, s; do { s = makeSpec(r, seed * 101 + i * 13 + k * 7.31); k++; } while (seen.has(signature(s)) && k < 40);
    seen.add(signature(s)); out.push(s);
  });
  return out;
}

// ── poses: named, return the raw angles rig.pose() takes. t for cycles. ──
export const POSES = {
  idle: t => ({ arm: [[0, .12, 0], [0, -.12, 0]], squash: .01 * Math.sin(t * 2.4) }),
  // angles fitted to target hand positions (right arm = index 1; the left arm mirrors its z)
  talk: t => ({ arm: [[-.35 - .15 * Math.sin(t * 5), .15, -1.3], [0, -.12, 0]], nod: .04 * Math.sin(t * 7) }),
  point: () => ({ arm: [[0, .12, 0], [-1.6, .05, -.05]] }),
  shrug: () => ({ arm: [[.25, -.7, -1.45], [.25, .7, -1.45]], nod: -.1 }),
  wave: t => ({ arm: [[0, .12, 0], [-2.8, .5, -.4 + .35 * Math.sin(t * 10)]] }),
  typing: t => ({ arm: [[-1.2 + .08 * Math.sin(t * 30), .1, -.5], [-1.2 + .08 * Math.cos(t * 30), -.1, -.5]], legs: [-Math.PI / 2, -Math.PI / 2], knees: [Math.PI / 2, Math.PI / 2], nod: .15 }),
  sit: () => ({ arm: [[-1.1, .15, -.6], [-1.1, -.15, -.6]], legs: [-Math.PI / 2, -Math.PI / 2], knees: [Math.PI / 2, Math.PI / 2] }),
  armsCrossed: () => ({ arm: [[-.1, .85, -.85], [-.1, -.85, -.85]] }),
  handsOnHips: () => ({ arm: [[.6, 0, -1.4], [.6, 0, -1.4]] }),
  facepalm: () => ({ arm: [[0, .12, 0], [-2.2, -.2, -2.3]], nod: .3 }),
  cheer: t => ({ arm: [[-3.05, -.35, 0], [-3.05, .35, 0]], squash: -.04 * Math.abs(Math.sin(t * 8)) }),
  walk: t => { const p = t * 7; return { arm: [[.5 * Math.sin(p), .1, -.2], [-.5 * Math.sin(p), -.1, -.2]], legs: [-.45 * Math.sin(p), .45 * Math.sin(p)], knees: [.6 * Math.max(0, Math.sin(p + 1)), .6 * Math.max(0, -Math.sin(p + 1))], squash: .02 * Math.cos(p * 2) }; },
};

// ── the kit ──
export function makeActorKit({ region, mesh, look, face3D }) {
  const put = (o, x, y, z, p) => { o.position.set(x, y, z); p.add(o); return o; };
  const grp = (x, y, z, p) => { const g = new THREE.Group(); g.position.set(x, y, z); p?.add(g); return g; };
  const sph = (r, w = 20, h = 14, ...a) => new THREE.SphereGeometry(r, w, h, ...a);
  const cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 12);
  const lathe = (pts, n = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);

  function actor(spec, parent) {
    const s = spec, F = s.face, [girth, hips, belly] = BUILDS[s.build] ?? BUILDS.average;
    const R = (kind, col) => region(look(kind, col));
    const Rg = { skin: R('skin', s.skin), top: R('cloth', s.colors.top), sleeveL: R('cloth', s.colors.top), sleeveR: R('cloth', s.colors.top), accent: R('cloth', s.colors.accent),
      legL: R('cloth', s.colors.bottom), legR: R('cloth', s.colors.bottom), skirt: R('cloth', s.colors.bottom), shoe: R('shoe', s.colors.shoe), hair: R('hair', s.hairColor),
      head: R('skin', s.skin), handL: R('skin', s.skin), handR: R('skin', s.skin), hat: R('cloth', s.colors.head), metal: R('metal', '#9aa3b8'), lens: R('glass', '#20242c'), dark: R('cloth', '#1d1d25') };
    const H = s.height, child = s.age === 'child', legL = H * (child ? .38 : .44), torsoH = H * (child ? .3 : .31), hr = .165 * s.headSize * Math.pow(H / 1.75, child ? .55 : .9);
    const W = .17 * girth;
    const g = grp(0, 0, 0, parent), body = grp(0, legL, 0, g);
    // legs: hip -> knee -> shin, shoes; bare shins under shorts and skirts
    const bareShin = s.bottom === 'shorts' || s.bottom === 'skirt';
    const legs = [-1, 1].map(k => {
      const hip = grp(k * W * .5 * hips, legL, 0, g), th = legL * .5;
      put(mesh(cyl(.075 * hips * Math.sqrt(girth), .06, s.bottom === 'shorts' ? th * .55 : th, 14), k < 0 ? Rg.legL : Rg.legR), 0, -(s.bottom === 'shorts' ? th * .275 : th / 2), 0, hip);
      if (s.bottom === 'shorts') put(mesh(cyl(.055, .05, th * .48, 12), Rg.skin), 0, -th * .78, 0, hip);
      const knee = grp(0, -th, 0, hip);
      put(mesh(cyl(.055, .045, th, 12), bareShin ? Rg.skin : (k < 0 ? Rg.legL : Rg.legR)), 0, -th / 2, 0, knee);
      put(mesh(cap(.055, .13), Rg.shoe), 0, -th + .045, .06, knee).rotation.x = Math.PI / 2;
      return { hip, knee };
    });
    // torso: a lathe profile per build (hips, waist, belly, chest, shoulders)
    const prof = [[0, 0], [W * hips, 0], [W * hips * 1.02, torsoH * .15], [W * (.92 + belly), torsoH * .42], [W * (1 + belly * .6), torsoH * .62], [W * 1.08, torsoH * .82], [W * .92, torsoH * .95], [W * .45, torsoH * 1.02], [0, torsoH * 1.03]];
    const torso = put(mesh(lathe(prof), Rg.top), 0, 0, 0, body); torso.scale.z = .74;
    const front = W * (1 + belly * .6) * .74;
    // tops
    if (s.top === 'jacket' || s.top === 'labcoat' || s.top === 'vest') {   // an open front shows the inner layer; a lab coat runs long
      put(mesh(new THREE.BoxGeometry(W * .5, torsoH * .78, .02), Rg.accent), 0, torsoH * .5, front + .005, body);
      if (s.top === 'labcoat') put(mesh(lathe([[W * hips * 1.05, -legL * .55], [W * hips * 1.08, 0], [0, 0]], 20), Rg.top), 0, 0, 0, body).scale.z = .78;
    }
    if (s.top === 'hoodie') { const h = put(mesh(new THREE.TorusGeometry(W * .55, .045, 8, 18, Math.PI), Rg.top), 0, torsoH * 1.0, -W * .2, body); h.rotation.x = -.4; }
    if (s.top === 'uniform') { for (let i = 0; i < 4; i++) put(mesh(sph(.012, 8, 6), Rg.metal), 0, torsoH * (.3 + i * .16), front + .01, body); put(mesh(cyl(W * hips * 1.04, W * hips * 1.04, .045, 24), Rg.dark), 0, torsoH * .1, 0, body).scale.z = .74; }
    if (s.top === 'batik' || s.top === 'blouse') for (const y of s.top === 'batik' ? [.3, .5, .7] : [.85]) put(mesh(cyl(W * 1.02 + .004, W * 1.02 + .004, .03, 24), Rg.accent), 0, torsoH * y, 0, body).scale.z = .76;
    if (s.top === 'apron') put(mesh(new THREE.BoxGeometry(W * 1.3, torsoH * .9 + legL * .35, .02), Rg.accent), 0, torsoH * .45 - legL * .17, front + .01, body);
    if (s.tie) put(mesh(new THREE.BoxGeometry(.06, torsoH * .6, .02), Rg.accent), 0, torsoH * .56, front + .012, body).rotation.x = -.05;
    // skirts, dresses, sarongs: a cone over the thighs
    if (s.bottom === 'skirt' || s.bottom === 'sarong' || s.top === 'dress') {
      const len = s.bottom === 'sarong' ? legL * .9 : legL * .55;
      put(mesh(lathe([[W * hips * 1.06, 0], [W * hips * (s.bottom === 'sarong' ? 1.05 : 1.45), -len], [0, -len]], 24), s.top === 'dress' ? Rg.top : Rg.skirt), 0, .02, 0, body).scale.z = .85;
    }
    // arms: shoulder -> elbow -> mitten hand
    const arms = [-1, 1].map(k => {
      const sh = grp(k * (W * 1.08 + .02), torsoH * .9, 0, body), el = grp(0, -torsoH * .45, 0, sh);
      const sleeve = k < 0 ? Rg.sleeveL : Rg.sleeveR;   // short sleeves (t-shirt) show the forearm
      put(mesh(cap(.05 * Math.sqrt(girth), torsoH * .38), sleeve), 0, -torsoH * .225, 0, sh);
      put(mesh(cap(.045 * Math.sqrt(girth), torsoH * .34), s.top === 'tshirt' ? (k < 0 ? Rg.handL : Rg.handR) : sleeve), 0, -torsoH * .21, 0, el);
      const hand = grp(0, -torsoH * .44, 0, el);
      put(mesh(sph(.055, 14, 10), k < 0 ? Rg.handL : Rg.handR), 0, 0, 0, hand).scale.set(1, 1.15, .8);
      put(mesh(cap(.018, .04), k < 0 ? Rg.handL : Rg.handR), k * -.04, .01, .03, hand).rotation.z = k * .6;   // thumb
      if (k > 0 && s.accessories.includes('watch')) put(mesh(cyl(.05, .05, .025, 14), Rg.metal), 0, -torsoH * .36, 0, el);
      return { sh, el, hand };
    });
    // neck and head shape
    const neck = grp(0, torsoH * 1.0, 0, body);
    put(mesh(cyl(.045, .055, .12, 12), Rg.skin), 0, .02, 0, neck);
    const head = put(mesh(sph(hr, 32, 24), Rg.head), 0, hr * .95, 0, neck);
    head.scale.set(...{ round: [1, 1.02, .95], oval: [.92, 1.12, .95], square: [1.05, 1, .95], egg: [.95, 1.1, .95], wide: [1.15, .95, .95], long: [.88, 1.22, .94] }[s.head] ?? [1, 1, .95]);
    for (const k of [-1, 1]) put(mesh(sph(hr * .2, 10, 8), Rg.head), k * hr * .98, 0, 0, head);   // ears
    // hair
    const H_ = (geo, x, y, z, sc) => { const m = put(mesh(geo, Rg.hair), x, y, z, head); if (sc) m.scale.set(...sc); return m; };
    const capHair = (k = 1) => H_(sph(hr * 1.04, 28, 16, 0, Math.PI * 2, 0, Math.PI * .5 * k), 0, hr * .02, -hr * .03);
    if (s.headwear === 'none' || s.headwear === 'cap' || s.headwear === 'beanie' || s.headwear === 'peci') {
      if (s.hair === 'quiff') { H_(sph(hr * .62, 18, 12), 0, hr * .82, -hr * .05, [1.35, .7, 1.25]); H_(sph(hr * .35, 14, 10), 0, hr * .95, hr * .45, [1.1, .7, 1]); }
      if (s.hair === 'bun') { capHair(1.1); H_(sph(hr * .42, 14, 10), 0, hr * 1.02, -hr * .3); }
      if (s.hair === 'flat') H_(new THREE.BoxGeometry(hr * 1.9, hr * .45, hr * 1.8), 0, hr * .78, -hr * .05);
      if (s.hair === 'long') { capHair(1.15); H_(cap(hr * .7, hr * 1.2), 0, -hr * .45, -hr * .5, [1.3, 1, .6]); }
      if (s.hair === 'ponytail') { capHair(1.05); const p = H_(cap(hr * .18, hr * .9), 0, hr * .1, -hr * 1.15); p.rotation.x = .5; }
      if (s.hair === 'curly') for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, b = (i % 3) * .35; H_(sph(hr * .3, 10, 8), Math.cos(a) * hr * .8 * Math.cos(b), hr * (.55 + .25 * Math.sin(b + i)), Math.sin(a) * hr * .7 - hr * .15); }
      if (s.hair === 'side') { capHair(.95); H_(sph(hr * .5, 14, 10), hr * .45, hr * .65, hr * .35, [1.2, .5, .9]); }
      if (s.hair === 'crop') capHair(.85);
      if (s.hair === 'afro') H_(sph(hr * 1.25, 24, 16), 0, hr * .7, -hr * .35, [1.05, .8, 1]);   // behind and above the face, never over it
    }
    // headwear
    const HW = (geo, x, y, z, reg = Rg.hat) => put(mesh(geo, reg), x, y, z, head);
    if (s.headwear === 'hijab') {   // a hood with the face open, and a drape to the shoulders
      const hood = HW(sph(hr * 1.1, 32, 20, Math.PI * .5 + .95, Math.PI * 2 - 1.9), 0, 0, 0); hood.rotation.y = 0;
      HW(lathe([[hr * .95, 0], [hr * 1.5, -hr * 1.3], [0, -hr * 1.3]], 28), 0, -hr * .55, -hr * .05).scale.z = .9;
    }
    if (s.headwear === 'peci') HW(cyl(hr * .86, hr * .9, hr * .5, 24), 0, hr * .78, -hr * .03, Rg.dark).scale.z = .92;
    if (s.headwear === 'cap') { HW(sph(hr * 1.05, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), 0, hr * .12, 0); HW(cyl(hr * .7, hr * .7, .015, 20, 1), 0, hr * .22, hr * .75).scale.z = .8; }
    if (s.headwear === 'beanie') HW(sph(hr * 1.07, 24, 14, 0, Math.PI * 2, 0, Math.PI * .55), 0, hr * .1, 0).scale.y = 1.15;
    if (s.headwear === 'helmet') { HW(sph(hr * 1.22, 28, 18, 0, Math.PI * 2, 0, Math.PI * .5), 0, hr * .22, -hr * .04); HW(sph(hr * 1.25, 24, 6, Math.PI / 2 - .8, 1.6, Math.PI * .36, Math.PI * .1), 0, hr * .22, 0, Rg.lens); }   // half-face: the shell above the brows, a visor at the forehead (phi π/2 faces +z)
    if (s.headwear === 'hardhat') { HW(sph(hr * 1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), 0, hr * .2, 0); HW(cyl(hr * 1.35, hr * 1.35, .02, 28), 0, hr * .22, 0); }
    // facial hair
    const FH_ = (geo, x, y, z, sc) => { const m = put(mesh(geo, Rg.hair), x, y, z, head); if (sc) m.scale.set(...sc); return m; };
    if (s.facial === 'mustache') FH_(cap(hr * .07, hr * .35), 0, -hr * .27, hr * .9).rotation.z = Math.PI / 2;
    if (s.facial === 'beard') FH_(sph(hr * .85, 20, 12, 0, Math.PI * 2, Math.PI * .5, Math.PI * .5), 0, -hr * .18, hr * .12, [1, .9, .95]);
    if (s.facial === 'goatee') FH_(sph(hr * .2, 12, 8), 0, -hr * .7, hr * .72, [1, 1.3, .8]);
    // accessories
    if (s.accessories.includes('glasses') || s.accessories.includes('sunglasses')) {
      for (const k of [-1, 1]) { const r = put(mesh(new THREE.TorusGeometry(hr * .22, hr * .025, 8, 20), Rg.dark), k * hr * .34, hr * .12, hr * .97, head); if (s.accessories.includes('sunglasses')) put(mesh(new THREE.CircleGeometry(hr * .21, 18), Rg.lens), 0, 0, .002, r); }
      put(mesh(cyl(hr * .02, hr * .02, hr * .2, 6), Rg.dark), 0, hr * .14, hr * .99, head).rotation.z = Math.PI / 2;
    }
    if (s.accessories.includes('lanyard')) { put(mesh(new THREE.TorusGeometry(W * .62, .008, 6, 20), R('cloth', '#e0463e')), 0, torsoH * .78, .02, body).rotation.x = Math.PI / 2 + .55; put(mesh(new THREE.BoxGeometry(.07, .1, .01), R('cloth', '#f4f1ea')), 0, torsoH * .5, front + .015, body); }
    if (s.accessories.includes('headset')) { put(mesh(new THREE.TorusGeometry(hr * 1.05, hr * .05, 8, 20, Math.PI), Rg.dark), 0, hr * .1, 0, head); put(mesh(sph(hr * .2, 12, 8), Rg.dark), hr * 1.02, 0, 0, head); }
    if (s.accessories.includes('backpack')) put(mesh(new THREE.BoxGeometry(W * 1.5, torsoH * .7, .16), Rg.accent), 0, torsoH * .55, -W * .74 - .08, body);
    if (s.accessories.includes('bag')) put(mesh(new THREE.BoxGeometry(.25, .18, .08), Rg.accent), W * 1.3, torsoH * .1, 0, body);
    if (s.accessories.includes('vest')) put(mesh(lathe(prof.slice(0, 7).map(([x, y]) => [x * 1.05 + .01, y]), 20), R('cloth', '#ff8a3d')), 0, 0, 0, body).scale.z = .78;

    const vibe = VIBES[s.vibe] ?? VIBES.datar;
    const rig = { spec: s, g, body, torso, neck, head, legs, arms, Rg, hr, vibe,
      // raw angles: arm = [shoulderX, shoulderZ, elbowX] per side; legs = hip X; knees = knee X; turn = head yaw; squash = body squash
      pose({ arm = [[0, .12, 0], [0, -.12, 0]], legs: lg = [0, 0], knees = [0, 0], turn = 0, nod = 0, lean = 0, squash = 0 } = {}) {
        arms.forEach((a, i) => { a.sh.rotation.set(arm[i][0], 0, arm[i][1]); a.el.rotation.set(arm[i][2], 0, 0); });
        legs.forEach((l, i) => { l.hip.rotation.set(lg[i], 0, 0); l.knee.rotation.set(knees[i] ?? 0, 0, 0); });
        neck.rotation.set(nod + s.stoop * .6, turn, 0); body.rotation.x = lean + vibe.lean + s.stoop;
        g.scale.set(1 + squash * .5, 1 - squash, 1 + squash * .5);
      },
      act(name, t = 0, extra = {}) { rig.pose({ ...POSES[name](t), ...extra }); },
      expr(name, extra = {}) { return { ...EXPR[name ?? vibe.expr], ...extra }; },
    };
    if (face3D) face3D(rig, R);
    rig.pose();
    return rig;
  }
  return { actor };
}
