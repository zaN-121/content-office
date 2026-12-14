# Orbit Kelam · 环绕暗 — decisions

Base: the Orbit CG engine (three.js, real light, depth of field, bloom), itself from Paper Pop-up Book (paper-popup). Where a choice comes from 80s Cel Anime (cel-anime-80s) or Backrooms (backrooms), the row says so. "Seen at" is a time in `test.mp4`.

| Section | Orbit CG | Now | Why | Seen at |
|---|---|---|---|---|
| §1 Essence | semi-realistic sci-fi cartoon | atmospheric anime horror and dark history in a real 3D world; the thing that does not belong is `real` | asked: dark, horror, creepy | whole film |
| §2 Materials | physical materials, clay, no line | `cel` people (2-step ramp + coloured line), `paint` world (soft ramp + brush noise, no line), `real` creature (cel-anime-80s grammar) | asked: anime people and anime world, one pass | 1.5 s, 5 s, 8.6 s |
| §2 Light | physical sky + sun | low-key: no sun, dim ambient, practical lamps with deterministic flicker, a little moon, dark fog (backrooms grammar) | dread from too little light | 1.5 s, 8 s, 23.9 s |
| §2 Cast | cartoon proportions, 3D face | ~7-head jointed anime figure, fingers, strand hair, painted anime face lit by the scene, 14 expressions | asked: more expressive and detailed | 5 s, 13.5 s, 22 s |
| §2 Post | bloom, light vignette | + static grain, chromatic aberration, directional blur, tunnel vision, black crush, lifted black | film feel, and exertion in POV | 9.8-13 s |
| §3 Colour | 3-5 saturated, cyan glow | near monochrome, one sick hue per world, one warm accent | asked: kelam | whole film |
| §4 Type | Baloo 2, pop-in | typewriter archive stamp, slow fade | dark history register | 0.5-3 s |
| §5 Motion | squash, on twos | on twos, no squash, three layers always on (alive, moves, emotion), IK gait with planted feet and phase from distance | asked: all basic choreography, feel at any moment | whole film |
| §6 Camera | orbit reveal, rush zoom | creeping push-in, rack focus, low angle, dolly zoom, empty orbit, **character POV** (hunted and hunter) | asked: POV in pursuit | 3-9 s, 9-13 s, 17-21 s, 21-24 s |
| §7 Sound | theremin, metallophone, drums | drone, dissonant strings, breath, heartbeat, creaks, reversed whisper, one stinger, silence cut | creepy; no drums | 17.0 s, 24-27 s |
| §8 Native moves | portal, what-if | the thing in the blur, the lamp dies, the empty orbit, borrowed eyes, silence reversal | native to horror | 7-9 s, 23.9 s, 27-30 s |
| §10 Engine | cg.js, regions.js | + anime.js, cgk.js, practicals.js, skel/motion/moves/perform/pov, face, animeActor, set | the above | — |

Unchanged: size 1080×1920, deterministic per t, the library's AO / depth of field / bloom passes, prop-kit regions (repainted by `repaint()`), the -14 LUFS / -1 dBTP master.
