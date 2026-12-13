// U6: the prop kit is dynamic. Run: LIB=<lib> node --import ./test/register.mjs test/props.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { kit, tower, desk, plant, officeFloor, put, grp, box, cyl, sph } from '../props.js';
import { mesh, REG } from '../engine/regions.js';

const meshes = g => { let n = 0; g.traverse(o => { if (o.isMesh) n++; }); return n; };
const R = kit({ default: '#999' });

// a tower takes its floor count as a parameter: one slab instance per floor, the same number of draw calls
const t10 = tower(R, new THREE.Scene(), { floors: 10 }), t1000 = tower(R, new THREE.Scene(), { floors: 1000 });
assert.equal(t10.slabs.instanceMatrix.count, 10);
assert.equal(t1000.slabs.instanceMatrix.count, 1000);
assert.equal(meshes(t10.g), meshes(t1000.g), 'draw calls must not grow with floors (instancing)');
assert.equal(t1000.H, 999 * 4);

// LOD: near the top only the slabs big enough to draw are kept; from far away, none
const cam = new THREE.PerspectiveCamera(50, 1080 / 1920, .1, 40000);
cam.position.set(0, t1000.H, -60); cam.updateMatrixWorld();
const near = t1000.update(cam);
cam.position.set(0, t1000.H, -40000); const far = t1000.update(cam);
assert.ok(near > 0 && near < 1000, `near LOD keeps some slabs (${near})`);
assert.ok(far < near, `far LOD keeps fewer slabs (${far} < ${near})`);

// another title reuses the kit without copying code ("what if the office were under the sea"): same props, a new palette,
// plus one new prop made the same way (a porthole) from the kit's primitives
const sea = kit({ default: '#2a7fb0', floor: ['#d9c38f', '#b39f6e'], plant: ['#e0567a', '#b23d5c'] });
const scene = new THREE.Scene(), f = officeFloor(sea, scene), d = desk(sea, grp(0, 0, 0, scene)), p = plant(sea, grp(2, 0, 0, scene));
const porthole = grp(0, 1.6, 8, scene); put(mesh(new THREE.TorusGeometry(.6, .12, 10, 24), sea.frame), 0, 0, 0, porthole);
assert.ok(meshes(scene) > 20);
assert.notEqual(sea.floor, R.floor, 'a new world gets its own regions');
assert.equal(REG[sea.floor].col, '#d9c38f');
assert.ok(REG.length < 255, `region ids fit in 8 bits (${REG.length})`);
console.log(`ok: tower 10/1000 floors same meshes (${meshes(t1000.g)}); LOD near ${near} far ${far}; second scene ${meshes(scene)} meshes; regions ${REG.length - 1}`);
