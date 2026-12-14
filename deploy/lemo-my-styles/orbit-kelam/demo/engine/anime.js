// Orbit Kelam anime engine: one shader family for the whole world.
//   look 'cel'   : people and hand-held things. A hard two-tone cel (shadow / lit / a thin highlight band) under real lights,
//                  with a coloured ink outline (inverted hull, constant screen width).
//   look 'paint' : architecture and nature. A soft four-step painted wash, world-space brush noise and stains, no outline.
//   look 'real'  : the thing that does not belong: the original physical material, no cel, no ink.
import * as THREE from 'three';

export const OUTLINE = { k: { value: 0 }, fogCol: { value: new THREE.Color('#05070a') }, fogDen: { value: 0 } };
// the lens decides how much world one screen pixel is: call when the camera or its fov changes
export function setLens(cam, H) { OUTLINE.k.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / H; }
export function setFog(fog) { if (fog) { OUTLINE.fogCol.value.copy(fog.color); OUTLINE.fogDen.value = fog.density; } else OUTLINE.fogDen.value = 0; }

function ramp(vals) {
  const d = new Uint8Array(vals.length * 4);
  vals.forEach((v, i) => { const b = Math.round(v * 255); d.set([b, b, b, 255], i * 4); });
  const t = new THREE.DataTexture(d, vals.length, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
// the ramp is read at dot(N,L)*.5+.5 over 12 texels: dark below ~.08, lit up to ~.7, highlight band above
export const RAMPS = {
  cel: ramp([.07, .07, .07, .07, .07, .07, .07, .5, .5, .5, 1, 1]),
  paint: ramp([.08, .08, .08, .08, .18, .18, .36, .36, .6, .6, .85, 1]),
};

const NOISE = `
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return .5 * vn(p) + .25 * vn(p * 2.03) + .125 * vn(p * 4.1) + .0625 * vn(p * 8.3); }
vec3 paintTone(vec3 p){
  float n = fbm(p * .9), s = fbm(vec3(p.x * 5., p.y * .45, p.z * 5.)), m = fbm(p * 1.7 + 9.);
  float tone = .72 + .42 * n; tone *= .86 + .28 * s;                       // brush wash and streaks
  tone *= 1. - .35 * smoothstep(.55, .85, fbm(p * .55 + 3.)) ;             // damp stains
  vec3 tint = mix(vec3(1.), vec3(.9, 1.04, .88), smoothstep(.6, .8, m));   // a little moss
  return tone * tint; }`;

function paintPatch(m) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= paintTone(vWP);');
  };
  m.customProgramCacheKey = () => 'kelam-paint';
}

// a region recipe -> its toon material (cel or paint)
export function toonMaterial(R, side) {
  const m = new THREE.MeshToonMaterial({ color: R.col, gradientMap: RAMPS[R.look], side });
  if (R.glow) { m.emissive = new THREE.Color(R.glow); m.emissiveIntensity = R.glowK ?? 2.5; }
  else if (R.emit) { m.emissive = new THREE.Color(R.col); m.emissiveIntensity = R.emit; }
  if (R.map) m.map = R.map;
  if (R.look === 'paint') paintPatch(m);
  return m;
}

// ── outline: the mesh again, back faces only, pushed out along its normal by a constant number of screen pixels ──
const OUT_VS = `uniform float uK, uPx; varying float vD;
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); float d = -mv.z;
    float px = uPx * clamp(1.15 - (d - 10.) / 40., .3, 1.);      // thinner with distance, and never a hair-line shimmer
    mv.xyz += n * d * uK * px; vD = d; gl_Position = projectionMatrix * mv; }`;
const OUT_FS = `uniform vec3 uCol, uFog; uniform float uDen; varying float vD;
  void main(){ float f = 1. - exp(-uDen * uDen * vD * vD); gl_FragColor = vec4(mix(uCol, uFog, f), 1.); }`;
const OUTM = new Map();
export function outlineMaterial(R, px = 2.4) {
  const key = R.id + ':' + px; if (OUTM.has(key)) return OUTM.get(key);
  const c = new THREE.Color(R.col); const hsl = {}; c.getHSL(hsl);
  c.setHSL((hsl.h + .96) % 1, Math.min(.7, hsl.s * .9 + .08), Math.max(.03, hsl.l * .22));   // a darker, slightly cooler version of the fill, never black
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: OUT_VS, fragmentShader: OUT_FS,
    uniforms: { uK: OUTLINE.k, uPx: { value: px }, uCol: { value: c }, uFog: OUTLINE.fogCol, uDen: OUTLINE.fogDen } });
  m.userData.outline = true; OUTM.set(key, m); return m;
}
// add an ink outline child to a mesh made of a 'cel' region (width in screen pixels at 1080 wide)
export function inked(m, R, px) { const o = new THREE.Mesh(m.geometry, outlineMaterial(R, px ?? R.ink ?? 2.4)); o.userData.outline = true; o.castShadow = false; o.receiveShadow = false; o.raycast = () => {}; m.add(o); return o; }
