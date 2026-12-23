// Small helpers for curves made of [x, y] points.
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const length = P => { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i - 1], P[i]); return s; };
export const unit = (a, b) => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

// Points at equal steps along a curve. Both ends are kept.
export function resample(P, step) {
  const L = length(P), n = Math.max(1, Math.round(L / step)), out = [P[0].slice(0, 2)];
  let i = 1, gone = 0;
  for (let k = 1; k < n; k++) {
    const want = L * k / n;
    while (i < P.length - 1 && gone + dist(P[i - 1], P[i]) < want) gone += dist(P[i - 1], P[i++]);
    const t = (want - gone) / (dist(P[i - 1], P[i]) || 1);
    out.push([P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]);
  }
  out.push(P.at(-1).slice(0, 2));
  return out;
}

// Gaussian smoothing along the curve. Ends stay put (or wrap round, if closed).
export function smooth(P, sigma, closed = false) {
  const n = P.length, r = Math.ceil(sigma * 2.5), K = [];
  for (let k = -r; k <= r; k++) K.push(Math.exp(-k * k / 2 / sigma / sigma));
  const at = i => closed ? P[((i % n) + n) % n]
    : i < 0 ? [2 * P[0][0] - P[Math.min(-i, n - 1)][0], 2 * P[0][1] - P[Math.min(-i, n - 1)][1]]
    : i >= n ? [2 * P[n - 1][0] - P[Math.max(2 * n - 2 - i, 0)][0], 2 * P[n - 1][1] - P[Math.max(2 * n - 2 - i, 0)][1]] : P[i];
  return P.map((_, i) => {
    let x = 0, y = 0, w = 0;
    for (let k = -r; k <= r; k++) { const q = at(i + k), v = K[k + r]; x += q[0] * v; y += q[1] * v; w += v; }
    return [x / w, y / w];
  });
}

// A smooth curve through a few points (Catmull-Rom).
export function through(P, step = 2, closed = false) {
  const n = P.length, out = [], at = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], m = Math.max(2, Math.ceil(dist(b, c) / step));
    for (let k = 0; k < m; k++) {
      const t = k / m, u = [-t * (1 - t) ** 2 / 2, (2 - 5 * t * t + 3 * t ** 3) / 2, (t + 4 * t * t - 3 * t ** 3) / 2, -t * t * (1 - t) / 2];
      out.push([0, 1].map(e => a[e] * u[0] + b[e] * u[1] + c[e] * u[2] + d[e] * u[3]));
    }
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}

// Bridge from point p (heading u) to point q (arriving with heading v).
export function bridge(p, u, q, v, step = 2) {
  const d = dist(p, q), h = d * 1.15, n = Math.max(2, Math.ceil(d * 1.2 / step)), out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, a = 2 * t ** 3 - 3 * t * t + 1, b = t ** 3 - 2 * t * t + t, c = -2 * t ** 3 + 3 * t * t, e = t ** 3 - t * t;
    out.push([0, 1].map(i => a * p[i] + b * h * u[i] + c * q[i] + e * h * v[i]));
  }
  return out;
}

// Outlines of the area where field > level (marching squares). Closed loops, longest first.
export function outlines(F, w, h, level = .5) {
  const v = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : F[y * w + x], next = new Map();
  // Every crossing sits on one grid edge, so the edge's number is its name.
  const row = w + 2, across = (x, y) => ((y + 1) * row + x + 1) * 2, down = (x, y) => across(x, y) + 1;
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
    const s = (a > level) | (b > level) << 1 | (c > level) << 2 | (d > level) << 3;
    if (!s || s === 15) continue;
    const mix = (p, q) => (level - p) / (q - p);
    const T = [across(x, y), () => [x + mix(a, b), y]], R = [down(x + 1, y), () => [x + 1, y + mix(b, c)]];
    const B = [across(x, y + 1), () => [x + mix(d, c), y + 1]], L = [down(x, y), () => [x, y + mix(a, d)]];
    // Inside stays on the right hand side.
    const S = { 1: [[T, L]], 2: [[R, T]], 3: [[R, L]], 4: [[B, R]], 5: [[T, R], [B, L]], 6: [[B, T]], 7: [[B, L]], 8: [[L, B]], 9: [[T, B]], 10: [[R, B], [L, T]], 11: [[R, B]], 12: [[L, R]], 13: [[T, R]], 14: [[L, T]] }[s];
    for (const [p, q] of S) next.set(p[0], [p[1](), q[0]]);
  }
  const loops = [];
  while (next.size) {
    const [k0, e0] = next.entries().next().value, loop = [];
    for (let k = k0, e = e0; e; e = next.get(k)) { loop.push(e[0]); next.delete(k); k = e[1]; }
    loops.push(loop);
  }
  return loops.sort((a, b) => b.length - a.length);
}

export function blur(F, w, h, sigma) {
  const r = Math.ceil(sigma * 2.5), K = [], out = new Float32Array(w * h), tmp = new Float32Array(w * h);
  let s = 0;
  for (let k = -r; k <= r; k++) { K.push(Math.exp(-k * k / 2 / sigma / sigma)); s += K.at(-1); }
  const pass = (A, B, dx, dy) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let t = 0;
      for (let k = -r; k <= r; k++) t += K[k + r] * A[Math.min(h - 1, Math.max(0, y + k * dy)) * w + Math.min(w - 1, Math.max(0, x + k * dx))];
      B[y * w + x] = t / s;
    }
  };
  pass(F, tmp, 1, 0); pass(tmp, out, 0, 1);
  return out;
}

export const inside = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
};

export function nearest(P, q) {
  let best = 0, d = 1e9;
  for (let i = 0; i < P.length; i++) { const e = dist(P[i], q); if (e < d) { d = e; best = i; } }
  return { i: best, d };
}
