// Orbit Kelam renderer (adapted from Orbit CG's cg.js): same real lights, shadows, AO, depth of field and bloom, but low key:
// no sun (a dim moon at most), dark exponential fog, a heavier bloom for lamps, and the local film post (grain, CA, tunnel).
// The semi-realistic CG pass: physically based materials, a physical sky baked into a background cube and an
// environment map per world, one sun with soft shadows that follows the shot, exponential fog for distance, then the
// library's post (core/three/post.js: MSAA, GTAO ambient occlusion, physical depth of field, bloom, grade, vignette).
// Neutral tone mapping: ACES shifts the palette's colours.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { makePost } from './post.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Lite mode (automatic when WebGL runs on the CPU, as on a GPU-less server; ?lite=1 / ?lite=0 to force): no ambient
// occlusion, a 2048 shadow map, and the CG picture rendered at 2/3 size then scaled up by the browser to the film size
// (type and subtitles are on the full-size 2D layer, so they stay sharp). About 3x fewer pixels to shade.
export function isLite(r) {
  const q = new URLSearchParams(location.search).get('lite'); if (q != null) return q === '1';
  const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|lavapipe/i.test(name);
}
export function makeCG(canvas, W, H, scene, camera) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const Q = new URLSearchParams(location.search), lite = isLite(r), s = +(Q.get('cgscale') ?? (lite ? 2 / 3 : 1)), w = Math.round(W * s / 2) * 2, h = Math.round(H * s / 2) * 2;
  r.setPixelRatio(1); r.setSize(w, h, false); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const post = makePost(r, scene, camera, w, h, lite ? { ao: false } : { ao: true, aoRadius: .5, aoAmt: .8 });
  post.bloom.threshold = .7; post.bloom.strength = .55; post.bloom.radius = .7;
  post.dof.aper *= s;   // the aperture is in pixels of the render size
  const sun = new THREE.DirectionalLight('#7c93c8', 0), sm = lite ? 2048 : 4096;
  sun.castShadow = true; sun.shadow.mapSize.set(sm, sm); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  document.documentElement.dataset.lite = lite ? '1' : '0';
  // the post chain: full (GPU) = library post (AO, DOF, bloom, vignette); lite = plain render + half-size bloom (the glow
  // of the device stays, depth of field goes: on a CPU the DOF gather costs more than the whole scene); none = plain render
  const mode = Q.get('post') ?? (lite ? 'lite' : 'full');
  let liteChain;
  if (mode === 'lite') {
    liteChain = new EffectComposer(r, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }));
    liteChain.addPass(new RenderPass(scene, camera));
    liteChain.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .28, .5, .95));
    liteChain.addPass(new OutputPass());
  }
  const render = mode === 'full' ? () => post.composer.render() : mode === 'lite' ? () => liteChain.render() : () => r.render(scene, camera);
  const sc = 1; return { r, post, sun, lite, scale: s, mode, render };
}

// A world's sky: a background cube (sharp) and an environment map (blurred, for light and reflections), baked once.
export function bakeSky(r, { elev = 24, azim = 200, turbidity = 4, rayleigh = 1.6, mie = .004, g = .8 } = {}) {
  const sky = new Sky(); sky.scale.setScalar(1000);
  const u = sky.material.uniforms; u.turbidity.value = turbidity; u.rayleigh.value = rayleigh; u.mieCoefficient.value = mie; u.mieDirectionalG.value = g;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(azim));
  u.sunPosition.value.copy(sunDir);
  const s = new THREE.Scene(); s.add(sky);
  const cubeRT = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType }); const cc = new THREE.CubeCamera(1, 2000, cubeRT);
  const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; cc.update(r, s); r.toneMapping = tm;
  const pm = new THREE.PMREMGenerator(r); const env = pm.fromScene(s).texture; pm.dispose();
  return { background: cubeRT.texture, env, sunDir };
}

// Put the sun's shadow box around what the shot looks at: centre, half-size in metres
export function aimSun(sun, sunDir, centre, half) {
  sun.target.position.copy(centre); sun.position.copy(centre).addScaledVector(sunDir, half * 3);
  const c = sun.shadow.camera; c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = .1; c.far = half * 6; c.updateProjectionMatrix();
  sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
}
