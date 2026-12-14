> Orbit Kelam: kit ini (`demo/actors.js`) tetap dipakai untuk figuran dan prop. Tokoh utama memakai `demo/animeActor.js` (`animePerson`, proporsi anime, wajah dilukis); gerakannya dari `demo/engine/moves.js` lewat Performer (lihat STYLE.md bagian 5 dan 10).

# Actor kit (Orbit Toon and Orbit CG)

One kit, `demo/actors.js`, makes every person in both styles. The style supplies its surfaces (toon: fill, shadow and ink; CG: physical materials) and its face (toon: 2D on the projected head; CG: 3D). Everything else is shared, so a cast moves between the two styles unchanged.

## How a film gets its cast

1. From the title and the treatment, list who is on screen, each as a **role word** with an optional age, gender and vibe.
2. Recurring people of a division live in `demo/casts/<division>.json` (see `casts/contoh.json`): a seed and one row per person, locking only what matters (a hijab colour, a moustache, a name). Everything not locked comes from the seed, so the same file always gives the same people.
3. `castFor(rows, { seed })` turns the rows into specs. Two people in one cast never share a **silhouette signature** (height band, build, hair or headwear, legs or skirt); a clash re-rolls that person's seed.
4. `actor(spec, parent)` builds the person; `rig.act(pose, t)` poses them; the face takes `rig.expr(name)` (from their vibe by default).

```js
import { person, castFor } from './cast.js';
const cast = castFor([{ role: 'guru', vibe: 'ramah' }, { role: 'siswa', vibe: 'gugup' }, { role: 'satpam', facial: 'mustache' }], { seed: 4 });
const [guru, siswa, satpam] = cast.map(s => person(s, scene));
siswa.act('shrug'); // in frame(t): guru.act('talk', tq); guru.face(guru.expr('happy', { o: lips.o }))
```

## Vocabulary

| Field | Values |
|---|---|
| `role` | pekerja kantor, bos, programmer, satpam, kurir, ojek, guru, siswa, anak, dokter, perawat, koki, petani, nelayan, pedagang, tukang, ilmuwan, astronaut, ibu rumah tangga, kakek, nenek, atlet, presenter, narator. Add roles to `ROLES` in `actors.js`: what they wear and carry. |
| `age` | child, teen, adult, elder (proportions, head size, grey hair, a stoop) |
| `gender` | pria, wanita, netral (only nudges hair and bottoms; anything can be set) |
| `build` | slim, average, stocky, round, athletic (a lathe profile: hips, waist, belly, chest, shoulders) |
| `height` | metres, 0.95–1.95 by age |
| `head` | round, oval, square, egg, wide, long; `headSize` |
| `skin` | 8 tones from light to deep, or any colour |
| `hair` | quiff, bun, flat, bald, long, ponytail, curly, side, crop, afro; `hairColor` |
| `headwear` | none, hijab, peci, cap, helmet (half-face, visor), hardhat, beanie; `colors.head` |
| `facial` | none, mustache, beard, goatee |
| `top` | shirt, tshirt, jacket, hoodie, blouse, uniform, batik, vest, apron, dress, labcoat; `tie`; `colors.top`, `colors.accent` |
| `bottom` | pants, shorts, skirt, sarong; `colors.bottom`, `colors.shoe` |
| `accessories` | glasses, sunglasses, lanyard, headset, backpack, bag, watch, vest (safety) |
| `face` | `eye` size, `eyeShape` (tall ↔ narrow), `brow` thickness, `nose` (button, long, wide, small), `mouth` width, `blush`, `iris` colour |
| `vibe` | ramah, galak, gugup, santai, sedih, kaget, datar: the resting expression and a lean |

**Poses** (`POSES`): idle, talk, point, shrug, wave, typing, sit, armsCrossed, handsOnHips, facepalm, cheer, walk; each takes `t` for cycles and returns raw angles, so a film can mix them or write its own (`rig.pose({ arm, legs, knees, turn, nod, lean, squash })`). Arm angles were fitted to target hand positions; the right arm is index 1 and the left mirrors its z.

**Expressions** (`EXPR`): neutral, happy, sad, angry, surprised, smug, nervous, sleepy; mouth openness comes from the voice.

## Rules

- No known character: never copy a show's cast, silhouettes or colour combinations. Role words describe jobs, not people.
- A division's brand can live in its cast (uniform colours, a mascot spec in its `casts/<division>.json`), not in the kit.
- New clothing or headwear goes into `actors.js` once, built from the same primitives, and is then available to every division in both styles.
- Check a new cast with the cast page: `?cast=1` (lit), `?cast=sil` (silhouettes), `?cast=poses` (one person in every pose), and `test/actors.test.mjs`.
