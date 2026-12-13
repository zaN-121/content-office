# Orbit Toon · 环绕卡通 — Style Prompt

Made from a blank page; techniques from Crayon World 3D (crayon-world) in Lemo-Opuscar.
Default size: 1080×1920.

> A sci-fi cartoon that lives in a real 3D world: modelled from simple shapes, retraced every frame as thick boiling ink and flat colour, so the camera can circle anything while the picture still looks drawn by hand.
> Borrowed grammar: the boiling line, flat fills, big-eyed faces, the glowing travel device and one palette per world from Sci-Fi Sitcom Toon (scifi-toon). Grammar only: no story, cast or shots.

## 1. Essence, and what it is not

A general-purpose sci-fi cartoon for vertical feeds: explainers, what-ifs, short stories, sketches. The world is **built in 3D from primitives** and **never shown as 3D**: every frame it is rendered to an invisible id image, traced into shapes and **redrawn as a TV cartoon** (uniform dark ink that boils, flat colour, one hard-edged shadow shape per form, 2D faces on the projected head). Because the world is real, the camera can **orbit, crane and push** through it. Depth comes from overlap, size and parallax, never from gradients.

Not a toon-shaded 3D render (no soft shading, no specular, no gradients). Not anime. Not a flat vector explainer (it has a camera that moves through space, and lines that boil). A duo, a portal or a comedy are options, not requirements. Its sister style without ink and with real light is Orbit CG; both share one actor kit.

**Copyright red lines:** never a known show's characters, silhouettes, colour combinations, catchphrases or device designs. Invent the cast and devices; describe influences only as "adult-swim-era sci-fi cartoons".

## 2. Materials & rendering

- **Two passes per frame.** (1) An analysis render at half the film size: R = region id, G = light from one fixed world-space direction. (2) Marching squares trace each region into smoothed rings; a 2D canvas fills and inks them. The 3D render never reaches the screen.
- **A region is a toon recipe**: fill colour, shadow colour (or none), ink width, glow. Give each body part and prop part its own region; one region spread over several meshes merges into one shape (a cloud sea).
- **Ink**: near-black purple `#1d1530`, **10 px** for characters and props, 4–7 px for far detail, round joins, never along the frame edge. Screen-space and constant: a close-up is redrawn at the same weight.
- **Boil**: every ink line resampled every ~7 px and displaced by a **screen-space noise field** (~1.4 px), cycling 3 drawings at 12 fps. A field, not per-line normals, so the shared edge of two regions moves as one line. Everything boils.
- **Fill**: flat. The shadow is a second flat shape traced from where the light channel is low. No gradients.
- **Skies**: flat bands behind everything, split at the projected horizon; a flat haze below it.
- **Faces in 2D**: big white eyes with small pupils, lids, brows, a nose stroke, an elastic mouth, blush, all shaped by the person's spec; drawn only where the id image shows the head (a hand in front hides them).
- **People from the actor kit** (`actors.js`, see [ACTORS.md](ACTORS.md)): bodies from lathe profiles per build, knees and elbows, cartoon proportions by age, ten hair styles, seven kinds of headwear (hijab and peci included), facial hair, eleven tops, four bottoms, accessories; cast from role words with distinct silhouettes. Never one body recoloured.
- **The travel device** is **the only thing that glows**: flat fill plus two flat translucent rings; a portal adds a lumpy rim, rotating spiral arms, a pale core and a flat wash.
- **Small things in 2D**: anything a few analysis pixels big (a far bird, a display's digits) is drawn in 2D at its projected position.

## 3. Colour logic

- **One palette per world**, 3–5 saturated colours plus shadows, as different from the last world as possible in hue *and* value; the same geometry can change world by repainting its regions.
- Ink colour and eye white never change.
- **The glow slot**: one colour belongs to the travel device. Default electric cyan `#3de8ff`; a division may put its brand colour here for its films.
- A deliberately bland world (beige, brown) is itself a joke: the "suspiciously normal" one.
- Keep fills saturated and mid-to-light so ink and white subtitles read on a phone.

## 4. Type & subtitles

- **Subtitles**: Baloo 2 ExtraBold ~62 px, white with a ~10 px ink outline, centred, at most 2 lines and ~860 px wide, in the band **y 1300–1500**. A speaker pill in the speaker's colour sits top-left of the block.
- **Subtitles move**: pop-in over 4 drawings at 12 fps (scale ~0.55 → 1.16 → 0.94 → 1, opposite squash), outline jitter with the boil, ±0.6° sway while held. Never static, never a typewriter.
- **Timing**: split at sentence ends, share the audio time by length, hold the last part ~0.35 s past the voice, never into the next cue or across a silence.
- **Title**: chunky display lettering (Titan One), stacked, one line per drawing on a musical hit, wobbling while held; a division may use its brand face for titles.
- **The opening rule**: the hook is fully on screen within **1.5 s**, over the most striking picture.
- **Thumbnail moment**: every film marks one time where the subject (eyes open) and the question read at 108×192.

## 5. Motion quality

- **Characters on twos (12 fps)**: poses, mouths, blinks and the boil step together. **The camera moves on ones (24 fps)**.
- Acting over moving; anticipation before action; squash and stretch on landings (~25 % decaying), stretch into a portal.
- **Lip-sync from audio**: RMS and spectral centroid per 1/24 s, sampled at the 12 fps drawing time.
- A portal opens with a gentle overshoot (~12 %, ~0.3 s). In a cold silence nothing moves but the boil.

## 6. Camera grammar

| Move | What it expresses | Can serve |
|---|---|---|
| **Orbit reveal** | the scale of a place | an impossible building; a product; a habitat |
| **Frozen-moment orbit** | one instant from every side | a what-if; a decision |
| Slow push-in | tension, a cold silence | the pause after a reveal |
| Hard cut to a reaction close-up | the laugh lives on the face | after every absurd image |
| Crane up / tilt up | awe, or how far it goes | towers, queues, rockets |
| Rush zoom into the device + swirl wipe | leaving a world | any jump |
| Same framing across worlds | only the world changes | a comparison; a list |

Rules: every absurd image gets a reaction close-up; hard cuts, camera moves or a swirl wipe, no dissolves; keep the camera outside solids; in 9:16 stack people near and far, and keep extras off the camera's line to the lead.

## 7. Sound palette

- **Synthesized**: a **theremin**-like lead over an **FM metallophone** arpeggio in a pelog-like set (D E♭ F A B♭), sine-saw bass, drum machine ~120 BPM. One cue per world; **silence is the punchline** (music cut with its reverb tails, room tone only).
- **Foley (synthesized)**: pops, whooshes, dings, wind, paper flutter, drone buzz, beeps, portal open, suck, swirl, boing, thud, slurp.
- **Voices**: the division's own ElevenLabs cast per film; light EQ per speaker; music ducks ~7 dB under lines. Master −14 LUFS, true peak ≤ −1 dBTP.

## 8. Native moves

- **Orbit reveal**, **what-if branch** (freeze one moment and orbit it; each side plays a possibility built from the same set), **parallel worlds**, **the suspiciously normal world**, **dead-air reversal**, **hardware as junk**, **callback button**. *Fits:* a 1000th-floor office; "what if you opened the window"; the same street in five eras; a portal to get home.

## 9. Pitfalls of the medium

- Detail under ~1.4 analysis pixels makes flickering rings: level of detail by distance, or draw it in 2D.
- Two meshes with one region merge with no line: give overlapping parts their own regions.
- Region ids live in one 8-bit channel: at most 254 regions per film (each person uses ~20).
- A hair cap or hood over the face hides the face (it draws only where the head region shows); a helmet must stay half-face.
- The camera inside a solid shows an empty frame; extras on the camera's line to the lead vanish behind them.
- Whisper's `--lang auto` picks the English model for Indonesian: use `small`, language `id`; it hears the KBBI "lif" as "live".
- Square-wave hats alias: band-passed noise. A cut cue without its reverb tail is not silence.
- Stills at rounded times can land on the previous drawing: use exact frame times (n/24).
- A comment pasted at the end of a one-line function can swallow its closing brace: `node --check` before a render.

## 10. Engine

In `demo/`: `engine/npr.js` (`region()`, `mesh()`/`imesh()`, `makeNPR()`, `snap()`, `shapes()`, `idAt()`), `engine/toon.js` (`begin()`, `drawRegions()`, `bands()`, `eye()`/`mouth()`/`brow()`, `path()`/`fillP()`/`ink()`). **Prop kit** `props.js`: `kit(palette)`, `repaint()`; props `desk`, `chair`, `monitor`, `cup`, `plant`, `paper`, `drone`, `liftCar`, `cloud`; generators `officeFloor`, `tower({floors})` with `update(cam)` level of detail, `city`, `cloudSea`. **Actor kit** `actors.js` (shared with Orbit CG) + `cast.js` (toon recipes and the 2D face): `castFor(rows, {seed})`, `person(spec)`, `rig.act(pose, t)`, `rig.pose({...})`, `face(rig, cam, S, expr)`, `rig.expr(name)`; per-division casts in `casts/<division>.json`; vocabulary in [ACTORS.md](ACTORS.md). `film.js` shows the frame loop. Then the technique base: `$LIB/styles/crayon-world/DEMO.md`.

**Prop kit rule, per film:** list the props the title needs, use the kit's props and generators with parameters, build what is missing the same way, add the reusable ones back to `props.js`.
**Cast rule, per film:** list who is on screen as role words (age, vibe); load the division's `casts/<division>.json`; `castFor` the rest; extras get role words too, so no crowd is one body repeated.

## 11. Variation space

You decide the premise, the cast, the worlds, the palettes, the opening, the ending, the camera path and the pacing. Far from the test film: **one place, three scales**; **a tour by the device**; **a product turned inside out**; openings like **the hook as a sign in the world** or **mid-jump**; endings like **the device breaks**, **the orbit closes the loop**, **the bill**.

---

How the test film was made: [DEMO.md](DEMO.md). Read it after your treatment exists.
