// Shortest walks over a graph of floor points, from any number of start points at once.

/** `dist` holds the start value of every point (Infinity: not a start) and is filled in and returned. adj[i] = [[j, length]...]. */
export function shortestWalks(adj, dist) {
  // a binary heap of [distance, point]; an entry that is no longer the shortest is passed over when it comes up
  const keys = [], ids = [];
  const push = (d, v) => {
    let i = keys.length; keys.push(d); ids.push(v);
    while (i) { const p = (i - 1) >> 1; if (keys[p] <= d) break; keys[i] = keys[p]; ids[i] = ids[p]; i = p; }
    keys[i] = d; ids[i] = v;
  };
  for (let i = 0; i < dist.length; i++) if (dist[i] < Infinity) push(dist[i], i);
  while (keys.length) {
    const d = keys[0], u = ids[0], k = keys.pop(), v0 = ids.pop(), n = keys.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1] < keys[c]) c++; if (keys[c] >= k) break; keys[i] = keys[c]; ids[i] = ids[c]; i = c; }
      keys[i] = k; ids[i] = v0;
    }
    if (d > dist[u]) continue;
    for (const [v, w] of adj[u]) { const t = d + w; if (t < dist[v]) { dist[v] = t; push(t, v); } }
  }
  return dist;
}
