// The anime face: features painted on a canvas (every 1/12 s), wrapped on a thin shell over the head, lit by the SAME cel ramp as the
// skin under it (so a face half in shadow is half in shadow). A second canvas, the emissive map, holds only the eye glints and a faint iris
// glow: in the dark a face loses its features but the eyes keep a spark. Turn the glints off (hollow) and the spark is gone.
import * as THREE from 'three';
import { clamp, lerp } from '/core/lib.js';
import { RAMPS } from './anime.js';

// the face state every expression is made of
export const FACE0 = { lid: [1, 1], look: [0, 0], iris: 1, pupil: 1, glint: 1, tilt: 0, browY: 0, brow: 1, o: 0, smile: 0, mw: 1, blush: 0, sweat: 0, tear: 0, shade: 0, lines: 0, hollow: 0, smirk: 0, shake: 0 };
export const EXPR = {
  neutral: {}, calm: { lid: [.85, .85], smile: .08 }, worried: { tilt: -.7, browY: .35, smile: -.25, lid: [1, 1], glint: 1, sweat: .0 }, afraid: { tilt: -1, browY: .6, smile: -.4, iris: .82, pupil: .7, lid: [1.1, 1.1], sweat: 1, o: .18, shade: .2 },
  terror: { tilt: -1, browY: 1, iris: .55, pupil: .4, glint: .0, lid: [1.18, 1.18], o: .62, sweat: 1, lines: 1, shade: .55, smile: -.5, shake: 1 },
  surprised: { browY: 1, iris: .8, pupil: .65, lid: [1.15, 1.15], o: .45 }, hollow: { lid: [.62, .62], iris: .95, pupil: .0, glint: 0, hollow: 1, shade: .75, smile: -.05, browY: -.2 },
  resolute: { tilt: .75, browY: -.25, lid: [.8, .8], smile: -.1 }, pain: { tilt: -.9, browY: -.1, lid: [.32, .32], smile: -.55, o: .12, sweat: .7, shade: .3 },
  cry: { tilt: -1, browY: .2, lid: [.5, .5], smile: -.6, o: .25, tear: 1, blush: .5 }, whisper: { lid: [.9, .9], o: .12, tilt: -.2, smile: -.1 }, wrongSmile: { lid: [1.05, 1.05], smile: 1, mw: 1.45, glint: .0, iris: .9, pupil: .5, shade: .35, hollow: .6, tilt: .15 },
  tired: { lid: [.45, .45], smile: -.15, shade: .55, browY: -.3 }, suspicious: { tilt: .45, lid: [.58, .85], smile: -.25, smirk: .3 }, fakeRelief: { lid: [.7, .7], smile: .5, sweat: .8, tilt: -.5, browY: .2 },
};
export const exprState = (name, over = {}) => ({ ...FACE0, ...(EXPR[name] ?? {}), ...over });
export function mixState(a, b, w) {
  const o = { ...a };
  for (const k in FACE0) { const x = a[k], y = b[k]; o[k] = Array.isArray(x) ? x.map((v, i) => lerp(v, y[i], w)) : lerp(x, y, w); }
  return o;
}

// deform a unit sphere section so the head has a jaw and a chin (same function for the head and the face shell)
export function deformHead(geo, r, gender = 'netral', jaw = 1) {
  const p = geo.attributes.position, narrow = gender === 'wanita' ? .34 : .26;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const t = clamp(-y / r);
    const k = 1 - narrow * jaw * Math.pow(t, 1.35); x *= k; z *= 1 - .22 * jaw * Math.pow(t, 1.2);
    if (z > 0 && t > .35) y += -.06 * r * (t - .35);   // a slightly longer chin in front
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals(); return geo;
}

const PHI0 = Math.PI / 2 - .88, PHIL = 1.76, TH0 = .27 * Math.PI, THL = .52 * Math.PI;
export function faceShell(r, gender, jaw) { return deformHead(new THREE.SphereGeometry(r * 1.01, 40, 28, PHI0, PHIL, TH0, THL), r, gender, jaw); }

export function makeFace(r, spec, regionCel) {
  const S = 512, cv = document.createElement('canvas'), em = document.createElement('canvas'); cv.width = cv.height = em.width = em.height = S;
  const g = cv.getContext('2d'), e = em.getContext('2d');
  const tex = new THREE.CanvasTexture(cv), etex = new THREE.CanvasTexture(em); tex.colorSpace = etex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshToonMaterial({ map: tex, emissiveMap: etex, emissive: '#ffffff', emissiveIntensity: 1, gradientMap: RAMPS.cel, transparent: true, alphaTest: .03, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(faceShell(r, spec.gender, 1), mat); mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2;
  const iris = new THREE.Color(spec.face.iris), irisHi = iris.clone().lerp(new THREE.Color('#ffffff'), .35), irisLo = iris.clone().multiplyScalar(.45);
  const feminine = spec.gender === 'wanita', lashW = feminine ? 7.5 : 5.5, ink = '#17100f', skinShade = new THREE.Color(spec.skin).multiplyScalar(.55);
  const css = c => '#' + c.getHexString();
  const EY = .5 * S - 2, EX = 104, EYE_W = 90, EYE_H = 108;   // the canvas coordinates of the eyes (x offset from the middle, y centre, half width, half height)

  function eye(side, st, T, lidK) {
    const cx = S / 2 + side * EX, cy = EY + 6, w = EYE_W * (st.hollow ? 1 : 1), h = EYE_H * clamp(lidK, 0, 1.22) * .62;
    const lookX = st.look[0] * 17 + (st.shake ? Math.sin(T * 60) * 2 : 0), lookY = -st.look[1] * 9;
    for (const [G, emi] of [[g, false], [e, true]]) {
      G.save(); G.beginPath();
      // the eye opening: an almond, the upper lid a high arc that dips toward the nose, the lower lid shallow
      const inner = cx - side * w * .9, outer = cx + side * w * 1.02;
      G.moveTo(inner, cy + 6); G.bezierCurveTo(inner + side * w * .25, cy - h * 1.25, outer - side * w * .45, cy - h * 1.32, outer, cy - h * .05);
      G.bezierCurveTo(outer - side * w * .5, cy + h * .62, inner + side * w * .5, cy + h * .68, inner, cy + 6); G.closePath(); G.clip();
      if (!emi) { G.fillStyle = st.hollow ? '#cfcac0' : '#f5f1ea'; G.fillRect(cx - w * 1.3, cy - h * 1.6, w * 2.6, h * 3.4); }
      const ir = w * .66 * st.iris, iy = cy + lookY - h * .02, ix = cx + lookX;
      if (!emi) {
        const gr = G.createLinearGradient(0, iy - ir * 1.35, 0, iy + ir * 1.35); gr.addColorStop(0, css(irisLo)); gr.addColorStop(.5, css(iris)); gr.addColorStop(1, css(st.hollow ? iris : irisHi));
        G.fillStyle = gr; G.beginPath(); G.ellipse(ix, iy, ir, ir * 1.34, 0, 0, 7); G.fill();
        G.fillStyle = css(irisLo); G.beginPath(); G.ellipse(ix, iy, ir * .98, ir * 1.32, 0, 0, 7); G.lineWidth = 3; G.strokeStyle = ink; G.stroke();
        G.fillStyle = ink; G.beginPath(); G.ellipse(ix, iy + ir * .06, ir * .42 * st.pupil, ir * .56 * st.pupil, 0, 0, 7); G.fill();
        G.fillStyle = 'rgba(0,0,0,.35)'; G.fillRect(cx - w * 1.2, cy - h * 1.6, w * 2.4, h * .68 + 2);   // the upper lid's shadow on the eye
      } else {
        G.fillStyle = css(iris.clone().multiplyScalar(.55)); G.globalAlpha = st.hollow ? .12 : .55; G.beginPath(); G.ellipse(ix, iy + ir * .25, ir * .8, ir * .8, 0, 0, 7); G.fill(); G.globalAlpha = 1;
      }
      if (st.glint > .02) {   // the two glints: a big one up and toward the nose, a small one low and out
        G.fillStyle = '#ffffff'; G.globalAlpha = clamp(st.glint);
        G.beginPath(); G.ellipse(ix - side * ir * .34, iy - ir * .5, ir * .27, ir * .31, 0, 0, 7); G.fill();
        G.beginPath(); G.ellipse(ix + side * ir * .42, iy + ir * .55, ir * .12, ir * .12, 0, 0, 7); G.fill(); G.globalAlpha = 1;
      }
      G.restore();
    }
    // the lash line (drawn on top, outside the clip)
    g.save(); g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
    const inner = cx - side * w * .9, outer = cx + side * w * 1.02;
    g.lineWidth = lashW * (lidK < .3 ? 1.5 : 1); g.beginPath(); g.moveTo(inner, cy + 6);
    g.bezierCurveTo(inner + side * w * .25, cy - h * 1.25, outer - side * w * .45, cy - h * 1.32, outer, cy - h * .05); g.stroke();
    g.lineWidth = lashW * .9; g.beginPath(); g.moveTo(outer - side * 2, cy - h * .05); g.lineTo(outer + side * (feminine ? 20 : 11), cy - h * (feminine ? .5 : .3)); g.stroke();   // the flick
    if (feminine) { g.lineWidth = 3; g.beginPath(); g.moveTo(outer - side * 14, cy - h * .5); g.lineTo(outer + side * 6, cy - h * .88); g.stroke(); }
    g.lineWidth = 2.4; g.globalAlpha = .75; g.beginPath(); g.moveTo(inner + side * w * .4, cy + h * .62); g.bezierCurveTo(cx - side * w * .1, cy + h * .74, cx + side * w * .5, cy + h * .62, outer - side * w * .25, cy + h * .38); g.stroke(); g.globalAlpha = 1;
    if (st.shade > .02) { g.fillStyle = css(skinShade); g.globalAlpha = .35 * st.shade; g.beginPath(); g.ellipse(cx, cy + h * .78, w * .95, h * .3, 0, 0, 7); g.fill(); g.globalAlpha = 1; }
    g.restore();
  }
  function brow(side, st, T) {
    const cx = S / 2 + side * (EX + 6), y = EY - EYE_H * .95 - 16 - st.browY * 26 + (side === 1 ? st.smirk * 6 : -st.smirk * 6);
    const tilt = st.tilt * 18;   // negative tilt (worried): the inner end up
    g.save(); g.strokeStyle = css(new THREE.Color(spec.hairColor).multiplyScalar(.85)); g.lineCap = 'round'; g.lineWidth = 6 * st.brow;
    g.beginPath(); g.moveTo(cx - side * 62, y - tilt * 1.0 + (side === 1 ? 0 : 0)); g.quadraticCurveTo(cx, y - 12 - Math.abs(tilt) * .2, cx + side * 66, y + tilt * 1.0 + 4); g.stroke(); g.restore();
  }
  function mouth(st, T) {
    const cx = S / 2, cy = EY + 200 - st.shake * 0, w = 34 * st.mw * (1 + .15 * st.o), op = st.o * 46;
    g.save(); g.lineCap = 'round'; g.strokeStyle = '#4a1a1c'; g.lineWidth = 4.5;
    const corner = -st.smile * 15;
    if (op > 3) {
      g.fillStyle = '#3a1014'; g.beginPath(); g.moveTo(cx - w, cy + corner * .3); g.quadraticCurveTo(cx, cy - 8, cx + w, cy + corner * .3); g.quadraticCurveTo(cx + w * .8, cy + op + 4, cx, cy + op + 8); g.quadraticCurveTo(cx - w * .8, cy + op + 4, cx - w, cy + corner * .3); g.fill(); g.stroke();
      g.fillStyle = '#c4707a'; g.beginPath(); g.ellipse(cx, cy + op * .8 + 4, w * .45, op * .22, 0, 0, 7); g.fill();
    } else { g.beginPath(); g.moveTo(cx - w, cy + corner + st.smirk * 6); g.quadraticCurveTo(cx, cy + 5 + st.smile * 6 - 2, cx + w, cy + corner - st.smirk * 6); g.stroke(); }
    g.restore();
    // the nose: one short stroke and a soft shade
    g.save(); g.strokeStyle = css(skinShade); g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + 2, EY + 118); g.quadraticCurveTo(cx + 9, EY + 134, cx - 4, EY + 138); g.stroke(); g.restore();
  }
  function extras(st, T) {
    if (st.blush > .02) { g.save(); g.globalAlpha = .38 * st.blush; g.fillStyle = '#e87a7a'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(S / 2 + s * (EX + 18), EY + 120, 50, 22, 0, 0, 7); g.fill(); } g.restore(); }
    if (st.lines > .02) { g.save(); g.strokeStyle = '#3d4aa8'; g.globalAlpha = .75 * st.lines; g.lineWidth = 5; g.lineCap = 'round'; for (let i = -3; i <= 3; i++) { const x = S / 2 + i * 24 + (i % 2) * 6; g.beginPath(); g.moveTo(x, 36); g.lineTo(x + i * 2, 36 + 38 + (3 - Math.abs(i)) * 9); g.stroke(); } g.restore(); }
    if (st.sweat > .02) { g.save(); g.globalAlpha = .9 * st.sweat; const x = S / 2 + 150, y = 70 + 10 * Math.sin(T * 3); g.fillStyle = '#bfe3ff'; g.strokeStyle = '#4a6a8a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y + 34, x, y + 40); g.quadraticCurveTo(x - 18, y + 34, x, y); g.fill(); g.stroke(); g.restore(); }
    if (st.tear > .02) { g.save(); g.globalAlpha = .85 * st.tear; g.fillStyle = '#d4ecff'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(S / 2 + s * (EX - 6), EY + 96 + 22 * Math.sin(T * 2 + s), 7, 16, 0, 0, 7); g.fill(); } g.restore(); }
  }
  // paint the face for state st at time T; st.lid[] is how open each eye is (0 closed .. 1 open .. 1.2 wide)
  function paint(st, T) {
    g.clearRect(0, 0, S, S); e.clearRect(0, 0, S, S);
    extras(st, T); eye(-1, st, T, st.lid[0]); eye(1, st, T, st.lid[1]); brow(-1, st, T); brow(1, st, T); mouth(st, T);
    tex.needsUpdate = etex.needsUpdate = true;
  }
  return { mesh, paint, mat };
}
