"""Orbit Kelam score + foley -> out/mix.wav (48 kHz stereo, 30 s). Everything synthesized in numpy.
Score: a low drone with a beating second voice, dissonant string clusters, no drums. The heartbeat and the breath are foley and follow the
character's stress. One stinger (17.0 s). A hard cut to silence at 24.0 s (reverb tails included); only the breath lives there, then stops.
Timings come from events.json (core/render/events.mjs). Usage: python audio.py   (after events.mjs)"""
import json, os, sys, numpy as np, soundfile as sf
from scipy.signal import fftconvolve
HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.environ['LIB']
sys.path.insert(0, os.path.join(LIB, 'core/audio'))
from sfx import SR, t_, env_exp, bp, lp, hp, norm, noise, brown, thump, step, creak, compress, limit

E = json.load(open(os.path.join(HERE, 'events.json'))); DUR = E['dur']; N = int(DUR * SR); EV = E['ev']
rng = np.random.default_rng(1943)
SIL = next(e for e in EV if e['type'] == 'silence')
tt = lambda d: t_(d)

def stereo(x, pan=0.):
    l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414; return np.stack([x * l, x * r], 1)
class Bus:
    def __init__(s): s.b = np.zeros((N, 2))
    def add(s, x, at, g=1., pan=0.):
        st = int(round(at * SR)); x = stereo(x, pan) if x.ndim == 1 else x
        if st < 0: x, st = x[-st:], 0
        e = min(N, st + len(x))
        if e > st: s.b[st:e] += x[:e - st] * g
def fade(x, a=.01, b=.05):
    x = x.copy(); na, nb = int(a * SR), int(b * SR)
    if na: x[:na] *= np.linspace(0, 1, na)
    if nb: x[-nb:] *= np.linspace(1, 0, nb)
    return x
def ctrl(points, n=N):                      # a gain curve from [(t, v), ...] over the whole film
    ts, vs = zip(*points); return np.interp(np.arange(n) / SR, ts, vs)
def saw(f, d, vib=0., rate=5.):
    t = tt(d); ph = np.cumsum(f * (1 + vib * np.sin(2 * np.pi * rate * t))) / SR; return 2 * (ph % 1) - 1

# ── score ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
mus = Bus(); amb = Bus(); fx = Bus(); br = Bus()
# the drone: D1 sub, two saws beating against each other, filtered; breathes with a very slow lfo
def drone(f0=36.7):
    d = DUR; t = tt(d)
    sub = np.sin(2 * np.pi * np.cumsum(f0 * (1 - .25 * ctrl([(0, 0), (20, 0), (24, .6)]) )) / SR) * .6
    a = lp(saw(f0 * 2, d, .002, .13), 260) * .5; b = lp(saw(f0 * 2 * 1.0233, d, .003, .09), 260) * .5       # the beating pair
    air = lp(noise(d), 180) * .25 * (.6 + .4 * np.sin(2 * np.pi * .07 * t))
    return (sub + a + b + air) * (.8 + .2 * np.sin(2 * np.pi * .11 * t))
g_dr = ctrl([(0, .0), (.8, .35), (3, .45), (7, .7), (9, .95), (17, 1.0), (23.9, .9), (24.0, 0), (27.6, 0), (29, .12), (30, .12)])
mus.add(drone() * g_dr, 0, .5)
# string clusters: slow-attack saws a semitone apart, vibrato widening with the fear
def cluster(freqs, d, a=1.2, vib=.004, cut=2400, g=1.):
    x = sum(lp(saw(f, d, vib, 5.4 + .3 * i), cut) for i, f in enumerate(freqs)); env = np.minimum(1, tt(d) / a) * np.minimum(1, (d - tt(d)) / 1.0); return norm(x) * env * g
mus.add(cluster([293.7, 311.1, 207.7], 4.2, 1.6, .004), 3.0, .35, -.2)                 # D, Eb over G#: a held dissonance
mus.add(cluster([207.7, 293.7, 440.0, 2349 / 2], 2.4, 1.0, .006, 3200), 7.0, .42, .2)  # the tritone, a high ghost over it
for i, (f, at) in enumerate([(1175, 9.0), (1245, 10.4), (1480, 12.0), (1568, 13.6), (1760, 15.0)]):   # a thin rising scrape while she runs
    mus.add(fade(lp(saw(f, 1.5, .01, 6.5), 4200) * np.minimum(1, tt(1.5) / .6), .02, .6), at, .05 + .01 * i, (-1) ** i * .3)
# the hunter's tone (17-24): a thin high sine pair beating, like blood in the ears, and a breathing low noise
d = 7.0; t = tt(d); ring = (np.sin(2 * np.pi * 3100 * t) + np.sin(2 * np.pi * 3112 * t)) * .5 * np.minimum(1, t / 2.5) * np.minimum(1, (d - t) / .01)
mus.add(ring, 17.0, .03 + 0.0)
mus.add(lp(noise(d), 500) * (.5 + .5 * np.sin(2 * np.pi * .45 * t)) * np.minimum(1, t / 1.5), 17.0, .22)
# the stinger on 17.0: boom + every semitone at once + a falling screech
st = next(e['t'] for e in EV if e.get('name') == 'stinger'); d = 2.4; t = tt(d)
boom = np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t / .5) + 32) / SR) * env_exp(d, .5)
chord = sum(lp(saw(f, d, .01, 6), 3800) for f in [220 * 2 ** (i / 12) for i in range(0, 13)]) * env_exp(d, .5) * .12
scr = lp(saw(2300 - 900 * t / d, d, .02, 9), 5200) * env_exp(d, .6) * .5
fx.add(norm(boom * .9 + chord + scr + hp(noise(d), 800) * env_exp(d, .08) * .6) * .95, st, 1.0)
# the last 3 s of the hunter: the drone sinks (done in the drone's pitch curve) and everything stops at 24.0

# ── foley ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
def mixin(*parts):                         # sum signals of different lengths (padded to the longest)
    n = max(len(p) for p in parts); out = np.zeros(n)
    for p in parts: out[:len(p)] += p
    return out
def footstep(surf, v):
    if surf == 'stair': return norm(mixin(thump(1, 150) * .9, bp(noise(.12), 500, 2500) * env_exp(.12, .02) * .5)) * (.35 + .4 * v)
    return norm(mixin(step(1) * .9, lp(thump(1, 105), 400) * .55)) * (.25 + .5 * v)    # a hard sole on old tile: a click and a short body
def breath(k, held=False):
    per = np.interp(k, [0, 1], [2.6, .5]); d = per * .9; t = tt(d)
    inh = np.sin(np.pi * np.clip(t / (d * .42), 0, 1)) * (t < d * .42); exh = np.sin(np.pi * np.clip((t - d * .45) / (d * .5), 0, 1)) * (t >= d * .45)
    n = noise(d); x = bp(n, 350, 2600) * inh * (.5 + .8 * k) + bp(n, 250, 1800) * exh * (.4 + .5 * k)
    x += np.sin(2 * np.pi * np.cumsum(180 + 40 * k + 10 * np.sin(2 * np.pi * 6 * t)) / SR) * exh * k * .04          # a thin voiced edge when she is terrified
    return norm(fade(x, .02, .08)) * (.14 + .34 * k)
def beat(v):
    x = thump(1, 58) + np.pad(thump(.75, 50), (int(.2 * SR), 0))[:len(thump(1, 58))]; return norm(lp(x, 160)) * (.25 + .6 * v)
def rattle(d=.5):
    x = np.zeros(int(d * SR)); 
    for _ in range(9): p = int(rng.random() * (d - .05) * SR); c = hp(noise(.03), 900) * env_exp(.03, .006); x[p:p + len(c)] += c * (.4 + .6 * rng.random())
    return norm(x)
def whisper_rev():
    d = 1.5; t = tt(d); syl = (np.sin(2 * np.pi * 5.2 * t) > -.3).astype(float) * (np.sin(np.pi * t / d) ** 1.3); x = bp(noise(d), 1200, 5200) * syl; x += bp(noise(d), 500, 1100) * syl * .5
    return norm(x[::-1]) * .5                                                  # reversed: the syllables rise and cut off, no words to hold on to
def door_open(d=1.7):
    t = tt(d); f = 82 + 55 * np.sin(2 * np.pi * .8 * t) ** 2 + 60 * t / d
    x = lp(2 * ((np.cumsum(f * (1 + .25 * np.sin(2 * np.pi * 13 * t))) / SR) % 1) - 1, 2200) * (np.abs(np.sin(2 * np.pi * 11 * t)) ** 2.2); return norm(bp(x, 220, 2800) * np.sin(np.pi * t / d) ** .6) * .55
SFXM = {
    'creak': lambda: creak(.8) * .5, 'woodTick': lambda: norm(hp(noise(.05), 900) * env_exp(.05, .008)) * .25, 'sub': lambda: norm(lp(noise(1.6), 70) * np.sin(np.pi * tt(1.6) / 1.6)) * .9,
    'whisperRev': whisper_rev, 'lampDip': lambda: norm(hp(noise(.5), 3000) * env_exp(.5, .1) * (rng.random(int(.5 * SR)) > .6) + np.sin(2 * np.pi * np.cumsum(900 - 700 * tt(.5) / .5) / SR) * .15 * env_exp(.5, .2)) * .3,
    'gasp': lambda: norm(fade(bp(noise(.28), 500, 3800) * np.sin(np.pi * tt(.28) / .28) ** 1.5, .01, .06)) * .45, 'cloth': lambda: norm(fade(bp(noise(.35), 300, 2000) * np.sin(np.pi * tt(.35) / .35), .05, .1)) * .3,
    'stairHit': lambda: norm(thump(1, 130)) * .5, 'stumble': lambda: norm(mixin(thump(1, 85), lp(noise(.35), 900) * env_exp(.35, .09) * .8)) * .75,
    'doorJam': lambda: norm(mixin(thump(1, 62) * .9, rattle(.45) * .5)) * .7, 'doorBang': lambda: norm(mixin(thump(1, 55), lp(noise(.35), 600) * env_exp(.35, .05), rattle(.6) * .3)) * .9,
    'stinger': lambda: np.zeros(1), 'whimper': lambda: norm(fade(lp(np.sin(2 * np.pi * np.cumsum(520 - 120 * tt(1.2) / 1.2 + 14 * np.sin(2 * np.pi * 6 * tt(1.2))) / SR) * np.sin(np.pi * tt(1.2) / 1.2) ** 2 + .4 * bp(noise(1.2), 500, 1800) * np.sin(np.pi * tt(1.2) / 1.2) ** 2, 3000), .05, .2)) * .22,
    'lampDie': lambda: norm(hp(noise(.6), 2500) * env_exp(.6, .09) + np.sin(2 * np.pi * np.cumsum(1400 - 1200 * tt(.6) / .6) / SR) * env_exp(.6, .12) * .5) * .35, 'doorOpen': door_open,
    'lampLight': lambda: norm(fade(bp(noise(1.2), 600, 4000) * np.sin(np.pi * tt(1.2) / 1.2) ** 2, .1, .3)) * .2,
}
for e in EV:
    kind = e['type']
    if kind == 'step': fx.add(footstep(e['surf'], e['v']), e['t'], .7, rng.uniform(-.25, .25))
    elif kind == 'beat': fx.add(beat(e['v']), e['t'], .9, 0)
    elif kind == 'breath': br.add(breath(e['k']), e['t'], 1.0, 0)
    elif kind == 'sfx' and e['name'] != 'stinger': fx.add(SFXM[e['name']](), e['t'], 1.0, rng.uniform(-.3, .3))
# the room: a hush of air, always a little (never digital silence except at the cut)
amb.add(lp(brown(DUR), 220) * .2 * ctrl([(0, .7), (23.9, 1), (24.0, 0), (27.0, 0), (28, .5), (30, .6)]), 0, .22)
amb.add(hp(lp(noise(DUR), 5500), 2500) * .012, 0, 1.0)

# ── reverb (a long dark hall), then the hard cut for the silence, then the mix ───────────────────────────────────────────────────────────
n_ir = int(2.4 * SR); ir = noise(2.4) * np.exp(-np.arange(n_ir) / SR / .75); ir = lp(ir, 2600); ir[:int(.012 * SR)] *= np.linspace(0, 1, int(.012 * SR)); ir /= np.abs(ir).sum() ** .5 * 8
def rev(b, mix): w = np.stack([fftconvolve(b[:, c], ir)[:N] for c in range(2)], 1); return b * (1 - mix) + w * mix
mus.b = rev(mus.b, .45); fx.b = rev(fx.b, .26); br.b = rev(br.b, .12)
cut0, cut1 = int(SIL['t'] * SR), int(SIL['t1'] * SR)
for B in (mus, fx, amb): B.b[cut0:cut1] = 0                                    # the cut (reverb tails too); only the breath and a thin room return
mix = mus.b + fx.b + amb.b + br.b * 1.2
mix = np.stack([compress(mix[:, 0], .5, 2.0), compress(mix[:, 1], .5, 2.0)], 1)
mix = mix / (np.abs(mix).max() + 1e-9) * .85
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out/mix.wav'), mix.astype(np.float32), SR)
print('out/mix.wav', round(len(mix) / SR, 3), 's')
