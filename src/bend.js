// Turns a drawn line into wire: a chain of straight bits and round bends that flow into each other.
import { dist, resample, smooth, unit } from './curve.js';

// Two arcs that leave a along u and reach b along v (a "biarc").
function biarc(a, u, b, v) {
  const dx = b[0] - a[0], dy = b[1] - a[1], tx = u[0] + v[0], ty = u[1] + v[1];
  const dd = dx * dx + dy * dy, dt = dx * tx + dy * ty, den = 2 * (1 - (u[0] * v[0] + u[1] * v[1]));
  let r;
  if (den > 1e-6) r = (-dt + Math.sqrt(dt * dt + den * dd)) / den;
  else { const q = 4 * (dx * v[0] + dy * v[1]); r = Math.abs(q) < 1e-6 ? 1e6 : 2 * dd / q; }
  if (!(r > 0) || r > 1e5) return null;
  const m = [(a[0] + b[0] + r * (u[0] - v[0])) / 2, (a[1] + b[1] + r * (u[1] - v[1])) / 2];
  const one = arc(a, u, m), w = [Math.cos(one.h + one.turn), Math.sin(one.h + one.turn)];
  return [one, arc(m, w, b)];
}

// The arc that leaves p along u and passes through q. k is 1 / radius, signed.
function arc(p, u, q) {
  const x = q[0] - p[0], y = q[1] - p[1], d2 = x * x + y * y, side = u[0] * y - u[1] * x, ahead = u[0] * x + u[1] * y;
  const k = d2 > 1e-9 ? 2 * side / d2 : 0, turn = 2 * Math.atan2(side, ahead);
  return { p, h: Math.atan2(u[1], u[0]), k, turn, len: Math.abs(k) < 1e-6 ? Math.sqrt(d2) : Math.abs(turn / k) };
}

export const along = (a, s) => {
  if (Math.abs(a.k) < 1e-7) return [a.p[0] + Math.cos(a.h) * s, a.p[1] + Math.sin(a.h) * s];
  const h = a.h + a.k * s;
  return [a.p[0] + (Math.sin(h) - Math.sin(a.h)) / a.k, a.p[1] - (Math.cos(h) - Math.cos(a.h)) / a.k];
};

// slack: how far the wire may stray from the drawing. tight: smallest bend radius.
export function bendWire(route, { slack, tight, step }) {
  const raw = resample(route.pts, step), pts = smooth(raw, Math.max(1, tight * .55 / step)), n = pts.length;
  const head = pts.map((_, i) => unit(pts[Math.max(0, i - 1)], pts[Math.min(n - 1, i + 1)]));
  // Cheapest chain of biarcs: each one costs a little, and so does straying.
  const best = new Float64Array(n).fill(Infinity), from = new Int32Array(n), make = new Array(n);
  best[0] = 0;
  const reach = 70;
  for (let i = 0; i < n - 1; i++) {
    let bad = 0;
    for (let j = i + 2; j < Math.min(n, i + reach); j++) {
      const two = biarc(pts[i], head[i], pts[j], head[j]);
      if (!two) continue;
      const total = two[0].len + two[1].len, chord = (j - i) * step;
      if (total > chord * 1.5 || Math.abs(two[0].turn) > 5 || Math.abs(two[1].turn) > 5) continue;
      let worst = 0, sum = 0;
      for (let q = i + 1; q < j; q++) {
        const s = total * (q - i) / (j - i), a = s < two[0].len ? along(two[0], s) : along(two[1], s - two[0].len);
        let d = 1e9;
        for (let z = Math.max(i, q - 3); z <= Math.min(j, q + 3); z++) d = Math.min(d, dist(a, pts[z]));
        worst = Math.max(worst, d); sum += d * d;
      }
      if (worst > slack * 2.2) { if (++bad > 12) break; continue; }
      bad = 0;
      let c = 2 + sum / (slack * slack) * .22;
      for (const a of two) if (Math.abs(a.k) * tight > 1.02) c += 12 * (Math.abs(a.k) * tight - 1) * Math.min(1, a.len / tight);
      if (Math.abs(two[0].k - two[1].k) < .004) c -= .7; // nearly the same bend twice: count it as one
      if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; make[j] = two; }
    }
    if (best[i + 1] === Infinity && best[i] < Infinity) { // never get stuck
      best[i + 1] = best[i] + 30; from[i + 1] = i; make[i + 1] = [arc(pts[i], head[i], pts[i + 1])];
    }
  }
  const cuts = [], arcs = [];
  for (let j = n - 1; j > 0; j = from[j]) cuts.unshift(j);
  let done = 0;
  const wireAt = new Float64Array(n); // drawing sample -> millimetre along the wire
  let i = 0;
  for (const j of cuts) {
    const L = make[j].reduce((s, a) => s + a.len, 0);
    for (let q = i; q <= j; q++) wireAt[q] = done + L * (q - i) / (j - i);
    arcs.push(...make[j].filter(a => a.len > .05)); done += L; i = j;
  }
  const scale = (raw.length - 1) / (route.pts.length - 1), lens = [0];
  for (let q = 1; q < route.pts.length; q++) lens.push(lens[q - 1] + dist(route.pts[q - 1], route.pts[q]));
  const at = q => wireAt[Math.min(n - 1, Math.round(lens[q] / lens.at(-1) * (n - 1)))];
  return { arcs, length: done, parts: route.parts.map(p => ({ name: p.name, a: at(p.a), b: at(p.b) })) };
}

// Bends a person has to make: runs that turn the same way by a similar amount count once.
export function countBends(arcs) {
  let n = 0, last = null;
  for (const a of arcs) {
    if (Math.abs(a.turn) < .12) continue;
    if (last && Math.sign(a.k) === Math.sign(last.k) && Math.abs(a.k / last.k - 1) < .25) continue;
    n++; last = a;
  }
  return n;
}

export function points(arcs, step = 1) {
  const out = [];
  for (const a of arcs) { const m = Math.max(1, Math.ceil(a.len / step)); for (let k = 0; k < m; k++) out.push(along(a, a.len * k / m)); }
  const z = arcs.at(-1);
  out.push(along(z, z.len));
  return out;
}
