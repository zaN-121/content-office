// 2D layer over the CG picture: title, subtitles, swirl wipe. Plain canvas paths; text keeps a dark outline for reading.
export const W = 1080, H = 1920, INK = '#1d1530';
export let g;
export function init(canvas) { g = canvas.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round'; return g; }
export function clear() { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); }
export function path(pts, closed = true) { const P = new Path2D(); P.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) P.lineTo(pts[i][0], pts[i][1]); if (closed) P.closePath(); return P; }
export function fillP(P, col, a = 1) { g.globalAlpha = a; g.fillStyle = col; g.fill(P); g.globalAlpha = 1; }
export function stroke(P, w, col = INK, a = 1) { g.globalAlpha = a; g.lineWidth = w; g.strokeStyle = col; g.stroke(P); g.globalAlpha = 1; }
