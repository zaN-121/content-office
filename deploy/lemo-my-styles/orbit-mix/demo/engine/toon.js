// toon.js: draws the traced shapes as a TV cartoon. Flat fills, one hard-edged shadow shape per form, ink of constant width
// in screen space that boils (3 drawings cycling at 12 fps), flat translucent glow rings for the one device allowed to glow.
// Boil and face parts adapted from Sci-Fi Sitcom Toon (scifi-toon/demo/toon.js, chars.js, MIT, Lemo-Opuscar).
// Change: the boil is a displacement field over the screen, not along each ring's normal, so the shared edge of two
// neighbouring regions moves as one line instead of splitting into two.
import { hash, lerp, TAU } from '/core/lib.js';
import { FW, FH, REG } from './npr.js';

export const INK = '#1d1530';
export const T = { boil: 0, amp: 1.4, lw: 10 };
let g;
export function init(canvas) { g = canvas.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round'; return g; }
export const ctx = () => g;
export function begin(t, amp = 1.4) { T.boil = Math.floor(t * 12 + 1e-6) % 3; T.amp = amp; g.setTransform(1, 0, 0, 1, 0, 0); }

// 2D value noise, smooth
const n2 = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(a * 157.31 + b * 311.7);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
};
export function boil(p, amp = T.amp) {
  if (amp <= 0) return p;
  const o = T.boil * 17.3;
  return p.map(([x, y]) => [x + (n2(x / 46 + o, y / 46) * 2 - 1) * amp + (n2(x / 17 + o, y / 17 + 9) * 2 - 1) * amp * .35,
                            y + (n2(x / 46 + 40, y / 46 + o) * 2 - 1) * amp + (n2(x / 17 + 21, y / 17 + o) * 2 - 1) * amp * .35]);
}
// resample a polyline every ~7 px so the boil has points to move
function resample(s, closed, step = 7) {
  const out = [s[0]]; let acc = 0; const n = closed ? s.length : s.length - 1;
  for (let i = 0; i < n; i++) {
    const a = s[i], b = s[(i + 1) % s.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); let pos = step - acc;
    while (pos < d) { const u = pos / d; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); pos += step; }
    acc = d - (pos - step);
  }
  if (!closed) out.push(s[s.length - 1]);
  return out;
}
export function path(pts, closed = true, amp) {
  const s = boil(resample(pts, closed), amp); const P = new Path2D(); P.moveTo(s[0][0], s[0][1]);
  for (let i = 1; i < s.length; i++) P.lineTo(s[i][0], s[i][1]); if (closed) P.closePath(); return P;
}
function multi(rings, amp) { const P = new Path2D(); for (const r of rings) P.addPath(path(r, true, amp)); return P; }
export function fillP(P, col, a = 1) { g.globalAlpha = a; g.fillStyle = col; g.fill(P, 'evenodd'); g.globalAlpha = 1; }
export function ink(P, w = T.lw, col = INK) { g.lineWidth = w; g.strokeStyle = col; g.stroke(P); }

// open polylines of a ring that stay off the frame edge (no ink boxing the picture in)
function openLines(rings) {
  const out = [], on = ([x, y]) => x > 3 && x < FW - 3 && y > 3 && y < FH - 3;
  for (const r of rings) {
    if (r.every(on)) { out.push([...r, r[0]]); continue; }
    let cur = []; for (const p of r) { if (on(p)) cur.push(p); else { if (cur.length > 3) out.push(cur); cur = []; } }
    if (cur.length > 3) out.push(cur);
  }
  return out;
}

// Draw all regions of one frame. SH from npr.shapes; opt.skip(set of region ids not to draw); returns nothing.
export function drawRegions(SH, opt = {}) {
  const order = Object.keys(SH).map(Number).filter(r => REG[r] && !opt.skip?.has(r)).sort((a, b) => SH[b].n - SH[a].n);
  for (const r of order) {
    const G = REG[r], s = SH[r]; if (!s.rings.length || G.nofill) continue;
    const P = multi(s.rings);
    fillP(P, G.col); g.lineWidth = 2.5; g.strokeStyle = G.col; g.stroke(P);   // seam cover
    if (s.dark.length) { const D = multi(s.dark); fillP(D, G.sh); g.lineWidth = 2; g.strokeStyle = G.sh; g.stroke(D); }
  }
  for (const r of order) {
    const G = REG[r], s = SH[r]; if (!G.ow) continue;
    for (const l of openLines(s.rings)) ink(path(l, false), G.ow);
  }
  for (const r of order) {
    const G = REG[r], s = SH[r]; if (!G.glow) continue;
    for (const l of s.rings) { const P = path(l, true, 0); g.globalAlpha = .28; g.lineWidth = 34; g.strokeStyle = G.glow; g.stroke(P); g.globalAlpha = .18; g.lineWidth = 64; g.stroke(P); g.globalAlpha = 1; }
  }
}

// Flat sky bands across the frame, split at the projected horizon (cartoon skies are hard-edged bands)
export function bands(cols, y0, y1) {
  const n = cols.length;
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i]; const a = lerp(y0, y1, i / n), b = lerp(y0, y1, (i + 1) / n); g.fillRect(0, Math.min(a, b) - 1, FW, Math.abs(b - a) + 2); }
}

// ── 2D face parts (from Sci-Fi Toon chars.js, at film scale) ──
const ell = (cx, cy, rx, ry, n = 32) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * TAU) * rx, cy + Math.sin(i / n * TAU) * ry]);
const quad = (a, c, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
export function eye(cx, cy, rx, ry, { lid = 0, look = [0, 0], pupil = 5, skin = '#f2c9a0', lw = 7 } = {}) {
  const P = path(ell(cx, cy, rx, ry)); fillP(P, '#ffffff');
  g.save(); g.clip(P);
  g.fillStyle = INK; g.beginPath(); g.arc(cx + look[0] * rx * .5, cy + look[1] * ry * .45, pupil, 0, TAU); g.fill();
  if (lid > 0) { const yl = cy - ry + lid * 2 * ry; g.fillStyle = skin; g.fillRect(cx - rx * 1.3, cy - ry * 1.4, rx * 2.6, yl - (cy - ry * 1.4)); }
  g.restore();
  if (lid > 0) { const yl = cy - ry + lid * 2 * ry; ink(path([[cx - rx * 1.1, yl], [cx + rx * 1.1, yl]], false), lw); }
  ink(P, lw);
}
export function mouth(cx, cy, mw, { o = 0, w = 1, sm = 0, lw = 7 } = {}) {
  const hw = mw * w / 2, k = mw * .22, lc = [cx - hw, cy - sm * k], rc = [cx + hw, cy - sm * k];
  if (o < .07) { ink(path(quad(lc, [cx, cy + sm * k * 1.2], rc), false), lw); return; }
  const h = o * mw * .62;
  const P = path([...quad(lc, [cx, cy - h * .25 + sm * k * .4], rc), ...quad(rc, [cx, cy + h + sm * k * .6], lc)]);
  fillP(P, '#4a1a2a'); g.save(); g.clip(P);
  if (o > .22) { g.fillStyle = '#ffffff'; g.fillRect(cx - hw * 1.2, cy - h, hw * 2.4, h * .45); }
  g.fillStyle = '#e8637a'; g.beginPath(); g.ellipse(cx + hw * .15, cy + h * .95, hw * .6, h * .45, 0, 0, TAU); g.fill();
  g.restore(); ink(P, lw);
}
export function brow(cx, cy, w, tilt, lw = 8) { ink(path([[cx - w / 2, cy + tilt], [cx + w / 2, cy - tilt]], false), lw); }
