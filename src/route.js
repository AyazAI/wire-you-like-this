// Joins the lines into one wire.
// Every line can be taken in any order and in either direction. This checks all of them
// (Held-Karp dynamic programming) and keeps the cheapest way through.
import { bridge, dist, inside, length, resample, unit } from './curve.js';

const LIMIT = 16; // the work doubles with every extra line

export function findRoute({ strokes, size, eyes, skin }) {
  let list = strokes.slice();
  while (list.length > LIMIT) {
    // Too many: glue two outline pieces that touch back together, or else drop the least important line.
    const edges = list.filter(s => s.kind === 'edge').sort((a, b) => length(a.pts) - length(b.pts));
    const pair = edges.flatMap(a => edges.map(b => [a, b])).find(([a, b]) => a !== b && dist(a.pts.at(-1), b.pts[0]) < 3);
    if (pair) {
      const [a, b] = pair, tail = a.tail === 'start' && b.tail === 'end' ? 'both' : a.tail === 'start' ? 'start' : b.tail === 'end' ? 'end' : '';
      list = list.filter(s => s !== a && s !== b).concat({ ...(length(a.pts) > length(b.pts) ? a : b), tail, pts: [...a.pts, ...b.pts.slice(1)] });
    } else { const out = list.filter(s => s.kind === 'hair').at(-1) || edges[0] || list.at(-1); list = list.filter(s => s !== out); }
  }
  const n = list.length, { ways, cost, V, loose } = prices(list, { size, eyes, skin });
  const full = 1 << n, best = new Float32Array(full * V).fill(Infinity), prev = new Int16Array(full * V).fill(-1);
  for (let v = 0; v < V; v++) best[(1 << ways[v].i) * V + v] = ways[v].startTail ? 0 : loose;
  for (let set = 1; set < full; set++) for (let v = 0; v < V; v++) {
    const c = best[set * V + v];
    if (c === Infinity) continue;
    for (let w = 0; w < V; w++) {
      const bit = 1 << ways[w].i;
      if (set & bit) continue;
      const e = c + cost[v * V + w], at = (set | bit) * V + w;
      if (e < best[at]) { best[at] = e; prev[at] = v; }
    }
  }
  let v = 0, low = Infinity;
  for (let w = 0; w < V; w++) { const c = best[(full - 1) * V + w] + (ways[w].endTail ? 0 : loose); if (c < low) { low = c; v = w; } }
  const order = [];
  for (let set = full - 1; v >= 0;) { order.unshift(ways[v]); const p = prev[set * V + v]; set &= ~(1 << ways[v].i); v = p; }

  // String it together. Remember which part of the wire draws what.
  const pts = [], parts = [];
  order.forEach((w, k) => {
    if (k) {
      const l = order[k - 1];
      if (dist(l.to, w.from) > 3) pts.push(...bridge(l.to, l.out, w.from, w.in).slice(1, -1));
    }
    const a = pts.length;
    pts.push(...w.p);
    parts.push({ name: list[w.i].name, a, b: pts.length - 1 });
  });
  return { pts, parts, cost: low };
}

// Every line in both directions, and the price of going from the end of one to the start of another.
export function prices(list, { size, eyes, skin }) {
  const ways = [];
  list.forEach((s, i) => { for (const back of [false, true]) {
    const p = back ? s.pts.slice().reverse() : s.pts, r = Math.min(4, p.length - 1);
    ways.push({ i, p, from: p[0], in: unit(p[0], p[r]), to: p.at(-1), out: unit(p.at(-1 - r), p.at(-1)),
      startTail: s.tail === 'both' || s.tail === (back ? 'end' : 'start'), endTail: s.tail === 'both' || s.tail === (back ? 'start' : 'end') });
  } });

  // What a join costs: its length, how hard it turns, and how much it scribbles over the face.
  const V = ways.length, cost = new Float32Array(V * V), turn = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])));
  for (let a = 0; a < V; a++) for (let b = 0; b < V; b++) {
    if (ways[a].i === ways[b].i) { cost[a * V + b] = 1e9; continue; }
    const p = ways[a].to, q = ways[b].from, d = dist(p, q);
    if (d < 3) { cost[a * V + b] = turn(ways[a].out, ways[b].in) * size * .06; continue; }
    const dir = unit(p, q), curve = resample(bridge(p, ways[a].out, q, ways[b].in), 4);
    let c = 0;
    for (const [x, y] of curve) c += 4 * (eyes.some(e => inside(e, x, y)) ? 6 : inside(skin, x, y) ? 1.5 : 1);
    cost[a * V + b] = c + (turn(ways[a].out, dir) + turn(dir, ways[b].in)) * size * .035 + size * .02
      + (ways[a].endTail + ways[b].startTail) * size; // shoulder ends are for the ends of the wire
  }
  return { ways, cost, V, loose: size * .5 }; // loose: price of a wire end that is not down at the shoulders
}
