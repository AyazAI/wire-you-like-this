// Packs MediaPipe and its two models into vendor/models.js, so the page works offline.
// Usage: node tools/pack-models.js face_landmarker.task selfie_multiclass_256x256.tflite
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const p = path.dirname(require.resolve('@mediapipe/tasks-vision')) + '/';
const pack = b => zlib.gzipSync(b, { level: 9 }).toString('base64');

// The segmenter stores its weights as 32-bit floats. Rounding each one to 10 bits
// after the point (what a 16-bit float keeps) changes nothing you can see and
// lets gzip shrink the file by about half.
function roundWeights(buf) {
  const u32 = (o) => buf.readUInt32LE(o), i32 = (o) => buf.readInt32LE(o), u16 = (o) => buf.readUInt16LE(o);
  const field = (t, i) => { const vt = t - i32(t); const o = 4 + i * 2 < u16(vt) ? u16(vt + 4 + i * 2) : 0; return o && t + o; };
  const ref = o => o + u32(o), items = o => { const v = ref(o); return [...Array(u32(v)).keys()].map(i => ref(v + 4 + i * 4)); };
  const model = ref(0), floats = new Set();
  for (const g of items(field(model, 2))) for (const t of items(field(g, 0))) {
    const type = field(t, 1), b = field(t, 2);
    if ((type ? buf.readInt8(type) : 0) === 0 && b) floats.add(u32(b));
  }
  items(field(model, 4)).forEach((b, i) => {
    const d = field(b, 0);
    if (!d || !floats.has(i)) return;
    const v = ref(d), n = u32(v);
    if (n < 256) return;
    for (let o = v + 4; o < v + 4 + n; o += 4) buf.writeUInt32LE(((u32(o) + 0x1000) & ~0x1fff) >>> 0, o);
  });
  return buf;
}

fs.writeFileSync(path.join(__dirname, '../vendor/models.js'), `// MediaPipe Tasks Vision 0.10.14, Face Landmarker and Selfie Multiclass Segmenter, by Google, Apache License 2.0.
// Packed by tools/pack-models.js.
window.WIRE_MODELS = (() => { const exports = {}, module = { exports };
${fs.readFileSync(p + 'vision_bundle.cjs', 'utf8').replace(/\/\/# sourceMappingURL.*/, '')}
return { vision: Object.keys(exports).length ? exports : module.exports,
loader: ${JSON.stringify(fs.readFileSync(p + 'wasm/vision_wasm_internal.js', 'utf8')).replace(/<\//g, '<\\/')},
wasm: "${pack(fs.readFileSync(p + 'wasm/vision_wasm_internal.wasm'))}",
face: "${pack(fs.readFileSync(process.argv[2]))}",
segments: "${pack(roundWeights(fs.readFileSync(process.argv[3])))}" }; })();
`);
