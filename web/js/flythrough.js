// T-036: Client Flythrough recorder — shared 20–30 second camera path per option
// (aerial orbit followed by a pass along the main front street), recorded in the browser
// to WebM using canvas.captureStream() + MediaRecorder with zero server encoding.
import * as P from './poly.js';
import { edgeRoles } from './sitecalc.js';

export const DEFAULT_FLYTHROUGH_SEC = 22;

const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * Build a deterministic flythrough camera path from the project's plot & front street edge.
 * Using the project plot ensures every design option is filmed along the exact same path so they compare directly.
 */
export function buildFlythroughPath(project, D, { durationSec = DEFAULT_FLYTHROUGH_SEC } = {}) {
  const dur = Math.max(20, Math.min(30, Number(durationSec) || DEFAULT_FLYTHROUGH_SEC));
  const plot = Array.isArray(project?.site?.plot) && project.site.plot.length >= 3
    ? project.site.plot
    : [[0, 0], [100, 0], [100, 80], [0, 80]];
  const b = P.bbox(plot);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const span = Math.max(40, Math.hypot(b.w, b.h));
  const targetH = Math.max(8, Math.min(35, (Number(D?.height) || 20) * 0.45));

  // Main front street segment from site edge roles (fallback: edge 0)
  const { ring, roles } = edgeRoles(project?.site || { plot, frontEdges: [0] });
  const frontIdx = Math.max(0, roles.findIndex((r) => r === 'front'));
  const a = ring[frontIdx] || plot[0];
  const e = ring[(frontIdx + 1) % ring.length] || plot[1];
  const segLen = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1;
  const ux = (e[0] - a[0]) / segLen;
  const uy = (e[1] - a[1]) / segLen;
  // Outward street normal (right-hand of CCW ring edge)
  const nx = uy;
  const ny = -ux;
  const streetOff = Math.max(14, span * 0.14);
  const ext = Math.max(15, span * 0.15);

  const streetStart = [a[0] + nx * streetOff - ux * ext, 5.5, -(a[1] + ny * streetOff - uy * ext)];
  const streetEnd = [e[0] + nx * streetOff + ux * ext, 5.5, -(e[1] + ny * streetOff + uy * ext)];

  return {
    durationSec: dur,
    orbitShare: 0.60, // first 60% = aerial orbit (~13.2s), last 40% = main street pass (~8.8s)
    center: [cx, targetH, -cy],
    orbitRadius: span * 1.15,
    orbitHeight: Math.max(32, targetH * 2.1 + span * 0.25),
    startAngle: -Math.PI * 0.35,
    sweepAngle: Math.PI * 1.35,
    streetStart,
    streetEnd,
    streetTarget: [cx, Math.max(6, targetH * 0.7), -cy],
  };
}

/**
 * Sample world camera { pos: [x,y,z], target: [x,y,z] } at normalized time t in [0, 1].
 */
export function sampleFlythroughPose(path, tNorm) {
  const t = Math.max(0, Math.min(1, tNorm));
  const split = path.orbitShare;
  const [cx, cy, cz] = path.center;

  if (t <= split) {
    const u = smoothstep(t / split);
    const ang = path.startAngle + path.sweepAngle * u;
    const x = cx + Math.cos(ang) * path.orbitRadius;
    const z = cz + Math.sin(ang) * path.orbitRadius;
    const y = lerp(path.orbitHeight * 1.05, path.orbitHeight * 0.75, u);
    return { pos: [x, y, z], target: [cx, cy, cz] };
  }

  // Smooth transition from orbit end into main street pass
  const v = (t - split) / (1 - split);
  const endAng = path.startAngle + path.sweepAngle;
  const orbEnd = [cx + Math.cos(endAng) * path.orbitRadius, path.orbitHeight * 0.75, cz + Math.sin(endAng) * path.orbitRadius];

  if (v < 0.22) {
    const blend = smoothstep(v / 0.22);
    return {
      pos: [
        lerp(orbEnd[0], path.streetStart[0], blend),
        lerp(orbEnd[1], path.streetStart[1], blend),
        lerp(orbEnd[2], path.streetStart[2], blend),
      ],
      target: [
        lerp(cx, path.streetTarget[0], blend),
        lerp(cy, path.streetTarget[1], blend),
        lerp(cz, path.streetTarget[2], blend),
      ],
    };
  }

  const passU = smoothstep((v - 0.22) / 0.78);
  return {
    pos: [
      lerp(path.streetStart[0], path.streetEnd[0], passU),
      lerp(path.streetStart[1], path.streetEnd[1], passU),
      lerp(path.streetStart[2], path.streetEnd[2], passU),
    ],
    target: [...path.streetTarget],
  };
}

/**
 * Record the flythrough in the browser to WebM using canvas.captureStream() + MediaRecorder.
 * No server encoding. Restores camera state cleanly on finish or error.
 */
export async function recordOptionFlythrough(scene, path, { fps = 24, onProgress = null } = {}) {
  const ren = scene?.r || scene?.renderer;
  const cam = scene?.cam || scene?.camera;
  const canvas = scene?.canvas || ren?.domElement;
  if (!canvas || !ren || !cam || typeof canvas.captureStream !== 'function') {
    throw new Error('Browser canvas.captureStream() is unavailable.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser MediaRecorder API is unavailable.');
  }

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const stream = canvas.captureStream(fps);
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 }) : new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };

  const savedPos = cam.position.clone();
  const savedQuat = cam.quaternion.clone();
  const savedOrbit = scene.orbit ? { ...scene.orbit } : null;

  const durMs = Math.max(20000, Math.round(path.durationSec * 1000));
  let frames = 0;

  const stopPromise = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
    recorder.onerror = (e) => reject(e.error || new Error('MediaRecorder error'));
  });

  try {
    recorder.start(500);
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = () => {
        const elapsed = performance.now() - t0;
        const tNorm = Math.min(1, elapsed / durMs);
        const pose = sampleFlythroughPose(path, tNorm);
        cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        cam.lookAt(pose.target[0], pose.target[1], pose.target[2]);
        cam.updateMatrixWorld(true);
        ren.render(scene.scene, cam);
        frames += 1;
        onProgress?.(tNorm);
        if (elapsed >= durMs) {
          resolve();
        } else {
          setTimeout(step, Math.max(16, Math.round(1000 / fps)));
        }
      };
      step();
    });
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await stopPromise;
    return {
      blob,
      mimeType: blob.type || mimeType || 'video/webm',
      durationSec: path.durationSec,
      frames,
    };
  } finally {
    stream.getTracks().forEach((tr) => tr.stop());
    cam.position.copy(savedPos);
    cam.quaternion.copy(savedQuat);
    if (savedOrbit && scene.orbit) Object.assign(scene.orbit, savedOrbit);
    scene.need = true;
  }
}
