// Practical lights: the only things that light the world (oil lamp, candle, torch, moon through a window).
// Everything is a pure function of t: the flicker is value noise, so every render worker draws the same frame.
import * as THREE from 'three';
import { vnoise, hash, lerp } from '/core/lib.js';
import { region, mesh } from './regions.js';

let HALO;
function haloTexture() {
  if (HALO) return HALO;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.12, 'rgba(255,255,255,.55)'); r.addColorStop(.4, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); HALO = new THREE.CanvasTexture(c); return HALO;
}

// flicker(t, seed) -> ~0.8..1.15, never periodic; `nerv` widens it (a lamp about to die)
export const flicker = (t, seed = 0, nerv = 1) => 1 + nerv * (.09 * Math.sin(t * 13.1 + seed * 7) + .13 * (vnoise(t * 9 + seed * 31) - .5) * 2 + .05 * (vnoise(t * 31 + seed * 13) - .5) * 2);

// kind: 'oil' | 'candle' | 'torch' | 'bulb'. Returns { group, light, flame, halo, update(t, k) } with k a 0..1.2 multiplier (the lamp dies at 0).
export function practical(parent, { kind = 'oil', pos = [0, 0, 0], color = '#ffb35a', power = 9, dist = 11, shadow = false, seed = 0, flameSize = .035, haloSize = 1.5 } = {}) {
  const group = new THREE.Group(); group.position.set(...pos); parent.add(group);
  const light = new THREE.PointLight(color, power, dist, 1.7); light.castShadow = shadow;
  if (shadow) { light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.0006; light.shadow.normalBias = .02; light.shadow.radius = 3; light.shadow.camera.near = .08; }
  group.add(light);
  const fl = region({ col: color, glow: color, glowK: 3.2, look: 'paint', ink: 0 });
  const flame = mesh(new THREE.SphereGeometry(flameSize, 12, 10), fl); flame.scale.set(.8, 1.5, .8); flame.castShadow = false; flame.receiveShadow = false; group.add(flame);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .55 }));
  halo.scale.setScalar(haloSize); group.add(halo);
  const o = { group, light, flame, halo, power, haloSize, update(t, k = 1, nerv = 1) {
    const f = flicker(t, seed, nerv) * k; light.intensity = power * Math.max(0, f);
    const on = k > .02; flame.visible = on; halo.visible = on; halo.material.opacity = .55 * Math.min(1.2, f) * Math.min(1, k * 1.4); halo.scale.setScalar(haloSize * (.92 + .1 * f));
    flame.scale.set(.8 * (.9 + .15 * f), 1.5 * (.85 + .3 * f), .8);
  } };
  return o;
}

// moonlight through a window: a cold spot light from outside; the window's own bars cast the slats on the floor
export function moon(parent, { from = [0, 2, -24], to = [0, .5, -6], color = '#6f8fd8', power = 70, angle = .22, shadow = true } = {}) {
  const s = new THREE.SpotLight(color, power, 60, angle, .55, 1.2); s.position.set(...from); s.target.position.set(...to);
  s.castShadow = shadow; if (shadow) { s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0004; s.shadow.normalBias = .03; s.shadow.radius = 3; s.shadow.camera.near = 1; s.shadow.camera.far = 60; }
  parent.add(s, s.target); return s;
}
