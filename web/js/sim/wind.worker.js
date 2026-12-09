// Pedestrian-level wind estimate: 2D lattice-Boltzmann flow (D2Q9, BGK + Smagorinsky) around the
// building footprints, for one wind direction. Gives the speed-up ratio U/Uref per cell.
// It is a fast early-design screening, not a 3D CFD study.
self.onmessage = (e) => {
  const { obstacles, bounds, dirDeg, nmax = 160, steps = 0 } = e.data;
  // flow travels towards dirDeg + 180 (meteorological "from" direction); rotate so it runs along +x
  const toDeg = (dirDeg + 180) % 360;
  const flow = [Math.sin(toDeg * Math.PI / 180), Math.cos(toDeg * Math.PI / 180)];     // plan (x east, y north)
  const ang = Math.atan2(flow[1], flow[0]);                                                 // plan angle of the flow
  const cx = (bounds.x0 + bounds.x1) / 2, cy = (bounds.y0 + bounds.y1) / 2;
  const rot = (p, a) => [cx + (p[0] - cx) * Math.cos(a) - (p[1] - cy) * Math.sin(a), cy + (p[0] - cx) * Math.sin(a) + (p[1] - cy) * Math.cos(a)];
  const R = Math.hypot(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0) / 2;
  const X0 = cx - R, Y0 = cy - R, size = 2 * R;
  const NX = nmax, NY = nmax, dx = size / NX;
  // obstacle mask in the rotated frame
  const solid = new Uint8Array(NX * NY);
  const polys = obstacles.map((r) => r.map((p) => rot(p, -ang)));
  const bb = polys.map((r) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of r) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return [a, b, c, d]; });
  const inR = (x, y, r) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) s = !s; } return s; };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + (i + 0.5) * dx, y = Y0 + (j + 0.5) * dx;
    for (let k = 0; k < polys.length; k++) { const b = bb[k]; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (inR(x, y, polys[k])) { solid[j * NX + i] = 1; break; } }
  }
  const ex = [0, 1, 0, -1, 0, 1, -1, -1, 1], ey = [0, 0, 1, 0, -1, 1, 1, -1, -1], wq = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36], opp = [0, 3, 4, 1, 2, 7, 8, 5, 6];
  const N = NX * NY;
  let f = new Float32Array(9 * N), g = new Float32Array(9 * N);
  const u0 = 0.06, tau0 = 0.56, Cs = 0.17;
  const feq = (k, rho, ux, uy) => { const eu = ex[k] * ux + ey[k] * uy, uu = ux * ux + uy * uy; return wq[k] * rho * (1 + 3 * eu + 4.5 * eu * eu - 1.5 * uu); };
  for (let n = 0; n < N; n++) for (let k = 0; k < 9; k++) f[k * N + n] = feq(k, 1, solid[n] ? 0 : u0, 0);
  const T = steps || Math.round(NX * 8);
  const avgFrom = Math.round(T * 0.6);
  const sum = new Float32Array(N);
  const fe = new Float64Array(9);
  let cnt = 0;
  for (let t = 0; t < T; t++) {
    // collide
    for (let n = 0; n < N; n++) {
      if (solid[n]) continue;
      let rho = 0, ux = 0, uy = 0;
      for (let k = 0; k < 9; k++) { const v = f[k * N + n]; rho += v; ux += v * ex[k]; uy += v * ey[k]; }
      ux /= rho; uy /= rho;
      // Smagorinsky: effective relaxation from the non-equilibrium stress
      let pxx = 0, pyy = 0, pxy = 0;
      for (let k = 0; k < 9; k++) { fe[k] = feq(k, rho, ux, uy); const d = f[k * N + n] - fe[k]; pxx += ex[k] * ex[k] * d; pyy += ey[k] * ey[k] * d; pxy += ex[k] * ey[k] * d; }
      const Q = Math.sqrt(pxx * pxx + pyy * pyy + 2 * pxy * pxy);
      const tau = 0.5 * (tau0 + Math.sqrt(tau0 * tau0 + 18 * Cs * Cs * Q / rho));
      for (let k = 0; k < 9; k++) f[k * N + n] += (fe[k] - f[k * N + n]) / tau;
      if (t >= avgFrom) sum[n] += Math.hypot(ux, uy);
    }
    if (t >= avgFrom) cnt++;
    // stream (+ bounce-back on solids, free-slip top / bottom)
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const n = j * NX + i;
      if (solid[n]) continue;
      for (let k = 0; k < 9; k++) {
        let ii = i + ex[k], jj = j + ey[k], kk = k;
        if (jj < 0 || jj >= NY) { jj = j; kk = k === 2 ? 4 : k === 4 ? 2 : k === 5 ? 8 : k === 8 ? 5 : k === 6 ? 7 : k === 7 ? 6 : k; jj = j; ii = i + ex[k]; }
        if (ii < 0 || ii >= NX) continue;
        const m = jj * NX + ii;
        if (solid[m]) g[opp[k] * N + n] = f[k * N + n];
        else g[kk * N + m] = f[k * N + n];
      }
    }
    // inlet (left) equilibrium, outlet (right) zero gradient
    for (let j = 0; j < NY; j++) {
      const n0 = j * NX, n1 = j * NX + NX - 1;
      for (let k = 0; k < 9; k++) { g[k * N + n0] = feq(k, 1, u0, 0); g[k * N + n1] = g[k * N + n1 - 1]; }
    }
    const tmp = f; f = g; g = tmp;
    if (t % 50 === 0) self.postMessage({ progress: t / T });
  }
  const ratio = new Float32Array(N);
  for (let n = 0; n < N; n++) ratio[n] = solid[n] ? NaN : sum[n] / cnt / u0;
  self.postMessage({ done: true, ratio, NX, NY, X0, Y0, dx, ang, cx, cy, solid }, [ratio.buffer]);
};
