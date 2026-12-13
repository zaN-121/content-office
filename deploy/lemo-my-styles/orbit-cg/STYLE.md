# Orbit CG · 环绕CG — Style Prompt

Made from a blank page; techniques from Paper Pop-up Book (paper-popup) in Lemo-Opuscar.
Default size: 1080×1920.

> A semi-realistic CG sci-fi cartoon: a real 3D world of simple shapes under real light (sky, sun, soft shadows, ambient occlusion, depth of field, haze), clay-like characters with cartoon proportions, and a camera that can orbit anything.
> Borrowed grammar: the glowing travel device, one palette per world, the what-if and parallel-world moves, the theremin score from Sci-Fi Sitcom Toon (scifi-toon). Grammar only: no story, cast or shots.

## 1. Essence, and what it is not

A general-purpose sci-fi cartoon for vertical feeds: explainers, what-ifs, short stories, sketches. The world is **built in 3D from primitives** (boxes, cylinders, spheres, capsules, tori) and **shown as 3D**, lit like a small animated feature: a physical sky, one sun with soft shadows, sky light, ambient occlusion in the corners, depth of field on the lens, haze over distance. **No ink lines.** Shapes stay simple and rounded; the realism lives in **light and material** (polished floors that reflect, walnut grain, brushed metal, glassy curtain walls, clay-soft skin, cloth with sheen). Characters keep **cartoon proportions** (big round head, tube limbs) and 3D faces that take the same light.

Not photoreal (no realistic human anatomy or skin, no photo textures on people). Not a flat or outlined cartoon (no ink, no flat fills, no boil). Not low-poly (smooth normals, round forms). A duo, a portal or a comedy are options, not requirements.

**Copyright red lines:** never a known show's characters, silhouettes, colour combinations, catchphrases or device designs. Invent the cast and devices.

## 2. Materials & rendering

- **Real units** (metres): people 1.5–1.9 m, floors 4 m, so light, shadows, fog and depth of field behave like a real camera.
- **Renderer**: three.js physical materials, **Neutral tone mapping** (ACES shifts the palette), soft shadow maps (4096, PCF soft, tight bias), then the library's post (`core/three/post.js`): MSAA, **GTAO** ambient occlusion, **physical depth of field** (CoC ∝ |1/focus − 1/z|), light bloom, vignette.
- **Sky**: a physical sky shader baked once per world into a background cube and a blurred environment map (sky light and reflections). Its radiance is large: keep environment ~0.3 and background ~0.5 (~0.3 for interiors seen against a bright window).
- **Sun**: one directional light whose shadow box follows what the shot looks at (a few metres for a room, hundreds for a tower).
- **Fill**: interiors lit against a window get one soft warm point light from the camera side; lower it for close-ups.
- **Fog**: exponential, in the sky's horizon colour, so a city 4 km below fades.
- **A region is a material recipe**: colour, roughness, metalness, sheen, clearcoat, glow. One region is shared by every mesh using it, so a world's palette repaints in place.
- **Surfaces by role**: floors polished (rough .3, clearcoat), desks walnut veneer (CC0 texture), metals rough .2–.3, curtain walls glassy metal (rough .08), cloth rough .85 with sheen, skin rough .55 with a little sheen, eyes glossy clearcoat, clouds rough with a soft self-light so they stay white.
- **Faces in 3D**: glossy eyeballs, irises that turn with the gaze, skin-coloured lids that close over the eye, capsule brows that tilt, a nose, a dark mouth that opens with the voice.
- **People from the actor kit** (`actors.js`, see [ACTORS.md](ACTORS.md)): bodies from lathe profiles per build, knees and elbows, cartoon proportions by age, ten hair styles, seven kinds of headwear (hijab and peci included), facial hair, eleven tops, four bottoms, accessories; cast from role words with distinct silhouettes. Never one body recoloured.
- **The travel device** (portal, remote button, drone thrusters) is **the only thing that glows**: emissive, blooming, and it lights its surroundings with its own point light. A portal is a glowing rim plus a spiral drawn each frame on an additive disk.
- **Displays** (a lift's floor counter, a phone) are canvases on unlit planes, bright enough to bloom a little.
- **Level of detail**: repeated small parts (a tower's 1000 slabs) are instanced and only drawn where they are at least ~1.4 px tall.

- **Lite mode (servers without a GPU)**: chosen automatically when WebGL runs on the CPU (`llvmpipe`, SwiftShader, "software"); `?lite=1` / `?lite=0` force it. The CG picture renders at 2/3 size and is scaled to the film size (type stays full size); no ambient occlusion; a 2048 shadow map; the post chain is a plain render plus half-size bloom (no depth of field, no vignette); cloud puffs use a quarter of the triangles. Far scenery (cloud sea, city) never casts shadows in either mode. Measured on the 2-core VPS: ~2.9–3.1 s per frame instead of ~17.6. `?post=full|lite|none` and `?cgscale=` override the chain and the scale.

## 3. Colour logic

- **One palette per world**, 3–5 saturated colours on simple shapes, as different from the last world as possible in hue *and* value. The same geometry can change world by repainting its regions, its sky and its fog.
- **The glow slot**: one colour belongs to the travel device and nothing else. Default electric cyan `#3de8ff`. A division may put its brand colour here for its films; then that colour is reserved for the device in that film.
- A deliberately bland world (beige sky, beige buildings, hazy sun) is itself a joke: the "suspiciously normal" one.
- Light does the rest: keep the palette mid-to-light so shadows and AO read, and white subtitles stay legible.

## 4. Type & subtitles

- **Subtitles**: Baloo 2 ExtraBold ~62 px, white with a ~10 px dark outline (type keeps its outline for reading; the picture has none), centred, at most 2 lines and ~860 px wide, in the band **y 1300–1500** (the vertical-feed safe area). A rounded speaker pill in the speaker's colour sits top-left of the block.
- **Subtitles move.** Each cue pops in over 4 steps at 12 fps (scale ~0.55 → 1.16 → 0.94 → 1, a little opposite squash), jitters by a pixel per step, and sways ±0.6° while held. Never static, never a typewriter.
- **Timing**: split a line at sentence ends, share its audio time by length, hold the last part ~0.35 s past the voice, never into the next cue or across a silence.
- **Title**: chunky display lettering (Titan One here), stacked, one line per step on a musical hit, wobbling while held. A division may use its own brand face for titles.
- **The opening rule**: the film's question or hook is fully on screen within **1.5 s**, over the most striking picture, with no intro before it.
- **Thumbnail moment**: every film marks one time where the subject (eyes open) and the question both read at 108×192.

## 5. Motion quality

- **Characters on twos (12 fps)**: poses, mouths and blinks step at 12 fps, which keeps the cartoon feel under realistic light. **The camera moves on ones (24 fps)**, smoothly.
- Acting over moving: held poses with small changes (breathing squash ±1 %, eye darts, blinks, a nod).
- Anticipation before action; squash and stretch on landings (a decaying cosine squash ~25 %), stretch when sucked into a portal.
- **Lip-sync from audio**: RMS (openness) and spectral centroid (width) per 1/24 s, sampled at the 12 fps step.
- A portal opens with a gentle overshoot (~12 %, ~0.3 s).

## 6. Camera grammar

| Move | What it expresses | Can serve |
|---|---|---|
| **Orbit reveal**: a pull-back that swings round the subject and rises | the scale of a place | an impossible building; a product; a habitat |
| **Frozen-moment orbit**: the action stops, the camera circles it | one instant from every side | a what-if; a decision |
| Slow push-in, shallow focus | tension, a cold silence | the pause after a reveal |
| Hard cut to a reaction close-up | the laugh lives on the face | after every absurd image |
| Crane up / tilt up a tall thing | awe, or the joke of how far it goes | towers, queues, rockets |
| Rush zoom into the travel device + light swirl wipe | leaving a world | jumps between places, times or versions |
| Same framing repeated across worlds | only the world changes | a comparison; a list |

Rules: every absurd image gets a reaction close-up. Transitions are hard cuts, camera moves or a swirl wipe through the device; no dissolves. Focus on the face in every shot with people (aperture ~10–22 px for a person 1–3 m away; 0 for wide exteriors). Keep the camera outside solids. In 9:16, stack people near and far rather than side by side.

## 7. Sound palette

- **Synthesized, no samples needed.** A **theremin**-like lead (sine + a little 2nd/3rd harmonic, ~70 ms portamento, vibrato fading in) over an **FM metallophone** arpeggio in a pelog-like five-note set (D E♭ F A B♭, inharmonic ratio 3.5, a second voice detuned a few Hz), a sine-saw bass and a drum machine around **120 BPM**.
- One cue per world, the first beat on its cut. **Silence is the punchline**: hard-cut the music, reverb tails included; leave only room tone.
- **Foley (synthesized)**: pops for type, whooshes for camera moves, lift dings, wind, paper flutter, drone buzz, beeps, portal open, suck, swirl, boing, thud, slurp.
- **Voices**: the division's own ElevenLabs cast, given per film. Light EQ per speaker; music ducks ~7 dB under every line. Master −14 LUFS, true peak ≤ −1 dBTP.

## 8. Native moves

- **Orbit reveal.** Start close on someone doing something ordinary; pull out and swing round until the place is the wonder. *Fits:* a 1000th-floor office; a desk on the Moon; a shop inside a whale.
- **What-if branch.** Freeze one moment and orbit it; each side plays a different possibility, built from the same set with props or palette swapped procedurally. *Fits:* "what if you opened the window"; two prices of one product.
- **Parallel worlds.** Each jump: a new palette, sky and fog, a new cue, the same framing.
- **The suspiciously normal world.** After the wonders, a beige world; the calm is the joke.
- **Dead-air reversal.** Cut the music, hold a shallow-focus close-up, then one line.
- **Hardware as junk.** World-bending tech for a petty chore (a portal to get home; a drone that flies three hours for lunch).
- **Callback button.** The last line repeats an early one.

## 9. Pitfalls of the medium

- The sky shader's radiance floods an interior: environment ~0.3, background ~0.3–0.5.
- A fill light at the camera blows out a close-up a metre away: scale it down.
- Bloom on a big emissive disk ghosts the actor in front: threshold ~0.95, strength ~0.3, the disk's colour ~1×.
- 1000 thin slabs seen from afar shimmer: level of detail by projected size.
- A spiral or display canvas that redraws when nothing changed wastes time: redraw on change (the lift counter) or only while visible (the portal).
- Shadow acne on thin parts: tight bias and normal bias, a 4096 map, a shadow box that follows the shot.
- Whisper's `--lang auto` picks the English model for Indonesian: transcribe with `small`, language `id`, numbers by value. It hears the KBBI spelling "lif" as "live".
- A cut music cue without its reverb tail cut is not silence.
- Stills at rounded times can land on the previous step: use exact frame times (n/24).
- A comment pasted at the end of a one-line function can swallow its closing brace: `node --check` before a render.
- three.js's AO denoiser builds its noise from `Math.random()`: seed `Math.random` before loading anything, or frames differ between render workers and between runs.

## 10. Engine

In `demo/`: `engine/regions.js` (`region()` a material recipe, `mesh()`/`imesh()` meshes with shadows, `material()`, `recolor()`), `engine/cg.js` (`makeCG()` renderer + post + sun, `bakeSky()` background cube + environment per world, `aimSun()`), `engine/overlay.js` (the 2D layer: title, subtitles, swirl). **Prop kit** `props.js`: `kit(palette)` regions per world and `repaint()`; props `desk`, `chair`, `monitor`, `cup`, `plant`, `paper`, `drone`, `liftCar`, `cloud`; generators `officeFloor({w,d,h,bays})`, `tower({floors, floorH, w, d})` with `update(cam)` level of detail, `city({n, radius, seed})`, `cloudSea({n, y, radius})`. **Actor kit** `actors.js` (shared with Orbit Toon) + `cast.js` (this style's materials and 3D face): `castFor(rows, {seed})`, `person(spec)`, `rig.act(pose, t)`, `rig.pose({arm, legs, knees, turn, nod, lean, squash})`, `rig.face(expr)`, `rig.expr(name)`; per-division casts in `casts/<division>.json`. Full vocabulary: [ACTORS.md](ACTORS.md). `film.js` shows the frame loop (pose at 12 fps → world sky/fog/sun → per-frame textures → post render → overlays) and the per-shot sun box, focus and aperture. Then the technique base: `$LIB/styles/paper-popup/DEMO.md` and `$LIB/core/three/post.js`.

**Prop kit rule, per film:** read the title, list the props it needs in the treatment, use the kit's props and generators with parameters, build what is missing the same way (primitives + kit regions), and add the ones other films will want back into `props.js`.

**Cast rule, per film:** list who is on screen as role words (age, vibe); load the division's `casts/<division>.json` for its recurring people; `castFor` the rest; extras get their own role words too, so no crowd is one body repeated.

## 11. Variation space

You decide the premise, the cast, the worlds, the palettes, the skies, the opening, the ending, the camera path and the pacing. All far from the test film:

- Structures: **one place, three scales** (a desk → a building → a planet, the same orbit each time); **a tour by the device** (a portal hops through rooms of one machine); **a product turned inside out** (the camera orbits it and each side opens on a part).
- Openings: **the hook as a sign in the world**; **mid-jump** (we arrive through the portal); **an extreme close-up** that the orbit reveals is part of something huge.
- Endings: **the device breaks** and they stay; **the orbit closes the loop** on the first frame; **the bill** (a quiet shot of what it cost).

---

How the test film was made (story, shots, score, build): [DEMO.md](DEMO.md). Read it after your treatment exists.
