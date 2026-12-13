# Orbit Toon · 环绕卡通 — the test film

One example among many. Don't reuse its story, arc, shots, props or timings.

Test film: *Bagaimana jika kita bekerja di lantai 1000?* (30 s, 1080×1920, 24 fps, Indonesian) · `test.mp4` · source in [`demo/`](demo/)

## Story & structure

A worker, Dodi, at his desk on the 1000th floor. The question is on screen before the first second. The camera pulls out and orbits until the tower stands alone above a sea of clouds. The lift takes twenty minutes (his coffee goes cold), packed with a courier and an ibu. One frozen moment at the window: the camera circles him while two what-ifs play out (the papers leave; the lunch drone has flown three hours). A cold silence on his face, then "so how do I get home?". A remote opens a portal; he drops out at street level into a beige world past a guard and a trader, and his coffee is still cold. The camera tilts up the tower.

| Time | Shot | World | Move |
|---|---|---|---|
| 0–3.4 | desk, title + narration | sky office | slow push-in |
| 3.4–9.0 | pull-out and orbit round the tower top | sky office | orbit reveal, rising |
| 9.0–12.8 | lift car with two passengers, display 0001→1000, sip | magenta lift | slow drift |
| 12.8–19.4 | frozen moment at the window: papers (A), drone (B) | sky office | frozen-moment orbit |
| 19.4–22.6 | reaction close-up, silence 19.55–21.0, then his line | sky office | very slow push-in |
| 22.6–26.4 | remote, portal, hop, rush zoom, swirl wipe | sky office | wide, then rush zoom |
| 26.4–30.0 | out of a sky portal, beige street, guard and trader, "masih dingin", tilt up | beige ground | held, then tilt up |

Compared with the scifi-toon demo (*Coffee Run*): structure, opening, signature shot and camera path differ; the music cut for a silence and a cold-coffee callback are shared native moves. Compared with crayon-world's *The Butterfly*: all six differ.

## Palettes

Sky office: wall `#3c4a9e`, desk `#ff8a3d`, chair `#2fb5a0`, floor `#e9dcc0`, tower `#5b6bd6`, sky bands `#6cc6ff`/`#8fd6ff`/`#b9e8ff`. Lift: `#ff4fa3`, `#ffe14d`, digits `#c8ff4d`. Beige street: `#b8a58a`, `#c9b79c`, `#d8c8ae`, `#a89276`. Glow `#3de8ff`, ink `#1d1530`.

## Cast and voices

Dodi (preset `dodi`, actor kit): tall, slim, quiff, red tie, lanyard; voice Alqis (ElevenLabs). Sari (`sari`): short, round, bun, glasses, headset, always typing. Extras from `castFor` (seed 11): kurir (half-face helmet, backpack), ibu rumah tangga (hijab), bos (hands on hips), satpam (arms crossed), pedagang (walking). Narrator: Marizka (ElevenLabs).

## Score and sound

`audio.py`: theme, lift muzak, the what-if, **hard cut at 19.55 s**, portal, beige street; foley from `events.json`; music ducks 7 dB under voices; −14.0 LUFS, −1.3 dBTP.

## Build

`sh demo/build.sh` (set `LIB=` at its top): copies `demo/` to `$OUT/work` and builds there: `voice.py` → prop and actor kit tests → `events.mjs` → `audio.py` → `video.mjs` → `mux.sh` → readcheck → `.srt` → poster. `film.js` story, shots, camera, poses, 2D overlays; `props.js` built things; `actors.js` + `cast.js` people and faces; `engine/npr.js` analysis and tracing; `engine/toon.js` fills, ink, boil, face parts; `castsheet.js` cast pages.
