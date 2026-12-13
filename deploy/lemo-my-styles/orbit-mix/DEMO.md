# Orbit Mix · 环绕混合 — the test film

One example among many. Don't reuse its story, arc, shots, props or timings.

Test film: *Bagaimana jika kita bekerja di lantai 1000?* (30 s, 1080×1920, 24 fps, Indonesian; CG world, inked toon people) · `test.mp4` · source in [`demo/`](demo/)

## Story & structure

A worker, Dodi, at his desk on the 1000th floor. The question is on screen before the first second. The camera pulls out and orbits until the tower stands alone above a sea of clouds. The lift takes twenty minutes (his coffee goes cold). One frozen moment at the window: the camera circles him while two what-ifs play out on either side (open the window and the papers leave; order lunch and the drone has flown three hours). A cold silence on his face, then "so how do I get home?". The only glowing thing, a remote, opens a portal; he drops out at street level into a beige world, and his coffee is still cold. The camera tilts up the tower to the sky.

| Time | Shot | World | Move |
|---|---|---|---|
| 0–3.4 | desk, title + narration | sky office | slow push-in |
| 3.4–9.0 | pull-out and orbit round the tower top | sky office | orbit reveal, rising |
| 9.0–12.8 | lift car, floor display 0001→1000, sip | magenta lift | slow drift |
| 12.8–19.4 | frozen moment at the window: papers (A), drone (B) | sky office | frozen-moment orbit ~165°, crossing the open window |
| 19.4–22.6 | reaction close-up, silence 19.55–21.0, then his line | sky office | very slow push-in |
| 22.6–26.4 | remote, portal opens, he hops in, rush zoom, swirl wipe | sky office | wide, then rush zoom |
| 26.4–30.0 | drops out of a sky portal, beige street, "masih dingin", tilt up | beige ground | held, then tilt up |

Compared with the scifi-toon demo (*Coffee Run*): structure, opening, signature shot and camera path differ; the score shape (music cut for a silence) and a cold-coffee callback are shared native moves of that grammar. Compared with crayon-world's *The Butterfly*: all six differ.

## Palettes, skies, light

- Sky office: wall `#2f3c86`, walnut desk (Poly Haven CC0 veneer), chair `#2fb5a0`, polished floor `#d9d2c3`, curtain wall `#4d6fb8`; sky turbidity 3.5, sun 26° high from the window side; fog `#b9cde6`.
- Lift: walls `#ff4fa3` brushed metal, doors `#ffe14d` polished, floor `#3a1d55`; no sky, one warm ceiling light; display digits `#c8ff4d`.
- Beige street (the suspiciously normal world): tower `#b8a58a`, buildings `#c9b79c`/`#d8c8ae`/`#a89276`; hazy sky (turbidity 10), fog `#d8ccb4`.
- Glow slot: `#3de8ff` (remote button, drone pads, portal rim, portal light).
- Focus: on his face in every shot with him (aperture 9–22); 0 on the wide orbit and the final tilt.

## How the people meet the world

The people are the actor kit's toon people, traced over the CG frame: the desk hides Dodi's legs at 0–3.4 s, the chair and monitor hide Sari at 16.4 s, and every person casts the CG sun's shadow (24 s, 27.8 s). The three passes are at the end of `frame()` in `film.js`.

## Cast and voices

Dodi (preset `dodi`): tall, thin, quiff, red tie, lanyard; voice Alqis (ElevenLabs). Sari (`sari`): short, round, bun, glasses and headset, never looks up from her screen. Extras cast from role words with `castFor` (seed 11): a courier in a half-face helmet and an ibu in a hijab squeezed into the lift, the boss with hands on hips in the office, a guard with arms crossed and a trader walking past on the street. Narrator: Marizka (ElevenLabs), deadpan. Nine lines, 298 characters billed (plus 84 for one respelled line).

## Score and sound

`audio.py`: theme (0–9 s: theremin over metallophone arpeggio, drums from 1 s), lift muzak (rim clicks, sparse metallophone), the what-if (sixteenth-note metallophone, theremin glides), **hard cut at 19.55 s** (reverb tails too; room tone only), portal (rising arpeggio from 22.6 s), beige street (one descending theremin line). Foley from `events.json`. Music ducks 7 dB under voices. Master −14.0 LUFS, true peak −1.3 dBTP.

## Build

`sh demo/build.sh` (set `LIB=` at its top). It copies `demo/` to `$OUT/work` and builds there: `voice.py` (lip-sync from the raw takes in `raw/`) → prop-kit test → `events.mjs` → `audio.py` → `video.mjs` (720 frames, ~2 min with 4 workers on a GPU) → `mux.sh` → readcheck → `.srt` → poster. `REGEN_VOICE=1 TTS=<tts-elevenlabs.mjs>` asks ElevenLabs again.

Which file draws what: `film.js` the story, shots, camera, poses, per-shot light and focus, per-frame textures (portal spiral, lift counter) and the 2D layer; `props.js` everything built; `cast.js` the people (toon recipes) and their 2D faces; `engine/npr.js` + `engine/toon.js` the people's tracing and ink; `engine/regions.js` the world's materials; `engine/cg.js` renderer, sky, sun, post; `engine/overlay.js` the 2D layer; `castsheet.js` the cast check page (`?cast=1`, `?cast=sil`).
