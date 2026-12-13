// 3D -> this frame's flat shapes. Adapted from Crayon World 3D (crayon-world/demo/engine/npr.js, MIT, Lemo-Opuscar).
// The scene is rendered to an image nobody sees (R = region id, G = light), then every region's visible outline rings and
// its dark-side rings are traced from it. toon.js draws them flat, with boiling ink lines. The 3D render never reaches the screen.
// Changes from the base: vertical film (1080x1920), instanced meshes, toon recipes (fill / shadow / ink / glow) instead of crayon.
import * as THREE from 'three';

export const FW = 1080, FH = 1920;            // film size
export const RW = 540, RH = 960, K = 2;       // analysis image: half the film size

const VS = `varying vec3 vN;
void main(){
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.);
}`;
const FS = `uniform float uReg; uniform vec3 uL; varying vec3 vN;
void main(){ float d = max(dot(normalize(vN), uL), 0.); gl_FragColor = vec4(uReg / 255., .25 + .75 * d, 0., 1.); }`;
export const LIGHT = new THREE.Vector3(-.5, .75, .45).normalize();

// One toon recipe per region: col fill, sh shadow colour (null = no shadow pass), ow ink width in film px (0 = none),
// glow = flat translucent rings around it (only the travel device may glow), nofill = leave what is behind (sky bands)
export const REG = [null];
export function region(o) {
  if (REG.length > 254) throw new Error('npr: more than 254 regions (8-bit id)');
  REG.push({ ow: 9, sh: null, ...o, id: REG.length }); return REG.length - 1;
}
export function mat(reg, side = THREE.FrontSide) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, side, uniforms: { uReg: { value: reg }, uL: { value: LIGHT } } }); }
export function mesh(geo, reg, side) { return new THREE.Mesh(geo, mat(reg, side)); }
export function imesh(geo, reg, count) { const m = new THREE.InstancedMesh(geo, mat(reg), count); m.frustumCulled = false; return m; }

export function makeNPR() {
  const cv = document.createElement('canvas'); cv.width = RW; cv.height = RH;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(RW, RH, false); r.setClearColor(0x000000, 0);
  const rt = new THREE.WebGLRenderTarget(RW, RH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  return { r, rt, buf: new Uint8Array(RW * RH * 4) };
}

// Render once; returns { id, sh } (upright)
export function snap(N, scene, camera) {
  N.r.setRenderTarget(N.rt); N.r.clear(); N.r.render(scene, camera);
  N.r.readRenderTargetPixels(N.rt, 0, 0, RW, RH, N.buf); N.r.setRenderTarget(null);
  const id = new Uint8Array(RW * RH), sh = new Uint8Array(RW * RH);
  for (let y = 0; y < RH; y++) { const sy = (RH - 1 - y) * RW, dy = y * RW; for (let x = 0; x < RW; x++) { const s = (sy + x) * 4; id[dy + x] = N.buf[s]; sh[dy + x] = N.buf[s + 1]; } }
  return { id, sh };
}

// Marching squares: mask(x, y) -> closed rings (analysis coordinates). From crayon-world, unchanged.
function trace(mask, x0, y0, x1, y1) {
  const at = (x, y) => (x < x0 || y < y0 || x > x1 || y > y1) ? 0 : mask(x, y);
  const key = (X, Y) => (X + 4) * 65536 + (Y + 4);
  const adj = new Map();
  const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
    const cs = a | b << 1 | c << 2 | d << 3; if (cs === 0 || cs === 15) continue;
    const T = key(2 * x + 1, 2 * y), R = key(2 * x + 2, 2 * y + 1), B = key(2 * x + 1, 2 * y + 2), L = key(2 * x, 2 * y + 1);
    switch (cs) {
      case 1: case 14: link(L, T); break;
      case 2: case 13: link(T, R); break;
      case 3: case 12: link(L, R); break;
      case 4: case 11: link(R, B); break;
      case 6: case 9: link(T, B); break;
      case 7: case 8: link(L, B); break;
      case 5: link(L, T); link(R, B); break;
      case 10: link(T, R); link(L, B); break;
    }
  }
  const seen = new Set(), loops = [];
  for (const [k0] of adj) {
    if (seen.has(k0)) continue;
    const loop = []; let prev = -1, cur = k0;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur); loop.push([((cur / 65536 | 0) - 4) / 2, (cur % 65536 - 4) / 2]);
      const nb = adj.get(cur); const nx = nb.find(n => n !== prev && !seen.has(n)); prev = cur; cur = nx;
    }
    if (loop.length > 6) loops.push(loop);
  }
  return loops;
}
function rdp(pts, eps) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b]; const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let dm = 0, im = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > dm) { dm = d; im = i; } }
    if (dm > eps) { keep[im] = 1; st.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function chaikin(p, n = 2) { for (let k = 0; k < n; k++) { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } p = q; } return p; }
function dense(p, m) { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / m); for (let k = 0; k < n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return q; }
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };

// Every region's rings + dark-side rings for one frame: { reg: { rings, dark, n } }, in film coordinates
export function shapes(S, { minArea = 18, darkBelow = 115 } = {}) {
  const { id, sh } = S, box = new Map();
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const r = id[y * RW + x]; if (!r) continue;
    let b = box.get(r); if (!b) box.set(r, b = { x0: x, y0: y, x1: x, y1: y, n: 0 });
    if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; b.n++;
  }
  const out_ = ([x, y]) => [x < .5 ? -14 : x > RW - 1.5 ? RW + 14 : x, y < .5 ? -14 : y > RH - 1.5 ? RH + 14 : y];
  const fix = loops => loops.map(l => chaikin(dense(rdp(l, .7).map(out_), 8))).filter(l => area(l) >= minArea).map(l => l.map(([x, y]) => [x * K, y * K]));
  const out = {};
  for (const [r, b] of box) {
    const rings = fix(trace((x, y) => id[y * RW + x] === r ? 1 : 0, b.x0, b.y0, b.x1, b.y1));
    const dark = REG[r]?.sh ? fix(trace((x, y) => id[y * RW + x] === r && sh[y * RW + x] < darkBelow ? 1 : 0, b.x0, b.y0, b.x1, b.y1)) : [];
    out[r] = { rings, dark, n: b.n, box: b };
  }
  return out;
}

// Region id under a film-space point (for face occlusion)
export const idAt = (S, x, y) => { const X = Math.floor(x / K), Y = Math.floor(y / K); return X < 0 || Y < 0 || X >= RW || Y >= RH ? 0 : S.id[Y * RW + X]; };
