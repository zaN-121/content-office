// Performer: a timeline of segments -> one pose for any t. Stateless, so every render worker gets the same pose for the same t.
// segment: { t0, t1, move | gait, p?, v?, dist?, mood?, k? }   gait segments take their phase from distance walked (feet stay planted).
// overlay: { t0, t1, move, in?, out? }  masked moves (carry a lamp, cover the mouth) that ride on top of whatever the base is doing.
import { clamp, lerp, ss } from '/core/lib.js';
import { JOINTS, neutral, blend, clonePose, addInto } from './skel.js';
import { STANCE, gait, cycleLen, lifeLayer, emotionLayer } from './motion.js';
import { MOVES } from './moves.js';

// how long to melt into a move, by what is arriving (a hard stop is quick, a slow start is slow)
const BLEND_IN = { stopHard: .12, flinch: .06, recoil: .08, trip: .1, stumble: .1, gasp: .08, lunge: .1, freeze: .1, startFromStill: .3, idle: .5, sit: .35, kneel: .4 };
const blendIn = (s, fromGait) => s.blend ?? BLEND_IN[s.move ?? s.gait] ?? (s.gait ? (fromGait ? .3 : .45) : .35);

const MASK_JOINTS = { curl: null };
function maskInto(base, ov, mask, w) {
  const o = clonePose(base);
  for (const m of mask) {
    if (m === 'curl') { for (let i = 0; i < 2; i++) { o.curl[i] = lerp(o.curl[i], ov.curl[i], w); o.thumb[i] = lerp(o.thumb[i], ov.thumb[i], w); } continue; }
    if (!o.J[m]) continue; for (let i = 0; i < 3; i++) o.J[m][i] = lerp(o.J[m][i], ov.J[m][i], w);
  }
  return o;
}

export function segmentPose(s, t, H, k, tIn = 0) {
  const T = t - s.t0, dur = s.t1 - s.t0;
  if (s.gait) {
    const v = s.v ?? 1.2, dist = s.dist ? s.dist(t) : v * T, phi = ((dist / (cycleLen(v, H, s.gait))) + (s.phase ?? 0)) % 1;
    return gait(s.gait, phi < 0 ? phi + 1 : phi, v, H, { stress: k, slope: s.slope, limp: s.limp, tweak: s.tweak });
  }
  const m = MOVES[s.move]; if (!m) throw new Error('unknown move ' + s.move);
  const md = s.p?.dur ?? m.dur, u = m.loop ? ((T / md) % 1) : clamp(T / md);
  return m.fn(u, { k, p: s.p ?? {}, T, H, side: s.side ?? 1 });
}

export function makePerformer({ segs, overlays = [], H = 1.62, seed = 0, stress = () => 0, mood = 'calm', shiver = () => 0 }) {
  const list = [...segs].sort((a, b) => a.t0 - b.t0);
  const find = t => { let i = 0; while (i < list.length - 1 && t >= list[i + 1].t0) i++; return i; };
  return {
    end: list[list.length - 1].t1,
    // which segment is live (for audio beats and the camera)
    at: t => list[find(t)],
    pose(t) {
      const k = clamp(stress(t)), i = find(t), s = list[i], prev = list[i - 1];
      let p = segmentPose(s, t, H, k), gw = s.gait ? 1 : 0;
      const bt = prev ? blendIn(s, !!prev.gait) : 0, T = t - s.t0;
      if (prev && T < bt) {
        // the previous segment keeps playing underneath while we blend out of it (no frozen pose)
        const pp = segmentPose(prev, t, H, k); const w = ss(T / bt); p = blend(pp, p, w); gw = lerp(prev.gait ? 1 : 0, gw, w);
      }
      for (const o of overlays) {
        if (t < o.t0 || t > o.t1) continue;
        const m = MOVES[o.move], wi = clamp((t - o.t0) / (o.in ?? .3)), wo = clamp((o.t1 - t) / (o.out ?? .3));
        p = maskInto(p, m.fn(m.loop ? (((t - o.t0) / m.dur) % 1) : clamp((t - o.t0) / m.dur), { k, p: o.p ?? {}, T: t - o.t0, H, side: 1 }), m.mask ?? Object.keys(p.J), ss(Math.min(wi, wo)));
      }
      const still = s.gait ? .15 : 1, ll = lifeLayer(t, k, seed, { still, shiver: shiver(t), hold: s.hold ? 1 : 0 });
      const em = emotionLayer(k, s.mood ?? mood, !!s.gait);
      const out = addInto(addInto(clonePose(p), em), ll);
      out.gaitW = gw; out.gait = gw > .5; out.air = !!p.air; out.move = s.move ?? s.gait;
      return out;
    },
  };
}
