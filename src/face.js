// Finds the face and its parts in a photo, on this device.
// Two small neural networks by Google (MediaPipe) do the looking:
// one places 478 points on the face, the other colours in hair, skin, neck and clothes.
export const SIZE = 512, MASK = 256;

let ready;
const unzip = async b64 => new Uint8Array(await new Response(
  new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

function load(url) {
  return ready ||= new Promise((ok, no) => {
    if (window.WIRE_MODELS) return ok();
    const s = document.createElement('script');
    s.src = url; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + url));
    document.head.append(s);
  }).then(async () => {
    const M = window.WIRE_MODELS, blob = (d, type) => URL.createObjectURL(new Blob([d], { type }));
    const files = { wasmLoaderPath: blob(M.loader, 'text/javascript'), wasmBinaryPath: blob(await unzip(M.wasm), 'application/wasm') };
    const face = await M.vision.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: await unzip(M.face), delegate: 'CPU' },
      minFaceDetectionConfidence: .3, minFacePresenceConfidence: .3 });
    const parts = await M.vision.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: await unzip(M.segments), delegate: 'CPU' },
      outputCategoryMask: false, outputConfidenceMasks: true });
    M.wasm = M.face = M.segments = null;
    return { face, parts };
  }).catch(e => { ready = null; throw e; });
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
const box = P => {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const [x, y] of P) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return { x: (a + c) / 2, y: (b + d) / 2, w: c - a, h: d - b };
};

// Look at one square of the photo. Returns points in photo pixels, or null.
function look(model, img, x, y, s) {
  const g = canvas(384, 384);
  g.fillStyle = '#888'; g.fillRect(0, 0, 384, 384);
  const k = 384 / s;
  g.drawImage(img, (0 - x) * k, (0 - y) * k, img.width * k, img.height * k);
  const f = model.detect(g.canvas).faceLandmarks[0];
  return f && f.map(p => [x + p.x * s, y + p.y * s]);
}

export async function findFace(img, url = 'vendor/models.js') {
  const { face, parts } = await load(url), W = img.width, H = img.height, L = Math.max(W, H);
  // The whole photo first, then closer and closer squares, for faces that are small in the picture.
  let P = null;
  scan: for (const s of [L, L * 1.4, L * .62, L * .4, L * .27]) {
    const n = s >= L ? 1 : Math.ceil(W / s * 1.6), m = s >= L ? 1 : Math.ceil(H / s * 1.6);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const x = n > 1 ? (W - s) * i / (n - 1) : (W - s) / 2, y = m > 1 ? (H - s) * j / (m - 1) : (H - s) / 2;
      if (P = look(face, img, x, y, s)) break scan;
    }
  }
  if (!P) return null;
  // Look again, straight at the face, for sharper points.
  let b = box(P);
  const near = Math.max(b.w, b.h) * 1.7;
  P = look(face, img, b.x - near / 2, b.y - near / 2, near) || P;
  b = box(P);

  const s = Math.max(b.h, b.w) * 2.8, x = b.x - s / 2, y = b.y - s * .51, k = SIZE / s;
  const g = canvas(SIZE, SIZE);
  g.fillStyle = '#888'; g.fillRect(0, 0, SIZE, SIZE);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, -x * k, -y * k, W * k, H * k);
  const small = canvas(MASK, MASK);
  small.imageSmoothingQuality = 'high';
  small.drawImage(g.canvas, 0, 0, MASK, MASK);
  const r = parts.segment(small.canvas), masks = r.confidenceMasks.map(m => Float32Array.from(m.getAsFloat32Array()));
  r.close?.();
  const px = g.getImageData(0, 0, SIZE, SIZE).data, grey = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < grey.length; i++) grey[i] = px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11;
  // A square print to look at: the face in the middle, never past the edge of the photo.
  const side = Math.min(W, H, s * .95), px0 = Math.max(0, Math.min(W - side, b.x - side / 2)), py0 = Math.max(0, Math.min(H - side, b.y - side * .5));
  const print = canvas(SIZE, SIZE);
  print.imageSmoothingQuality = 'high';
  print.drawImage(img, px0, py0, side, side, 0, 0, SIZE, SIZE);
  return {
    print: print.canvas, face: { x: (b.x - px0) / side, y: (b.y - py0) / side, h: b.h / side },
    points: P.map(p => [(p[0] - x) * k, (p[1] - y) * k]),
    masks: { hair: masks[1], body: masks[2], skin: masks[3], clothes: masks[4], extra: masks[5] },
    grey, photo: g.canvas,
    edge: [-x * k, -y * k, (W - x) * k, (H - y) * k], // where the photo itself ends
  };
}
