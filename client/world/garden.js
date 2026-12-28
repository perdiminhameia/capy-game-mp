// The garden around the play area: ground, paths, fence, gate, bath house, trees, lanterns, petals.
import * as THREE from 'three';
import { WORLD } from '/shared/config.js';
import { Builder, blob, rbox, cyl, disc, torus, lathe, BONE as B } from './kit.js';
import { petalMaterial } from './shading.js';

export const makeRandom = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const RED = 0xe0523c, RED_D = 0xb23d2e, WOOD = 0xb67d4d, WOOD_D = 0x80533a;
const PATHS = [
  [[0, 16], [0, 11], [0.1, 6], [-0.1, 1], [0.05, -4], [0, -8.6]],
  [[-7, 1.65], [-3, 1.5], [0, 1.6], [3, 1.5], [7, 1.65]],
  [[-6.6, -4.1], [-3, -4.0], [0, -4.1], [3, -4.0], [6.6, -4.1]],
  [[-3.3, -4.1], [-3.2, -8], [-3.3, -12], [-3.4, -15.6]], [[3.2, -4.1], [3.0, -8], [3.0, -12], [3.0, -15.6]],
  [[-3.3, -8.5], [0, -8.7], [3, -8.5]], [[-5, 8.4], [0, 8.5], [5.6, 8.4]],
];

// Painted once: mottled grass, and paths whose outline is a blurred mask, so corners come out round and a little wobbly.
function groundTexture() {
  const W = 1024, H = 1536, SX = 30, SZ = 45, X0 = -15, Z0 = -26, k = W / SX, MW = W / 4, MH = H / 4, mk = k / 4;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  const [c, g] = canvas(W, H), [, mg] = canvas(MW, MH), rnd = makeRandom(7), px = (x) => (x - X0) * k, pz = (z) => (z - Z0) * k;
  g.fillStyle = '#a6cf7c'; g.fillRect(0, 0, W, H);
  const spot = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 170; i++) spot(rnd() * W, rnd() * H, 40 + rnd() * 100, ['rgba(190,224,138,.45)', 'rgba(128,188,104,.42)', 'rgba(214,226,146,.28)'][i % 3]);
  mg.fillStyle = '#000'; mg.fillRect(0, 0, MW, MH); mg.strokeStyle = '#fff'; mg.lineCap = mg.lineJoin = 'round';
  const line = (pts, w) => { mg.lineWidth = w * mk; mg.beginPath(); pts.forEach(([x, z], i) => mg[i ? 'lineTo' : 'moveTo']((x - X0) * mk, (z - Z0) * mk)); mg.stroke(); };
  for (const p of PATHS) line(p, 1.3); line([[0, 20], [0, -4]], 2.5);
  let m = new Float32Array(MW * MH), n = new Float32Array(MW * MH); const raw = mg.getImageData(0, 0, MW, MH).data; for (let i = 0; i < m.length; i++) m[i] = raw[i * 4] / 255;
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { let t = 0; for (let o = -3; o <= 3; o++) t += m[Math.min(MH - 1, Math.max(0, y + o * dy)) * MW + Math.min(MW - 1, Math.max(0, x + o * dx))]; n[y * MW + x] = t / 7; }
    [m, n] = [n, m];
  }
  const img = g.getImageData(0, 0, W, H), d = img.data, mix = (i, r, gr, b, a) => { d[i] += (r - d[i]) * a; d[i + 1] += (gr - d[i + 1]) * a; d[i + 2] += (b - d[i + 2]) * a; }, step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.min(MW - 1.001, x / 4), v = Math.min(MH - 1.001, y / 4), a = u | 0, b = v | 0, fu = u - a, fv = v - b, j = b * MW + a;
    let q = (m[j] * (1 - fu) + m[j + 1] * fu) * (1 - fv) + (m[j + MW] * (1 - fu) + m[j + MW + 1] * fu) * fv; if (q < 0.2) continue;
    q += (Math.sin(x * 0.045 + Math.sin(y * 0.03) * 2) + Math.sin(y * 0.052 + x * 0.013)) * 0.035; const i = (y * W + x) * 4;
    mix(i, 104, 160, 84, step(0.3, 0.47, q) * 0.5); mix(i, 205, 188, 150, step(0.46, 0.5, q)); mix(i, 232, 219, 188, step(0.52, 0.62, q));
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 2600; i++) { const x = px(-7.5 + rnd() * 15), y = pz(-17 + rnd() * 33); g.fillStyle = ['rgba(255,252,235,.35)', 'rgba(150,130,90,.14)', 'rgba(90,150,70,.12)'][i % 3]; g.beginPath(); g.arc(x, y, 0.8 + rnd() * 1.8, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(SX, SZ); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, Z0 + SZ / 2);
  return { texture: t, geo };
}

function tree(b, x, z, s, kind, rnd) {
  const pal = { cherry: [0xf7b4c6, 0xfbc9d5, 0xf29db4, 0xffdbe3], maple: [0xf08a4b, 0xe8663f, 0xf6a85a, 0xdc5238], green: [0x63ab58, 0x79bd62, 0x529a50, 0x8ccb6c] }[kind];
  b.group([x, 0, z], [0, rnd() * 6, 0], s, () => {
    b.add(cyl(0.13, 0.24, 1.7, 7, true), 0x7d5540, { p: [0, 0.85, 0], r: [0.06, 0, 0.05] }).add(cyl(0.07, 0.11, 0.9, 5, true), 0x7d5540, { p: [0.35, 1.6, 0], r: [0, 0, -0.8] }).add(cyl(0.07, 0.11, 0.9, 5, true), 0x7d5540, { p: [-0.33, 1.65, 0.1], r: [0.2, 0, 0.8] });
    const o = { b: B.sway, v: [0, 1, 0] };
    [[0, 2.6, 0, 1.0], [0.8, 2.2, 0.2, 0.72], [-0.78, 2.25, 0.15, 0.75], [0.1, 2.15, 0.75, 0.68], [-0.1, 2.2, -0.7, 0.7], [0.3, 3.15, 0.1, 0.62]].forEach(([a, h, d, r], i) => b.add(blob(1, 0.8, 1, { w: 8, h: 4 }), pal[i % 4], { p: [a, h, d], s: r, r: [0, i, 0], ...o }));
  });
}
function stoneLantern(b, x, z, s = 1) {
  b.group([x, 0, z], [0, 0, 0], s, () => {
    b.add(cyl(0.3, 0.34, 0.16, 8), 0x9f9c97, { p: [0, 0.08, 0] }).add(cyl(0.12, 0.15, 0.6, 8), 0xb9b5ad, { p: [0, 0.45, 0] }).add(cyl(0.28, 0.18, 0.14, 6), 0xa9a59e, { p: [0, 0.8, 0] });
    b.add(cyl(0.19, 0.19, 0.28, 6), 0xffe08a, { p: [0, 1.0, 0], k: 1.7 });
    for (let i = 0; i < 6; i++) b.add(rbox(0.06, 0.3, 0.06, 0.02), 0xa9a59e, { p: [Math.cos(i * 1.047 + 0.52) * 0.2, 1.0, Math.sin(i * 1.047 + 0.52) * 0.2] });
    b.add(cyl(0.08, 0.42, 0.22, 6), 0x8f8c88, { p: [0, 1.24, 0] }).add(blob(0.08, 0.09, 0.08, { w: 7, h: 5 }), 0xa9a59e, { p: [0, 1.41, 0] });
  });
}
function paperLantern(b, x, y, z, c = 0xf2604a, s = 1) {
  const o = { b: B.sway, v: [0, y - 0.6, 0] };
  b.add(blob(0.2, 0.24, 0.2, { n: 2.4, w: 10, h: 7 }), c, { p: [x, y, z], s, k: 1.35, ...o });
  b.add(cyl(0.11, 0.11, 0.05, 8), 0x4a342b, { p: [x, y + 0.23 * s, z], s, ...o }).add(cyl(0.11, 0.11, 0.05, 8), 0x4a342b, { p: [x, y - 0.23 * s, z], s, ...o });
  b.add(cyl(0.02, 0.05, 0.13, 5), 0xffd257, { p: [x, y - 0.33 * s, z], s, ...o });
}
function fence(b, x0, z0, x1, z1, h) {
  const len = Math.hypot(x1 - x0, z1 - z0), a = -Math.atan2(z1 - z0, x1 - x0), n = Math.round(len / 0.27), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
  const greens = [0xb7cf74, 0xa6c265, 0xc6d886, 0x9bb95e];
  for (let i = 0; i <= n; i++) { const d = (i / n) * len, hh = h + ((i * 7) % 5) * 0.025; b.flat.add(cyl(0.085, 0.085, 1, 5, true), greens[(i * 3) % 4], { p: [x0 + ux * d, hh / 2, z0 + uz * d], s: [1, hh, 1], r: [0, i, 0] }); b.flat.add(cyl(0, 0.085, 0.035, 5, true), 0xe6efb4, { p: [x0 + ux * d, hh + 0.017, z0 + uz * d], r: [0, i, 0] }); }
  for (const y of [h * 0.3, h * 0.78]) b.add(rbox(len, 0.075, 0.06, 0.02), WOOD_D, { p: [(x0 + x1) / 2 + uz * 0.09, y, (z0 + z1) / 2 - ux * -0.09], r: [0, a, 0] });
}
function gate(b) {
  const z = 12.9, post = 2.25;
  b.pair(cyl(0.17, 0.2, 3.0, 10), RED, { p: [post, 1.5, z], r: [0, 0, 0.04] }).pair(cyl(0.27, 0.29, 0.3, 10), 0x4a3a38, { p: [post + 0.05, 0.15, z] });
  b.add(rbox(4.9, 0.2, 0.24, 0.06), RED, { p: [0, 2.42, z] });
  b.add(rbox(3.4, 0.24, 0.36, 0.07), RED, { p: [0, 3.02, z] }).pair(rbox(1.5, 0.24, 0.36, 0.07), RED, { p: [2.3, 3.11, z], r: [0, 0, 0.13] });
  b.add(rbox(3.4, 0.1, 0.4, 0.04), 0x6b3a33, { p: [0, 3.19, z] }).pair(rbox(1.56, 0.1, 0.4, 0.04), 0x6b3a33, { p: [2.32, 3.285, z], r: [0, 0, 0.13] });
  b.add(rbox(0.62, 0.5, 0.1, 0.04), 0xffe9bd, { p: [0, 2.62, z + 0.2] }).add(blob(0.13, 0.11, 0.03, { w: 8, h: 5 }), RED_D, { p: [0, 2.6, z + 0.26] });
  paperLantern(b, -1.4, 1.98, z, 0xf2604a); paperLantern(b, 1.4, 1.98, z, 0xf2604a);
}
// The bath house closes the view at the back.
function bathHouse(b) {
  const z = -21.2, d = b.flat;
  b.add(rbox(12.4, 0.4, 4, 0.1), 0xa8a29a, { p: [0, 0.2, z] }).add(rbox(11.4, 2.3, 3, 0.08), 0xf6e6c6, { p: [0, 1.5, z] });
  for (let i = 0; i < 9; i++) d.add(rbox(0.18, 2.35, 0.2, 0.04), WOOD_D, { p: [-5.6 + i * 1.4, 1.5, z + 1.5] });
  d.add(rbox(11.5, 0.16, 0.2, 0.05), WOOD_D, { p: [0, 1.05, z + 1.5] });
  for (const x of [-4.9, -3.5, -2.1, 2.1, 3.5, 4.9]) d.add(rbox(1.0, 0.95, 0.06, 0.03), 0xffdf9a, { p: [x, 1.75, z + 1.52], k: 1.25 }).add(rbox(0.05, 0.95, 0.08, 0.02), WOOD_D, { p: [x, 1.75, z + 1.54] }).add(rbox(1.0, 0.05, 0.08, 0.02), WOOD_D, { p: [x, 1.75, z + 1.54] });
  d.add(rbox(2.4, 2.0, 0.1, 0.04), 0x5a3b2c, { p: [0, 1.3, z + 1.5] });
  for (let i = 0; i < 4; i++) d.add(rbox(0.56, 0.95, 0.05, 0.02), 0x3f6fae, { p: [-0.87 + i * 0.58, 1.95, z + 1.75], b: B.sway, v: [0, 1.4, 0] });
  for (let i = -1; i < 2; i++) d.add(torus(0.13, 0.035, 8, 4, Math.PI), 0xfff6e2, { p: [i * 0.24, 1.98 + (i ? 0 : 0.08), z + 1.79], r: [0, 0, Math.PI / 2] });
  // two curved roofs
  const roof = (y, w, dp, h) => {
    b.add(rbox(w, 0.24, dp * 0.56, 0.1), 0x5d7a8c, { p: [0, y + h * 0.45, z + dp * 0.25], r: [0.42, 0, 0] }).add(rbox(w, 0.24, dp * 0.56, 0.1), 0x5d7a8c, { p: [0, y + h * 0.45, z - dp * 0.25], r: [-0.42, 0, 0] });
    for (let i = 0; i <= w / 0.62; i++) d.add(cyl(0.075, 0.075, dp * 0.56, 5, true), 0x7898a9, { p: [-w / 2 + 0.2 + i * 0.62, y + h * 0.45 + 0.12, z + dp * 0.25 + 0.04], r: [Math.PI / 2 + 0.42, 0, 0] });
    b.add(cyl(0.18, 0.18, w + 0.4, 8), 0x486374, { p: [0, y + h, z], r: [0, 0, Math.PI / 2] });
    b.add(rbox(w + 0.1, 0.14, 0.14, 0.05), 0x486374, { p: [0, y - 0.12, z + dp * 0.5] });
  };
  roof(2.75, 13.2, 5.4, 1.1); b.add(rbox(5, 1.1, 1.8, 0.06), 0xf6e6c6, { p: [0, 4.0, z] }).add(rbox(3.6, 0.5, 0.08, 0.03), 0xffdf9a, { p: [0, 4.1, z + 0.9], k: 1.25 }); roof(4.6, 6.4, 3.4, 0.75);
  for (const x of [-6.1, -1.55, 1.55, 6.1]) paperLantern(d, x, 2.1, z + 2.3, x * x < 4 ? 0xf2604a : 0xffc56a, 1.15);
}

export class Garden {
  constructor(scene, look) {
    const rnd = makeRandom(11), { texture, geo } = groundTexture();
    this.look = look;
    this.ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: texture })); this.ground.receiveShadow = true; scene.add(this.ground);
    const far = new THREE.PlaneGeometry(120, 120); far.rotateX(-Math.PI / 2);
    this.far = new THREE.Mesh(far, new THREE.MeshLambertMaterial({ color: 0xa9d17d })); this.far.position.y = -0.06; scene.add(this.far);
    // slices along z, so only the visible ones are drawn; the `flat` part of each casts no shadow
    const CUTS = (this.cuts = [-16.4, -8.4, -1, 6.3]), slices = [0, 1, 2, 3, 4].map(() => { const b = new Builder(); b.flat = new Builder(); return b; });
    const at = (z) => { let i = 0; while (i < CUTS.length && z >= CUTS[i]) i++; return slices[i]; };
    const X = WORLD.maxX + 0.45, Z0 = WORLD.minZ - 0.45, Z1 = WORLD.maxZ + 0.75, back = slices[0];
    bathHouse(back); fence(back, -X, Z0, X, Z0, 1.15); gate(slices[4]);
    const sides = [Z0, ...CUTS, Z1]; for (let i = 0; i < 5; i++) for (const s of [-X, X]) fence(slices[i], s, sides[i], s, sides[i + 1] - (i < 4 ? 0.2 : 0), 1.0);
    fence(slices[4], -X, Z1, -2.75, Z1, 0.7); fence(slices[4], 2.75, Z1, X, Z1, 0.7);
    for (const t of [[-10.4, -15.6, 1.05, 'cherry'], [10.5, -16.2, 1.1, 'maple'], [-10.6, -10.4, 1, 'maple'], [10.4, -11, 1, 'cherry'], [-12.6, -13, 1.2, 'green'], [12.7, -13.6, 1.25, 'green'], [-8.8, -20.4, 1.2, 'green'], [8.8, -20.6, 1.2, 'cherry'],
      [-10.4, -4.8, 1, 'cherry'], [10.5, -5.4, 1.05, 'green'], [-10.7, 0.9, 1.05, 'green'], [10.4, 0.4, 1, 'cherry'], [12.8, -2.4, 1.2, 'maple'], [-12.8, -2, 1.2, 'maple'],
      [-10.4, 6.6, 1.05, 'maple'], [10.5, 6.2, 1, 'cherry'], [-10, 13.4, 0.95, 'cherry'], [10.2, 13, 1, 'green'], [-12.8, 9.8, 1.2, 'green'], [12.9, 9.6, 1.2, 'maple']]) tree(Math.abs(t[0]) > 12 ? at(t[1]).flat : at(t[1]), ...t, rnd);
    stoneLantern(slices[4], -3.35, 11.75, 0.9); stoneLantern(slices[4], 3.35, 11.75, 0.9);
    for (const z of [-8.9, -3.5, 1.55, 7.4]) for (const s of [-1, 1]) {
      const b = at(z); b.add(cyl(0.055, 0.07, 2.0, 6), WOOD_D, { p: [s * 8.05, 1.0, z] }).add(cyl(0.035, 0.035, 0.62, 5), WOOD_D, { p: [s * 7.85, 1.93, z], r: [0, 0, Math.PI / 2] }); paperLantern(b, s * 7.65, 1.62, z, s > 0 ? 0xf2604a : 0xffc56a);
    }
    const bush = (x, z, r, c) => { const b = at(z).flat; b.add(blob(1, 0.8, 1, { w: 8, h: 5 }), c, { p: [x, r * 0.45, z], s: r }).add(blob(1, 0.8, 1, { w: 7, h: 5 }), c, { p: [x + r * 0.8, r * 0.3, z + 0.15], s: r * 0.7, k: 1.12 }); };
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, z = -17 + i * 1.2 + rnd(); bush(s * (9.3 + rnd() * 0.7), z, 0.42 + rnd() * 0.25, [0x6fb35a, 0x5da250, 0xf08fa8, 0x82c266][Math.floor(rnd() * 4)]); }
    for (const [x, z, r] of [[-7.6, -7.4, 0.3], [7.65, -7.7, 0.32], [-7.5, 7.0, 0.28], [7.6, 1.1, 0.24], [-2.3, -16.9, 0.3], [2.4, -16.85, 0.26], [7.45, 10.9, 0.34]]) at(z).flat.add(blob(1, 0.7, 0.9, { n: 2.5, w: 9, h: 6 }), 0xbdb7ad, { p: [x, r * 0.4, z], s: r, r: [0, x, 0] }).add(blob(1, 0.7, 0.9, { n: 2.5, w: 8, h: 5 }), 0xa9a59f, { p: [x + r * 1.1, r * 0.2, z + r * 0.4], s: r * 0.6 });
    // stepping stones, one meandering line per path
    const slab = (x, z, r) => {
      const c = [0xe3ddd0, 0xd8d1c4, 0xebe5d8][Math.floor(rnd() * 3)], turn = [0, rnd() * 3, 0], sx = r * (1 + rnd() * 0.25), sz = r * (0.85 + rnd() * 0.2);
      at(z).flat.group([x, 0, z], turn, 1, (b) => b.add(cyl(0.86, 1, 0.07, 9, true), c, { p: [0, 0.02, 0], s: [sx, 1, sz] }).add(disc(0.86, 9), c, { p: [0, 0.055, 0], r: [-Math.PI / 2, 0, -Math.PI / 2], s: [sz, sx, 1] }));
    };
    for (let z = 14.4, i = 0; z > -8.3; z -= 0.92, i++) { slab((i % 2 ? 0.34 : -0.34) + rnd() * 0.12, z, 0.42); if (i % 3 === 1) slab((i % 2 ? -0.62 : 0.62), z + 0.1, 0.2); }
    for (const [x0, x1, z] of [[1.6, 6.8, 1.6], [1.6, 6.4, -4.1], [1.4, 5.2, 8.45]]) for (let x = x0; x < x1; x += 0.96) for (const s of [-1, 1]) slab(s * x, z + (rnd() - 0.5) * 0.4, 0.32 + rnd() * 0.06);
    for (let z = -5.2; z > -15.6; z -= 0.98) for (const s of [-1, 1]) slab(s * 3.15 + (rnd() - 0.5) * 0.4, z, 0.32 + rnd() * 0.06);
    // grass tufts and flowers, kept off the paths
    const blade = cyl(0, 0.035, 0.2, 3, true);
    for (let i = 0; i < 260; i++) {
      const x = -8.1 + rnd() * 16.2, z = -17 + rnd() * 28.6;
      if (Math.abs(x) < 1.9 && z > -9.4 || Math.abs(Math.abs(x) - 3.1) < 0.95 && z < -4 || Math.abs(z - 1.6) < 0.9 || Math.abs(z + 4.1) < 0.9 || Math.abs(z - 8.45) < 0.9) continue;
      const flat = at(z).flat;
      if (i % 3) for (let k = -1; k < 2; k++) flat.add(blade, k ? 0x86bf5c : 0x9ccf6c, { p: [x + k * 0.06, 0.08, z], r: [0, 0, -k * 0.35], s: 0.8 + rnd() * 0.5 });
      else { const c = [0xffffff, 0xffd84f, 0xf7a8b8][Math.floor(rnd() * 3)]; flat.add(blade, 0x7fb85a, { p: [x, 0.07, z] }).add(cyl(0.035, 0.085, 0.04, 6, true), c, { p: [x, 0.18, z] }).add(disc(0.036, 6), 0xffb52e, { p: [x, 0.202, z], r: [-Math.PI / 2, 0, 0] }); }
    }
    // drifts of flowers in the corners nobody needs to walk through
    for (const [px, pz, c] of [[-7.4, -1.4, 0xf7a8b8], [7.4, -1.6, 0xffffff], [-7.5, 5.0, 0xffd84f], [7.5, 4.6, 0xf7a8b8], [-7.5, -16.2, 0xffffff], [7.6, -16.4, 0xffd84f], [-1.7, -12.6, 0xf7a8b8], [1.8, -12.4, 0xffffff], [-7.4, 8.2, 0xb9a0ee], [6.9, 10.4, 0xf7a8b8], [-3.9, 10.7, 0xffd84f], [3.7, 10.6, 0xb9a0ee], [-1.75, -6.2, 0xffd84f], [1.8, -6.3, 0xb9a0ee], [-7.4, -10.9, 0xb9a0ee], [7.5, -12.5, 0xf7a8b8]]) for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.145 * Math.sqrt(i) * (1 + rnd() * 0.3), x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r * 1.2, flat = at(z).flat; flat.add(disc(0.2, 6), i % 2 ? 0x7dbb58 : 0x8cc864, { p: [x, 0.05 + i * 0.002, z], r: [-Math.PI / 2, 0, 0] });
      if (i % 4 !== 3) flat.add(cyl(0.04, 0.1, 0.05, 6, true), c, { p: [x, 0.13, z], s: 0.8 + rnd() * 0.5 }).add(disc(0.048, 6), 0xffc02e, { p: [x, 0.156, z], r: [-Math.PI / 2, 0, 0] });
    }
    this.meshes = [...slices, ...slices.map((s) => s.flat)].map((b, i) => {
      const g = b.build({ ao: 0.3, y0: 0, y1: 0.6, rig: true });
      g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(new Float32Array(2), 2));
      const m = new THREE.InstancedMesh(g, look.rigged, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.customDepthMaterial = look.riggedDepth; m.castShadow = i < slices.length; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m;
    });
    const petal = new THREE.InstancedBufferGeometry(), q = new THREE.CircleGeometry(0.12, 6); q.scale(1, 0.68, 1);
    petal.index = q.index; petal.setAttribute('position', q.attributes.position); petal.instanceCount = 70;
    const seed = new Float32Array(70 * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd(); petal.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4));
    this.petals = new THREE.Mesh(petal, petalMaterial(look.time)); this.petals.frustumCulled = false; scene.add(this.petals);
  }
  // For a close view of somebody at `z`: without the fences, trees and gate beside and before them (null: all of it). The bath house, first of all, always stays.
  openFront(z) { for (let i = 0; i < 5; i++) this.meshes[i].visible = z === null || !i || this.cuts[i] <= z; }
  update(at) { this.petals.material.uniforms.uAt.value.copy(at); }
}
