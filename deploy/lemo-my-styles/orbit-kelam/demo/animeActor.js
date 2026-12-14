// The anime actor: a jointed figure of about seven heads built from primitives (tapered limbs, lathe torso, a head with a jaw, strand hair,
// hands with fingers) and a painted face. Every part is a 'cel' region (hard shadow, coloured ink, real light). Same spec vocabulary as
// actors.js (castFor / makeSpec), so the casting words and recurring-cast files keep working.
// rig.setPose(pose) takes the data poses of engine/skel.js; rig.setFace(state, T) paints the face; rig.sway(x, z) swings the hair.
import * as THREE from 'three';
import { region, mesh } from './engine/regions.js';
import { JOINTS } from './engine/skel.js';
import { makeFace, deformHead, exprState } from './engine/face.js';
import { clamp, lerp, mulberry } from '/core/lib.js';

const put = (o, x, y, z, p) => { o.position.set(x, y, z); p.add(o); return o; };
const grp = (x = 0, y = 0, z = 0, p) => { const g = new THREE.Group(); g.position.set(x, y, z); p?.add(g); return g; };
const lathe = pts => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 22);
// a tapered limb segment hanging from its joint (y 0) down to -len
const limbGeo = (len, r0, r1) => { const g = new THREE.CylinderGeometry(r0, r1, len, 14, 1); g.translate(0, -len / 2, 0); return g; };
// a hair strand: a tube along a curve whose radius tapers from r0 to r1 (pts in head units, scaled by hr)
function strandGeo(pts, hr, r0, r1, seg = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0] * hr, p[1] * hr, p[2] * hr)));
  const geo = new THREE.TubeGeometry(curve, seg, 1, 6, false), pos = geo.attributes.position, rs = 7;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), k = lerp(r0, r1, Math.pow(i / seg, .8)) * hr;
    for (let j = 0; j < rs; j++) { const idx = i * rs + j; pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k); }
  }
  geo.computeVertexNormals(); return geo;
}

export const ANIME_BUILD = { slim: [.88, .9], average: [1, 1], stocky: [1.12, 1.05], round: [1.2, 1.15], athletic: [1.08, .92] };

export function animePerson(spec, parent, { shadowCast = true, look = 'cel' } = {}) {
  const s = spec, H = s.height, fem = s.gender === 'wanita', [girth, hipK] = ANIME_BUILD[s.build] ?? ANIME_BUILD.average, child = s.age === 'child';
  const hr = (child ? .115 : .0765) * H * (s.headSize ? Math.pow(s.headSize, .35) : 1);
  const R = (col, ink = 2.2, o = {}) => region({ col, look, ink: look === 'cel' ? ink : 0, ...(look === 'real' ? { rough: .62, sheen: .4 } : {}), ...o });
  const Rg = { skin: R(s.skin, 2), top: R(s.colors.top), sleeve: R(s.colors.top), accent: R(s.colors.accent, 1.8), bottom: R(s.colors.bottom), shoe: R(s.colors.shoe),
    hair: R(s.hairColor, 1.8), dark: R('#1d1b22', 1.6), metal: R('#9a8a60', 1.4), hairHi: R(new THREE.Color(s.hairColor).lerp(new THREE.Color('#9aa0c0'), .25).getStyle(), 0), skinHand: R(s.skin, 1.3) };
  // proportions, as fractions of the height
  const D = { hipY: .52 * H, hipW: .056 * H * hipK * (fem ? 1.05 : .95), thigh: .245 * H, shin: .235 * H, ankleH: .035 * H, waist: .085 * H, spineL: .105 * H, chestL: .082 * H,
    shW: (fem ? .088 : .1) * H * girth, upper: .163 * H, fore: .147 * H, neck: .03 * H };
  const wh = D.hipW * 1.22, ww = (fem ? .047 : .052) * H * girth, wc = (fem ? .056 : .066) * H * girth;
  const g = grp(0, 0, 0, parent), J = {};
  const mk = (geo, reg, x, y, z, p) => { const m = mesh(geo, reg); m.castShadow = shadowCast; return put(m, x, y, z, p); };

  // ── pelvis, legs ──
  const pelvis = J.pelvis = grp(0, D.hipY, 0, g);
  { const m = mk(lathe([[0, -.04 * H], [wh * .9, -.035 * H], [wh, 0], [wh * .96, .03 * H], [ww * 1.06, D.waist], [0, D.waist]]), s.top === 'dress' ? Rg.top : Rg.bottom, 0, 0, 0, pelvis); m.scale.z = .66; }
  const legs = {};
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    const hip = J['hip' + k] = grp(side * D.hipW, -.005 * H, 0, pelvis), tr = D.thigh, bare = s.bottom === 'shorts' || (s.bottom === 'skirt' || s.top === 'dress');
    mk(new THREE.SphereGeometry(.043 * H * Math.sqrt(girth), 14, 10), s.bottom === 'skirt' || s.top === 'dress' ? Rg.skin : Rg.bottom, 0, 0, 0, hip);
    mk(limbGeo(tr, .043 * H * Math.sqrt(girth), .031 * H), s.bottom === 'skirt' || s.top === 'dress' ? Rg.skin : Rg.bottom, 0, 0, 0, hip);
    const knee = J['knee' + k] = grp(0, -tr, 0, hip);
    mk(new THREE.SphereGeometry(.03 * H, 12, 8), bare && s.bottom !== 'shorts' ? Rg.skin : Rg.bottom, 0, 0, 0, knee);
    mk(limbGeo(D.shin, .031 * H, .02 * H), bare && s.bottom !== 'shorts' ? Rg.skin : Rg.bottom, 0, 0, 0, knee);
    const ankle = J['ankle' + k] = grp(0, -D.shin, 0, knee);
    const foot = mk(new THREE.CapsuleGeometry(.024 * H, .1 * H, 4, 10), Rg.shoe, 0, -D.ankleH * .35, .055 * H, ankle); foot.rotation.x = Math.PI / 2; foot.scale.set(1, 1, .72);
    mk(new THREE.SphereGeometry(.024 * H, 10, 8), Rg.shoe, 0, -D.ankleH * .2, -.005 * H, ankle);
    legs[k] = { hip, knee, ankle };
  }
  // a skirt hangs from the pelvis and flares when the legs swing
  let skirt = null;
  if (s.bottom === 'skirt' || s.top === 'dress') {
    const len = .3 * H, hem = D.hipW * 2.1;
    skirt = mk(lathe([[wh * 1.0, .02 * H], [wh * 1.12, 0], [hem * .8, -len * .5], [hem, -len], [hem * .85, -len * 1.03], [0, -len * 1.03]]), s.top === 'dress' ? Rg.top : Rg.bottom, 0, -.005 * H, 0, pelvis); skirt.scale.z = .86;
    J.skirt = skirt;
  }
  // ── spine, chest, shoulders, neck, head ──
  const spine = J.spine = grp(0, D.waist, 0, pelvis);
  { const m = mk(lathe([[ww * 1.0, 0], [ww * .98, .035 * H], [wc * .95, .075 * H], [wc, D.spineL], [0, D.spineL]]), Rg.top, 0, 0, 0, spine); m.scale.z = .62; }
  const chest = J.chest = grp(0, D.spineL, 0, spine);
  { const m = mk(lathe([[wc, 0], [wc * 1.04, .03 * H], [wc * 1.1, .06 * H], [D.shW * .7, D.chestL], [D.shW * .3, D.chestL + .012 * H], [0, D.chestL + .012 * H]]), Rg.top, 0, 0, 0, chest); m.scale.z = .66; }
  if (fem) for (const k of [-1, 1]) { const b = mk(new THREE.SphereGeometry(wc * .42, 12, 9), Rg.top, k * wc * .42, .035 * H, wc * .3, chest); b.scale.set(1, .9, .8); }
  // collar / neckline
  if (s.top === 'blouse' || s.top === 'dress' || s.top === 'shirt' || s.top === 'uniform') {
    const col = mk(new THREE.TorusGeometry(.036 * H, .008 * H, 6, 16), Rg.accent, 0, D.chestL + .006 * H, .004 * H, chest); col.rotation.x = Math.PI / 2; col.scale.set(1, 1.1, 1);
  }
  const neck = J.neck = grp(0, D.chestL + .006 * H, 0, chest);
  mk(new THREE.CylinderGeometry(.015 * H, .018 * H, D.neck * 1.6, 12), Rg.skin, 0, D.neck * .5, 0, neck);
  const headJ = J.head = grp(0, D.neck * 1.1, 0, neck);
  const headMesh = mk(deformHead(new THREE.SphereGeometry(hr, 40, 30), hr, s.gender, 1), Rg.skin, 0, hr * .88, 0, headJ);
  const headC = grp(0, hr * .88, 0, headJ);   // the centre of the head: hair, face and ears hang here
  for (const k of [-1, 1]) { const e = mk(new THREE.SphereGeometry(hr * .17, 10, 8), Rg.skin, k * hr * .96, -hr * .04, -hr * .06, headC); e.scale.set(.55, 1, .8); }
  const face = makeFace(hr, s, Rg); headC.add(face.mesh); face.mesh.position.set(0, 0, 0);

  // ── hair ──
  const hairBack = grp(0, hr * .35, -hr * .55, headC), hairSide = [grp(hr * .98, hr * .25, 0, headC), grp(-hr * .98, hr * .25, 0, headC)];
  const hair = { back: hairBack, sides: hairSide };
  const H_ = (geo, reg = Rg.hair, p = headC, x = 0, y = 0, z = 0) => mk(geo, reg, x, y, z, p);
  const shell = (th0, thL, ph0, phL, sc = 1.07) => new THREE.SphereGeometry(hr * sc, 36, 20, ph0, phL, th0, thL);
  const style = (() => { const h = s.hair; if (['long', 'ponytail', 'bun', 'bob', 'short', 'spiky'].includes(h)) return h; return fem ? ({ flat: 'bob', side: 'long', curly: 'bob', crop: 'short', quiff: 'short', afro: 'bob', bald: 'short' }[h] ?? 'long') : ({ bun: 'short', long: 'short', ponytail: 'short', flat: 'short', side: 'short', crop: 'short', curly: 'spiky', quiff: 'spiky', afro: 'spiky', bald: 'short' }[h] ?? 'short'); })();
  const hw = s.headwear && s.headwear !== 'none' ? s.headwear : null;
  if (hw) {
    const HW = (geo, reg, x = 0, y = 0, z = 0) => H_(geo, reg, headC, x, y, z);
    if (hw === 'peci') HW(new THREE.CylinderGeometry(hr * .86, hr * .92, hr * .55, 24), Rg.dark, 0, hr * .82, -hr * .04);
    else if (hw === 'cap' || hw === 'beanie') HW(new THREE.SphereGeometry(hr * 1.06, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), Rg.accent, 0, hr * .1, 0);
    else HW(new THREE.SphereGeometry(hr * 1.08, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), Rg.accent, 0, hr * .1, 0);
  } else {
    const frontOpen = Math.PI / 2 - .78, open = 1.56;   // the window the face looks through
    H_(shell(0, .33 * Math.PI, 0, Math.PI * 2));                                   // the crown
    H_(shell(.33 * Math.PI, .34 * Math.PI, Math.PI / 2 + .78, Math.PI * 2 - 1.56));   // the back and sides of the head
    const rnd = mulberry(Math.floor((s.height ?? 1.6) * 1000));
    // bangs: a fringe that parts a little right of centre, locks tapering to points
    const bangN = 8;
    for (let i = 0; i < bangN; i++) {
      const u = (i + .5) / bangN * 2 - 1, x = u * .95, side = Math.sign(u + .06) || 1, len = .55 + .32 * Math.abs(Math.sin(i * 1.7));
      H_(strandGeo([[x * .45, 1.0, .42], [x * .85, .62, .98], [x * 1.02 + side * .06, .2 + (1 - len) * .35, 1.04], [x * 1.0 + side * .12, -.05 + (1 - len) * .5, .98]], hr, .26, .02), Rg.hair);
    }
    // side locks that frame the face (they hang from the side groups so they can swing)
    hairSide.forEach((grpS, i) => {
      const k = i ? -1 : 1, rel = pts => pts.map(p => [p[0] - k * .98, p[1] - .25, p[2]]);
      H_(strandGeo(rel([[k * .98, .55, .35], [k * 1.06, .0, .5], [k * 1.04, -.62, .5], [k * 1.0, -1.05, .45]]), hr, .2, .02), Rg.hair, grpS);
      H_(strandGeo(rel([[k * 1.02, .5, .1], [k * 1.14, -.2, .18], [k * 1.1, -.9, .22]]), hr, .17, .02), Rg.hair, grpS);
    });
    if (style === 'long' || style === 'bob') {
      const bottom = style === 'long' ? -4.9 : -1.15, rel = pts => pts.map(p => [p[0], p[1] - .35, p[2] + .55]);
      for (let i = 0; i < 9; i++) {
        const u = i / 8 * 2 - 1, x = u * .95, back = -(1.04 - Math.abs(u) * .18);
        H_(strandGeo(rel([[x * .8, .55, back * .9], [x * 1.1, -.8, back * 1.15 - .05], [x * 1.12, bottom * .5, back * 1.15], [x * (.92 - .1 * Math.abs(u)), bottom + rnd() * .7, back * (1.0 + (style === 'long' ? .0 : .15))]]), hr, .46, .03), Rg.hair, hairBack);
      }
    }
    if (style === 'ponytail') { H_(strandGeo([[0, .45, -.35], [0, .2, -1.15], [0, -.95, -1.65], [0, -2.55, -1.35]], hr, .42, .03), Rg.hair, hairBack); }
    if (style === 'bun') { H_(new THREE.SphereGeometry(hr * .46, 14, 10), Rg.hair, headC, 0, hr * 1.1, -hr * .4); }
    if (style === 'spiky') for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; H_(strandGeo([[Math.cos(a) * .5, 1.02, Math.sin(a) * .5 - .1], [Math.cos(a) * .85, 1.25, Math.sin(a) * .85 - .15], [Math.cos(a) * 1.15, 1.2, Math.sin(a) * 1.15 - .15]], hr, .3, .02), Rg.hair, headC); }
  }
  // a hair highlight band ("angel ring"): a thin lighter ring over the crown
  { const ring = mk(new THREE.TorusGeometry(hr * 1.0, hr * .035, 5, 24, Math.PI * 1.3), Rg.hairHi, 0, hr * .52, -hr * .06, headC); ring.rotation.set(Math.PI / 2 - .35, 0, Math.PI * .85); ring.scale.set(1, 1.05, 1); ring.castShadow = false; }

  // ── arms and hands ──
  const arms = {}, hands = {};
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    const sh = J['shoulder' + k] = grp(side * D.shW, D.chestL - .004 * H, 0, chest);
    const sleeveReg = s.top === 'tshirt' ? Rg.skin : Rg.sleeve;
    mk(new THREE.SphereGeometry(.0245 * H, 12, 9), Rg.sleeve, 0, 0, 0, sh);
    mk(limbGeo(D.upper, .0245 * H, .02 * H), Rg.sleeve, 0, 0, 0, sh);
    const el = J['elbow' + k] = grp(0, -D.upper, 0, sh);
    mk(new THREE.SphereGeometry(.02 * H, 10, 8), sleeveReg, 0, 0, 0, el);
    mk(limbGeo(D.fore, .02 * H, .0155 * H), sleeveReg, 0, 0, 0, el);
    const wr = J['wrist' + k] = grp(0, -D.fore, 0, el);
    mk(new THREE.SphereGeometry(.0155 * H, 9, 7), Rg.skinHand, 0, 0, 0, wr);
    const palm = mk(new THREE.SphereGeometry(.03 * H, 12, 9), Rg.skinHand, 0, -.034 * H, 0, wr); palm.scale.set(1.05, 1.15, .62);
    const fingers = [];
    const mkFinger = (x, y, z, len, th, tilt) => {
      const f1 = grp(x, y, z, wr), a = mk(limbGeo(len, th, th * .88), Rg.skinHand, 0, 0, 0, f1), f2 = grp(0, -len, 0, f1); mk(limbGeo(len * .86, th * .88, th * .7), Rg.skinHand, 0, 0, 0, f2);
      f1.rotation.z = tilt; fingers.push({ f1, f2 }); return f1;
    };
    [-1.5, -.5, .5, 1.5].forEach((i, n) => mkFinger(i * .0085 * H, -.058 * H, 0, [.026, .031, .029, .022][n] * H, .0072 * H, i * .02));
    const th = grp(-side * .026 * H, -.025 * H, .004 * H, wr); mk(limbGeo(.026 * H, .0085 * H, .0075 * H), Rg.skinHand, 0, 0, 0, th); const th2 = grp(0, -.026 * H, 0, th); mk(limbGeo(.022 * H, .0075 * H, .0065 * H), Rg.skinHand, 0, 0, 0, th2); th.rotation.z = side * .55; th.rotation.x = -.35;
    const holdPt = grp(0, -.06 * H, .012 * H, wr);   // where a lantern handle sits in the fist
    hands[k] = { wr, fingers, th, th2, hold: holdPt, side };
  }
  // ── accessories worn ──
  if (s.accessories?.includes('glasses')) for (const k of [-1, 1]) { const r = mk(new THREE.TorusGeometry(hr * .26, hr * .03, 6, 22), Rg.dark, k * hr * .38, hr * .02, hr * 1.02, headC); r.castShadow = false; }

  const rig = { spec: s, g, H, hr, J, legs, hands, hair, face, headC, D, skirt, Rg, jn: J };
  const fl = new THREE.Vector3();
  rig.setPose = (p) => {
    pelvis.position.set(p.pelvisPos[0], D.hipY + p.pelvisPos[1], p.pelvisPos[2]);
    for (const j of JOINTS) J[j].rotation.set(p.J[j][0], p.J[j][1], p.J[j][2], 'YXZ');
    for (const k of ['L', 'R']) {
      const h = hands[k], i = k === 'L' ? 0 : 1, c = clamp(p.curl[i], 0, 1), t = clamp(p.thumb[i], 0, 1);
      h.fingers.forEach((f, n) => { f.f1.rotation.x = -c * 1.45 - n * .03; f.f2.rotation.x = -c * 1.7; });
      h.th.rotation.x = -.35 - t * .5; h.th2.rotation.x = -t * .6;
    }
    if (skirt) { const a = p.J.hipL[0], b = p.J.hipR[0], sw = Math.abs(a) + Math.abs(b); skirt.scale.set(1 + .1 * sw, 1, .86 + .22 * sw); skirt.rotation.x = -.12 * (a + b); }
  };
  // swing the hair: x forward/back, z sideways (radians); the film derives them from head motion, so they depend on t only
  rig.sway = (x, z, lag = 1) => { hairBack.rotation.set(clamp(x, -.7, .7) * lag, 0, clamp(z, -.5, .5) * lag); hairSide.forEach((h, i) => { h.rotation.set(clamp(x, -.4, .4) * .6, 0, clamp(z, -.3, .3) * .8 * (i ? -1 : 1)); }); };
  rig.setFace = (st, T) => face.paint(st, T);
  // the lowest sole point in world space (for ground snapping), and a joint's world position
  rig.world = (name, out = new THREE.Vector3()) => J[name].getWorldPosition(out);
  rig.soleY = () => Math.min(rig.world('ankleL', fl).y, rig.world('ankleR', fl).y) - D.ankleH * .98;
  rig.headWorld = (out = new THREE.Vector3()) => headC.getWorldPosition(out);
  rig.setPose(Object.assign({ pelvisPos: [0, 0, 0], J: Object.fromEntries(JOINTS.map(j => [j, [0, 0, 0]])), curl: [.2, .2], thumb: [.2, .2] }));
  face.paint(exprState('neutral'), 0);
  return rig;
}
