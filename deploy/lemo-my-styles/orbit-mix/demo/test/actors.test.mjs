// Actor kit: role words give valid, distinct, repeatable people. Run: LIB=<lib> node --import ./test/register.mjs test/actors.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeActorKit, makeSpec, castFor, signature, ROLES, POSES, EXPR, VIBES, HAIR, HEADWEAR, TOPS } from '../actors.js';

const regs = []; const region = o => { regs.push(o); return regs.length; };
const mesh = (geo, r) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
const { actor } = makeActorKit({ region, mesh, look: (kind, col) => ({ kind, col }) });
const count = g => { let n = 0; g.traverse(o => { if (o.isMesh) n++; }); return n; };

// every role word builds a person; same seed, same person
for (const role of Object.keys(ROLES)) {
  const s = makeSpec({ role }, 3), r = actor(s, new THREE.Group());
  assert.ok(s.height > .9 && s.height < 2.0, `${role}: height ${s.height}`);
  assert.ok(count(r.g) > 20, `${role}: built`);
  assert.deepEqual(makeSpec({ role }, 3), s, `${role}: repeatable`);
}
// a cast of 24 roles (role words repeat): every silhouette signature is different
const roles = Object.keys(ROLES).slice(0, 24).map(role => ({ role }));
const cast = castFor(roles, { seed: 5 }), sigs = new Set(cast.map(signature));
assert.equal(sigs.size, cast.length, 'distinct silhouettes');
// variety across a random crowd: many hair styles, headwear, tops, heights
const crowd = castFor(Array.from({ length: 30 }, () => ({})), { seed: 9 });
const uniq = k => new Set(crowd.map(c => c[k])).size;
assert.ok(uniq('hair') >= 6 && uniq('top') >= 6 && uniq('build') >= 4 && uniq('skin') >= 5, `variety hair ${uniq('hair')} top ${uniq('top')} build ${uniq('build')} skin ${uniq('skin')}`);
const hs = crowd.map(c => c.height); assert.ok(Math.max(...hs) - Math.min(...hs) > .3, 'height spread');
// meshes differ between people (not one body recoloured)
const sizes = new Set(crowd.slice(0, 12).map(s => count(actor(s, new THREE.Group()).g))); assert.ok(sizes.size >= 5, `geometry variety ${sizes.size}`);
// a division's fixed cast from JSON
const div = JSON.parse(fs.readFileSync(new URL('../casts/contoh.json', import.meta.url)));
const dc = castFor(div.pemeran, { seed: div.seed });
assert.equal(dc[0].headwear, 'hijab'); assert.equal(dc[1].facial, 'mustache'); assert.equal(dc[1].top, 'uniform'); assert.equal(dc[3].age, 'elder');
assert.deepEqual(castFor(div.pemeran, { seed: div.seed }), dc, 'division cast repeatable');
// a locked accessory list is kept exactly (no random glasses on a preset)
for (let k = 1; k < 30; k++) assert.deepEqual(makeSpec({ role: 'pekerja kantor', accessories: ['lanyard'] }, k).accessories, ['lanyard']);
// every pose and expression is usable
const r = actor(dc[0], new THREE.Group()); for (const p of Object.keys(POSES)) r.act(p, 1.3); for (const e of Object.keys(EXPR)) assert.ok(r.expr(e));
console.log(`ok: ${Object.keys(ROLES).length} roles; cast of ${cast.length} all distinct; crowd hair ${uniq('hair')}/${HAIR.length} tops ${uniq('top')}/${TOPS.length} builds ${uniq('build')} skins ${uniq('skin')}; ${sizes.size} geometry variants in 12; division cast ok; ${Object.keys(POSES).length} poses, ${Object.keys(EXPR).length} expressions`);
