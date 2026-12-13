# Orbit Mix · 环绕混合 — Style Prompt

Made from a blank page; techniques from Paper Pop-up Book (paper-popup) and Crayon World 3D (crayon-world) in Lemo-Opuscar.
Default size: 1080×1920.

> Inked cartoon people in a semi-realistic CG world: the place, the props and the light are rendered like a small animated feature; the people are traced from the same 3D scene and drawn on top as flat colour with boiling ink and 2D faces.
> Sister styles: Orbit Toon (everything inked) and Orbit CG (everything CG). All three share the prop kit and the actor kit.

## 1. Essence, and what it is not

A general-purpose sci-fi cartoon for vertical feeds where **cartoons live in a real-looking world**. The world (rooms, towers, cities, clouds, vehicles, devices) is built in 3D from primitives and **rendered in CG**: physical sky, one sun with soft shadows, ambient occlusion, depth of field, haze, polished and metal surfaces. The **people** are built in 3D by the actor kit and **never rendered in CG**: they are traced every frame into flat shapes with **10 px boiling ink and 2D faces**, drawn over the picture. They still belong to the world: props in front of them hide them, and they cast the sun's shadows on CG floors and desks.

The contrast is the point: the world feels real, the people feel drawn. Not a fully inked cartoon (that is Orbit Toon), not a fully CG one (Orbit CG), not a flat 2D character pasted on a photo (the people are 3D underneath: they turn, sit, walk round props and are hidden by them).

**Copyright red lines:** never a known show's characters, silhouettes, colour combinations or device designs. The "cartoons in a real world" idea is a technique, not any film's look.

## 2. Materials & rendering

- **Three passes per frame.** (1) **Shadows**: the sun's shadow map is updated in a 1×1 render that sees both layers (three.js only draws into shadow maps what the main camera's layers see). (2) **The world in CG**: the camera sees layer 0 only (props); renderer, sky, sun, fog and post exactly as Orbit CG (`engine/cg.js`, `core/three/post.js`). (3) **The people in toon**: an id render where the people (layer 1) keep their region ids and every prop is swapped to an occluder (region 0), traced (`engine/npr.js`) and inked on the 2D layer (`engine/toon.js`), then their 2D faces.
- **People**: toon recipes from the actor kit (flat fill, a darker hard shadow shape from one fixed light, ink 9–10 px, glasses 5 px), boil 3 drawings at 12 fps as a screen-space field. Never depth of field on them, never CG light on them.
- **World**: physical materials by role (polished floor, walnut, brushed metal, glassy curtain wall, cloth sheen), physical sky baked per world, sun shadow box following the shot, fill light for backlit interiors, exponential fog. The world has **no ink**.
- **Grounding**: the people cast the CG sun's soft shadows; their feet stand on the CG floor (same 3D positions); props in front cut them cleanly.
- **The travel device** glows in CG (emissive, bloom, its own light), the only glowing thing.
- **Type** keeps its outline (Baloo 2, Titan One) on the same 2D layer as the people.

- **Lite mode (servers without a GPU)**: chosen automatically when WebGL runs on the CPU (`llvmpipe`, SwiftShader, "software"); `?lite=1` / `?lite=0` force it. The CG picture renders at 2/3 size and is scaled to the film size (type stays full size); no ambient occlusion; a 2048 shadow map; the post chain is a plain render plus half-size bloom (no depth of field, no vignette); cloud puffs use a quarter of the triangles. Far scenery (cloud sea, city) never casts shadows in either mode. Measured on the 2-core VPS: ~2.9–3.1 s per frame instead of ~17.6. `?post=full|lite|none` and `?cgscale=` override the chain and the scale.

## 3. Colour logic

- **One palette per world** for the CG world (with its sky and fog); the people keep their own clothes colours from the actor kit, saturated and mid-to-light so ink reads against any background.
- **The glow slot**: default cyan `#3de8ff`, replaceable by a division's brand colour for its films.
- Keep the people's colours away from the world's dominant colour in each shot, or they sink into it.

## 4. Type & subtitles

As Orbit CG and Orbit Toon: Baloo 2 ExtraBold ~62 px subtitles with outline, ≤2 lines, ~860 px wide, in **y 1300–1500**, speaker pill; each cue pops in over 4 steps at 12 fps, jitters and sways; Titan One title, one line per step; the hook on screen within **1.5 s**; a marked thumbnail moment (eyes open, readable at 108×192).

## 5. Motion quality

Characters on twos (12 fps: poses, mouths, blinks, boil), camera on ones (24 fps). Lip-sync from audio (RMS and centroid). Squash and stretch on landings; a gentle 12 % overshoot when a portal opens.

## 6. Camera grammar

Orbit reveal, frozen-moment orbit, slow push-in with shallow focus on the world (the people stay sharp), hard cut to a reaction close-up, crane or tilt up, rush zoom into the device with a light swirl wipe, same framing across worlds. Keep extras off the camera's line to the lead; in 9:16 stack people near and far.

## 7. Sound palette

Synthesized: theremin lead over an FM metallophone in a pelog-like set (D E♭ F A B♭), sine-saw bass, drum machine ~120 BPM; silence as punchline (music and reverb tails cut); synthesized foley. Voices: the division's ElevenLabs cast per film, music ducked ~7 dB. Master −14 LUFS, true peak ≤ −1 dBTP.

## 8. Native moves

Orbit reveal; what-if branch (freeze and orbit; each side a possibility built from the same set); parallel worlds (new palette, sky and fog; the people unchanged — the drawn people are the constant across worlds); the suspiciously normal world; dead-air reversal; hardware as junk; callback button.

## 9. Pitfalls of the medium

- three.js renders into shadow maps only what the main camera's layers see: update the shadow map in a 1×1 render with both layers, then render the world with `shadowMap.autoUpdate = false`.
- Swap every prop's material to the occluder for the toon pass (front, back and double-sided variants) and back after; clear the background and fog for that pass, or the sky is traced.
- People on layer 1 are invisible to GTAO and the CG passes by design; their shadows are the only CG trace of them.
- Up to ~254 toon regions: each person uses ~20, so at most ~10 people on screen at once (more → share regions between extras).
- Everything in Orbit CG's and Orbit Toon's pitfalls applies to its half (Math.random seeded for the AO noise; helmets half-face; exact frame times for stills; `node --check` before a render).

## 10. Engine

In `demo/`: `engine/cg.js`, `engine/regions.js` (the world), `engine/npr.js`, `engine/toon.js` (the people), `engine/overlay.js` (type, swirl). `props.js` (prop kit, CG materials); `actors.js` (the shared actor kit) + `cast.js` (toon recipes, 2D face); `film.js` shows the three passes at the end of `frame()` (look for `SHADOW_RT`, `PROPS`, `OCC`). Cast pages `?cast=1`, `?cast=sil`, `?cast=poses`. Vocabulary in [ACTORS.md](ACTORS.md).

**Prop kit rule** and **cast rule** as in the sister styles: props from the title, people from role words and the division's `casts/<division>.json`.

## 11. Variation space

Premise, cast, worlds, palettes, skies, opening, ending, camera and pacing are free. Far from the test film: **a drawn family in a real house**; **a cartoon guide in a real factory** (the orbit tours the machines); **the same drawn crew through three real-looking eras**.

---

How the test film was made: [DEMO.md](DEMO.md). Read it after your treatment exists.
