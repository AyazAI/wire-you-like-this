// From joined-up lines to a wire of a real size, in millimetres.
import { bendWire, countBends, points } from './bend.js';

export const SIZES = {
  one: { sheets: 1, w: 184, h: 240, dia: 2, tight: 2.2 },
  four: { sheets: 2, w: 368, h: 480, dia: 3, tight: 3.6 },
};

export function makeWire(route, { size = 'one', simple = .3 } = {}) {
  const Z = SIZES[size], P = route.pts;
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const [x, y] of P) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const k = Math.min(Z.w / (c - a), Z.h / (d - b)) * .985, cx = (a + c) / 2, cy = (b + d) / 2;
  const mm = P.map(([x, y]) => [(x - cx) * k, (y - cy) * k]);
  const slack = .35 * 14 ** simple * (size === 'four' ? 1.6 : 1);
  const wire = bendWire({ pts: mm, parts: route.parts }, { slack, tight: Z.tight, step: size === 'four' ? 2.6 : 1.7 });
  const pts = points(wire.arcs, 1), step = wire.length / (pts.length - 1), s = [];
  { let q = 0; for (const e of wire.arcs) { const m = Math.max(1, Math.ceil(e.len / 1)); for (let i = 0; i < m; i++) s.push(q + e.len * i / m); q += e.len; } s.push(q); }
  const crossings = cross(pts, s), z = lift(crossings, s, Z.dia);
  return { ...wire, ...Z, size, pts, s, step, z, crossings, bends: countBends(wire.arcs), stages: stagesOf(wire), scale: k, centre: [cx, cy] };
}

// Places where the wire crosses itself. The later part lies on top, because it is bent later.
function cross(P, s) {
  const cell = 4, grid = new Map(), out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, ay] = P[i], [bx, by] = P[i + 1], gx = Math.floor(ax / cell), gy = Math.floor(ay / cell);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get((gx + u) * 9999 + gy + v) || []) {
      if (s[i] - s[j] < 4) continue;
      const [cx, cy] = P[j], [dx, dy] = P[j + 1], D = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (Math.abs(D) < 1e-9) continue;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / D, q = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / D;
      if (t >= 0 && t < 1 && q >= 0 && q < 1) out.push({ over: s[i] + t * (s[i + 1] - s[i]), under: s[j] + q * (s[j + 1] - s[j]), at: [ax + t * (bx - ax), ay + t * (by - ay)] });
    }
    const key = gx * 9999 + gy;
    grid.has(key) ? grid.get(key).push(i) : grid.set(key, [i]);
  }
  return out.sort((a, b) => a.over - b.over);
}

function lift(crossings, s, dia) {
  const z = new Float32Array(s.length), w = dia * 3, find = v => { let a = 0, b = s.length - 1; while (a < b) { const m = a + b >> 1; if (s[m] < v) a = m + 1; else b = m; } return a; };
  for (const c of crossings) {
    const h = z[find(c.under)] + dia * 1.03;
    for (let i = find(c.over - w * 2.5); i < s.length && s[i] < c.over + w * 2.5; i++) z[i] = Math.max(z[i], h * Math.exp(-(((s[i] - c.over) / w) ** 2)));
  }
  return z;
}

// Steps for a person to follow. A step ends when a feature is finished.
function stagesOf({ parts, arcs, length }) {
  const list = [];
  let a = 0;
  parts.forEach((p, i) => {
    const b = i === parts.length - 1 ? length : p.b, last = list.at(-1);
    if (last && (b - a < 30 || last.b - last.a < 30 || last.names.at(-1) === p.name)) { last.b = b; if (!last.names.includes(p.name)) last.names.push(p.name); }
    else list.push({ names: [p.name], a, b });
    a = b;
  });
  let s = 0;
  const at = arcs.map(e => { const m = s + e.len / 2; s += e.len; return m; });
  for (const g of list) {
    const mine = arcs.filter((e, i) => at[i] >= g.a && at[i] < g.b);
    g.bends = countBends(mine);
    g.tightest = Math.min(...mine.filter(e => Math.abs(e.turn) > .3).map(e => 1 / Math.abs(e.k)), 999);
  }
  return list;
}

// Something round that most homes have, for a bend of this inside radius.
export const tool = r => r < 3.2 ? 'tip of round-nose pliers' : r < 6 ? 'round a pencil' : r < 10 ? 'round an AA battery' : r < 20 ? 'round a broom handle' : 'fingers only';
