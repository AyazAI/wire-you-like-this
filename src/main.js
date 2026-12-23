import { findFace } from './face.js';
import { findStrokes } from './strokes.js';
import { findRoute } from './route.js';
import { makeWire } from './wire.js';
import { guidePDF, toSVG } from './guide.js';
import { makeScene } from './scene.js';
import SAMPLES from './samples.json';

const $ = id => document.getElementById(id), canvas = $('wall'), S = makeScene(canvas);
const now = { sample: null, photo: null, face: null, strokes: null, route: null, wire: null, title: '', t: 1 };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const choice = name => document.querySelector(`input[name=${name}]:checked`).value;
let playing = 0, job = 0;

function busy(text) { $('busy').hidden = !text; $('busy').textContent = text || ''; }
const breathe = () => new Promise(ok => setTimeout(ok, 30));

function layout() {
  const w = innerWidth, h = innerHeight, small = w <= 860;
  S.resize(small ? { x: 8, y: 50, w: w - 16, h: h * .54 - 104 } : { x: 20, y: 84, w: w - 396, h: h - 160 });
  S.render();
}

// Everything after the lines are known: join them, bend them, hang them up.
function hang(play) {
  now.route = findRoute(now.strokes);
  bend(play);
}
function bend(play) {
  now.wire = makeWire(now.route, { size: choice('size'), simple: 1 - $('simple').value / 100 });
  S.setWire(now.wire);
  $('stats').textContent = `${now.wire.bends} bends, ${(now.wire.length / 1000).toFixed(1)} m of wire`;
  $('simple').setAttribute('aria-valuetext', `${now.wire.bends} bends`);
  if (play && !still) start(); else { playing = 0; show(1); }
}
function show(t) { now.t = t; $('scrub').value = Math.round(t * 1000); S.draw(t); S.render(); }

const SECONDS = 8;
const pace = q => q < .5 ? 2 * q * q * .35 + q * .65 : 1 - (2 * (1 - q) ** 2 * .35 + (1 - q) * .65);
function start() {
  const id = ++playing || (playing = 1), t0 = performance.now();
  const tick = t => {
    if (playing !== id) return;
    const q = Math.min(1, (t - t0) / 1000 / SECONDS);
    show(pace(Math.max(0, q)));
    if (q < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function useSample(i, play = true) {
  const s = SAMPLES[i], id = ++job;
  const img = new Image(); img.src = s.photo; await img.decode();
  if (id !== job) return;
  const c = document.createElement('canvas'); c.width = c.height = img.width; c.getContext('2d').drawImage(img, 0, 0);
  Object.assign(now, { sample: i, photo: c, face: null, title: s.name, strokes: { ...s.strokes, strokes: s.strokes.strokes.map(([name, kind, tail, p]) => ({ name, kind, tail, pts: pairs(p) })), eyes: s.strokes.eyes.map(pairs), skin: pairs(s.strokes.skin) } });
  $('glasses').checked = s.strokes.glasses; $('moustache').checked = s.strokes.moustache;
  [...$('faces').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  S.photo($('photo').checked ? c : null);
  busy(); hang(play);
}
const pairs = a => { const out = []; for (let i = 0; i < a.length; i += 2) out.push([a[i], a[i + 1]]); return out; };

async function useFile(file) {
  if (!file) return;
  const id = ++job;
  playing = 0;
  busy('Looking for a face. The first time takes a while.'); await breathe();
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const face = await findFace(c);
    if (id !== job) return;
    if (!face) { busy('No face found. Try a photo where the face is bigger and looks at the camera.'); setTimeout(() => id === job && busy(), 5000); return; }
    Object.assign(now, { sample: null, face, photo: face.print, title: '', strokes: findStrokes(face) });
    $('glasses').checked = now.strokes.glasses; $('moustache').checked = now.strokes.moustache;
    [...$('faces').children].forEach(b => b.setAttribute('aria-pressed', false));
    S.photo($('photo').checked ? face.print : null);
    busy(); hang(true);
  } catch (e) {
    console.error(e);
    if (id === job) { busy(e.name === 'InvalidStateError' ? 'This picture could not be opened. Try a JPG or PNG.' : 'Something went wrong while looking at the photo. Try again.'); setTimeout(() => id === job && busy(), 6000); }
  }
}

// Glasses and moustache switches need the face itself, so a sample gets looked at properly first.
async function redraw() {
  const id = ++job, opt = { glasses: $('glasses').checked, moustache: $('moustache').checked };
  try {
    if (!now.face) { // the sample's own crop is enough
      busy('Looking at the photo. The first time takes a while.'); await breathe(); const f = await findFace(now.photo); if (id !== job) return; if (!f) throw new Error('no face'); now.face = f; }
    now.strokes = findStrokes(now.face, opt); busy(); hang(false);
  } catch (e) { console.error(e); busy('That did not work on this photo.'); setTimeout(() => id === job && busy(), 4000); }
}

const slug = () => (now.title || 'my face').toLowerCase().replace(/[^a-z]+/g, '-');
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

$('file').onchange = e => { useFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); useFile(e.dataTransfer.files[0]); });
addEventListener('paste', e => { const f = [...e.clipboardData.files][0]; if (f) useFile(f); });
let wait; $('simple').oninput = () => { clearTimeout(wait); wait = setTimeout(() => bend(false), 40); };
$('glasses').onchange = $('moustache').onchange = redraw;
$('photo').onchange = () => { S.photo($('photo').checked ? now.photo : null); S.render(); };
for (const r of document.querySelectorAll('input[name=metal]')) r.onchange = () => { S.metal(choice('metal')); S.render(); };
for (const r of document.querySelectorAll('input[name=size]')) r.onchange = () => bend(false);
$('again').onclick = start;
$('scrub').oninput = e => { playing = 0; show(e.target.value / 1000); };
$('print').onclick = () => save(new Blob([guidePDF(now.wire, { paper: choice('paper'), title: now.title })], { type: 'application/pdf' }), `wire-guide-${slug()}.pdf`);
$('svg').onclick = () => save(new Blob([toSVG(now.wire)], { type: 'image/svg+xml' }), `wire-${slug()}.svg`);

// Pictures and videos are drawn on their own square, without the panel in the way.
async function studio(work) {
  playing = 0;
  const px = 1080, r = S.gl.getPixelRatio(), back = { ...S.view };
  canvas.style.cssText = `width:${px}px;height:${px}px`;
  S.gl.setPixelRatio(1); S.gl.setSize(px, px, false);
  Object.assign(S.view, { az: 0, el: 0, zoom: 1 });
  S.fit({ x: px * .04, y: px * .05, w: px * .92, h: px * .9 });
  try { await work(); } finally { canvas.style.cssText = ''; S.gl.setPixelRatio(r); Object.assign(S.view, back); layout(); show(1); }
}
$('png').onclick = () => studio(async () => { S.draw(1); S.render(); save(await new Promise(ok => canvas.toBlob(ok)), `wire-${slug()}.png`); });
$('clip').onclick = async () => {
  const type = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t));
  if (!type || !canvas.captureStream) { busy('This browser cannot record video. Try Chrome.'); setTimeout(busy, 4000); return; }
  $('clip').disabled = true;
  busy('Filming, about 11 seconds.');
  await studio(async () => {
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 }), bits = [];
    rec.ondataavailable = e => bits.push(e.data);
    const done = new Promise(ok => rec.onstop = ok), t0 = performance.now();
    S.draw(0); S.render(); rec.start();
    await new Promise(ok => { const tick = () => { const s = (performance.now() - t0) / 1000; S.draw(pace(Math.min(1, Math.max(0, (s - .4) / SECONDS)))); S.render(); s < SECONDS + 2.6 ? requestAnimationFrame(tick) : ok(); }; tick(); });
    rec.stop(); await done;
    save(new Blob(bits, { type }), `wire-${slug()}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
  });
  busy(); $('clip').disabled = false;
};

// Drag to look from the side, scroll or pinch to get closer.
const hands = new Map(); let gap = 0;
canvas.onpointerdown = e => { hands.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); gap = 0; };
canvas.onpointerup = canvas.onpointercancel = e => { hands.delete(e.pointerId); gap = 0; };
canvas.onpointermove = e => {
  const p = hands.get(e.pointerId); if (!p) return;
  hands.set(e.pointerId, [e.clientX, e.clientY]);
  if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) S.view.zoom = Math.min(4, Math.max(.6, S.view.zoom * d / gap)); gap = d; }
  else { S.view.az = Math.max(-1.25, Math.min(1.25, S.view.az - (e.clientX - p[0]) * .005)); S.view.el = Math.max(-.8, Math.min(.9, S.view.el + (e.clientY - p[1]) * .005)); }
  S.place(); S.render();
};
canvas.addEventListener('wheel', e => { e.preventDefault(); S.view.zoom = Math.min(4, Math.max(.6, S.view.zoom * Math.exp(-e.deltaY * .0012))); S.place(); S.render(); }, { passive: false });
canvas.ondblclick = () => { Object.assign(S.view, { az: 0, el: 0, zoom: 1 }); S.place(); S.render(); };

SAMPLES.forEach((s, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.title = s.name; b.setAttribute('aria-label', s.name);
  const f = s.crop; b.style.backgroundImage = `url(${s.photo})`; b.style.backgroundSize = `${f.zoom}%`; b.style.backgroundPosition = `${f.x}% ${f.y}%`;
  b.onclick = () => useSample(i); $('faces').append(b);
});
if (/US|CA|MX|PH/.test((navigator.language || '').split('-')[1] || '')) document.querySelector('input[value=letter]').checked = true;
S.metal('copper');
addEventListener('resize', layout);
layout();
useSample(0, !location.hash.includes('still')).then(() => document.documentElement.dataset.ready = 1);
if (location.hash.includes('film')) window.wire = { S, now, useSample, show, bend, pace, layout, findRoute, makeWire };
