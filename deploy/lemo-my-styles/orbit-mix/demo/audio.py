"""Score + foley + voices -> out/mix.wav (48 kHz stereo, 30 s). All synthesized in numpy (no samples).
Score: a theremin lead (sine + 2nd/3rd harmonic, portamento, vibrato fading in) over an FM metallophone arpeggio in a pelog-like
scale (the gamelan colour), sine-saw bass and a drum machine at 120 BPM. One cue per world; a hard cut (reverb tails too) for the
silence. Music ducks ~7 dB under every voice line. Timings come from events.json (core/render/events.mjs).
Usage: python audio.py   (after core/render/events.mjs and voice.py)"""
import json, os, sys, numpy as np, soundfile as sf
from scipy.signal import fftconvolve, lfilter
HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.environ['LIB']
sys.path.insert(0, os.path.join(LIB, 'core/audio'))
from sfx import SR, t_, env_exp, bp, lp, hp, norm, brown, whoosh, thump, ding, pop, compress, limit

E = json.load(open(os.path.join(HERE, 'events.json'))); DUR = E['dur']; N = int(DUR * SR); EV = E['ev']
CUE = {e['name']: e['t'] for e in EV if e['type'] == 'cue'}
SIL = next(e for e in EV if e['type'] == 'silence')
VOICE_T = {e['id']: e['t'] for e in EV if e['type'] == 'vo'}
rng = np.random.default_rng(11)
BEAT = .5
mf = lambda m: 440 * 2 ** ((m - 69) / 12)
PELOG = [62, 63, 65, 69, 70]   # D Eb F A Bb: a pelog-like five-note set
def pel(i): return PELOG[i % 5] + 12 * (i // 5)

def stereo(x, pan=0.):
    l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414; return np.stack([x * l, x * r], 1)
class Bus:
    def __init__(s): s.b = np.zeros((N, 2))
    def add(s, x, at, g=1., pan=0.):
        st = int(round(at * SR)); x = stereo(x, pan) if x.ndim == 1 else x
        if st < 0: x, st = x[-st:], 0
        e = min(N, st + len(x))
        if e > st: s.b[st:e] += x[:e - st] * g

# ── instruments ──
def metallo(m, d=1.2, v=1.):
    """FM metallophone: inharmonic ratio, decaying index, a slight beating second voice (gamelan ombak)"""
    tt = t_(d); f = mf(m); idx = 3.2 * np.exp(-tt / .18)
    x = np.sin(2 * np.pi * f * tt + idx * np.sin(2 * np.pi * f * 3.5 * tt)) + .5 * np.sin(2 * np.pi * (f + 3.5) * tt)
    return x * env_exp(d, .42) * np.minimum(1, tt / .002) * v
def theremin(notes, glide=.07, vib=.3, rate=5.6, v=1.):
    """notes: [(t, dur, midi)] legato -> (start, signal)"""
    t0 = notes[0][0]; t1 = max(t + d for t, d, _ in notes) + .3; n = int((t1 - t0) * SR)
    target = np.full(n, float(notes[0][2])); amp = np.zeros(n); vib_env = np.zeros(n)
    for t, d, m in notes:
        a, b = int((t - t0) * SR), int((t + d - t0) * SR); target[a:] = m
        L = b - a; e = np.minimum(1, np.arange(L) / (.04 * SR)) * np.minimum(1, (L - np.arange(L)) / (.08 * SR)); amp[a:b] = np.maximum(amp[a:b], e)
        w = np.clip((np.arange(L) / SR - .15) / .25, 0, 1); vib_env[a:b] = np.maximum(vib_env[a:b], w)
    k = 1 - np.exp(-1 / (glide * SR)); mid = lfilter([k], [1, -(1 - k)], target, zi=[target[0] * (1 - k)])[0]
    f = mf(mid + vib * vib_env * np.sin(np.arange(n) / SR * rate * 2 * np.pi)); ph = np.cumsum(f) / SR
    x = np.sin(2 * np.pi * ph) + .14 * np.sin(4 * np.pi * ph) + .05 * np.sin(6 * np.pi * ph)
    return t0, lp(x * amp, 5000) * v
def bass(m, d, v=1.):
    tt = t_(d + .05); ph = mf(m) * tt; x = .6 * np.sin(2 * np.pi * ph) + .35 * (2 * (ph % 1) - 1)
    return lp(x, 700) * np.minimum(1, tt / .005) * np.exp(-tt / .6) * np.minimum(1, (len(tt) - np.arange(len(tt))) / (.03 * SR)) * v
def kick(): tt = t_(.35); return np.sin(2 * np.pi * np.cumsum(45 + 110 * np.exp(-tt / .03)) / SR) * env_exp(.35, .12)
def snare(): d = .22; return (bp(rng.standard_normal(int(d * SR)), 1500, 9000) * env_exp(d, .05) * .7 + np.sin(2 * np.pi * 190 * t_(d)) * env_exp(d, .04) * .5)
def hat(): d = .06; return bp(rng.standard_normal(int(d * SR)), 7000, 15000) * env_exp(d, .015) * .5   # band-passed noise: no square-wave fizz
def rim(): d = .05; return bp(rng.standard_normal(int(d * SR)), 1800, 5000) * env_exp(d, .01) + np.sin(2 * np.pi * 1700 * t_(d)) * env_exp(d, .01) * .5

def reverb(b, dec=.9, mix=.22):
    n = int(dec * SR); ir = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR / (dec / 6.9))[:, None]; ir[:, 0] = lp(ir[:, 0], 6000); ir[:, 1] = lp(ir[:, 1], 6000)
    wet = np.stack([fftconvolve(b[:, i], ir[:, i])[:len(b)] for i in range(2)], 1); wet *= np.abs(b).max() / (np.abs(wet).max() + 1e-9)
    return b + wet * mix

# ── score ──
mus = Bus()
def drums(t0, t1, pat='full', g=1.):
    t = t0
    while t < t1 - 1e-6:
        k = int(round((t - t0) / (BEAT / 2)))
        if pat == 'full':
            if k % 4 == 0: mus.add(kick(), t, .9 * g)
            if k % 8 == 4: mus.add(snare(), t, .5 * g, .1)
            mus.add(hat(), t, (.25 if k % 2 else .15) * g, .3)
        elif pat == 'rim':
            if k % 8 in (0, 3, 6): mus.add(rim(), t, .3 * g, -.2)
            if k % 4 == 0: mus.add(kick(), t, .4 * g)
        t += BEAT / 2
def arp(t0, t1, seq, step=BEAT / 2, g=.22, pan=.25):
    t, i = t0, 0
    while t < t1 - 1e-6: mus.add(metallo(seq[i % len(seq)], 1.0), t, g, pan if i % 2 else -pan); t += step; i += 1
def bassline(t0, t1, seq, g=.5):
    t, i = t0, 0
    while t < t1 - 1e-6: mus.add(bass(seq[i % len(seq)], BEAT * 2 - .05), t, g); t += BEAT * 2; i += 1
def lead(notes, g=.28):
    s, x = theremin(notes); mus.add(x, s, g, -.05)

T0 = CUE['theme']; T1 = CUE['lift']
drums(T0 + 1.0, T1); arp(T0, T1, [pel(5), pel(7), pel(8), pel(7), pel(5), pel(3), pel(4), pel(3)]); bassline(T0 + 1.0, T1, [38, 38, 41, 36])
lead([(T0 + 1.0, .9, pel(8)), (T0 + 2.0, .5, pel(7)), (T0 + 2.5, 1.5, pel(5)), (T0 + 4.2, .8, pel(9)), (T0 + 5.0, 1.0, pel(8)), (T0 + 6.2, .6, pel(7)), (T0 + 6.8, 2.0, pel(4))])
L0, L1 = CUE['lift'], CUE['whatif']   # lift muzak: lazy, quiet, the same metallophone
drums(L0, L1, 'rim'); arp(L0, L1, [pel(5), pel(8), pel(6), pel(8)], step=BEAT, g=.16); bassline(L0, L1, [43, 41], .35)
lead([(L0 + .3, 1.2, pel(9)), (L0 + 1.6, 1.0, pel(8)), (L0 + 2.7, .9, pel(10))], .18)
W0 = CUE['whatif']; W1 = SIL['t']   # the what-if: faster metallophone, theremin glides, cut for the silence
drums(W0, W1); arp(W0, W1, [pel(5), pel(9), pel(6), pel(10), pel(7), pel(9)], step=BEAT / 4, g=.16); bassline(W0, W1, [38, 39, 41, 45])
lead([(W0 + .4, .9, pel(10)), (W0 + 1.4, 1.4, pel(12)), (W0 + 3.2, .9, pel(11)), (W0 + 4.2, 1.6, pel(9)), (W0 + 6.0, .5, pel(13))], .24)
P0, P1 = CUE['portal'], CUE['street']   # the portal: rising arpeggio, the theme's first notes
drums(P0 + .7, P1, 'full', .8); arp(P0, P1, [pel(i) for i in range(5, 15)], step=BEAT / 4, g=.15); bassline(P0, P1, [38, 41], .45)
lead([(P0 + .7, .8, pel(8)), (P0 + 1.5, .5, pel(7)), (P0 + 2.0, 1.6, pel(10))], .26)
S0 = CUE['street']   # beige street: deflated, one slow descending theremin line and a lone metallophone
lead([(S0 + .3, 1.0, pel(9)), (S0 + 1.4, 1.0, pel(8)), (S0 + 2.5, 1.0, pel(6))], .2)
for i, m in enumerate([pel(5), pel(4), pel(3)]): mus.add(metallo(m, 1.6), S0 + .3 + i * 1.1, .18)
mus.b = reverb(mus.b)
# hard cut for the silence (reverb tails included), music returns only with the portal
a, b = int(SIL['t'] * SR), int(P0 * SR); f = int(.008 * SR); mus.b[a:b] = 0; mus.b[a - f:a] *= np.linspace(1, 0, f)[:, None]

# ── voices ──
vo = Bus(); duck = np.zeros(N)
for id_, t in VOICE_T.items():
    y, sr = sf.read(os.path.join(HERE, 'voices', id_ + '.wav')); vo.add(y.astype(float), t, .9)
    s, e = int(t * SR), min(N, int(t * SR) + len(y)); duck[max(0, s - int(.08 * SR)):e + int(.15 * SR)] = 1
k = 1 - np.exp(-1 / (.06 * SR)); duck = lfilter([k], [1, -(1 - k)], duck)
mus.b *= (1 - duck * (1 - 10 ** (-7 / 20)))[:, None]

# ── foley and room tone (synthesized) ──
fx = Bus(); amb = Bus()
def nz(d): return rng.standard_normal(int(round(d * SR)))
def sweep(f0, f1, d): tt = t_(d); return np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (tt / d)) / SR)
def fade(x, a=.05, r=.2): n = len(x); x = x.copy(); A, R = min(n, int(a * SR)), min(n, int(r * SR)); x[:A] *= np.linspace(0, 1, A); x[n - R:] *= np.linspace(1, 0, R); return x
SFX = {
    'pop': lambda: pop(.8), 'whoosh': lambda: whoosh(.5), 'ding': lambda: ding(.7), 'thud': lambda: norm(thump(1, 65)) * .9,
    'slurp': lambda: norm(bp(nz(.5), 600, 2500) * (.5 + .5 * np.sin(2 * np.pi * 14 * t_(.5))) * np.sin(np.pi * t_(.5) / .5)) * .5,
    'gust': lambda: norm(fade(bp(nz(1.4), 300, 2500) * np.sin(np.pi * t_(1.4) / 1.4) ** 2)) * .7,
    'flutter': lambda: norm(fade(bp(nz(1.8), 1500, 6000) * (np.sin(2 * np.pi * 23 * t_(1.8)) > .2))) * .35,
    'beep': lambda: np.concatenate([np.sin(2 * np.pi * 1760 * t_(.07)), np.zeros(int(.04 * SR)), np.sin(2 * np.pi * 2349 * t_(.1))]) * .4,
    'portalOpen': lambda: norm(np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-t_(1.4) / .12)) / SR) * env_exp(1.4, .45) + .5 * sweep(260, 900, 1.4) * np.sin(np.pi * t_(1.4) / 1.4) + .4 * bp(nz(1.4), 800, 5000) * env_exp(1.4, .5)) * .9,
    'boing': lambda: norm(np.sin(2 * np.pi * np.cumsum(180 * (1 + .35 * np.sin(2 * np.pi * 16 * t_(.6)) * np.exp(-t_(.6) / .25))) / SR) * env_exp(.6, .2)) * .5,
    'suck': lambda: norm(bp(nz(.4), 400, 4000) * np.linspace(.2, 1, int(.4 * SR)) + .4 * sweep(1200, 200, .4)) * .7,
    'swirl': lambda: norm(fade(bp(nz(.85), 300, 3000) * np.sin(np.pi * t_(.85) / .85) + .3 * sweep(200, 1200, .85))) * .8,
}
for e in EV:
    if e['type'] == 'sfx': fx.add(SFX[e['name']](), e['t'], .8, (sum(map(ord, e['name'])) % 7 - 3) / 10)
def loop(d, kind):
    if kind == 'wind': return lp(nz(d), 900) * (.6 + .4 * np.sin(2 * np.pi * .3 * t_(d))) * .25
    if kind == 'liftHum': return (np.sin(2 * np.pi * 60 * t_(d)) * .3 + lp(nz(d), 300) * .3) * .3
    if kind == 'room': return (np.sin(2 * np.pi * 100 * t_(d)) * .05 + np.sin(2 * np.pi * 200 * t_(d)) * .02 + lp(nz(d), 400) * .12) * .6   # fluorescent hum
    if kind == 'drone': tt = t_(d); return (bp(nz(d), 150, 900) * .3 + np.sin(2 * np.pi * np.cumsum(185 + 6 * np.sin(2 * np.pi * 3 * tt)) / SR) * .15) * .35
    if kind == 'street': return lp(nz(d), 500) * .2 + bp(nz(d), 800, 2000) * .03
for e in EV:
    if e['type'] == 'amb': d = e['t1'] - e['t']; amb.add(fade(norm(loop(d, e['name'])), .15, .25), e['t'], {'drone': .3, 'room': .12}.get(e['name'], .22))

mix = mus.b + vo.b + fx.b + amb.b
mix = np.stack([compress(mix[:, 0], .5, 2.5), compress(mix[:, 1], .5, 2.5)], 1)
mix = mix / (np.abs(mix).max() + 1e-9) * .85
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out/mix.wav'), mix.astype(np.float32), SR)
print('out/mix.wav', round(len(mix) / SR, 3), 's')
