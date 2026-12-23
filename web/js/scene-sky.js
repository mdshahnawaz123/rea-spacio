// Sky, haze and the picture that the glass reflects. The sun direction is the app's own (date, hour and place); only the
// colours here are chosen for looks. Everything is computed in code: no picture is downloaded.
import * as THREE from 'three';
import { randomFrom } from './scene-kit.js';

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Colours and light strengths for a sun height (up = sine of the sun's angle above the horizon). */
export function skyLook(up) {
  const day = clamp((up - 0.05) / 0.45, 0, 1), gold = clamp(1 - Math.abs(up - 0.12) / 0.3, 0, 1), night = clamp((0.02 - up) / 0.05, 0, 1);
  const look = {
    top: mix(0x7f9dbd, 0x5f97cc, day), mid: mix(0xd5cfca, 0xb7d3e8, day), low: mix(0xf0d9bf, 0xe9eff2, day),
    sun: mix(0xffc489, 0xfff1dc, day), sunPower: 1.45 + 0.75 * day, skyPower: 1.25 + 0.45 * day, glow: gold,
    skyLight: mix(0xd8dbe6, 0xdceaf8, day), groundLight: mix(0xc9b49c, 0xe0d3bd, day),
  };
  if (night) { for (const k of ['top', 'mid', 'low']) look[k].lerp(new THREE.Color({ top: 0x26364d, mid: 0x4b5d75, low: 0x8794a3 }[k]), night); look.sunPower *= 1 - night; look.skyPower = 1.15; }
  return look;
}

/** A dome drawn behind everything, always centred on the camera. */
export function makeSky() {
  const cloud = typeof document === 'undefined' ? null : cloudTexture();
  const uniforms = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, glow: { value: 0 }, cloud: { value: cloud } };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 d; varying vec2 u; void main(){ d = position; u = uv; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, mid, low, sunColor, sunDir; uniform float glow; uniform sampler2D cloud; varying vec3 d; varying vec2 u;
      void main(){ vec3 v = normalize(d); float h = max(v.y, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.17, h)); c = mix(c, top, smoothstep(0.12, 0.75, h));
        float s = max(dot(v, sunDir), 0.0); c += sunColor * (pow(s, 700.0) * 0.9 + pow(s, 14.0) * (0.10 + 0.22 * glow) * smoothstep(0.0, 0.1, h));
        float w = texture2D(cloud, u).r * smoothstep(0.015, 0.11, h); c = mix(c, vec3(1.0), w * 0.62);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.raycast = () => {}; mesh.matrixAutoUpdate = false;
  return { mesh, set(look, dir) { for (const k of ['top', 'mid', 'low']) uniforms[k].value.copy(look[k]); uniforms.sunColor.value.copy(look.sun); uniforms.glow.value = look.glow; uniforms.sunDir.value.copy(dir); } };
}

/** Thin streaks of high cloud. */
function cloudTexture() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d'), rand = randomFrom(77);
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 1024, y = 120 + rand() * 112, len = 60 + rand() * 150;
    for (let k = 0; k < 16; k++) {
      const px = x + (rand() - 0.5) * len * 2, py = y + (rand() - 0.5) * 14, r = 8 + rand() * 26;
      for (const wrap of [0, 1024, -1024]) { g.save(); g.translate(px + wrap, py); g.scale(3.2, 0.42); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, 'rgba(255,255,255,.13)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
    }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; return t;
}

let reflection = null;
/** What glass mirrors: sky, soft cloud and an unnamed low haze at eye level. One small picture shared by every pane. */
export function glassReflection() {
  if (reflection || typeof document === 'undefined') return reflection;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d'), rand = randomFrom(5), sky = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, c] of [[0, '#5b93c4'], [0.3, '#8fbbdc'], [0.46, '#dcebf4'], [0.5, '#e9eef0'], [0.515, '#8e8d88'], [0.62, '#6d6a64'], [1, '#55524d']]) sky.addColorStop(at, c);
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 34; i++) { const x = rand() * 512, y = 40 + rand() * 78, r = 10 + rand() * 30, f = g.createRadialGradient(0, 0, 0, 0, 0, r); g.save(); g.translate(x, y); g.scale(2.6, 0.6); f.addColorStop(0, 'rgba(255,255,255,.4)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
  reflection = new THREE.CanvasTexture(cv); reflection.mapping = THREE.EquirectangularReflectionMapping; reflection.colorSpace = THREE.SRGBColorSpace;
  return reflection;
}
export const glassMaterial = (color, reflectivity, extra = {}) => new THREE.MeshLambertMaterial({ name: 'glass', color, envMap: glassReflection(), combine: THREE.MixOperation, reflectivity, ...extra });

/** Ground that melts into the horizon colour with distance, so the site has no hard edge. */
export function fadingGround(color, haze) {
  const m = new THREE.MeshLambertMaterial({ color });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, haze);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFar = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFar; uniform vec3 hazeColor; uniform vec2 hazeAt; uniform vec2 hazeRange;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, smoothstep(hazeRange.x, hazeRange.y, distance(vFar, hazeAt)));');
  };
  m.customProgramCacheKey = () => 'spacio-haze';
  return m;
}
export const makeHaze = () => ({ hazeColor: { value: new THREE.Color(0xe9eff2) }, hazeAt: { value: new THREE.Vector2() }, hazeRange: { value: new THREE.Vector2(150, 600) } });
