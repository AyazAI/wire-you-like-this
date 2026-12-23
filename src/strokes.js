// Turns what the networks saw into a short list of lines worth drawing.
import { SIZE, MASK } from './face.js';
import { blur, dist, inside, length, nearest, outlines, resample, smooth, through } from './curve.js';

const L = { // point numbers on MediaPipe's face mesh; "left" is the left of the picture
  left: {
    lid: [33, 246, 161, 160, 159, 158, 157, 173, 133], under: [133, 155, 154, 153, 145, 144, 163, 7, 33],
    iris: [468, 469, 470, 471, 472], brow: [[70, 46], [63, 53], [105, 52], [66, 65], [107, 55]],
    nose: [193, 122, 196, 236, 198, 131, 49, 129, 64, 98, 97, 2, 326, 327, 294, 278, 279],
  },
  right: {
    lid: [263, 466, 388, 387, 386, 385, 384, 398, 362], under: [362, 382, 381, 380, 374, 373, 390, 249, 263],
    iris: [473, 474, 475, 476, 477], brow: [[300, 276], [293, 283], [334, 282], [296, 295], [336, 285]],
    nose: [417, 351, 419, 456, 420, 360, 279, 278, 294, 327, 326, 2, 97, 98, 64, 129, 49],
  },
  upperLip: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], lowerLip: [291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61],
  mouthTop: [61, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 291], mouthBottom: [291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78, 61],
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109], chin: 152, top: 10,
};

const K = SIZE / MASK, grow = P => P.map(([x, y]) => [(x + .5) * K, (y + .5) * K]);

export function findStrokes(face, opt = {}) {
  const { points: P, masks: M } = face, at = i => P[i].slice(0, 2), pick = a => a.map(at), out = [];
  const add = (name, pts, more = {}) => { if (pts.length > 1 && length(pts) > 12) out.push({ name, pts: resample(pts, 2), ...more }); };
  const tall = dist(P[L.top], P[L.chin]), chin = P[L.chin];
  const eyes = { left: P[468], right: P[473] }, gap = dist(eyes.left, eyes.right);
  // How far the head is turned: 0 is straight on, below 0 looks to the left of the picture.
  const nose = P[4], turn = (dist(P[234], nose) - dist(P[454], nose)) / (dist(P[234], nose) + dist(P[454], nose));

  // --- Outside: where the person ends and the background starts ---
  const middle = [(P[234][0] + P[454][0]) / 2, (P[10][1] + P[152][1]) / 2];
  const core = pick(L.oval).map(p => [0, 1].map(e => middle[e] + (p[e] - middle[e]) * .8)); // surely face, whatever the colouring says
  const all = new Float32Array(MASK * MASK), skin = new Float32Array(MASK * MASK), eyeY = (eyes.left[1] + eyes.right[1]) / 2;
  for (let i = 0; i < all.length; i++) {
    const x = (i % MASK + .5) * K, y = ((i / MASK | 0) + .5) * K;
    const onEyes = Math.abs(y - eyeY) < tall * .25 && x > P[234][0] && x < P[454][0];
    all[i] = M.hair[i] + M.body[i] + M.skin[i] + M.clothes[i] + M.extra[i];
    skin[i] = M.skin[i] + (onEyes ? M.extra[i] : 0);
    if (inside(core, x, y)) { skin[i] = Math.max(skin[i], .8); all[i] = Math.max(all[i], .8); }
  }
  const holding = (loops, p) => loops.find(l => inside(l, ...p)) || loops[0];
  const body = smooth(resample(grow(holding(outlines(blur(all, MASK, MASK, 1.1), MASK, MASK), [nose[0] / K, nose[1] / K])), 2), 2, true);
  const head = smooth(resample(grow(holding(outlines(blur(skin, MASK, MASK, 1.4), MASK, MASK), [nose[0] / K, nose[1] / K])), 2), 2.5, true);

  // Keep the head and the top of the shoulders. Below the chin, drop bits that only exist because the photo stops there.
  // Hair that is cut off by the photo gets a straight edge, which still looks like hair.
  const [ex0, , ex1, ey1] = face.edge, floor = Math.min(SIZE - 6, chin[1] + tall * .42, ey1 - 6);
  const keep = ([x, y]) => y < floor && (y < chin[1]
    ? Math.abs(x - chin[0]) < tall * 1.2
    : x > Math.max(6, ex0 + 6) && x < Math.min(SIZE - 6, ex1 - 6) && Math.abs(x - chin[0]) < tall * .74);
  const outer = runs(body, keep).filter(r => length(r) > tall * .18);

  // --- Inside: where skin meets hair, neck and collar ---
  const near = tall * .045;
  const inner = runs(head, p => keep(p) && Math.min(...outer.map(o => nearest(o, p).d), 1e9) > near).filter(r => length(r) > tall * .14);
  for (const r of inner) add(r.reduce((s, p) => s + p[1], 0) / r.length > nose[1] ? 'jaw' : 'hairline', smooth(resample(r, 2), 4), { kind: 'edge' });

  const low = p => p[1] > P[0][1]; // an end down here is a good place for the wire to start or stop
  if (opt.strands ?? 0) for (const s of strands(face, tall, [...outer, ...inner], opt.strands ?? 0)) add('hair', s, { kind: 'hair' });

  // Cut the outside where the inside lines meet it, so the wire may turn in there.
  for (const o of outer) {
    const cuts = new Set();
    for (const r of inner) for (const e of [r[0], r.at(-1)]) { const n = nearest(o, e); if (n.d < near * 1.8) cuts.add(n.i); }
    const list = [0, ...[...cuts].sort((a, b) => a - b).filter((c, i, a) => c * 2 > tall * .4 && (o.length - c) * 2 > tall * .4 && (!i || (c - a[i - 1]) * 2 > tall * .15)), o.length - 1];
    for (let i = 1; i < list.length; i++) {
      const part = o.slice(list[i - 1], list[i] + 1), mid = part.reduce((s, p) => s + p[1], 0) / part.length;
      add(mid > P[14][1] ? 'neck and shoulder' : Math.min(...part.map(p => p[1])) < P[10][1] ? 'top of the head' : 'side of the face', part, { kind: 'edge', tail: i === 1 && low(part[0]) ? 'start' : i === list.length - 1 && low(part.at(-1)) ? 'end' : '' });
      if (list.length === 2 && low(part[0]) && low(part.at(-1))) out.at(-1).tail = 'both';
    }
  }

  // --- The face itself ---
  const far = turn > 0 ? 'right' : 'left', closed = p => dist(P[p === 'left' ? 159 : 386], P[p === 'left' ? 145 : 374]) / gap;
  for (const s of ['left', 'right']) {
    const e = L[s], wideEye = dist(P[e.lid[0]], P[e.lid.at(-1)]);
    if (wideEye < gap * .16 && s === far) continue; // turned out of sight
    add(s + ' eyebrow', smooth(resample(through(e.brow.map(([a, b]) => [0, 1].map(i => P[a][i] * .6 + P[b][i] * .4))), 2), 3), { kind: 'face' });
    add(s + ' eye', eye(pick(e.lid), pick(e.under), pick(e.iris), closed(s) > .07), { kind: 'face' });
  }
  add('nose', smooth(resample(through(pick(L[Math.abs(turn) < .08 && opt.flipNose ? (far === 'left' ? 'right' : 'left') : far].nose)), 2), 2), { kind: 'face' });
  const glasses = opt.glasses ?? wears(face, eyes, gap), whiskers = opt.moustache ?? hairyLip(face);
  if (glasses) add('glasses', specs(P, eyes, gap, turn), { kind: 'face' });
  if (whiskers) add('moustache', moustache(P), { kind: 'face' });
  const open = dist(P[13], P[14]) > gap * .07;
  const up = through(pick(L.upperLip)), mid = through(open ? pick(L.mouthTop) : L.mouthTop.map((a, i) => { const b = L.mouthBottom.at(-1 - i); return [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2]; }));
  const under = through(pick(L.lowerLip));
  if (whiskers && !open) add('mouth', smooth(resample(under, 2), 2), { kind: 'face' });
  else add('mouth', [...up, ...mid.slice(1, -1).reverse(), ...(open ? through(pick(L.mouthBottom)).reverse().slice(1, -1) : []), ...(open ? under.slice(1) : under.slice(1).reverse())], { kind: 'face' });

  return { glasses, moustache: whiskers, strokes: out, size: tall, eyes: ['left', 'right'].map(s => [...pick(L[s].lid), ...pick(L[s].under)]), skin: head, body };
}

// Glasses: the colouring network has a class for extras. Is there enough of it round the eyes?
function wears({ masks }, eyes, gap) {
  let sum = 0, n = 0;
  for (const c of [eyes.left, eyes.right]) for (let y = -.38; y < .38; y += .02) for (let x = -.38; x < .38; x += .02) {
    if (x * x + y * y > .144) continue;
    const X = (c[0] + x * gap) / K | 0, Y = (c[1] + y * gap) / K | 0;
    sum += masks.extra[Y * MASK + X] || 0; n++;
  }
  return sum / n > .05;
}

// Moustache: is the strip above the lip clearly darker than the cheeks, on both sides, and rough?
// Cautious on purpose: it misses pale ones, and the page has a switch.
function hairyLip({ points: P, grey }) {
  const look = ids => {
    const poly = ids.map(i => P[i]), v = [];
    for (let y = Math.min(...poly.map(p => p[1])) | 0; y < Math.max(...poly.map(p => p[1])); y++)
      for (let x = Math.min(...poly.map(p => p[0])) | 0; x < Math.max(...poly.map(p => p[0])); x++)
        if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && inside(poly, x, y)) v.push(grey[y * SIZE + x]);
    v.sort((a, b) => a - b);
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return { mid: v[v.length >> 1], rough: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) };
  };
  return [[[98, 97, 2, 37, 39, 40, 186, 92, 165], [50, 101, 36, 206, 207, 187]], [[327, 326, 2, 267, 269, 270, 410, 322, 391], [280, 330, 266, 426, 427, 411]]]
    .every(([lip, cheek]) => { const a = look(lip), b = look(cheek); return a.mid < b.mid * .72 && a.rough > b.rough * .7; });
}

// Round spectacles in one go: in from the ear, round one lens, over the nose, round the other, out.
function specs(P, eyes, gap, turn) {
  const across = [(eyes.right[0] - eyes.left[0]) / gap, (eyes.right[1] - eyes.left[1]) / gap], down = [-across[1], across[0]];
  const lens = (c, side) => { // side -1 is the left of the picture
    const w = gap * .37 * Math.max(.45, 1 - Math.max(0, turn * side) * .9), h = gap * .32, out = [];
    for (let k = 0; k <= 40; k++) {
      const a = (side < 0 ? -Math.PI + .35 : -.6) + k / 40 * 2 * Math.PI, sq = v => Math.sign(v) * Math.abs(v) ** .82;
      const x = sq(Math.cos(a)) * w, y = sq(Math.sin(a)) * h + gap * .06;
      out.push([c[0] + across[0] * x + down[0] * y, c[1] + across[1] * x + down[1] * y]);
    }
    return out;
  };
  const a = lens(eyes.left, -1), b = lens(eyes.right, 1);
  // Round the left lens and a bit further, so the wire leaves over the nose.
  const n = 40, start = 0, leave = nearest(a, [eyes.right[0], eyes.right[1] - gap * .5]).i, enter = nearest(b, [eyes.left[0], eyes.left[1] - gap * .5]).i;
  const left = [...a.slice(start, n), ...a.slice(0, leave + 1)], right = [...b.slice(enter, n), ...b.slice(0, enter + 1)], exit = nearest(b, P[356]).i;
  const extra = []; for (let k = enter + 1; k % n !== exit % n; k++) extra.push(b[k % n]);
  const p = left.at(-1), q = right[0], arch = [(p[0] + q[0]) / 2 - down[0] * gap * .05, (p[1] + q[1]) / 2 - down[1] * gap * .05];
  const ear = (from, to) => [from[0] + (to[0] - from[0]) * .75, from[1] + (to[1] - from[1]) * .75];
  return [ear(a[0], P[127]), ...left, arch, ...right, ...extra, b[exit % n], ear(b[exit % n], P[356])];
}

// The barber's-sign shape: two humps under the nose, tips hanging down past the mouth, and an arch back.
function moustache(P) {
  const m = (a, b, t) => [0, 1].map(e => P[a][e] + (P[b][e] - P[a][e]) * t), lip = [0, 1].map(e => P[17][e] - P[0][e]);
  const down = (p, t) => [p[0] + lip[0] * t, p[1] + lip[1] * t], tipL = down(m(13, 61, 1.42), .55), tipR = down(m(13, 291, 1.42), .55);
  return through([down(m(13, 14, .5), -.2), down(m(13, 61, .8), .12), tipL, down(m(61, 129, .25), 0), m(97, 37, .08), m(2, 0, .5),
    m(326, 267, .08), down(m(291, 358, .25), 0), tipR, down(m(13, 291, .8), .12), down(m(13, 14, .5), -.2)]);
}

// Two or three lines that follow the hair. The grain of the hair is the direction
// in which the picture changes least.
function strands({ grey, masks }, size, keepOff, most) {
  const N = MASK, g = new Float32Array(N * N), xx = new Float32Array(N * N), xy = new Float32Array(N * N), yy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * 2 * SIZE + x * 2; g[y * N + x] = (grey[i] + grey[i + 1] + grey[i + SIZE] + grey[i + SIZE + 1]) / 4; }
  const soft = blur(g, N, N, size / 190), wide = blur(g, N, N, size / 40), hair = blur(masks.hair, N, N, size / 60);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const i = y * N + x, a = soft[i + 1] - soft[i - 1], b = soft[i + N] - soft[i - N];
    xx[i] = a * a; xy[i] = a * b; yy[i] = b * b;
  }
  const [A, B, C] = [xx, xy, yy].map(f => blur(f, N, N, size / 55));
  const flow = (x, y) => {
    const i = Math.round(y / K) * N + Math.round(x / K);
    if (!(hair[i] > .72)) return null;
    const t = Math.atan2(2 * B[i], A[i] - C[i]) / 2 + Math.PI / 2, sum = A[i] + C[i];
    return { d: [Math.cos(t), Math.sin(t)], sure: Math.hypot(A[i] - C[i], 2 * B[i]) / (sum + 1e-3), line: Math.abs(soft[i] - wide[i]) };
  };
  const trace = (x, y) => {
    let score = 0; const ends = [[], []];
    for (const e of [0, 1]) {
      let p = [x, y], last = null;
      for (let k = 0; k < size * .32; k++) {
        const f = flow(...p);
        if (!f || f.sure < .25) break;
        const s = last ? Math.sign(f.d[0] * last[0] + f.d[1] * last[1]) || 1 : e ? 1 : -1;
        last = [f.d[0] * s, f.d[1] * s];
        p = [p[0] + last[0] * 2, p[1] + last[1] * 2];
        ends[e].push(p); score += f.sure * (6 + f.line);
      }
    }
    return { pts: [...ends[0].reverse(), [x, y], ...ends[1]], score };
  };
  const found = [], away = size * .075;
  for (let y = 4; y < SIZE; y += 7) for (let x = 4; x < SIZE; x += 7) if (flow(x, y)) { const t = trace(x, y); if (length(t.pts) > size * .22) found.push(t); }
  found.sort((a, b) => b.score - a.score);
  const out = [], off = keepOff.slice();
  for (const f of found) {
    if (out.length >= most) break;
    let run = [], best = [];
    for (const p of f.pts) { if (off.every(o => nearest(o, p).d > away)) run.push(p); else run = []; if (run.length > best.length) best = run.slice(); }
    if (length(best) < size * .2) continue;
    const line = smooth(best, 4); out.push(line); off.push(line);
  }
  return out;
}

// Runs of a closed curve where keep() holds, longest gaps respected.
function runs(loop, keep) {
  const n = loop.length, ok = loop.map(keep), first = ok.indexOf(false), out = [];
  if (first < 0) return [[...loop, loop[0]]];
  let run = [];
  for (let k = 0; k <= n; k++) {
    const i = (first + k) % n;
    if (ok[i] && k < n) run.push(loop[i]); else { if (run.length > 1) out.push(run); run = []; }
  }
  return out;
}

// One line for the whole eye: along the top lid, once round the iris, on to the corner, back underneath.
function eye(lid, under, iris, open) {
  const top = through(lid, 1), bottom = through(under, 1);
  if (!open) return top;
  const [c, ...ring] = iris, r = ring.reduce((s, p) => s + dist(p, c), 0) / 4;
  const drop = nearest(top, [c[0], c[1] - r]).i, p = top[drop], way = Math.sign(top.at(-1)[0] - top[0][0]);
  const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]), loop = [];
  for (let k = 1; k < 24; k++) { const a = a0 + way * k / 24 * 2 * Math.PI; loop.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return [...top.slice(0, drop), ...loop, ...top.slice(drop), ...bottom.slice(1)];
}
