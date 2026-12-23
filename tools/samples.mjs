// Bakes the sample portraits into src/samples.json, so they show at once, without the face finder.
// node tools/samples.mjs   (needs playwright; reads photos/*.jpg and photos/list.json)
import { createRequire } from 'module'; import { readFileSync, writeFileSync, existsSync } from 'fs'; import http from 'http';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), root = new URL('..', import.meta.url).pathname;
const srv = http.createServer((q, r) => { const f = root + q.url.split('?')[0]; if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(''); } if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('js') ? 'text/javascript' : 'image/jpeg' }); r.end(readFileSync(f)); }).listen(8199);
const b = await chromium.launch(), p = await b.newPage(); await p.goto('http://localhost:8199/');
const out = [];
for (const s of JSON.parse(readFileSync(root + 'photos/list.json'))) out.push(await p.evaluate(async s => {
  const { findFace } = await import('/src/face.js'), { findStrokes } = await import('/src/strokes.js');
  const im = new Image(); im.src = '/photos/' + s.file; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
  const f = await findFace(c, '/vendor/models.js'), r = findStrokes(f, s.options || {}), flat = P => P.flat().map(v => Math.round(v * 10) / 10);
  const small = document.createElement('canvas'); small.width = small.height = 400; const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(f.print, 0, 0, 400, 400);
  const z = Math.max(1.05, .62 / f.face.h), at = v => Math.max(0, Math.min(100, (v * z - .5) / (z - 1) * 100));
  return { name: s.name, photo: small.toDataURL('image/jpeg', .82), crop: { zoom: Math.round(z * 100), x: +at(f.face.x).toFixed(1), y: +at(f.face.y - .02).toFixed(1) },
    strokes: { glasses: r.glasses, moustache: r.moustache, size: r.size, eyes: r.eyes.map(flat), skin: flat(r.skin.filter((_, i) => i % 3 === 0)), strokes: r.strokes.map(q => [q.name, q.kind, q.tail || '', flat(q.pts)]) } };
}, s));
writeFileSync(root + 'src/samples.json', JSON.stringify(out));
console.log(out.length, 'samples', (JSON.stringify(out).length / 1024).toFixed(0) + ' KB');
await b.close(); srv.close();
