// Skeleton vocabulary shared by the anime rig and the motion library.
// A pose is plain data: { pelvisPos:[x,y,z], J:{ joint:[rx,ry,rz] }, curl:[left,right], thumb:[left,right] }.
// Conventions (character faces +z, y up): a limb that hangs down swings FORWARD with a NEGATIVE x rotation (the arm raised in front is -1.57,
// the thigh lifted forward is -1.2), a knee bends with POSITIVE x, an elbow bends with NEGATIVE x. Up-going chains (spine, neck, head) bow
// forward with POSITIVE x. y turns left/right (+y turns toward the character's left), z rolls (+z tilts toward the character's left).
// Left and right limbs share the sign convention for x (flexion); for y and z the right side mirrors the left.
import { lerp } from '/core/lib.js';

export const JOINTS = ['pelvis', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR'];
// per-joint limits (min, max) for x, y, z: the choreography test fails any pose outside them
export const LIMITS = {
  pelvis: [[-1.7, 1.7], [-1.3, 1.3], [-1.7, 1.7]], spine: [[-.6, 1.0], [-.9, .9], [-.7, .7]], chest: [[-.6, 1.0], [-.9, .9], [-.7, .7]],
  neck: [[-1.1, 1.0], [-1.3, 1.3], [-.6, .6]], head: [[-1.0, .9], [-1.3, 1.3], [-.9, .9]],
  shoulderL: [[-3.4, 1.6], [-1.6, 1.6], [-2.2, 1.8]], shoulderR: [[-3.4, 1.6], [-1.6, 1.6], [-1.8, 2.2]],
  elbowL: [[-2.7, .1], [-1.2, 1.2], [-.5, .5]], elbowR: [[-2.7, .1], [-1.2, 1.2], [-.5, .5]],
  wristL: [[-1.2, 1.2], [-1, 1], [-.9, .9]], wristR: [[-1.2, 1.2], [-1, 1], [-.9, .9]],
  hipL: [[-2.2, .9], [-.9, .9], [-.9, 1.1]], hipR: [[-2.2, .9], [-.9, .9], [-1.1, .9]],
  kneeL: [[-.05, 2.6], [-.2, .2], [-.2, .2]], kneeR: [[-.05, 2.6], [-.2, .2], [-.2, .2]],
  ankleL: [[-1.4, 1.4], [-.4, .4], [-.4, .4]], ankleR: [[-1.4, 1.4], [-.4, .4], [-.4, .4]],
};
export const neutral = () => ({ pelvisPos: [0, 0, 0], J: Object.fromEntries(JOINTS.map(j => [j, [0, 0, 0]])), curl: [.18, .18], thumb: [.2, .2] });
export const clonePose = p => ({ pelvisPos: [...p.pelvisPos], J: Object.fromEntries(JOINTS.map(j => [j, [...p.J[j]]])), curl: [...p.curl], thumb: [...p.thumb] });
// blend a toward b by w (0..1)
export function blend(a, b, w) {
  if (w <= 0) return a; if (w >= 1) return b;
  const o = neutral();
  for (let i = 0; i < 3; i++) o.pelvisPos[i] = lerp(a.pelvisPos[i], b.pelvisPos[i], w);
  for (const j of JOINTS) for (let i = 0; i < 3; i++) o.J[j][i] = lerp(a.J[j][i], b.J[j][i], w);
  for (let i = 0; i < 2; i++) { o.curl[i] = lerp(a.curl[i], b.curl[i], w); o.thumb[i] = lerp(a.thumb[i], b.thumb[i], w); }
  return o;
}
// add a delta pose (layers: breath, weight shift, emotion) onto a base, in place
export function addInto(base, d, k = 1) {
  for (let i = 0; i < 3; i++) base.pelvisPos[i] += (d.pelvisPos?.[i] ?? 0) * k;
  if (d.J) for (const j in d.J) for (let i = 0; i < 3; i++) base.J[j][i] += d.J[j][i] * k;
  if (d.curl) for (let i = 0; i < 2; i++) base.curl[i] += d.curl[i] * k;
  return base;
}
// build a pose from a sparse spec: { 'spine': [x,y,z], ... } (only the named joints)
export function pose(spec = {}, over = {}) {
  const p = neutral(); for (const j in spec) { if (!p.J[j]) throw new Error('no joint ' + j); p.J[j] = [...spec[j]]; }
  if (over.pelvisPos) p.pelvisPos = [...over.pelvisPos]; if (over.curl) p.curl = [...over.curl]; if (over.thumb) p.thumb = [...over.thumb];
  return p;
}
// mirror a pose left <-> right (swap sides; y and z flip sign)
export function mirror(p) {
  const o = clonePose(p);
  for (const base of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) { const L = p.J[base + 'L'], R = p.J[base + 'R']; o.J[base + 'L'] = [R[0], -R[1], -R[2]]; o.J[base + 'R'] = [L[0], -L[1], -L[2]]; }
  for (const j of ['pelvis', 'spine', 'chest', 'neck', 'head']) o.J[j] = [p.J[j][0], -p.J[j][1], -p.J[j][2]];
  o.pelvisPos[0] = -p.pelvisPos[0]; o.curl = [p.curl[1], p.curl[0]]; o.thumb = [p.thumb[1], p.thumb[0]];
  return o;
}
// the first limit violation of a pose, or null
export function violation(p) {
  for (const j of JOINTS) for (let i = 0; i < 3; i++) { const v = p.J[j][i], [lo, hi] = LIMITS[j][i]; if (!Number.isFinite(v)) return `${j}[${i}] is not finite`; if (v < lo - 1e-6 || v > hi + 1e-6) return `${j}[${i}] = ${v.toFixed(2)} outside [${lo}, ${hi}]`; }
  for (const v of p.pelvisPos) if (!Number.isFinite(v)) return 'pelvisPos not finite';
  return null;
}
