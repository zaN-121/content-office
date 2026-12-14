# Orbit Kelam · 环绕暗 — Style Prompt

Built from Orbit CG's engine (three.js, real light, depth of field, bloom), made dark and anime. Techniques from Paper Pop-up Book (paper-popup); grammar from 80s Cel Anime (cel-anime-80s: cel people over painted backgrounds, hard shadow, coloured line) and Backrooms (backrooms: light from practical sources, wrong rooms). Grammar only: no story, cast, creature or shot of any existing work.
Default size: 1080×1920.

> Atmospheric anime horror and dark history in a real 3D world: people and objects cel-shaded with a coloured line, architecture and nature painted soft with no line, everything lit by flames, torches and a little moon, a camera that can sit inside a character's head.

## 1. Essence, and what it is not

Dread from too little light, a room that is slightly wrong, and a thing that is seen for a second and never in full. For vertical feeds: ghost stories, haunted places, dark-history shorts (told by implication, place and testimony), found-document horror.

The world is **built in 3D and shown as 3D**, but drawn the way an anime background is: a painted wash with brush noise, stains and moss, **no line**. People and hand-held things are **cel**: a hard two-step shadow, a highlight band, a line in a darker version of their own colour (never pure black). The one thing that does not belong is **`real`**: physical material, no cel, no line, light that falls on it slightly wrong. Against a drawn world, the real thing is the horror.

Not gore. Not a jump-scare reel. Not a copy of any anime, game or monster (invent the cast, the place and the thing). **Dark history is treated with respect:** dread through implication, space and witness; no explicit violence; no real victim made into a spectacle.

## 2. Materials & rendering

**Regions** have a `look`: `cel` (people, held things; MeshToonMaterial with a 2-step ramp + inverted-hull line, screen-space constant, thinner with distance, tinted like the fog), `paint` (architecture, nature; 4-step soft ramp + world-space brush, stain and moss noise, no line), `real` (physical). The default is `paint`; people are `cel`; the creature is `real`.

**Light is low-key.** No sun. A dim hemisphere ambient, then **practical sources only**: an oil lamp, a candle, a torch, a little moon through a window. Each practical is a PointLight with a deterministic flicker (value noise of `t`, never periodic), an emissive flame and an additive halo; the lamp in a hand lights the hand, the face and the cuffs. At most **one or two shadowed lights** (a point light costs six renders). Exponential dark fog, colour-matched to the line colour. Bloom threshold .7, strength .55.

**Film pass** (in `engine/post.js`): static deterministic grain, thin chromatic aberration (stronger at the edge), directional motion blur, heavy vignette, tunnel vision, black crush and a slightly lifted black. Depth of field is physical and is a story tool (§6).

**Faces** are painted on a canvas every 1/12 s and lit by the same cel ramp: almond eyes, thick upper lash, layered iris, two glints, thin brow, minimal nose, a mouth that opens with the voice. The emissive layer holds only the glints, so the eyes keep a spark in the dark. Fourteen expressions plus the anime marks (cold sweat, forehead lines, eye shadow, tremor, tears). Terror = a pinpoint pupil and no glint. **Hollow** = the glint is gone.

## 3. Colour logic

Almost monochrome: one **sick hue** per world (nicotine yellow-green, mould green or cold blue-grey), lifted blacks, desaturated skin. One warm accent only: flame, dried blood, or "the thing". Never three bright colours. The fog is the darkest colour in the frame.

## 4. Type & subtitles

Thin serif or typewriter. Small, dim, slow fades (never pop-in). **Archive stamps** (place and date) are typed out in a monospace face and fade out; they are the only decoration. No emoji, no decorative arrows. Subtitles small and low, outside the faces.

## 5. Motion quality

Characters on twos (12 fps), the camera on ones with a micro breath. No comic squash. Long held shots. **Three layers always run under any action, so no second is dead:**

- **Layer 0, alive:** breath (rate and depth from stress), weight shift, blinks (faster with stress), saccades, a floating head, trembling hands, hair and cloth that lag and catch up.
- **Layer 1, moves** (data, parametric): idle (calm / alert / fidget / tired), listen, freeze, look around, crouch, kneel; walk, cautious walk, limp, drag, sneak; jog, run, scared run, sprint; start from still, hard stop, turn in place; stairs; doors (push, pull, slow open, shoulder, squeeze, crawl under, peek a corner); stumble, trip, fall, roll, crawl, get up, stagger back; carry a light, hold, reach, pick up, drop, grab, shove, shield the face, cover the mouth, clutch the chest; follow, lean, support, drag, grab a wrist, pull away; sit, stand up; flinch, recoil, gasp, shiver, cower, collapse, shake; the hunter: loom, lunge, reach, drag, head tilt, crawl wrong.
- **Layer 2, emotion** rides on everything: stress 0..1 and a mood change posture, step rhythm, how straight the arms hang.

Gaits are **IK paths with the foot planted**; the phase comes from **distance walked**, never from the clock, so feet, camera bob and footstep sounds agree to the frame. Every move blends through anticipation, overshoot and follow-through; the blend length depends on what arrives (a hard stop 0.12 s, a slow start 0.5 s).

## 6. Camera grammar

| Move | Effect | Use for |
|---|---|---|
| Creeping push-in, shallow focus | dread rises | a door, a well, a face |
| Locked-off wide, a small figure at the edge | something is wrong | opening, a pause |
| Rack focus to a blurred background that holds something | reveal with no cut | the heart of a scene |
| Low slow orbit | something circles | a locked moment |
| Dolly zoom (once per film) | the world narrows | the realisation |
| Low angle, looking up | threat | a threshold, a stair |
| Torch-circle POV | the room is the enemy | corridors, cellars |
| Dutch tilt (rare) | disorientation | one moment |
| Long hold | the viewer searches | before every appearance |

**Character POV** (`engine/pov.js`): the camera sits in the head. For the hunted: bob from distance walked, lateral sway at half frequency, a small roll, **exertion 0..1** widens the lens 58→78°, narrows the view (tunnel), splits colour at the edge, smears along the motion, and drives breath and heartbeat 70→170 bpm. A look back is a 0.3 s whip. Hands and the lamp are in the lower frame **and lit by their own light**. For the hunter: locked on the target, smooth, no bob, a slowly narrowing tunnel, slow breath. Comfort: roll and sway limited, **no POV take over 4 s**, no continuous rotation, the eye is pushed out of solid boxes.

The camera never turns to the creature; it is seen for one or two seconds, or in part. Cut to **black**, never dissolve. Each dread beat is followed by a close-up of the anime face reacting.

## 7. Sound palette

A drone with a beating second voice, sub-bass, dissonant string clusters, breath, creaks, a reversed whisper, long reverb, **silence as a weapon**. **No drums.** One stinger per film. The heartbeat and the breath are foley and follow the character's stress. Footsteps land on the frame the planted foot meets the floor. The mix is -14 LUFS, true peak at most -1 dBTP.

## 8. Native moves

1. **The thing in the blur:** a figure in the out-of-focus zone, never fully sharp.
2. **The lamp dies:** a practical dims until the camera shares a room with something.
3. **The empty orbit:** an orbit that returns to the opening frame with one thing different.
4. **The archive interrupts** (dark history): a document, a photo, a stamped date; then the 3D world performs what no photo exists of.
5. **Silence reversal:** the music cuts, the room hums, one line.
6. **Borrowed eyes:** POV of the hunted (panic, hard bob) alternating with POV of the hunter (calm, smooth).
7. **The real in the drawn world:** anime people and rooms, a `real` pursuer.

## 9. Pitfalls of the medium

- A point-light shadow is six renders. One or two shadowed lights, the rest unshadowed. Lite mode (a machine with no GPU): no AO, no depth of field, smaller shadows; the shot must still read.
- The inverted-hull line on a big flat surface looks wrong: `cel` only, never on architecture.
- A thin line on a small, distant person flickers: thickness scales with distance and goes off below a pixel threshold.
- The face must read at 108×192 (the thumbnail): check eyes, silhouette and the light source there.
- Never let a character sit on a lamp that is also the key light for her face at 0.2 m: the face burns out. Keep the hand lamp low or weak in close-ups.
- A camera inside a character's head needs the head hidden, a near plane of about 0.04, and a push-out from solids.
- `Math.random` is seeded (three.js builds an AO noise texture from it) or workers disagree.

## 10. Engine

In `demo/`: `engine/anime.js` (`toonMaterial`, `inked`, the ramps, `setLens`, `setFog`), `engine/regions.js` (region recipes with `look`), `engine/cgk.js` (renderer + post, no sun), `engine/post.js` (library post with the film pass), `engine/practicals.js` (`practical`, `moon`, `flicker`), `engine/skel.js` (joints, limits, pose maths), `engine/motion.js` (pose shorthand `S`, keyframes `KF`, IK gait, life and emotion layers, tracks), `engine/moves.js` (the move library), `engine/perform.js` (the stateless Performer: segments + overlays → pose for any t), `engine/pov.js` (the POV rig), `engine/face.js` (the anime face), `animeActor.js` (`animePerson`, a jointed ~7-head figure with fingers, hair, skirt), `set.js` (the corridor and stair set), `lookdev.js` (`?dev=corridor|cast|face|reel`), `film.js` (the test film).

**Choreography is data.** A scene is a list of segments `{t0,t1,move|gait,...}` and overlays on a track `[{t,x,z,yaw}]`; the Performer returns the same pose for the same `t` in every worker. Tests: `test/choreo.test.mjs` (finite, inside limits, IK reaches, the planted foot slides under 1.2 cm a frame, deterministic, ≥ 300 random transitions without a snap, the life layer never freezes). Run: `LIB=… node --import ./test/register.mjs --test test/choreo.test.mjs`.

**Per film:** write the shot list and the choreography segments first; build or reuse the set; run the tests; render the 6 s chase as a smoke test; then the film. Keep one sick hue per film.

## 11. Variation space

You decide the premise, place, era, cast, hue, creature, opening, ending, camera path and pace. All far from the test film:

- Structures: **a house, floor by floor**, one room per dread beat; **the archive**, where each document opens into a short scene; **a night shift**, the same corridor at three hours.
- Openings: **the date stamp over black**; **a sound with no picture**; **a door already ajar**.
- Endings: **the loop closes with one thing different**; **the witness looks at the camera**; **the lamp is lit again by no one**.
- Creatures: implied only (a shadow, a sound, a door); partly seen (a hand, a hem); always wrong in one small way (too smooth, too tall, a head tilt that is too far).

---

How the test film was made (story, shots, score, build): [DEMO.md](DEMO.md). Read it after your treatment exists.
