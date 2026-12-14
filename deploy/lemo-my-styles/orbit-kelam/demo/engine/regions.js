// Regions: one material recipe per role, shared by every mesh that uses it, so a world's palette is repainted in place.
// A recipe: col, rough, metal, sheen, clear (clearcoat), glow (emissive colour; the only glowing things), glowK, emit (soft self-light).
import * as THREE from 'three';
import { toonMaterial, inked } from './anime.js';

export const REG = [null];
// look: 'cel' (people, hand-held things: hard cel + ink), 'paint' (architecture, nature: soft painted wash), 'real' (physical, the thing that does not belong)
let DEFAULT_LOOK = 'paint';
export const setDefaultLook = l => { DEFAULT_LOOK = l; };
export function region(o) { REG.push({ rough: .7, metal: 0, look: DEFAULT_LOOK, ...o, id: REG.length }); return REG.length - 1; }

const MATS = new Map();
function make(R, side) {
  if (R.look === 'cel' || R.look === 'paint') return toonMaterial(R, side);
  const m = new THREE.MeshPhysicalMaterial({ color: R.col, roughness: R.rough, metalness: R.metal, side });
  if (R.sheen) { m.sheen = R.sheen; m.sheenRoughness = .6; m.sheenColor = new THREE.Color(R.col).lerp(new THREE.Color('#ffffff'), .4); }
  if (R.clear) { m.clearcoat = R.clear; m.clearcoatRoughness = .15; }
  if (R.glow) { m.emissive = new THREE.Color(R.glow); m.emissiveIntensity = R.glowK ?? 2.5; }
  else if (R.emit) { m.emissive = new THREE.Color(R.col); m.emissiveIntensity = R.emit; }
  if (R.map) m.map = R.map;
  return m;
}
export function material(reg, side = THREE.FrontSide) {
  const k = reg * 4 + side; if (!MATS.has(k)) MATS.set(k, make(REG[reg], side)); return MATS.get(k);
}
// change a region's colour (every material made from it follows)
export function recolor(reg, col) {
  REG[reg].col = col;
  for (const side of [0, 1, 2]) { const m = MATS.get(reg * 4 + side); if (!m) continue; m.color.set(col); if (REG[reg].emit && !REG[reg].glow) m.emissive.set(col); }
}
export function mesh(geo, reg, side) { const m = new THREE.Mesh(geo, material(reg, side)); m.castShadow = true; m.receiveShadow = true; if (REG[reg].look === 'cel' && REG[reg].ink !== 0) inked(m, REG[reg]); return m; }
export function imesh(geo, reg, count) { const m = new THREE.InstancedMesh(geo, material(reg), count); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; return m; }
