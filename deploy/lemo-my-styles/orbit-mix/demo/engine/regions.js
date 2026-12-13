// Regions: one material recipe per role, shared by every mesh that uses it, so a world's palette is repainted in place.
// A recipe: col, rough, metal, sheen, clear (clearcoat), glow (emissive colour; the only glowing things), glowK, emit (soft self-light).
import * as THREE from 'three';

export const REG = [null];
export function region(o) { REG.push({ rough: .7, metal: 0, ...o, id: REG.length }); return REG.length - 1; }

const MATS = new Map();
function make(R, side) {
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
export function mesh(geo, reg, side) { const m = new THREE.Mesh(geo, material(reg, side)); m.castShadow = true; m.receiveShadow = true; return m; }
export function imesh(geo, reg, count) { const m = new THREE.InstancedMesh(geo, material(reg), count); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; return m; }
