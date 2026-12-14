// The set of "Rumah di Jalan Kenari": one long colonial corridor, a flight of stairs, an upper hall that ends in a barred window.
// A straight line along -z, so every shot (POV run, low tracking, dolly zoom, orbit) reads the same depth in 9:16.
// Everything is 'paint' (soft wash, brush noise, no ink). Metres. Returns the group plus colliders for the POV camera.
import * as THREE from 'three';
import { region, mesh } from './engine/regions.js';

export const SET = { W: 2.7, H: 3.5, L1: 16, STAIR_N: 11, RISE: .19, RUN: .27, UP: 1.9, L2: 5.4, HALL_H: 3.3 };
SET.stairZ0 = -SET.L1; SET.stairZ1 = SET.stairZ0 - SET.STAIR_N * SET.RUN; SET.endZ = SET.stairZ1 - SET.L2;
export const floorY = z => z >= SET.stairZ0 ? 0 : z >= SET.stairZ1 ? Math.min(SET.UP, ((SET.stairZ0 - z) / SET.RUN | 0) * SET.RISE + SET.RISE) : SET.UP;

function tegel(c1, c2, c3) {   // the encaustic floor tile of an old Indonesian house: a 2x2 repeat of a small pattern
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = c1; g.fillRect(0, 0, 256, 256);
  for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 2; iy++) {
    const x = ix * 128, y = iy * 128; g.fillStyle = (ix + iy) % 2 ? c2 : c3; g.fillRect(x + 6, y + 6, 116, 116);
    g.fillStyle = c1; g.beginPath(); g.moveTo(x + 64, y + 18); g.lineTo(x + 110, y + 64); g.lineTo(x + 64, y + 110); g.lineTo(x + 18, y + 64); g.closePath(); g.fill();
    g.fillStyle = (ix + iy) % 2 ? c3 : c2; g.beginPath(); g.arc(x + 64, y + 64, 18, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.strokeRect(1, 1, 254, 254); g.strokeRect(1, 1, 126, 126); g.strokeRect(129, 129, 126, 126);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function palette(hue = 'nikotin') {
  const P = {
    nikotin: { plaster: '#8c8660', wain: '#2e2a22', ceil: '#403e30', beam: '#221c14', tA: '#6d694a', tB: '#2c2a1d', tC: '#8a8460', door: '#3b2c20', brass: '#9a7a3c', stair: '#3a2c22', glass: '#9fb6d8', fog: '#07090a' },
    lumut: { plaster: '#6f7e66', wain: '#222a24', ceil: '#34402f', beam: '#171d14', tA: '#4d5d46', tB: '#1f271e', tC: '#6f7e66', door: '#2c3126', brass: '#8a7a40', stair: '#2c3426', glass: '#9fc2c8', fog: '#050908' },
    dingin: { plaster: '#6c7690', wain: '#1f2430', ceil: '#2c3244', beam: '#141720', tA: '#4a5470', tB: '#1c2030', tC: '#6c7690', door: '#262a38', brass: '#7a7e8c', stair: '#262a38', glass: '#a8c4ee', fog: '#04060a' },
  }; return P[hue] ?? P.nikotin;
}

export function buildSet(parent, hue = 'nikotin') {
  const P = palette(hue), W = SET.W, hw = W / 2, g = new THREE.Group(); parent.add(g); const solids = [];
  const R = {
    plaster: region({ col: P.plaster, look: 'paint', ink: 0 }), wain: region({ col: P.wain, look: 'paint' }), ceil: region({ col: P.ceil, look: 'paint' }), beam: region({ col: P.beam, look: 'paint' }),
    floor: region({ col: '#ffffff', look: 'paint', map: tegel(P.tA, P.tB, P.tC) }), door: region({ col: P.door, look: 'paint' }), brass: region({ col: P.brass, look: 'paint' }),
    stair: region({ col: P.stair, look: 'paint' }), glass: region({ col: P.glass, look: 'paint', emit: .9 }), dark: region({ col: '#050607', look: 'paint' }),
  };
  const box = (reg, w, h, d, x, y, z, parent = g, solid = true) => { const m = mesh(new THREE.BoxGeometry(w, h, d), reg); m.position.set(x, y, z); parent.add(m); if (solid) solids.push(new THREE.Box3().setFromObject(m)); return m; };
  const floorPlane = (x0, x1, z0, z1, y) => {   // tiles repeat every 0.5 m of floor
    const geo = new THREE.PlaneGeometry(x1 - x0, z0 - z1); const m = mesh(geo, R.floor); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 1.0, uv.getY(i) * (z0 - z1) / 1.0); m.castShadow = false; g.add(m); return m;
  };
  // a wall along z at x, from z0 down to z1 (z0 > z1), floor y0 to ceiling y1, with rectangular openings [{z0,z1,y0,y1}] cut out
  const wall = (x, z0, z1, y0, y1, holes = []) => {
    let zs = [z0]; for (const h of holes) zs.push(h.z0, h.z1); zs.push(z1);
    for (let i = 0; i < zs.length; i += 2) { const a = zs[i], b = zs[i + 1]; if (a - b > .001) box(R.plaster, .2, y1 - y0, a - b, x, (y0 + y1) / 2, (a + b) / 2); }
    for (const h of holes) { box(R.plaster, .2, h.y0 - y0, h.z0 - h.z1, x, (y0 + h.y0) / 2, (h.z0 + h.z1) / 2); box(R.plaster, .2, y1 - h.y1, h.z0 - h.z1, x, (h.y1 + y1) / 2, (h.z0 + h.z1) / 2); }
    // the wainscot, a picture rail, and a skirting board
    const sx = x > 0 ? x - .12 : x + .12; let zz = [z0]; for (const h of holes.filter(h => h.y0 < y0 + 1.2)) zz.push(h.z0, h.z1); zz.push(z1);
    for (let i = 0; i < zz.length; i += 2) { const a = zz[i], b = zz[i + 1]; if (a - b > .001) { box(R.wain, .05, 1.1, a - b, sx, y0 + .55, (a + b) / 2, g, false); box(R.beam, .07, .08, a - b, sx, y0 + 1.12, (a + b) / 2, g, false); } }
    box(R.beam, .07, .09, z0 - z1, sx, y1 - .45, (z0 + z1) / 2, g, false);
  };
  const doorAt = (x, z, { ajar = 0, w = 1.0, h = 2.3 } = {}) => {   // frame + leaf on the corridor wall; ajar in radians
    const s = x > 0 ? -1 : 1, fx = x + s * .02, fr = new THREE.Group(); fr.position.set(fx, 0, z); g.add(fr);
    box(R.beam, .12, h + .1, .1, 0, h / 2, w / 2 + .05, fr, false); box(R.beam, .12, h + .1, .1, 0, h / 2, -w / 2 - .05, fr, false); box(R.beam, .12, .1, w + .2, 0, h + .05, 0, fr, false);
    const piv = new THREE.Group(); piv.position.set(0, 0, -w / 2); fr.add(piv);
    const leaf = box(R.door, .05, h, w, 0, h / 2, w / 2, piv, false); piv.rotation.y = s * ajar;
    box(R.brass, .08, .05, .05, 0, 1.05, w * .86, piv, false); const dark = box(R.dark, .04, h - .1, w - .08, s * .02, h / 2, 0, fr, false); dark.visible = ajar > .05;
    return { fr, piv, leaf, dark, s };
  };
  const D = SET;
  // ── lower corridor ──
  const holes1 = [], holesR = [];
  const doors = [[-1, -3.4], [1, -6.2], [-1, -9.2], [1, -12.6]];
  for (const [side, z] of doors) (side < 0 ? holes1 : holesR).push({ z0: z + .55, z1: z - .55, y0: 0, y1: 2.4 });
  const winR = { z0: -5.2 + 0, z1: -6.2 - .0, y0: .7, y1: 2.6 };
  wall(-hw, 0, D.stairZ0, 0, D.H, holes1); wall(hw, 0, D.stairZ0, 0, D.H, []);   // right wall continuous; doors on the right are painted on below
  floorPlane(-hw, hw, 0, D.stairZ0, 0); box(R.ceil, W, .2, D.L1, 0, D.H + .1, -D.L1 / 2); box(R.wain, W, .1, .1, 0, 0.05, 0.0, g, false);
  for (let z = -1.2; z > D.stairZ0; z -= 2.4) box(R.beam, W, .22, .26, 0, D.H - .11, z, g, false);
  box(R.dark, W, D.H, .2, 0, D.H / 2, 1.1);   // behind the camera
  const doorObj = {}; for (const [side, z] of doors) doorObj[z] = doorAt(side * hw, z, { ajar: 0 });
  // a tall window on the right wall (moon): an opening with a barred frame, a pale sky behind it
  // (cut as a second pass: carve it into the right wall by rebuilding that wall with a hole)
  // ── stairs ──
  const sx0 = D.stairZ0;
  for (let i = 0; i < D.STAIR_N; i++) {
    const top = (i + 1) * D.RISE; box(R.stair, W - .2, D.RISE, D.RUN, 0, top - D.RISE / 2, sx0 - (i + .5) * D.RUN);
    box(R.beam, W - .2, .035, .04, 0, top + .01, sx0 - i * D.RUN - .02, g, false);
  }
  wall(-hw, D.stairZ0, D.endZ, 0, D.H + D.UP, []); wall(hw, D.stairZ0, D.endZ, 0, D.H + D.UP, []);
  box(R.ceil, W, .2, D.STAIR_N * D.RUN + D.L2 + .2, 0, D.H + .1 + D.UP * .55, (D.stairZ0 + D.endZ) / 2);
  for (let i = 0; i <= D.STAIR_N; i += 2) { const z = sx0 - i * D.RUN; box(R.brass, .05, .9, .05, hw - .12, i * D.RISE + .55, z, g, false); }
  const slope = Math.atan2(D.UP, D.STAIR_N * D.RUN), len = Math.hypot(D.STAIR_N * D.RUN, D.UP);
  const rail = box(R.beam, .06, .06, len, hw - .14, D.UP / 2 + .95, (D.stairZ0 + D.stairZ1) / 2, g, false); rail.rotation.x = -slope;
  // ── upper hall: a boarded door and a barred window at the dead end ──
  floorPlane(-hw, hw, D.stairZ1, D.endZ, D.UP);
  box(R.plaster, W, D.HALL_H + 1, .2, 0, D.UP + (D.HALL_H + 1) / 2 - .5, D.endZ - .1);
  box(R.dark, 1.1, 2.1, .05, -.55, D.UP + 1.05, D.endZ + .02, g, false);   // door
  for (let i = 0; i < 4; i++) box(R.door, 1.2, .16, .04, -.55, D.UP + .5 + i * .5, D.endZ + .06, g, false).rotation.z = (i % 2 ? .08 : -.06);   // boards
  box(R.glass, .75, 1.6, .02, .72, D.UP + 1.65, D.endZ + .02, g, false);
  for (const dx of [-.22, 0, .22]) box(R.dark, .04, 1.6, .05, .72 + dx, D.UP + 1.65, D.endZ + .05, g, false);
  for (const dy of [-.4, .4]) box(R.dark, .75, .04, .05, .72, D.UP + 1.65 + dy, D.endZ + .05, g, false);
  g.userData = { solids, R, P, doorAt, box };
  return { g, solids, R, P, doorAt, box, doors: doorObj };
}
