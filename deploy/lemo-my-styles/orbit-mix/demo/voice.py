"""Voice post-processing: raw/<id>.wav (ElevenLabs takes, 24 kHz) -> voices/<id>.wav (48 kHz, light per-speaker EQ)
+ voices/dur.json + voices/lips.json (mouth openness o and brightness b per 1/24 s, for lip-sync).
numpy/scipy only. Usage: python voice.py"""
import json, os, numpy as np, soundfile as sf
from scipy.signal import resample_poly, lfilter
HERE = os.path.dirname(os.path.abspath(__file__)); SR = 48000
L = json.load(open(os.path.join(HERE, 'lines.json')))
os.makedirs(os.path.join(HERE, 'voices'), exist_ok=True)

def peq(x, f, gain_db, q=1.0):   # peaking EQ (RBJ biquad)
    A = 10 ** (gain_db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q)
    b = [1 + al * A, -2 * np.cos(w), 1 - al * A]; a = [1 + al / A, -2 * np.cos(w), 1 - al / A]
    return lfilter(np.array(b) / a[0], np.array(a) / a[0], x)

dur, lips = {}, {}
for l in L:
    y, sr = sf.read(os.path.join(HERE, 'raw', l['id'] + '.wav'))
    if y.ndim > 1: y = y.mean(1)
    y = resample_poly(y, SR, sr)
    y = peq(y, 3000, 2.0, .9) if l['speaker'] == 'dodi' else peq(y, 200, 1.5, .8)   # the worker a little brighter, the narrator a little warmer
    y = y / (np.abs(y).max() + 1e-9) * .9
    sf.write(os.path.join(HERE, 'voices', l['id'] + '.wav'), y.astype(np.float32), SR)
    dur[l['id']] = round(len(y) / SR, 3)
    hop, win = SR // 24, 2048
    pad = np.pad(y, (win // 2, win // 2))
    n = len(y) // hop + 1
    frames = np.stack([pad[i * hop:i * hop + win] if i * hop + win <= len(pad) else np.pad(pad[i * hop:], (0, win - len(pad[i * hop:]))) for i in range(n)])
    S = np.abs(np.fft.rfft(frames * np.hanning(win), axis=1)); fr = np.fft.rfftfreq(win, 1 / SR)
    rms = np.sqrt((frames ** 2).mean(1)); p = np.percentile(rms, 95) + 1e-9
    cen = (S * fr).sum(1) / (S.sum(1) + 1e-9)
    lips[l['id']] = {'o': [round(float(v), 2) for v in np.clip((rms / p - .1) / .8, 0, 1)],
                     'b': [round(float(v), 2) for v in np.clip((cen - 1200) / 2600, 0, 1)]}
    print(l['id'], dur[l['id']])
json.dump(dur, open(os.path.join(HERE, 'voices/dur.json'), 'w'), indent=0)
json.dump(lips, open(os.path.join(HERE, 'voices/lips.json'), 'w'))
