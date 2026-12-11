/**
 * T-025: Lazy-loaded in-browser WebGL path-tracing engine for REA Spacio.
 *
 * Uses vendored three-gpu-pathtracer@0.0.23 (MIT) + three-mesh-bvh@0.7.8 (MIT) on three.js r160,
 * and REA Spacio's own NOAA/Meeus sun calculator (web/js/sim/sun.js).
 * Dynamically imported ONLY when the user starts a render so normal app load stays fast.
 */
import * as THREE from 'three';
import { WebGLPathTracer, ProceduralEquirectTexture } from 'three-gpu-pathtracer';
import { sunVector, setSunSite } from './sim/sun.js';
import { extractSpacioRenderScene, MAX_RENDER_TRIANGLES, frameRenderCamera } from './render-materials.js';
import { createDenoiser, denoiseStrength } from './render-denoise.js';

/**
 * Compute sun direction and physical sky parameters using REA Spacio's own NOAA/Meeus sun.js.
 */
export function computeSpacioSunLighting({
  lat = 25.20,
  lon = 55.27,
  month = 6,
  day = 21,
  solarHour = 10.5,
  skyPreset = 'clear',
} = {}) {
  setSunSite({ lon, year: new Date().getFullYear() });
  const sv = sunVector(lat, month, day, solarHour);
  const sunDir = new THREE.Vector3(sv.x, Math.max(0.05, sv.y), sv.z).normalize();
  const elevDeg = (sv.alt * 180) / Math.PI;

  let sunColor = new THREE.Color(0xfff6e8);
  let sunIntensity = 4.2;
  let zenithColor = new THREE.Color(0x3a72c2);
  let horizonColor = new THREE.Color(0xc4d8ee);
  let groundColor = new THREE.Color(0xbdb4a6);

  if (skyPreset === 'golden' || (elevDeg > 0 && elevDeg < 18)) {
    sunColor = new THREE.Color(0xffb86b);
    sunIntensity = 3.2;
    zenithColor = new THREE.Color(0x3a5b94);
    horizonColor = new THREE.Color(0xf6c99b);
    groundColor = new THREE.Color(0xa6998a);
  } else if (skyPreset === 'overcast') {
    sunColor = new THREE.Color(0xeaf0f6);
    sunIntensity = 1.4;
    zenithColor = new THREE.Color(0x8fa1b3);
    horizonColor = new THREE.Color(0xd8dfe6);
    groundColor = new THREE.Color(0xb2b5b8);
  }

  return { sunDir, elevDeg, sunColor, sunIntensity, zenithColor, horizonColor, groundColor };
}

function buildSkyTexture(lighting) {
  const env = new ProceduralEquirectTexture(256, 128);
  const dir = new THREE.Vector3();
  const sunGlow = new THREE.Color();
  env.generationCallback = (polar, _uv, _coord, targetColor) => {
    dir.setFromSpherical(polar).normalize();
    const y = dir.y;
    if (y >= 0) {
      const t = Math.pow(Math.min(1, y), 0.55);
      targetColor.lerpColors(lighting.horizonColor, lighting.zenithColor, t);
      const sunDot = Math.max(0, dir.dot(lighting.sunDir));
      const disc = Math.pow(sunDot, 220) * 14.0 + Math.pow(sunDot, 14) * 0.65;
      sunGlow.copy(lighting.sunColor).multiplyScalar(disc);
      targetColor.add(sunGlow);
    } else {
      const t = Math.min(1, -y * 3.0);
      targetColor.lerpColors(lighting.horizonColor, lighting.groundColor, t);
    }
  };
  env.update();
  return env;
}

/**
 * Start a progressive path-traced still render of the active REA Spacio scene.
 * Returns { cancel(), promise }.
 */
export function startSpacioPathTrace({
  scene3d,
  masses = [],
  width,
  height,
  targetSamples = 64,
  lat = 25.20,
  lon = 55.27,
  month = 6,
  day = 21,
  solarHour = 10.5,
  skyPreset = 'clear',
  maxTriangles = MAX_RENDER_TRIANGLES,
  outputCanvas,
  onProgress,
  cameraMode = 'auto',
  denoise = true,
  streetTrees = [],
  prepareScene = null,
}) {
  let cancelled = false;
  let rafId = null;
  let disposed = false;

  let extracted = null;
  let envTex = null;
  let renderer = null;
  let pathTracer = null;
  let glCanvas = null;
  let denoiser = null;

  function cleanup() {
    if (disposed) return;
    disposed = true;
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try { denoiser?.dispose?.(); } catch (_) {}
    denoiser = null;
    try { pathTracer?.dispose?.(); } catch (_) {}
    try { envTex?.dispose?.(); } catch (_) {}
    try { extracted?.dispose?.(); } catch (_) {}
    try {
      if (renderer) {
        renderer.dispose();
        const gl = renderer.getContext?.();
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      }
    } catch (_) {}
    pathTracer = null;
    envTex = null;
    extracted = null;
    renderer = null;
    glCanvas = null;
  }

  let settled = false;
  let resolvePromise = null;
  let rejectPromise = null;
  let emitProgress = null;
  let lastSamplesDone = 0;

  function finishResolve(payload) {
    if (settled) return;
    settled = true;
    resolvePromise?.(payload);
  }

  function finishReject(err) {
    if (settled) return;
    settled = true;
    rejectPromise?.(err);
  }

  function cancel() {
    if (cancelled || settled) return;
    cancelled = true;
    const samplesDone = Math.max(lastSamplesDone, Math.floor(pathTracer?.samples || 0));
    const triCount = extracted?.triangleCount || 0;
    cleanup();
    emitProgress?.('cancelled', samplesDone, { message: 'Render cancelled.' });
    finishResolve({ cancelled: true, width, height, samplesDone, triangleCount: triCount });
  }

  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
    const t0 = performance.now();
    const emit = (phase, samplesDone, extra = {}) => {
      const elapsedMs = performance.now() - t0;
      const pct = targetSamples > 0 ? Math.min(100, Math.round((samplesDone / targetSamples) * 100)) : 0;
      const etaMs = samplesDone > 0 && samplesDone < targetSamples
        ? ((elapsedMs / samplesDone) * (targetSamples - samplesDone))
        : null;
      onProgress?.({ phase, samplesDone, totalSamples: targetSamples, percent: pct, elapsedMs, etaMs, ...extra });
    };
    emitProgress = emit;

    try {
      emit('extracting', 0, { message: 'Extracting scene geometry…' });
      // the app may switch on facade detail just for the picture; it is put back straight after
      let restoreScene = null;
      const buildingBox = new THREE.Box3();
      try {
        restoreScene = typeof prepareScene === 'function' ? prepareScene() : null;
        extracted = extractSpacioRenderScene({ scene3d, masses, maxTriangles, streetTrees });
        scene3d?.gMass?.updateMatrixWorld?.(true);
        scene3d?.gMass?.traverse?.((o) => { if (o.isMesh && o.visible && o.geometry) buildingBox.expandByObject(o); });
      } finally {
        try { restoreScene?.(); } catch (_) {}
      }
      const extractMs = performance.now() - t0;

      if (cancelled) {
        cleanup();
        finishResolve({ cancelled: true, width, height, samplesDone: 0, triangleCount: extracted?.triangleCount || 0 });
        return;
      }

      const lighting = computeSpacioSunLighting({ lat, lon, month, day, solarHour, skyPreset });
      envTex = buildSkyTexture(lighting);
      extracted.renderScene.environment = envTex;
      extracted.renderScene.background = envTex;

      const sunLight = new THREE.DirectionalLight(lighting.sunColor, lighting.sunIntensity);
      sunLight.position.copy(lighting.sunDir).multiplyScalar(500);
      extracted.renderScene.add(sunLight);

      // Render camera: the viewport camera, or its angle framed on the buildings, or a sunny three-quarter view
      const srcCam = scene3d.cam;
      const aspect = width / Math.max(1, height);
      const cam = new THREE.PerspectiveCamera(
        srcCam.fov || 38,
        aspect,
        Math.max(0.2, srcCam.near || 0.5),
        Math.min(50000, srcCam.far || 20000),
      );
      if (cameraMode === 'view' || buildingBox.isEmpty()) {
        cam.position.copy(srcCam.position);
        cam.quaternion.copy(srcCam.quaternion);
      } else {
        const framed = frameRenderCamera({
          mode: cameraMode,
          box: buildingBox,
          camPosition: srcCam.position,
          camDirection: srcCam.getWorldDirection(new THREE.Vector3()),
          fovDeg: srcCam.fov || 38,
          aspect,
          sunDir: lighting.sunDir,
        });
        cam.position.copy(framed.position);
        cam.lookAt(framed.target);
        cam.near = Math.max(0.2, framed.position.distanceTo(framed.target) / 2000);
      }
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();

      emit('building_bvh', 0, { triangleCount: extracted.triangleCount, message: 'Building ray-tracing BVH…' });
      const tBvh = performance.now();

      glCanvas = document.createElement('canvas');
      glCanvas.width = width;
      glCanvas.height = height;

      renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      // Three.js r160 compatibility: three-gpu-pathtracer@0.0.23 reads scene.backgroundRotation
      // and scene.environmentRotation (introduced in r163), including on its internal default Scene.
      if (!('backgroundRotation' in THREE.Scene.prototype)) {
        THREE.Scene.prototype.backgroundRotation = new THREE.Euler();
      }
      if (!('environmentRotation' in THREE.Scene.prototype)) {
        THREE.Scene.prototype.environmentRotation = new THREE.Euler();
      }
      extracted.renderScene.backgroundRotation = new THREE.Euler();
      extracted.renderScene.environmentRotation = new THREE.Euler();

      pathTracer = new WebGLPathTracer(renderer);
      pathTracer.minSamples = 1;
      pathTracer.fadeDuration = 0;
      pathTracer.renderDelay = 0;
      pathTracer.rasterizeScene = false;
      pathTracer.bounces = 4;
      pathTracer.transmissiveBounces = 4;
      pathTracer.tiles.set(width >= 1920 ? 2 : 1, height >= 1080 ? 2 : 1);
      pathTracer.setScene(extracted.renderScene, cam);

      const bvhMs = performance.now() - tBvh;
      const tRender = performance.now();

      if (outputCanvas) {
        outputCanvas.width = width;
        outputCanvas.height = height;
      }
      const ctx2d = outputCanvas ? outputCanvas.getContext('2d') : null;
      const tilesPerSample = Math.max(1, (pathTracer.tiles.x || 1) * (pathTracer.tiles.y || 1));

      const step = () => {
        if (cancelled || settled) {
          const doneBeforeCancel = Math.max(lastSamplesDone, Math.floor(pathTracer?.samples || 0));
          emit('cancelled', doneBeforeCancel, { message: 'Render cancelled.' });
          cleanup();
          finishResolve({ cancelled: true, width, height, samplesDone: doneBeforeCancel, triangleCount: extracted?.triangleCount || 0 });
          return;
        }
        try {
          // Run one full sample (all tiles) per animation frame for responsive Cancel
          for (let ti = 0; ti < tilesPerSample; ti++) {
            pathTracer.renderSample();
          }
          const done = Math.floor(pathTracer.samples);
          lastSamplesDone = done;
          if (ctx2d && glCanvas) {
            ctx2d.clearRect(0, 0, width, height);
            ctx2d.drawImage(glCanvas, 0, 0, width, height);
          }
          emit('rendering', Math.min(done, targetSamples), {
            triangleCount: extracted.triangleCount,
            message: `Rendering sample ${Math.min(done, targetSamples)} / ${targetSamples}…`,
          });
          if (done >= targetSamples) {
            // final picture: clean up the grain (guided by normals, depth and surface colour) and tone-map
            try {
              emit('rendering', done, { triangleCount: extracted.triangleCount, message: denoise ? 'Cleaning up grain…' : 'Finishing…' });
              denoiser = createDenoiser(renderer, width, height);
              if (denoise) denoiser.renderGuides(extracted.renderScene, cam);
              denoiser.denoiseToCanvas(pathTracer.target.texture, { ...denoiseStrength(done), exposure: 0.82, denoise });
              if (ctx2d && glCanvas) {
                ctx2d.clearRect(0, 0, width, height);
                ctx2d.drawImage(glCanvas, 0, 0, width, height);
              }
            } catch (err) {
              console.warn('Render clean-up skipped:', err);
            }
            const renderMs = performance.now() - tRender;
            const totalMs = performance.now() - t0;
            const summary = {
              cancelled: false,
              width,
              height,
              samplesDone: done,
              triangleCount: extracted.triangleCount,
              meshCount: extracted.meshCount,
              extractMs: Math.round(extractMs),
              bvhMs: Math.round(bvhMs),
              renderMs: Math.round(renderMs),
              totalMs: Math.round(totalMs),
              denoised: !!denoise,
              cameraMode,
            };
            emit('done', done, { triangleCount: extracted.triangleCount, message: `Done (${done} samples in ${(totalMs / 1000).toFixed(1)}s)` });
            cleanup();
            finishResolve(summary);
            return;
          }
          rafId = requestAnimationFrame(step);
        } catch (err) {
          emit('error', 0, { message: err?.message || 'Render failed.' });
          cleanup();
          finishReject(err);
        }
      };

      rafId = requestAnimationFrame(step);
    } catch (err) {
      emit('error', 0, { message: err?.message || 'Render failed.' });
      cleanup();
      finishReject(err);
    }
  });

  return { cancel, promise };
}
