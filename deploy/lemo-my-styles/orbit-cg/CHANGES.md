# Orbit CG · 环绕CG — decisions

Made from a blank page. "Base" is the technique base, Paper Pop-up Book (paper-popup), or "—" for something new. Where a choice comes from Sci-Fi Sitcom Toon (scifi-toon), the row says so. "Seen at" is where the test film shows it.

Round 2 (asked: no stroke lines, semi-realistic): the toon pass (traced flat shapes, ink, boil) was replaced by a CG render. Round 1's rows on ink and boil no longer apply.

| Section | Base | Now | Why | Seen at |
|---|---|---|---|---|
| Size | 1920×1080 | 1080×1920 vertical | the divisions publish Shorts/Reels | whole film |
| §1 Essence | a paper pop-up book in a real room | a general-purpose semi-realistic CG sci-fi cartoon: simple shapes, real light, cartoon proportions, free orbit camera; duo, portal and comedy optional | any division, any topic; depth, orbit and no lines were the ask | whole film |
| §2 Materials | cut-paper cards with ink outlines under an HDRI | no ink; physical materials (polished floor, walnut, brushed metal, glassy curtain wall, clay skin, cloth sheen); 3D faces | asked: no strokes, semi-realistic | 1.5 s desk, 20.5 s close-up, 7.6 s tower |
| §2 Light | HDRI room light, macro lens | physical sky baked per world, one sun with a shadow box that follows the shot, fill light for backlit interiors, exponential fog | outdoor scale (a 4 km tower) needs a sky and haze | 3.4–9.0 s, 24 s (mullion shadows) |
| §3 Colour | paper colours | one palette per world (+ its sky and fog) + a reserved glow slot (default cyan `#3de8ff`, a division's brand colour may replace it) | jumps read from colour; brand stays per division | 9.0 s magenta lift, 26.4 s beige street, 23.3 s glow |
| §4 Type | — | Baloo 2 subtitles in y 1300–1500 that pop in, jitter and sway; Titan One title; division fonts allowed for titles; type keeps an outline | phone-readable, never static (asked) | every cue; 0.08–0.33 s title |
| §4/§6 Opening & thumbnail | — | the question within 1.5 s; one marked thumbnail moment | the first seconds decide a Short | 0.36 s; thumbnail 0.45 s |
| §5 Motion | — | characters 12 fps, camera 24 fps | cartoon feel under realistic light, fluid orbits | 3.4–9.0 s |
| §6 Camera | macro lens over a book | orbit reveal, frozen-moment orbit, shallow-focus push-ins, rush zoom into the device, tilt up | depth is the point | 3.4–9.0 s; 12.8–19.4 s; 25.2–26.4 s; 29–30 s |
| §7 Sound | — | theremin (scifi-toon) + FM metallophone in a pelog-like scale + drum machine ~120 BPM, synthesized; silence as punchline | sci-fi colour with a local accent | throughout; silence 19.55–21.0 s |
| §7 Voices | — | the division's ElevenLabs cast per film, lip-sync from audio | each division keeps its voices | 11.62 s, 21.0 s, 27.6 s |
| §8 Native moves | — | orbit reveal, what-if branch (new); parallel worlds, suspiciously normal world, dead-air reversal, hardware as junk, callback (scifi-toon) | what-if content for any division | 3.4 s, 12.8 s, 19.55 s, 22.6 s, 28.4 s |
| §10 Prop kit | props per film | `props.js`: regions per world, reusable props, generators with parameters (tower N floors with level of detail, city, cloud sea, office floor); grows film by film | asked: props made dynamically from the title | tower, city, clouds, desk, drone, lift |
| §10 Actor kit | flat cut-out actors | `actors.js` (shared with Orbit Toon): bodies by build and age, 10 hair styles, 7 headwear incl. hijab and peci, facial hair, 11 tops, 4 bottoms, accessories, 12 poses, 8 expressions; cast from role words with distinct silhouettes; per-division `casts/<division>.json` | asked: characters not boring, dynamic per division | lift (kurir, ibu berhijab), office (bos), street (satpam, pedagang); cast pages |
