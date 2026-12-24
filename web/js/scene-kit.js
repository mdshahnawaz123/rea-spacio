// Small helpers shared by the 3D picture modules (scene-sky, scene-facade, scene-site): one mesh from many simple
// solids with a colour per corner, steady random numbers, and tiny drawn-in-code textures (nothing is downloaded).
import * as THREE from 'three';
import * as P from './poly.js';

export const shapeOf = (s) => {
  const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
  for (const h of s.holes || []) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  return sh;
};

/** The same text always gives the same whole number, so a building keeps its look between visits. */
export function steady(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0;
}
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The decoration never takes part in picking: a click always reaches the building or the plot behind it. */
export const unpickable = (o) => { o.raycast = () => {}; return o; };

const BOX = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map((n) => {
  const u = n[1] ? [1, 0, 0] : [n[2], 0, -n[0]], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return { n, c: [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].map(([a, b]) => [0, 1, 2].map((i) => (n[i] + a * u[i] + b * v[i]) / 2)) };
});

/** Many solids gathered into one mesh. Plan metres in (x, y), heights in h; world is (x, h, -y). */
export class Solids {
  constructor() { this.p = []; this.n = []; this.c = []; }
  get empty() { return !this.p.length; }
  tint(color, k = 1) { const c = color instanceof THREE.Color ? color : new THREE.Color(color); return [c.r * k, c.g * k, c.b * k]; }
  /** Box centred at plan x, y; from height h0 to h1; w along the plan angle, d across it; tilt leans it about its long axis. */
  box(x, y, h0, h1, w, d, angle, color, tilt = 0) {
    const cs = Math.cos(angle), sn = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt), H = h1 - h0, mid = (h0 + h1) / 2, col = this.tint(color);
    const turn = (a, b, c) => { const b2 = b * ct - c * st, c2 = b * st + c * ct; return [a * cs + c2 * sn, b2, -a * sn + c2 * cs]; };
    for (const f of BOX) { const n = turn(...f.n); for (const q of f.c) { const v = turn(q[0] * w, q[1] * H, q[2] * d); this.p.push(x + v[0], mid + v[1], -y + v[2]); this.n.push(...n); this.c.push(...col); } }
    return this;
  }
  /** Any three.js geometry, moved by a matrix. shade(x, y, z) may darken corners (used for the underside of tree crowns). */
  add(geometry, matrix, color, shade = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); if (matrix) g.applyMatrix4(matrix);
    const pos = g.attributes.position, nor = g.attributes.normal, col = this.tint(color);
    for (let i = 0; i < pos.count; i++) {
      const k = shade ? shade(pos.getX(i), pos.getY(i), pos.getZ(i)) : 1;
      this.p.push(pos.getX(i), pos.getY(i), pos.getZ(i)); this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i)); this.c.push(col[0] * k, col[1] * k, col[2] * k);
    }
    g.dispose(); return this;
  }
  /** A region raised from h0 to h1. */
  slab(region, h0, h1, color) {
    for (const s of region || []) {
      if (P.shapeArea(s) < 0.01) continue;
      const g = new THREE.ExtrudeGeometry(shapeOf(s), { depth: h1 - h0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, h0, 0); this.add(g, null, color); g.dispose();
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
  mesh(options = {}, shadow = true) {
    const m = new THREE.Mesh(this.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, ...options }));
    m.castShadow = shadow; m.receiveShadow = true; return unpickable(m);
  }
}

/** Instances from a list of {matrix, color?}. */
export function instances(geometry, material, list, { cast = true, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  list.forEach((x, i) => { mesh.setMatrixAt(i, x.matrix || x); if (x.color) mesh.setColorAt(i, x.color); });
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  return unpickable(mesh);
}

/** All instances of a mesh as one geometry (positions and normals), for exports and the photo render. */
export function mergedInstances(o,only=null) {
  const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry,p=g.attributes.position.array,q=g.attributes.normal.array,n=p.length,list=only||Array.from({length:o.count},(_,i)=>i),pos=new Float32Array(n*list.length),nor=new Float32Array(n*list.length),M=new THREE.Matrix4(),N=new THREE.Matrix3();
  list.forEach((i,k)=>{o.getMatrixAt(i,M);M.premultiply(o.matrixWorld);N.getNormalMatrix(M);const e=M.elements,f=N.elements;for(let j=0;j<n;j+=3){const a=p[j],b=p[j+1],c=p[j+2],t=k*n+j;pos[t]=e[0]*a+e[4]*b+e[8]*c+e[12];pos[t+1]=e[1]*a+e[5]*b+e[9]*c+e[13];pos[t+2]=e[2]*a+e[6]*b+e[10]*c+e[14];
    const u=q[j],v=q[j+1],w=q[j+2],x=f[0]*u+f[3]*v+f[6]*w,y=f[1]*u+f[4]*v+f[7]*w,z=f[2]*u+f[5]*v+f[8]*w,l=Math.hypot(x,y,z)||1;nor[t]=x/l;nor[t+1]=y/l;nor[t+2]=z/l;}});
  if(g!==o.geometry)g.dispose();const out=new THREE.BufferGeometry();out.setAttribute('position',new THREE.BufferAttribute(pos,3));out.setAttribute('normal',new THREE.BufferAttribute(nor,3));return out;
}

// ---------------------------------------------------------------- ground textures, drawn once
const textures = new Map(); let sharpness = 4;
export const textureQuality = (n) => { sharpness = n; };
/** Fine surface grain or paving joints; repeats every `metres`. Near white, so the material colour still decides the tone. */
export function groundTexture(kind) {
  if (typeof document === 'undefined') return null;
  if (textures.has(kind)) return textures.get(kind);
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), rand = randomFrom(steady(kind));
  const look = { paving: ['#f6f3ee', 14, 4], asphalt: ['#8b8c8f', 26, 6], lawn: ['#eef2e6', 34, 5], gravel: ['#f3eee4', 40, 4], bed: ['#e6e8dc', 48, 5], deck: ['#f0ebe4', 10, 3] }[kind];
  g.fillStyle = look[0]; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) { const d = rand() < 0.5 ? 0 : 255, r = kind === 'gravel' ? 1 + rand() * 2 : 1 + rand(); g.fillStyle = `rgba(${d},${d},${d},${(rand() * look[1]) / 255})`; g.fillRect(rand() * N, rand() * N, r, r); }
  if (kind === 'paving') {     // 1 m slabs, half bond, a few slabs slightly darker
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const o = (y % 2) * 32; g.fillStyle = `rgba(90,80,66,${0.02 + rand() * 0.06})`; g.fillRect((x * 64 + o) % N, y * 64, 64, 64); g.strokeStyle = 'rgba(96,86,72,.34)'; g.lineWidth = 1.6; g.strokeRect((x * 64 + o) % N, y * 64, 64, 64); }
  }
  if (kind === 'deck') { g.strokeStyle = 'rgba(70,50,30,.35)'; for (let y = 0; y <= N; y += 21.33) { g.beginPath(); g.moveTo(0, y); g.lineTo(N, y); g.stroke(); } }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = sharpness; t.repeat.set(1 / look[2], 1 / look[2]);
  textures.set(kind, t); return t;
}
