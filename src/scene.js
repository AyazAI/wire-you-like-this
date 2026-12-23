// A wall, a lamp and one piece of wire.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const METALS = {
  copper: { color: '#d9743f', rough: .27 },
  brass: { color: '#d8ab4b', rough: .25 },
  silver: { color: '#dfe3e4', rough: .24 },
  black: { color: '#23282a', rough: .45 },
};
const SIDES = 10;

export function makeScene(canvas) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.02;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 10, 6000);
  scene.background = new T.Color('#7ea9ad');
  const pm = new T.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture;
  scene.environmentIntensity = .62;

  // Plaster: a little noise in the bump map, so the light has something to catch.
  const N = 256, noise = new Uint8Array(N * N * 4), r = (() => { let a = 7; return () => (a = (a * 16807) % 2147483647) / 2147483647; })();
  const f = new Float32Array(N * N);
  for (const [n, amp] of [[8, .8], [32, .5], [128, .35]]) {
    const g = Array.from({ length: n * n }, r);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * n, v = y / N * n, i = u | 0, j = v | 0, a = u - i, b = v - j, G = (p, q) => g[(q % n) * n + p % n];
      f[y * N + x] += amp * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b);
    }
  }
  for (let i = 0; i < N * N; i++) noise.set([f[i] * 150, f[i] * 150, f[i] * 150, 255], i * 4);
  const bump = new T.DataTexture(noise, N, N); bump.wrapS = bump.wrapT = T.RepeatWrapping; bump.repeat.set(26, 26); bump.generateMipmaps = true; bump.minFilter = T.LinearMipmapLinearFilter; bump.magFilter = T.LinearFilter; bump.needsUpdate = true;
  const wall = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.MeshStandardMaterial({ color: '#76a6ab', roughness: .95, bumpMap: bump, bumpScale: 1.1, envMapIntensity: .55 }));
  wall.receiveShadow = true; scene.add(wall);

  const sun = new T.DirectionalLight('#ffe3c2', 3.1);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 3.2; sun.shadow.bias = -.0004;
  scene.add(sun, sun.target);

  // The photo, stuck on the wall next to the wire.
  const paper = new T.Group(), print = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ roughness: .55, envMapIntensity: .5 }));
  const card = new T.Mesh(new T.BoxGeometry(1.1, 1.28, .006), new T.MeshStandardMaterial({ color: '#f4f1e8', roughness: .8 }));
  print.position.set(0, .055, .0045); card.castShadow = card.receiveShadow = print.receiveShadow = true;
  const tape = new T.Mesh(new T.PlaneGeometry(.42, .13), new T.MeshStandardMaterial({ color: '#e8d9a0', transparent: true, opacity: .72, roughness: .6 }));
  tape.position.set(0, .64, .006); tape.rotation.z = -.05;
  paper.add(card, print, tape); paper.rotation.z = .035; paper.visible = false; scene.add(paper);

  const metal = new T.MeshStandardMaterial({ metalness: 1, roughness: .27, envMapIntensity: 1.5 });
  let tube = null, W = null, view = { az: 0, el: 0, zoom: 1 }, area = { x: 0, y: 0, w: 1, h: 1 }, scale = 1, light = { x: -.62, y: .85 };

  // Where the wire is when it is only partly bent. t = 0 straight, 1 done.
  // The bending runs along the wire, and each spot takes a moment to close up.
  function shape(t) {
    const { pts, s, z } = W, n = pts.length, L = W.length, soft = L * .16, front = t * (L + soft), out = new Float32Array(n * 3);
    let x = pts[0][0], y = pts[0][1], h = Math.atan2(pts[1][1] - y, pts[1][0] - x), last = h;
    out.set([x, -y, z[0]]);
    for (let i = 1; i < n; i++) {
      const q = Math.min(1, Math.max(0, (front - s[i]) / soft)), k = q * q * (3 - 2 * q);
      if (k === 1) { x = pts[i][0]; y = pts[i][1]; h = i < n - 1 ? Math.atan2(pts[i + 1][1] - y, pts[i + 1][0] - x) : h; last = h; }
      else {
        const e = i < n - 1 ? Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) : last, d = s[i] - s[i - 1];
        x += Math.cos(h) * d; y += Math.sin(h) * d;
        h += Math.atan2(Math.sin(e - last), Math.cos(e - last)) * k; last = e;
      }
      out.set([x, -y, z[i] * k], i * 3);
    }
    return out;
  }

  function draw(t) {
    if (!W) return;
    const P = shape(t), n = P.length / 3, pos = tube.geometry.attributes.position, nor = tube.geometry.attributes.normal, r = W.dia / 2;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
      const end = i === 0 || i === n - 1 ? .55 : 1;
      for (let k = 0; k <= SIDES; k++) {
        const A = k / SIDES * 2 * Math.PI, c = Math.cos(A), e = Math.sin(A), j = i * (SIDES + 1) + k;
        pos.setXYZ(j, P[i * 3] + nx * c * r * end, P[i * 3 + 1] + ny * c * r * end, P[i * 3 + 2] + e * r * end + W.dia * 2.2);
        nor.setXYZ(j, nx * c, ny * c, e);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    tube.geometry.computeBoundingSphere();
  }

  function setWire(w) {
    W = w;
    if (tube) { scene.remove(tube); tube.geometry.dispose(); }
    const n = w.pts.length, g = new T.BufferGeometry(), idx = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * (SIDES + 1) * 3), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * (SIDES + 1) * 3), 3));
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    for (const e of [0, n - 1]) for (let k = 1; k < SIDES - 1; k++) { const a = e * (SIDES + 1); e ? idx.push(a, a + k, a + k + 1) : idx.push(a, a + k + 1, a + k); }
    g.setIndex(idx);
    tube = new T.Mesh(g, metal); tube.castShadow = tube.receiveShadow = true; tube.frustumCulled = false; scene.add(tube);
    metal.side = T.DoubleSide;
    scale = w.sheets; // a four-sheet wire is seen from twice as far
    place(); draw(1);
  }

  function place() {
    const S = scale, E = 260 * S;
    sun.position.set(light.x * 900 * S, light.y * 900 * S, 950 * S);
    Object.assign(sun.shadow.camera, { left: -E * 1.5, right: E * 1.5, top: E * 1.25, bottom: -E * 1.25, near: 10, far: 3000 * S }); sun.shadow.camera.updateProjectionMatrix();
    bump.repeat.set(26 / S, 26 / S);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    // Fit the portrait into the free part of the screen.
    const beside = paper.visible && area.w > area.h * 1.15, needW = (beside ? 345 : 205) * S, needH = (paper.visible && !beside ? 262 : 262) * S;
    const mmPerPx = Math.max(needW / area.w, needH / area.h) / view.zoom, H = mmPerPx * h, D = H / 2 / Math.tan(camera.fov * Math.PI / 360);
    camera.aspect = w / h; camera.near = D / 20; camera.far = D * 8; camera.updateProjectionMatrix();
    const cx = (area.x + area.w / 2 - w / 2) * mmPerPx, cy = (h / 2 - area.y - area.h / 2) * mmPerPx, shift = beside ? -70 * S : 0;
    const look = new T.Vector3(shift - cx, -cy, 0);
    camera.position.set(look.x + Math.sin(view.az) * Math.cos(view.el) * D, look.y + Math.sin(view.el) * D, Math.cos(view.az) * Math.cos(view.el) * D);
    camera.lookAt(look);
    const size = beside ? 100 : 40;
    paper.scale.set(size * S, size * S, 100 * S);
    if (beside) paper.position.set(-172 * S, 28 * S, .5 * S); else paper.position.set(-78 * S, 102 * S, .5 * S);
  }

  return {
    gl, scene, camera, view, light, setWire, draw, place, shape,
    resize(a) { area = a; gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.setSize(canvas.clientWidth, canvas.clientHeight, false); place(); },
    // The part of the picture to fit the portrait into, in canvas pixels.
    fit(a) { area = a; place(); },
    metal(name) { const m = METALS[name]; metal.color.set(m.color); metal.roughness = m.rough; },
    photo(source) {
      print.material.map?.dispose(); paper.visible = !!source;
      if (source) { const t = new T.CanvasTexture(source); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; print.material.map = t; print.material.needsUpdate = true; }
      place();
    },
    render() { gl.render(scene, camera); },
  };
}
