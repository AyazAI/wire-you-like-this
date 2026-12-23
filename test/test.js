// node test/test.js   Checks the wire and the printed guide. The PDF check needs pdftoppm.
import { readFileSync, writeFileSync, mkdtempSync } from 'fs'; import { tmpdir } from 'os'; import { execFileSync } from 'child_process'; import { join } from 'path';
import { findRoute, prices } from '../src/route.js'; import { makeWire, SIZES } from '../src/wire.js'; import { guidePDF, toSVG, PAPER } from '../src/guide.js'; import { along } from '../src/bend.js';
const pairs = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
const samples = JSON.parse(readFileSync(new URL('../src/samples.json', import.meta.url))).map(s => ({ name: s.name, S: { ...s.strokes, strokes: s.strokes.strokes.map(([name, kind, tail, p]) => ({ name, kind, tail, pts: pairs(p) })), eyes: s.strokes.eyes.map(pairs), skin: pairs(s.strokes.skin) } }));
let bad = 0; const check = (name, ok, say = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, say); };
const near = (P, q) => { let d = 1e9; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], u = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2 || 1))); d = Math.min(d, Math.hypot(a[0] + u[0] * t - q[0], a[1] + u[1] * t - q[1])); } return d; };

// 1. Is the order really the cheapest? Price every way through 6 lines and compare.
{
  let worst = 0;
  for (const { S } of samples) {
    const six = S.strokes.slice(-6), { ways, cost, V, loose } = prices(six, S), best = findRoute({ ...S, strokes: six });
    let low = Infinity;
    const go = (used, last, sum) => {
      if (used === 63) { low = Math.min(low, sum + (ways[last].endTail ? 0 : loose)); return; }
      for (let v = 0; v < V; v++) if (!(used & 1 << ways[v].i)) go(used | 1 << ways[v].i, v, last < 0 ? (ways[v].startTail ? 0 : loose) : sum + cost[last * V + v]);
    };
    go(0, -1, 0); worst = Math.max(worst, Math.abs(low - best.cost));
  }
  check(`route is the cheapest of all 46,080 ways through 6 lines, on ${samples.length} faces`, worst < .01, worst.toFixed(4));
}

// 2. The wire itself
const report = [], before = bad;
for (const { name, S } of samples) {
  const R = findRoute(S);
  for (const size of ['one', 'four']) for (const simple of [0, .3, .6, 1]) {
    const W = makeWire(R, { size, simple }), Z = SIZES[size], id = `${name}, ${size}, ${simple}`;
    let gap = 0, kink = 0, sharp = 0, out = 0, stray = 0;
    W.arcs.forEach((a, i) => { const b = W.arcs[i + 1]; if (Math.abs(a.k) > 1 / (Z.tight * .8)) sharp += a.len; if (!b) return; const e = along(a, a.len); gap = Math.max(gap, Math.hypot(e[0] - b.p[0], e[1] - b.p[1])); const d = a.h + a.turn - b.h; kink = Math.max(kink, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); });
    for (const [x, y] of W.pts) out = Math.max(out, Math.abs(x) - Z.w / 2, Math.abs(y) - Z.h / 2);
    const D = R.pts.map(([x, y]) => [(x - W.centre[0]) * W.scale, (y - W.centre[1]) * W.scale]), off = W.pts.filter((_, i) => i % 7 === 0).map(p => near(D, p)).sort((a, b) => a - b);
    stray = off[Math.floor(off.length * .95)];
    // every crossing, the slow way
    let n = 0; const P = W.pts; for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < i; j++) { if (W.s[i] - W.s[j] < 4) continue; const c = (a, b, q) => Math.sign((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])); if (c(P[i], P[i + 1], P[j]) * c(P[i], P[i + 1], P[j + 1]) < 0 && c(P[j], P[j + 1], P[i]) * c(P[j], P[j + 1], P[i + 1]) < 0) n++; }
    report.push({ size, simple, bends: W.bends, length: W.length, stray, sharp: sharp / W.length });
    if (gap > .05 || kink > .03 || out > 4 || Math.abs(n - W.crossings.length) > 1 || sharp / W.length > .03) check(id, false, `gap ${gap.toFixed(3)} mm, kink ${(kink * 57.3).toFixed(1)} deg, over the edge ${out.toFixed(1)} mm, crossings ${W.crossings.length} (slow count ${n}), too sharp ${(sharp / W.length * 100).toFixed(1)}%`);
  }
}
check(`${report.length} wires checked: one piece, no kinks, fit the sheet, bends not too tight, all crossings found`, bad === before);
const mid = (a, f) => { const v = a.map(f).sort((x, y) => x - y); return v[v.length >> 1]; };
for (const size of ['one', 'four']) for (const simple of [0, .3, .6, 1]) { const r = report.filter(q => q.size === size && q.simple === simple); console.log(`     ${size} sheet, simplify ${simple}: typical ${mid(r, q => q.bends)} bends, ${(mid(r, q => q.length) / 1000).toFixed(1)} m, 95% of the wire within ${mid(r, q => q.stray).toFixed(1)} mm of the drawing`); }

// 3. The printed template, read back from the PDF
const dir = mkdtempSync(join(tmpdir(), 'wire-'));
for (const paper of ['a4', 'letter']) for (const size of ['one', 'four']) {
  const W = makeWire(findRoute(samples[1].S), { size }), f = join(dir, 'g.pdf'); writeFileSync(f, guidePDF(W, { paper }), 'latin1');
  const dpi = 127, k = dpi / 25.4, Pw = PAPER[paper].w; let hit = 0, all = 0, bar = 0; // 5 pixels per mm
  for (let sheet = 0; sheet < W.sheets ** 2; sheet++) {
    const b = execFileSync('pdftoppm', ['-r', dpi, '-gray', '-f', 2 + sheet, '-l', 2 + sheet, f], { maxBuffer: 1e8 }), head = b.subarray(0, 20).toString('latin1').match(/^P5\s(\d+) (\d+)\s255\s/), [w, h] = [+head[1], +head[2]], px = b.subarray(head[0].length);
    const c = sheet % W.sheets, r = Math.floor(sheet / W.sheets), tw = W.w / W.sheets, th = W.h / W.sheets, mx = (Pw - tw) / 2;
    for (const [i, p] of W.pts.entries()) {
      if (W.crossings.some(q => Math.abs(q.under - W.s[i]) < W.dia * 2)) continue;
      const x = p[0] + W.w / 2 - c * tw, y = p[1] + W.h / 2 - r * th; if (x < 1 || y < 1 || x > tw - 1 || y > th - 1) continue;
      let dark = 255; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) dark = Math.min(dark, px[(Math.round((y + 17) * k) + v) * w + Math.round((x + mx) * k) + u] ?? 255);
      all++; if (dark < 175) hit++;
    }
    const row = Math.round((PAPER[paper].h - 11) * k); let run = 0; for (let x = 0; x < w; x++) { if (px[row * w + x] < 128) run++; else { bar = Math.max(bar, run); run = 0; } }
  }
  check(`template on ${paper}, ${size} sheet: the line is where the wire is, bar is 50 mm`, hit / all > .995 && Math.abs(bar / k - 50) < .8, `${(hit / all * 100).toFixed(1)}% of ${all} points, bar ${(bar / k).toFixed(1)} mm`);
}

// 4. The SVG ends where the wire ends
{ const W = makeWire(findRoute(samples[2].S)), d = toSVG(W).match(/ d="([^"]+)/)[1], e = d.match(/([-\d.]+) ([-\d.]+)$/).slice(1).map(Number); check('SVG ends where the wire ends', Math.hypot(e[0] - W.pts.at(-1)[0], e[1] - W.pts.at(-1)[1]) < .05); }
process.exit(bad ? 1 : 0);
