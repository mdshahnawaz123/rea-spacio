/**
 * Edge-aware clean-up of a path-traced still (à-trous wavelet filter guided by normals,
 * positions and surface colour), plus the final exposure / tone-map pass to the canvas.
 *
 * Runs on the GPU with the render's own WebGLRenderer. Browser only (imported by render-engine.js).
 * Guides are rasterised once from the same scene and camera; the filter never smooths across
 * a change of surface direction, a step in depth or a change of material colour, so window
 * edges, corners and shadow lines stay sharp while the grain inside flat areas goes.
 */
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const GUIDE_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// normal (xyz) + 1 in alpha where there is geometry (sky stays 0)
const NORMAL_FRAG = /* glsl */`
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  vec3 toCam = normalize(cameraPosition - vP);
  if (dot(n, toCam) < 0.0) n = -n;          // double-sided surfaces face the camera
  gl_FragColor = vec4(n, 1.0);
}
`;

// world position (xyz) + distance to the camera
const POS_FRAG = /* glsl */`
varying vec3 vN;
varying vec3 vP;
void main() { gl_FragColor = vec4(vP, length(cameraPosition - vP)); }
`;

const ALBEDO_FRAG = /* glsl */`
uniform vec3 albedo;
void main() { gl_FragColor = vec4(albedo, 1.0); }
`;

// removes isolated very bright pixels (sun glints through glass) before filtering
const DESPECKLE_FRAG = /* glsl */`
uniform sampler2D tColor;
uniform vec2 texel;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec4 c0 = texture2D(tColor, vUv);
  float m = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    m += lum(texture2D(tColor, vUv + vec2(float(x), float(y)) * texel).rgb);
  }
  m /= 8.0;
  float l = lum(c0.rgb);
  float cap = m * 4.0 + 0.6;
  gl_FragColor = l > cap ? vec4(c0.rgb * (cap / l), c0.a) : c0;
}
`;

const ATROUS_FRAG = /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform sampler2D tPos;
uniform sampler2D tAlbedo;
uniform vec2 texel;
uniform float stepSize;
uniform float sigmaL;
uniform float sigmaP;
uniform float sigmaA;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float kw(int i) { return i == 0 ? 0.375 : (i == 1 ? 0.25 : 0.0625); }
void main() {
  vec4 c0 = texture2D(tColor, vUv);
  vec4 n0 = texture2D(tNormal, vUv);
  if (n0.a < 0.5) { gl_FragColor = c0; return; }   // sky: already smooth
  vec4 p0 = texture2D(tPos, vUv);
  vec3 a0 = texture2D(tAlbedo, vUv).rgb;
  float l0 = lum(c0.rgb);
  float lTol = sigmaL * (l0 + 0.08);
  float pTol = sigmaP * p0.a + 1e-4;
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      vec2 uv = vUv + vec2(float(dx), float(dy)) * texel * stepSize;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
      vec4 nq = texture2D(tNormal, uv);
      if (nq.a < 0.5) continue;
      vec3 cq = texture2D(tColor, uv).rgb;
      vec4 pq = texture2D(tPos, uv);
      vec3 aq = texture2D(tAlbedo, uv).rgb;
      float k = kw(dx < 0 ? -dx : dx) * kw(dy < 0 ? -dy : dy);
      float wn = pow(max(0.0, dot(n0.xyz, nq.xyz)), 64.0);
      float wp = exp(-abs(dot(n0.xyz, pq.xyz - p0.xyz)) / pTol);
      float wa = exp(-length(aq - a0) / sigmaA);
      float wl = exp(-abs(lum(cq) - l0) / lTol);
      float w = k * wn * wp * wa * wl;
      sum += cq * w;
      wsum += w;
    }
  }
  gl_FragColor = vec4(wsum > 0.0 ? sum / wsum : c0.rgb, c0.a);
}
`;

// final picture: exposure → renderer tone mapping (ACES) → sRGB
const OUTPUT_FRAG = /* glsl */`
uniform sampler2D tColor;
uniform float exposure;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tColor, vUv);
  gl_FragColor = vec4(c.rgb * exposure, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function makeTarget(w, h, type = THREE.HalfFloatType) {
  return new THREE.WebGLRenderTarget(w, h, {
    type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
  });
}

/** How strongly to filter, from the number of samples (fewer samples → more grain → wider tolerance). */
export function denoiseStrength(samples) {
  const s = Math.max(1, samples || 1);
  return {
    sigmaL: Math.min(1.1, Math.max(0.18, 4.4 / Math.sqrt(s))),
    iterations: s >= 1024 ? 3 : s >= 256 ? 4 : 5,
  };
}

export function createDenoiser(renderer, width, height) {
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const texel = new THREE.Vector2(1 / width, 1 / height);

  const tNormal = makeTarget(width, height);
  const tPos = makeTarget(width, height, THREE.FloatType);
  const tAlbedo = makeTarget(width, height);
  const ping = makeTarget(width, height, THREE.FloatType);
  const pong = makeTarget(width, height, THREE.FloatType);

  const normalMat = new THREE.ShaderMaterial({ vertexShader: GUIDE_VERT, fragmentShader: NORMAL_FRAG, side: THREE.DoubleSide });
  const posMat = new THREE.ShaderMaterial({ vertexShader: GUIDE_VERT, fragmentShader: POS_FRAG, side: THREE.DoubleSide });
  const despeckleMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DESPECKLE_FRAG, uniforms: { tColor: { value: null }, texel: { value: texel } }, depthTest: false, depthWrite: false });
  const atrousMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: ATROUS_FRAG, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: null }, tNormal: { value: tNormal.texture }, tPos: { value: tPos.texture }, tAlbedo: { value: tAlbedo.texture },
      texel: { value: texel }, stepSize: { value: 1 }, sigmaL: { value: 0.5 }, sigmaP: { value: 0.01 }, sigmaA: { value: 0.12 },
    },
  });
  const outputMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: OUTPUT_FRAG, uniforms: { tColor: { value: null }, exposure: { value: 1 } }, depthTest: false, depthWrite: false });
  outputMat.toneMapped = true;
  const albedoMats = new Map();

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  }

  function renderGuide(scene, camera, target, overrideMaterial) {
    const prevBg = scene.background, prevOverride = scene.overrideMaterial;
    scene.background = null;
    scene.overrideMaterial = overrideMaterial || null;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    scene.background = prevBg;
    scene.overrideMaterial = prevOverride;
  }

  return {
    /** Rasterise normals, positions and surface colour of the render scene from the render camera. */
    renderGuides(scene, camera) {
      const prevTone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderGuide(scene, camera, tNormal, normalMat);
      renderGuide(scene, camera, tPos, posMat);
      // surface colour: swap each mesh's material for a flat one of the same colour
      const swapped = [];
      scene.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const src = o.material;
        let m = albedoMats.get(src);
        if (!m) {
          const col = src.color ? src.color.clone() : new THREE.Color(1, 1, 1);
          if ((src.transmission || 0) > 0.3) col.setRGB(0.9, 0.95, 1.0); // glass reads as one surface
          m = new THREE.ShaderMaterial({ vertexShader: GUIDE_VERT, fragmentShader: ALBEDO_FRAG, uniforms: { albedo: { value: col } }, side: THREE.DoubleSide });
          albedoMats.set(src, m);
        }
        swapped.push([o, src]);
        o.material = m;
      });
      renderGuide(scene, camera, tAlbedo, null);
      for (const [o, src] of swapped) o.material = src;
      renderer.toneMapping = prevTone;
      renderer.setRenderTarget(null);
    },

    /**
     * Filter `colorTexture` (linear, the path tracer's accumulated result) and draw the final
     * tone-mapped picture to the renderer's canvas. `strength` from denoiseStrength(samples).
     */
    denoiseToCanvas(colorTexture, { sigmaL = 0.5, iterations = 5, exposure = 1, denoise = true } = {}) {
      let src = colorTexture;
      if (denoise) {
        despeckleMat.uniforms.tColor.value = colorTexture;
        pass(despeckleMat, ping);
        src = ping.texture;
        let read = ping, write = pong;
        for (let i = 0; i < iterations; i++) {
          atrousMat.uniforms.tColor.value = read.texture;
          atrousMat.uniforms.stepSize.value = 1 << i;
          atrousMat.uniforms.sigmaL.value = sigmaL * Math.pow(0.6, i);
          atrousMat.uniforms.sigmaP.value = 0.012 * (1 + i * 0.5);
          pass(atrousMat, write);
          [read, write] = [write, read];
        }
        src = read.texture;
      }
      outputMat.uniforms.tColor.value = src;
      outputMat.uniforms.exposure.value = exposure;
      pass(outputMat, null);
    },

    dispose() {
      [tNormal, tPos, tAlbedo, ping, pong].forEach((t) => t.dispose());
      [normalMat, posMat, despeckleMat, atrousMat, outputMat].forEach((m) => m.dispose());
      albedoMats.forEach((m) => m.dispose());
      albedoMats.clear();
      quad.geometry.dispose();
    },
  };
}
