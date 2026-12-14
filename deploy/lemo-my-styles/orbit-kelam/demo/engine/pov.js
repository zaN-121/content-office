// POV rig: a camera in a character's head. Stateless (a pure function of t), so every render worker sees the same frame.
// Hunted take (Rani): gait bob from distance walked, lateral sway at half frequency, small roll, exertion 0..1 widens the lens, narrows the view (tunnel),
// splits the colour at the edges and smears along the motion. Hunter take: locked on the target, smooth, no bob, slow narrowing.
import { clamp, lerp, ss, vnoise, TAU } from '/core/lib.js';

export const exertionFx = k => ({ fov: lerp(58, 78, k), tunnel: lerp(.12, .62, k), ca: lerp(.004, .016, k), blur: lerp(0, 5, k * k), bpm: lerp(70, 172, k) });

// the pose of the eye: pos [x,y,z], yaw (0 = looking +z), pitch (+ up), roll
export function huntedEye({ body, eyeH, yawOff = 0, pitch = 0, k = 0, phi = 0, moving = 0, t = 0 }) {
  const sw = Math.sin(TAU * phi), bob = Math.cos(TAU * 2 * phi), A = moving * (.5 + k);
  const yaw = body.yaw + yawOff, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const lat = .022 * A * sw + (vnoise(t * 1.3) - .5) * .01 * (1 + k);
  return {
    pos: [body.x + fx * .08 + rx * lat, body.y + eyeH + .026 * A * (bob - 1) * .5 + (vnoise(t * 2.1 + 5) - .5) * .008 * (1 + k), body.z + fz * .08 + rz * lat],
    yaw: yaw + .02 * A * sw, pitch: pitch + .014 * A * bob + (vnoise(t * 1.7 + 9) - .5) * .012 * (1 + k), roll: .022 * A * sw + .01 * Math.sin(TAU * phi * 2),
  };
}

// the hunter's eye: look at a target point from the eye point, with the target seen a little late (so the head leads and lags like a head)
export function hunterEye({ from, at, t }) {
  const dx = at[0] - from[0], dy = at[1] - from[1], dz = at[2] - from[2], d = Math.hypot(dx, dz);
  return { pos: [from[0], from[1] + (Math.sin(t * .9) * .008), from[2]], yaw: Math.atan2(dx, dz) + (vnoise(t * .5) - .5) * .02, pitch: Math.atan2(dy, d), roll: 0 };
}

// keep the eye inside the solid boxes (THREE.Box3 list): push out along the shallowest axis
export function pushOut(pos, solids, r = .18) {
  for (const b of solids) {
    if (pos[0] > b.min.x - r && pos[0] < b.max.x + r && pos[1] > b.min.y - r && pos[1] < b.max.y + r && pos[2] > b.min.z - r && pos[2] < b.max.z + r) {
      const dx = Math.min(pos[0] - (b.min.x - r), b.max.x + r - pos[0]), dz = Math.min(pos[2] - (b.min.z - r), b.max.z + r - pos[2]), dy = Math.min(pos[1] - (b.min.y - r), b.max.y + r - pos[1]);
      if (dx <= dz && dx <= dy) pos[0] += (pos[0] - (b.min.x + b.max.x) / 2 > 0 ? 1 : -1) * dx; else if (dz <= dy) pos[2] += (pos[2] - (b.min.z + b.max.z) / 2 > 0 ? 1 : -1) * dz; else pos[1] += (pos[1] - (b.min.y + b.max.y) / 2 > 0 ? 1 : -1) * dy;
    }
  }
  return pos;
}
