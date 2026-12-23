// The bending guide: a small PDF writer, then the pages.
import { tool } from './wire.js';
export const PAPER = { a4: { w: 210, h: 297 }, letter: { w: 215.9, h: 279.4 } };
const K = 72 / 25.4, n = v => (v * K).toFixed(2), esc = s => s.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
const INK = '0.08 0.16 0.17', COPPER = '0.76 0.33 0.12', DEEP = '0.13 0.42 0.46', PALE = '0.82 0.85 0.85';

class Page { // millimetres, y grows downwards
  constructor({ w, h }) { this.w = w; this.h = h; this.o = ['1 J 1 j']; }
  put(...s) { this.o.push(...s); return this; }
  text(x, y, size, s, { bold, col = INK, mid } = {}) {
    if (mid) x -= s.length * size * .53 / K / 2;
    return this.put(`${col} rg BT /${bold ? 'B' : 'F'} ${size} Tf ${n(x)} ${n(this.h - y)} Td (${esc(s)}) Tj ET`);
  }
  line(P, w, col = INK, dash = '') { return this.put(`${n(w)} w ${col} RG [${dash}] 0 d`, P.map(([x, y], i) => `${n(x)} ${n(this.h - y)} ${i ? 'l' : 'm'}`).join(' ') + ' S'); }
  dot(x, y, r, col) {
    const c = r * .5523, a = (...v) => v.map((q, i) => n(i % 2 ? this.h - q : q)).join(' ');
    return this.put(`${col} rg ${a(x + r, y)} m ${a(x + r, y + c, x + c, y + r, x, y + r)} c ${a(x - c, y + r, x - r, y + c, x - r, y)} c ${a(x - r, y - c, x - c, y - r, x, y - r)} c ${a(x + c, y - r, x + r, y - c, x + r, y)} c f`);
  }
  fill(P, col) { return this.put(`${col} rg ${P.map(([x, y], i) => `${n(x)} ${n(this.h - y)} ${i ? 'l' : 'm'}`).join(' ')} h f`); }
}

const cm = v => (v / 10).toFixed(1).replace(/\.0$/, '') + ' cm';
const cap = s => s[0].toUpperCase() + s.slice(1);
export const stageName = g => cap(g.names.length > 2 ? g.names.slice(0, -1).join(', ') + ' and ' + g.names.at(-1) : g.names.join(' and '));

// The wire between two lengths, with a gap wherever it dives under a later part.
function pieces(W, a, b, gap, upto = Infinity) {
  const holes = W.crossings.filter(c => c.over < upto).map(c => c.under), out = [];
  let run = [];
  for (let i = 0; i < W.pts.length; i++) {
    const s = W.s[i];
    if (s < a - .5 || s > b + .5 || holes.some(h => Math.abs(h - s) < gap)) { if (run.length > 1) out.push(run); run = []; } else run.push(W.pts[i]);
  }
  if (run.length > 1) out.push(run);
  return out;
}
const spot = (W, s) => { let i = 0; while (i < W.s.length - 2 && W.s[i] < s) i++; const p = W.pts[Math.max(0, i - 1)], q = W.pts[Math.min(W.pts.length - 1, i + 1)], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p: W.pts[i], u: [(q[0] - p[0]) / d, (q[1] - p[1]) / d] }; };

// Number tags go next to the wire, wherever there is most room.
function tags(W) {
  const put = [0, W.length].map(s => ({ q: [spot(W, s).p[0], spot(W, s).p[1] + 4] }));
  W.stages.forEach((g, i) => {
    let best = null;
    for (const at of [.02, .15, .3, .5]) {
      const { p } = spot(W, g.a + (g.b - g.a) * at);
      for (let k = 0; k < 16; k++) for (const r of [5.5, 7.5, 10]) {
        const q = [p[0] + Math.cos(k / 8 * Math.PI) * r, p[1] + Math.sin(k / 8 * Math.PI) * r];
        if (Math.abs(q[0]) > W.w / 2 || Math.abs(q[1]) > W.h / 2) continue;
        let free = 99; for (let j = 0; j < W.pts.length; j += 2) free = Math.min(free, Math.hypot(W.pts[j][0] - q[0], W.pts[j][1] - q[1]));
        for (const t of put) free = Math.min(free, Math.hypot(t.q[0] - q[0], t.q[1] - q[1]) - 3);
        const score = Math.min(free, 5) - r * .12 - at * 1.5;
        if (!best || score > best.score) best = { score, q, p, i };
      }
    }
    put.push(best);
  });
  return put.slice(2);
}

export function guidePDF(W, { paper = 'a4', title = '' } = {}) {
  const size = PAPER[paper], pages = [], tint = i => i % 2 ? DEEP : COPPER;
  const page = () => { const p = new Page(size); pages.push(p); return p; };

  // 1. What to do
  const g = page(); let y = 27;
  g.text(16, y, 27, 'Wire You Like This', { bold: true }); y += 8;
  g.text(16, y, 11.5, `${title ? title + ', in' : 'A portrait in'} one piece of wire: ${cm(W.length)} long, ${W.bends} bends, ${W.stages.length} steps.`); y += 13;
  const say = (head, lines) => { g.text(16, y, 11.5, head, { bold: true }); y += 5.6; for (const l of lines) { g.text(16, y, 10, l); y += 5; } y += 3.4; };
  say('You need', [
    `Soft aluminium craft wire, ${W.dia} mm thick. Cut ${cm(Math.ceil((W.length * 1.04 + 60) / 50) * 50)}, which leaves a little spare.`,
    'Round-nose pliers for the tight bends. Wear glasses: cut ends can spring.',
    'Something round for the wide bends: a pencil, a battery, a broom handle.']);
  say('How to bend it', [
    `Print at 100% (not "fit to page"). ${W.sheets > 1 ? 'Trim the four sheets to the corner marks and tape them together.' : 'Check the bar at the bottom of the template with a ruler.'}`,
    'Start at 1. Lay the wire on the line and bend it to match, a few centimetres at a time.',
    'Work forwards only. Keep the finished part flat on the paper and let the rest stick out.',
    'Where the line has a gap, the wire crosses itself. The new part always goes on top.',
    'Wire springs back, so bend a touch too far. If a bend is wrong, straighten it with your fingers.',
    'Hang it on two small nails, 3 to 5 mm off the wall, with a lamp to one side for the shadow.']);
  g.text(16, y, 11.5, 'The steps (left and right as you look at it)', { bold: true }); y += 6;
  const row = (a, col) => { [16, 25, 104, 126, 143].forEach((x, i) => g.text(x, y, 9, a[i], { col, bold: i === 0 })); y += 4.9; };
  row(['', 'You are making', 'Wire used', 'Bends', 'Tightest bend'], DEEP); y += 1;
  g.line([[16, y - 4], [size.w - 16, y - 4]], .2, PALE);
  W.stages.forEach((s, i) => row([String(i + 1), stageName(s).slice(0, 48), cm(s.b), String(s.bends), s.tightest > 90 ? 'almost straight' : tool(s.tightest)]));
  y += 4;
  if (y < size.h - 12) g.text(16, y, 9, 'This guide came out of a computer simulation. If you bend one, please share a photo of the real thing.', { col: DEEP });

  // 2. The template, at full size
  const T = tags(W), mx = (size.w - W.w / W.sheets) / 2, my = 17;
  for (let r = 0; r < W.sheets; r++) for (let c = 0; c < W.sheets; c++) {
    const q = page(), tw = W.w / W.sheets, th = W.h / W.sheets, ox = mx - c * tw + W.w / 2, oy = my - r * th + W.h / 2, at = ([x, y]) => [x + ox, y + oy];
    q.text(mx, 11, 10, W.sheets > 1 ? `Template, sheet ${r * 2 + c + 1} of 4 (${r ? 'bottom' : 'top'} ${c ? 'right' : 'left'})` : 'Template, full size', { bold: true });
    if (W.sheets > 1) {
      q.put(`q ${n(mx - 4)} ${n(size.h - my - th - 4)} ${n(tw + 8)} ${n(th + 8)} re W n`);
    }
    W.stages.forEach((s, i) => {
      for (const p of pieces(W, s.a, s.b, W.dia * 1.15)) q.line(p.map(at), W.dia, i % 2 ? '0.72 0.86 0.88' : '0.97 0.80 0.68');
      for (const p of pieces(W, s.a, s.b, W.dia * 1.15)) q.line(p.map(at), .3, tint(i));
    });
    // Arrows every few centimetres, so nobody loses the way.
    for (let s = 22; s < W.length - 10; s += 45) {
      const { p, u } = spot(W, s), [x, y] = at(p), k = W.dia * .9;
      q.fill([[x + u[0] * k * 1.4, y + u[1] * k * 1.4], [x - u[0] * k - u[1] * k, y - u[1] * k + u[0] * k], [x - u[0] * k + u[1] * k, y - u[1] * k - u[0] * k]], INK);
    }
    for (const t of T) {
      const [x, y] = at(t.q), s = String(t.i + 1);
      q.line([at(t.p), at(t.q)], .2, tint(t.i)); q.dot(x, y, 2.9, tint(t.i)); q.text(x, y + 1.15, 9, s, { bold: true, col: '1 1 1', mid: true });
    }
    for (const [s, w] of [[0, 'START'], [W.length, 'END']]) { const { p } = spot(W, s), [x, y] = at(p); q.dot(x, y, 1.3, INK); q.text(x, y + 5.2, 7.5, w, { bold: true, mid: true }); }
    if (W.sheets > 1) {
      q.put('Q');
      for (const [x, y, a, b] of [[mx, my, -1, -1], [mx + tw, my, 1, -1], [mx, my + th, -1, 1], [mx + tw, my + th, 1, 1]]) { q.line([[x + a * 1.5, y], [x + a * 7, y]], .2); q.line([[x, y + b * 1.5], [x, y + b * 4.5]], .2); }
    }
    const by = size.h - 11;
    q.line([[mx + 12, by], [mx + 62, by]], .4); for (const x of [12, 62]) q.line([[mx + x, by - 1.6], [mx + x, by + 1.6]], .4);
    q.text(mx + 66, by + 1.2, 9, 'must be exactly 50 mm. If not, print again at 100%.');
  }

  // 3. The same thing, one step at a time
  const cols = 3, rows = W.stages.length > 12 ? 5 : 4, per = cols * rows, bw = (size.w - 32) / cols, bh = (size.h - 40) / rows;
  W.stages.forEach((s, i) => {
    const k = i % per, q = k ? pages.at(-1) : page();
    if (!k) q.text(16, 16, 13, 'Step by step', { bold: true });
    const bx = 16 + (k % cols) * bw, by = 22 + Math.floor(k / cols) * bh, z = Math.min((bw - 8) / W.w, (bh - 17) / W.h), at = ([x, y]) => [bx + bw / 2 + x * z, by + 8 + (bh - 17) / 2 + y * z];
    q.text(bx + 2, by + 5, 11, String(i + 1), { bold: true, col: tint(i) }); q.text(bx + 9, by + 5, 8, stageName(s).slice(0, 34));
    for (const p of pieces(W, 0, s.a, 2.2 * W.dia, s.b)) q.line(p.map(at), .45, '0.62 0.68 0.69');
    for (const p of pieces(W, s.a, s.b, 2.2 * W.dia, s.b)) q.line(p.map(at), .95, tint(i));
    const { p, u } = spot(W, s.b), far = 16; // the loose end
    if (i < W.stages.length - 1) q.line([at(p), at([p[0] + u[0] * far * W.sheets, p[1] + u[1] * far * W.sheets])], .45, tint(i), '3 3');
    q.dot(...at(p), 1, tint(i));
  });
  pages.forEach((q, i) => q.text(size.w - 24, size.h - 6, 8, `${i + 1} / ${pages.length}`, { col: DEEP }));

  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  pages.forEach((q, i) => {
    const body = q.o.join('\n');
    obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(q.w)} ${n(q.h)}] /Resources << /Font << /F 3 0 R /B 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n'; const off = [];
  obj.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  return out + `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}

export function toSVG(W) {
  const f = v => +v.toFixed(3);
  let d = '';
  for (const a of W.arcs) {
    const h = a.h + a.turn, k = a.k, q = Math.abs(k) < 1e-6 ? [a.p[0] + Math.cos(a.h) * a.len, a.p[1] + Math.sin(a.h) * a.len] : [a.p[0] + (Math.sin(h) - Math.sin(a.h)) / k, a.p[1] - (Math.cos(h) - Math.cos(a.h)) / k];
    d += (d ? '' : `M${f(a.p[0])} ${f(a.p[1])}`) + (Math.abs(k) < 1e-5 ? `L${f(q[0])} ${f(q[1])}` : `A${f(1 / Math.abs(k))} ${f(1 / Math.abs(k))} 0 ${Math.abs(a.turn) > Math.PI ? 1 : 0} ${a.turn > 0 ? 1 : 0} ${f(q[0])} ${f(q[1])}`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W.w}mm" height="${W.h}mm" viewBox="${-W.w / 2} ${-W.h / 2} ${W.w} ${W.h}"><path d="${d}" fill="none" stroke="#b4551f" stroke-width="${W.dia}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
