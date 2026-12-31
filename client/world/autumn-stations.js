// Farm stations and feast props. All face +z.
import * as THREE from 'three';
import { Builder, BONE as B, blob, box, cyl, disc, lathe, rbox, torus } from './kit.js';

const TAU = Math.PI * 2, UP = [-Math.PI / 2, 0, 0];
const OAK = 0xae6e40, END = 0xe6ae70, BARK = 0x815035, DARK = 0x59392d, IRON = 0x50535a;
const small = { w: 6, h: 4 };

function mesh(points, faces) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(faces); g.computeVertexNormals(); return g;
}
function rod(b, a, c, r, col, sides = 4, tip = r) {
  const d = c.map((v, i) => v - a[i]);
  b.add(cyl(tip, r, Math.hypot(...d), sides, true), col, {
    p: a.map((v, i) => (v + c[i]) / 2), r: [Math.atan2(Math.hypot(d[0], d[2]), d[1]), Math.atan2(d[0], d[2]), 0, 'YXZ'],
  });
}

// Close-spaced trellis wires and the bare stems stay still. Each leaf flexes at its own stem.
const vineSlots = [[-0.63, 1.20, 0.27], [-0.29, 1.54, 0.27], [0.01, 1.13, 0.36], [0.35, 1.53, 0.25], [0.65, 1.20, 0.26], [0.02, 1.55, 0.47]];
const grapeLeaf = (() => {
  const edge = [[0, 0, 0], [0.47, 0.08, 0.16], [0.68, 0.03, 0.53], [0.36, 0.10, 0.47], [0.43, 0.01, 0.81], [0.21, 0.07, 0.68],
    [0, 0.01, 1], [-0.21, 0.07, 0.69], [-0.45, 0.01, 0.8], [-0.35, 0.10, 0.45], [-0.65, 0.02, 0.48], [-0.47, 0.07, 0.15]];
  const points = [[0, 0.19, 0.43], ...edge], faces = [];
  for (let i = 0; i < edge.length; i++) faces.push(0, (i + 1) % edge.length + 1, i + 1);
  // Both sides, with a crease rather than a transparent material.
  const both = [...faces];
  for (let i = 0; i < faces.length; i += 3) both.push(faces[i + 2] + points.length, faces[i + 1] + points.length, faces[i] + points.length);
  return () => mesh([...points, ...points.map(([x, y, z]) => [x, y - 0.009, z])], both);
})();
function vine() {
  const b = new Builder(), leaf = grapeLeaf();
  b.pair(rbox(0.14, 2.12, 0.15, 0.026), OAK, { p: [0.78, 1.06, -0.16] });
  b.add(rbox(1.79, 0.095, 0.15, 0.026), END, { p: [0, 1.99, -0.16] });
  const palette = [0x689447, 0x7e9c42, 0xb7ad45, 0xe0a540, 0xb44931, 0x425f34];
  const foliage = [
    [-0.72, 1.79, -0.12, -1.1, 0, 0.33, 0], [-0.61, 1.92, -0.04, -0.20, -0.18, 0.52, 1], [-0.40, 1.95, 0.10, -0.61, 0.55, 0.44, 2],
    [-0.27, 2.03, -0.11, 2.2, 0.61, 0.44, 0], [-0.12, 1.91, 0.08, 0.31, 0.30, 0.57, 4], [0.05, 1.98, -0.15, -1.96, 0.14, 0.39, 1],
    [0.29, 1.93, 0.02, 0.18, 0.51, 0.49, 0], [0.49, 1.97, -0.07, 1.91, 0.18, 0.38, 3], [0.61, 1.89, 0.08, 0.53, 0.42, 0.53, 2],
    [0.68, 1.65, -0.07, 0.88, 0.55, 0.34, 1], [-0.67, 1.39, -0.11, -0.51, 0.30, 0.38, 3], [0.48, 1.49, -0.12, 1.22, 0.36, 0.34, 5],
    [-0.69, 0.91, -0.11, 0.6, 0.6, 0.32, 0], [-0.67, 0.74, -0.08, -0.25, 0.52, 0.28, 2],
    [-0.10, 1.55, -0.05, 0.31, 0.49, 0.31, 0], [0.18, 1.84, -0.17, 2.55, 0.39, 0.41, 5],
  ];
  foliage.forEach(([x, y, z, turn, pitch, size, color], i) => {
    if (i === 9) b.details();
    const v = [x, y, z];
    b.add(leaf, palette[color], { p: v, r: [pitch, turn, (i % 3 - 1) * 0.25, 'YXZ'], s: size, b: B.frond, v });
  });
  for (const y of [0.95, 1.38, 1.76]) b.add(box(1.55, 0.019, 0.026), BARK, { p: [0, y, -0.15] });
  const stem = [[-0.65, 0.015, -0.11], [-0.83, 0.52, -0.04], [-0.66, 0.97, -0.03], [-0.76, 1.55, -0.03], [-0.55, 1.93, 0.11],
    [-0.09, 1.85, 0.07], [0.47, 1.95, 0.03], [0.77, 1.78, -0.01], [0.72, 1.43, -0.02]];
  for (let i = 1; i < stem.length; i++) rod(b, stem[i - 1], stem[i], i < 5 ? 0.029 : 0.021, DARK);
  // Each item stands on its slot; its stem reaches the wood from the top of the bunch.
  vineSlots.forEach(([x, y, z], i) => rod(b, [x, y + 0.32, z], [x + (i % 2 ? -0.1 : 0.08), Math.max(y + 0.36, i % 2 ? 1.97 : 1.76), -0.12], 0.017, 0x7b8442, 3));
  return b.build({ rig: true, ao: 0.21, y1: 0.62 });
}

// Branch wood has an elbow before it turns upward. The short, angular sprays resemble needles bunched at the ends,
// instead of a solid canopy. Lower whorl is sparser and narrower than the umbrella above it.
const pineHangers = [[0, 0], [0, 1], [0, 4], [1, 1], [1, 5], [0, 2]];
const whorls = [[2.56, 0.90, 5, 0.13], [3.28, 1.30, 6, 0.42]];
const pinePoint = (tier, i, radius, lift) => {
  const [y, span, n, phase] = whorls[tier], a = i * TAU / n + phase, r = span * (1 + 0.07 * Math.sin(i * 7.13)) * radius;
  return [r * Math.sin(a), y + lift, r * Math.cos(a)];
};
const araucariaSlots = pineHangers.map(([tier, i]) => pinePoint(tier, i, 0.79, -0.26));
const bananaSlots = [[-0.47, 1.70, 0.46], [-0.11, 1.83, 0.57], [0.33, 1.77, 0.53],
  [-0.30, 1.32, 0.50], [0.10, 1.39, 0.63], [0.47, 1.32, 0.47]];
export const AUTUMN_SLOTS = { vine: vineSlots, araucaria: araucariaSlots, bananaTree: bananaSlots };

function araucaria() {
  const b = new Builder();
  b.add(lathe([[0.29, 0], [0.18, 0.26], [0.15, 1.42], [0.102, 2.55], [0.068, 3.35], [0, 4.01]], 7),
    (x, y, z) => x + z * 0.3 > 0.05 ? 0x795138 : 0x9d6d49);
  const sprays = [];
  whorls.forEach(([y, , n, phase], tier) => {
    for (let i = 0; i < n; i++) {
      const elbow = pinePoint(tier, i, 0.58, -0.085), mid = pinePoint(tier, i, 0.84, 0.075), tip = pinePoint(tier, i, 1, 0.33);
      const a = i * TAU / n + phase, k = tier ? 1 : 0.79;
      rod(b, [0, y, 0], elbow, tier ? 0.059 : 0.047, BARK, 3, 0.044);
      rod(b, elbow, mid, 0.046, BARK, 3, 0.038);
      rod(b, mid, tip, 0.038, BARK, 3, 0.02);
      sprays.push([mid, tip, a, k, tier]);
    }
  });
  // Pointed, many-sided tufts: the top and outer tips catch the afternoon light.
  const needle = mesh([[0, 0, -0.045], [-0.13, 0.105, 0.12], [-0.155, 0.245, 0.36], [0, 0.37, 0.55], [0.145, 0.26, 0.36], [0.135, 0.085, 0.13],
    [0, 0.32, 0.23], [0, 0.08, 0.29]],
  [0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6, 1, 0, 7, 2, 1, 7, 3, 2, 7, 4, 3, 7, 5, 4, 7, 0, 5, 7]);
  const side = mesh([[0, 0, -0.045], [-0.145, 0.16, 0.18], [0, 0.29, 0.52], [0.145, 0.14, 0.19], [0, 0.28, 0.24], [0, 0.035, 0.25]],
    [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 1, 0, 5, 2, 1, 5, 3, 2, 5, 0, 3, 5]);
  const tuft = (p, a, s, c, g = needle) => b.add(g, c, { p, r: [0, a, 0], s, b: B.frond, v: p });
  sprays.forEach(([p, , a, s], i) => tuft(p, a, s, i % 3 ? 0x407049 : 0x4c7e49));
  b.details();
  sprays.forEach(([p, tip, a, s, tier], i) => {
    tuft(p, a - 0.77, [1.16 * s, 0.78 * s, 0.83 * s], i % 2 ? 0x538055 : 0x618d51, side);
    tuft(p, a + 0.81, [1.05 * s, 0.72 * s, 0.79 * s], 0x365f42, side);
    // The mature tips fan out again at the elbow, defining the flat umbrella from a distance.
    if (tier) tuft(tip, a + (i % 2 ? -1 : 1) * 1.38, [1.26, 0.56, 0.64], 0x4e7846, side);
  });
  for (const a of [0.4, 2.5, 4.6]) tuft([0, 3.68, 0], a, [0.59, 0.98, 0.48], 0x65914f);
  pineHangers.forEach(([tier, i], j) => {
    const [x, y, z] = araucariaSlots[j];
    rod(b, [x, y + 0.27, z], pinePoint(tier, i, 0.84, 0.09), 0.025, 0x68523a, 3);
  });
  return b.build({ rig: true, ao: 0.29, y1: 0.73 });
}

// A wine barrel cut across its staves. Oval just enough for three guests without putting their backs against the wood.
export const WATER_Y = 0.74;
const TUB_Z = -0.30, TUB_X_RAD = 1.80, TUB_Z_RAD = 1.19, STAVES = 24;
export const TUB_SEATS = [[-1.03, -0.53], [0, -0.53], [1.03, -0.53]];
export function tubGeometry() {
  return new THREE.CircleGeometry(0.944, STAVES).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).scale(TUB_X_RAD, 1, TUB_Z_RAD).translate(0, 0, TUB_Z);
}
function tub() {
  const b = new Builder(), p = [0, 0, TUB_Z], s = [TUB_X_RAD, 1, TUB_Z_RAD];
  const planks = [0xbb794a, 0xa26841, 0xc5804c, 0x9c603b, 0xcd8953, 0xaa6a3b, 0xb87744];
  const at = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
  // Color each stave rather than drawing a thin line down every seam.
  for (let i = 0; i < STAVES; i++) {
    const a = i * TAU / STAVES, c = (i + 1) * TAU / STAVES;
    const points = [[0.86, 0], [1, 0.47], [0.962, 0.89]].flatMap(([r, y]) => [at(a, r, y), at(c, r, y)]);
    b.add(mesh(points, [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]), planks[i % planks.length], { p, s });
  }
  b.add(lathe([[0.962, 0.89], [0.89, 0.89], [0.882, 0.32]], STAVES), END, { p, s });
  b.add(cyl(0.88, 0.88, 0.035, STAVES), BARK, { p: [0, 0.08, TUB_Z], s });
  b.add(box(0.86, 0.20, 0.77), BARK, { p: [0, 0.10, 1.057] });
  b.details();
  for (const [r0, r1, y] of [[0.916, 0.943, 0.135], [0.994, 0.986, 0.66]])
    b.add(lathe([[r0, y], [r1, y + 0.095]], STAVES), IRON, { p, s });
  for (const x of [-0.222, 0.222]) b.add(rbox(0.43, 0.085, 0.80, 0.028), END, { p: [x, 0.23, 1.075] });
  return b.build({ ao: 0.28, y1: 0.54 });
}

export const TABLE_SEATS = [[-1.35, -0.72], [0, -0.88], [1.35, -0.72]];
export const TABLE_SEAT_Y = 0.40;
export const TABLE_PIZZA = [0, 0.92, 0.38];
function table() {
  const b = new Builder(), y = 0.91, z = 0.34;
  // The tabletop has a pronounced horizontal radius, independent of the thickness of the board.
  const top = (x, z) => [x, y, z], oct = [[-1.45, -0.38], [-1.29, -0.59], [1.29, -0.59], [1.45, -0.38],
    [1.45, 0.40], [1.27, 0.62], [-1.27, 0.62], [-1.45, 0.40]];
  const points = oct.map(([x, d]) => top(x, d + z)), faces = [];
  for (const [x, d] of oct) points.push([x, y - 0.13, d + z]);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    faces.push(i, j, i + 8, j, j + 8, i + 8);
    if (i > 0 && i < 7) faces.push(0, j, i);
  }
  b.add(mesh(points, faces), END);
  for (const x of [-1.14, 1.14]) for (const d of [-0.05, 0.78])
    b.add(box(0.14, 0.79, 0.15), OAK, { p: [x, 0.3991, d], r: [0, 0, x * 0.065] });
  TABLE_SEATS.forEach(([x, z]) => {
    b.add(rbox(0.67, 0.105, 0.52, 0.045), END, { p: [x, TABLE_SEAT_Y - 0.0525, z] });
    for (const dx of [-0.21, 0.21]) b.add(box(0.10, 0.32, 0.38), OAK, { p: [x + dx, 0.1641, z], r: [0, 0, dx * 0.35] });
  });
  b.details();
  b.add(box(2.26, 0.105, 0.095), BARK, { p: [0, 0.731, 0.79] });
  // Woven gingham, not a texture: the dark squares are where two red stripes cross.
  const colors = [0xffefd1, 0xe9a38b, 0xb53f41];
  for (let i = 0; i < 8; i++) {
    const l = -1.19 + i * 0.2975, r = l + 0.2975;
    for (let j = 0; j < 4; j++) {
      const a = z - 0.56 + j * 0.295, d = j === 3 ? z + 0.624 : a + 0.295;
      b.add(mesh([[l, y + 0.006, a], [r, y + 0.006, a], [r, y + 0.006, d], [l, y + 0.006, d]], [0, 2, 1, 0, 3, 2]), colors[i % 2 + j % 2]);
    }
    const p = (x, h, d) => [x, y + h, z + d];
    b.add(mesh([p(l, 0.006, 0.624), p(r, 0.006, 0.624), p(r, -0.18, 0.656), p(l, -0.18, 0.656)], [0, 3, 2, 0, 2, 1]), colors[i % 2 + 1]);
    b.add(mesh([p(l, -0.18, 0.656), p(r, -0.18, 0.656), p(r - 0.03, -0.218, 0.666), p(l + 0.03, -0.218, 0.666)], [0, 3, 2, 0, 2, 1]), 0xffddad);
  }
  return b.build({ ao: 0.24, y1: 0.46 });
}

// Three bevelled rings, shared by the seat and the thick live-edge table top.
function plank(outline, y, z, depth) {
  const points = [], faces = [], n = outline.length;
  for (const [h, inset] of [[y, 0.985], [y - 0.034, 1], [y - depth, 0.982]]) {
    for (const [x, d] of outline) points.push([x * inset, h, z + d * inset]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (const k of [0, n]) faces.push(i + k, j + k, i + k + n, j + k, j + k + n, i + k + n);
    if (i > 0 && i < n - 1) faces.push(0, j, i);
  }
  return mesh(points, faces);
}
const rectangle = (x, z, clip) => [[-x + clip, -z], [x - clip, -z], [x, -z + clip], [x, z - clip],
  [x - clip, z], [-x + clip, z], [-x, z - clip], [-x, -z + clip]];
const SUN_GOLD = 0xffce53, SUN_DARK = 0x724733;
function tableFlowers(b, p) {
  b.group(p, [0, 0, 0], 1, () => {
    b.add(lathe([[0.104, 0], [0.124, 0.06], [0.088, 0.27], [0.064, 0.27], [0.06, 0.20]], 6),
      (x, y) => y > 0.22 ? 0xefd2a1 : 0x5a8d7a);
    const sprigs = [[-0.16, 0.46, 0.015, -0.30], [0.11, 0.52, -0.025, 0.40]];
    for (const [x, y, z, turn] of sprigs) {
      rod(b, [0, 0.21, 0], [x, y, z], 0.014, 0x55734c, 3);
      b.group([x, y, z], [-0.61, turn, 0], 1, () => {
        const points = [[0, 0, 0.012]], faces = [];
        for (let i = 0; i < 16; i++) {
          const a = i * TAU / 16, r = i % 2 ? 0.079 : 0.139;
          points.push([Math.sin(a) * r, Math.cos(a) * r, 0]);
          faces.push(0, (i + 1) % 16 + 1, i + 1);
        }
        b.add(mesh(points, faces), SUN_GOLD);
        b.add(disc(0.059, 7), SUN_DARK, { p: [0, 0, 0.014] });
      });
    }
  });
}
const FEAST_TOP = 0.90;
export const FEAST_SEATS = [[-2.25, -0.55], [-1.35, -0.55], [-0.45, -0.55], [0.45, -0.55], [1.35, -0.55], [2.25, -0.55]];
export const FEAST_SEAT_Y = 0.40;
export const FEAST_PIZZA = [0, 0.91, 0.35];
function longTable() {
  const b = new Builder();
  b.add(plank(rectangle(2.58, 0.519, 0.12), FEAST_TOP, 0.355, 0.12), (x, y, z) => y < 0.84 ? OAK : z < 0.1 ? 0xe0a364 : END);
  b.add(plank(rectangle(2.63, 0.315, 0.075), FEAST_SEAT_Y, -0.55, 0.09), 0xc48654);
  for (const x of [-1.94, 1.94]) {
    for (const z of [0.05, 0.68]) b.add(box(0.14, 0.805, 0.15), OAK, { p: [x, 0.411, z], r: [0, 0, Math.sign(x) * 0.105] });
    b.add(box(0.21, 0.326, 0.33), OAK, { p: [x, 0.174, -0.55], r: [0, 0, Math.sign(x) * 0.11] });
    b.add(box(0.24, 0.06, 0.48), BARK, { p: [x, 0.03, -0.55] });
  }
  b.add(box(4.1, 0.09, 0.08), BARK, { p: [0, 0.727, 0.69] });
  b.add(box(4.0, 0.075, 0.075), BARK, { p: [0, 0.24, -0.58] });
  const xPost = 2.705, rear = -0.80, front = 0.76, eave = 2.45;
  for (const side of [-1, 1]) {
    const x = side * xPost;
    for (const z of [rear, front]) {
      b.add(box(0.113, 2.52, 0.112), (x, y, z) => z > 0 ? END : OAK, { p: [x, 1.26, z] });
      b.add(box(0.159, 0.21, 0.176), 0xa28b75, { p: [x, 0.105, z] });
    }
    b.add(box(0.135, 0.128, 1.79), END, { p: [x, eave, -0.005] });
    rod(b, [x, 2.10, front], [x, eave - 0.055, 0.39], 0.045, OAK);
    rod(b, [x, 2.10, rear], [x - side * 0.37, eave - 0.055, rear], 0.045, OAK);
  }
  b.add(box(5.57, 0.125, 0.138), END, { p: [0, eave, rear] });
  const leaf = grapeLeaf(), colors = [0xb64f37, 0xe1a247, 0x81974d, 0xaeaa52, 0xd67436, 0x617846];
  b.details();
  // Plum linen with woven golden selvedges and a small turned hem at the front.
  const seams = [-0.55, -0.51, -0.475, -0.43, 0.43, 0.475, 0.51, 0.55];
  for (let i = 0; i < seams.length - 1; i++) {
    const l = seams[i], r = seams[i + 1], col = [0xa7494c, 0xe6b879, 0xc35956, 0xa7494c, 0xc35956, 0xe6b879, 0xa7494c][i];
    const fold = (x) => 0.008 * Math.cos(16 * x);
    b.add(mesh([[l, 0.906, -0.163], [r, 0.906, -0.163], [r, 0.906, 0.869], [l, 0.906, 0.869],
      [l, 0.734 + fold(l), 0.897], [r, 0.734 + fold(r), 0.897]], [0, 2, 1, 0, 3, 2, 3, 5, 2, 3, 4, 5]), col);
  }
  tableFlowers(b, [1.91, FEAST_TOP, 0.37]);
  b.group([-1.93, FEAST_TOP, 0.23], [0, -0.12, 0], 1.18, () => {
    b.add(lathe([[0.10, 0], [0.158, 0.16], [0.087, 0.30], [0.105, 0.34], [0.077, 0.34], [0.073, 0.295]], 7),
      (x, y) => y > 0.275 ? 0xf3c99f : y > 0.16 ? 0x976084 : 0x614261);
    b.add(torus(0.091, 0.019, 5, 3), 0x925b83, { p: [-0.117, 0.201, 0] });
    b.add(disc(0.072, 7), 0x683342, { p: [0, 0.301, 0], r: UP });
  });
  for (const [x, z, turn] of [[-1.32, 0.54, 0.3], [1.40, 0.62, -0.42]]) {
    b.add(blob(0.208, 0.104, 0.098, { n: 2.7, w: 7, h: 4 }), (x, y) => y > 1.01 ? 0xd98e47 : 0xbd733a,
      { p: [x, 0.976, z], r: [0, turn, 0] });
    for (const dx of [-0.085, 0, 0.085]) b.add(disc(1, 4), 0xf4c786, { r: [UP[0], 0, -0.6 - turn], s: [0.023, 0.053, 1],
      p: [x + dx, 1.082 - Math.abs(dx) * 0.06, z - dx * Math.sin(turn)] });
  }
  // This U is open at the front, and the leaves never bridge the guests' heads.
  for (let i = 0; i < 15; i++) {
    const x = -2.55 + i * 0.36, p = [x, 2.49 + 0.08 * Math.cos(i * 1.7), rear + 0.048],
      sway = 0.71 * Math.sin(i * 2.1), a = i % 2 ? sway : Math.PI + sway;
    b.add(leaf, colors[i % colors.length], { p, s: 0.255 + 0.102 * (0.5 + 0.5 * Math.sin(i * 4)), r: [0.72, a, i % 2 ? 0.17 : -0.18, 'YXZ'], b: B.frond, v: p });
  }
  for (const side of [-1, 1]) {
    const x = side * 2.70;
    for (const [y, z, turn, size, i] of [[2.50, -0.49, -0.3, 0.34, 0], [2.46, 0.06, 0.29, 0.31, 3], [2.50, 0.56, 2.55, 0.26, 4], [2.08, -0.79, 0.20, 0.24, 2]]) {
      const p = [x, y, z];
      b.add(leaf, colors[i], { p, s: size, r: [y < 2.4 ? 1.06 : 0.81, turn * side, 0, 'YXZ'], b: B.frond, v: p });
    }
  }
  for (const x of [-2.64, -0.86, 2.66]) {
    const z = Math.abs(x) > 2.5 ? -0.24 : rear + 0.04;
    rod(b, [x, 2.44, z], [x, 2.31, z], 0.014, 0x6e593a, 3);
    for (const [dx, dy, dz, r] of [[-0.049, 0, 0, 0.062], [0.047, -0.027, 0.027, 0.07], [0.005, -0.09, 0.012, 0.059]])
      b.add(blob(r, r, r, { w: 4, h: 3 }), dy ? 0x724d80 : 0x8c6288, { p: [x + dx, 2.30 + dy, z + dz] });
  }
  const lamps = [-2.35, -1.55, -0.78, 0, 0.78, 1.55, 2.35].map((x) => [x, 2.35 - 0.12 * (1 - (x / xPost) ** 2), rear + 0.09]);
  const cable = [[-xPost, eave - 0.02, rear], ...lamps.map(([x, y, z]) => [x, y + 0.069, z]), [xPost, eave - 0.02, rear]];
  const verts = cable.flatMap(([x, y, z]) => [[x, y - 0.007, z + 0.005], [x, y + 0.007, z - 0.005]]), tris = [];
  for (let i = 2; i < verts.length; i += 2) tris.push(i - 2, i, i - 1, i, i + 1, i - 1);
  b.add(mesh(verts, tris), DARK);
  for (const p of lamps) b.add(bulb, bulbColor(p[1]), { p, s: 0.83, k: 1.15 });
  return b.build({ rig: true, ao: 0.26, y1: 0.6 });
}

export const CART_TOP = [0, 0.78, 0];
export const CART_WHEEL_R = 0.42;
export const CART_WHEELS = [[0, CART_WHEEL_R, 0.87], [0, CART_WHEEL_R, -0.87]];
const CART_PAINT = 0x4d755e, BRASS = 0xeaaf52;
function cart() {
  const b = new Builder();
  b.add(lathe([[0.67, 0.675], [0.815, 0.675], [0.85, 0.75], [0.85, 0.78]], 16), END);
  // A single disk keeps the board flat while the ring underneath is trimmed in green.
  b.add(disc(0.85, 16), (x, y, z) => z > 0.23 ? 0xe8ab68 : END, { p: CART_TOP, r: UP });
  b.add(lathe([[0.804, 0.641], [0.816, 0.679]], 16), CART_PAINT);
  b.add(box(0.19, 0.12, 1.67), BARK, { p: [0, 0.456, 0] });
  b.add(box(1.43, 0.13, 0.41), OAK, { p: [0, 0.602, 0] });
  b.details();
  for (const z of [-0.45, -0.15, 0.15, 0.45]) {
    const x = Math.sqrt(0.85 ** 2 - z * z) - 0.027, h = CART_TOP[1] + 0.001;
    b.add(mesh([[-x, h, z], [x, h, z], [x, h, z + 0.009], [-x, h, z + 0.009]], [0, 2, 1, 0, 3, 2]), 0xbb7950);
  }
  for (const x of [-1, 1]) {
    for (const z of [-0.26, 0.26]) rod(b, [x * 0.61, 0.56, z * 0.67], [x * 1.016, 0.60, z], 0.041, OAK);
    rod(b, [x * 1.016, 0.60, -0.27], [x * 1.016, 0.60, 0.27], 0.041, CART_PAINT, 5);
    b.add(disc(0.034, 4), BRASS, { p: [x * 0.73, 0.782, 0.045], r: UP });
  }
  b.add(lathe([[0.081, 0], [0.066, 0.027], [0.05, 0.073], [0.025, 0.11]], 6), BRASS, { p: [0.99, 0.67, 0.18] });
  b.add(box(0.037, 0.057, 0.037), BARK, { p: [0.99, 0.646, 0.18] });
  return b.build({ rig: true });
}
function cartWheel() {
  const b = new Builder(), r = CART_WHEEL_R, o = { r: [Math.PI / 2, 0, 0] };
  b.add(lathe([[r - 0.068, -0.038], [r, -0.033], [r, 0.033], [r - 0.068, 0.038], [r - 0.068, -0.038]], 10), (x, y, z) => Math.hypot(x, y) > 0.412 ? CART_PAINT : OAK, o);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    rod(b, [0, 0, 0], [0.375 * Math.sin(a), 0.375 * Math.cos(a), 0], 0.037, END, 3, 0.048);
  }
  b.add(cyl(0.096, 0.096, 0.111, 7), BARK, o);
  b.details();
  b.add(cyl(0.044, 0.044, 0.126, 5), BRASS, o);
  return b.build();
}

// The shared board and rolled crust have no cuts between quarters. Only the filling changes.
const PIZZA_STEPS = 32;
const onPizza = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
export function giantPizza(quarters, baked) {
  const b = new Builder();
  b.add(lathe([[0.994, 0], [1, 0.022], [0.975, 0.041], [0.78, 0.041]], 24),
    (x, y, z) => y < 0.033 ? 0x9f673e : Math.sin(z * 25) > 0 ? 0xd19a60 : 0xc48b54);
  const rings = [[0.925, 0.032], [0.982, 0.105], [0.956, 0.188], [0.874, 0.201], [0.812, 0.125]],
    rim = [], rimFaces = [];
  for (const [r, y] of rings) for (let i = 0; i < PIZZA_STEPS; i++) {
    const a = i * TAU / PIZZA_STEPS, wave = 0.012 * Math.sin(7 * a) + 0.006 * Math.cos(11 * a);
    rim.push(onPizza(a, r + wave, y + wave * (y > 0.12 ? 1.65 : 0.4)));
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < PIZZA_STEPS; i++) {
    const k = j * PIZZA_STEPS, n = (i + 1) % PIZZA_STEPS;
    rimFaces.push(k + i, k + n, k + i + PIZZA_STEPS, k + n, k + n + PIZZA_STEPS, k + i + PIZZA_STEPS);
  }
  b.add(mesh(rim, rimFaces), (x, y, z) => {
    if (!baked) return y < 0.115 ? 0xdfc395 : y < 0.184 ? 0xead1a5 : 0xf8e3bc;
    if (y < 0.12) return 0xb27439;
    return y > 0.205 ? 0xc37b39 : y > 0.183 ? 0xe1a14d : 0xd99846;
  });
  const crust = (i) => rim[(rings.length - 1) * PIZZA_STEPS + i % PIZZA_STEPS];
  b.details();
  for (let q = 0; q < 4; q++) {
    const kind = quarters[q], steps = PIZZA_STEPS / 4;
    const outer = Array.from({ length: steps + 1 }, (_, i) => crust(steps * q + i));
    const center = [0, 0.117, 0], top = [center, ...outer], faces = [];
    for (let i = 1; i <= steps; i++) faces.push(0, i, i + 1);
    b.add(mesh(top, faces), kind ? kind === 'Banana' ? 0xe5ab4d : baked ? 0xb75130 : 0xd77555 : baked ? 0xe4b373 : 0xf1dcb5);
    if (!kind) continue;
    const cheese = [onPizza(0, 0, 0.127), ...outer.map(([x, y, z], i) => {
      const s = 0.93 + Math.cos((i + q * steps) * 2.51) * 0.02;
      return [x * s, y + 0.012, z * s];
    })];
    const melt = kind === 'Banana' ? (baked ? 0xf4cb72 : 0xf8e4b0) : (baked ? 0xf6bf58 : 0xfcf0d3);
    b.add(mesh(cheese, faces), melt);
    // On a phone these need big silhouettes, with the same topping marks as the handheld pizzas.
    b.group([0, 0.157, 0], [0, q * Math.PI / 2, 0], 1, () => {
      const stamp = (x, z, rx, rz, color, seg = 8, y = 0, a = 0) => b.add(disc(1, seg), color,
        { p: [x, y, z], r: [UP[0], 0, a], s: [rx, rz, 1] });
      const pattern = [[0.23, 0.25], [0.19, 0.57], [0.57, 0.23], [0.45, 0.48]];
      if (baked) {
        stamp(0.38, 0.18, 0.042, 0.016, 0xffdc83, 4, -0.009, -0.8);
        stamp(0.22, 0.42, 0.026, 0.014, 0xffdb78, 4, -0.008, 0.5);
      }
      if (kind === 'Mucarela') {
        for (const [i, [x, z]] of pattern.entries()) stamp(x, z, 0.11, 0.039, baked ? 0xda923b : 0xead7ad, 6, 0, i * 1.5);
        b.add(blob(0.088, 0.044, 0.065, { w: 6, h: 4 }), 0x494030, { p: [0.34, 0.005, 0.37], r: [0, -0.37, 0] });
        stamp(0.345, 0.378, 0.029, 0.024, 0x2b2527, 6, 0.051);
      } else if (kind === 'Marguerita') {
        for (const [x, z] of pattern.slice(0, 3)) {
          stamp(x, z, 0.117, 0.111, baked ? 0xc94637 : 0xe45346);
          for (let i = 0; i < 5; i++) {
            const a = i * TAU / 5;
            stamp(x + Math.sin(a) * 0.034, z + Math.cos(a) * 0.034, 0.027, 0.039, 0xffeac7, 3, 0.004, a);
          }
        }
        for (const [x, z, a] of [[0.41, 0.50, -0.97], [0.54, 0.45, 0.63], [0.36, 0.40, -0.42]])
          stamp(x, z, 0.045, 0.102, baked ? 0x558343 : 0x559c4b, 4, 0.007, a);
      } else if (kind === 'Banana') {
        for (const [i, [x, z]] of pattern.entries()) {
          const a = i % 2 ? -0.68 : 0.87;
          stamp(x, z, 0.071, 0.134, baked ? 0xffda66 : 0xffe481, 8, 0, a);
          for (const d of [-0.033, 0.033]) stamp(x - Math.sin(a) * d, z - Math.cos(a) * d, 0.058, 0.012, 0x9e6430, 4, 0.004, a);
        }
      } else if (kind === 'Calabresa') {
        const onion = new THREE.RingGeometry(0.054, 0.086, 8);
        for (const [i, [x, z]] of pattern.entries()) {
          stamp(x, z, 0.103, 0.096, baked ? 0x933f37 : 0xb04a42);
          b.add(onion, 0xfff3e7, { p: [x + (i % 2 ? 0.038 : -0.049), 0.006, z + (i % 2 ? -0.05 : 0.041)], r: UP });
        }
      }
    });
  }
  return b.build();
}

// Rolled new growth and bent, split blades above the reachable bunches. The strips share a midrib.
const bladeShape = [[0, 0, 0], [0.18, 0.17, 0.15], [0.36, 0.24, 0.26], [0.54, 0.22, 0.243],
  [0.72, 0.14, 0.215], [0.87, -0.025, 0.133], [1.03, -0.28, 0]];
function bananaBlade() {
  const stations = bladeShape;
  const points = [], faces = [];
  for (const side of [-1, 1]) for (let i = 1; i < stations.length; i++) {
    const [az, ay, aw] = stations[i - 1], [bz, by, bw] = stations[i];
    const slash = i <= 2 || i === 6 ? 1 : (i + side) % 3 ? 0.53 : 0.65;
    const tip = points.length;
    points.push([0, ay + 0.012, az], [side * aw * slash, ay - aw * 0.26, az + aw * 0.09],
      [side * bw, by - bw * 0.64, bz + bw * 0.14], [0, by + 0.012, bz]);
    const panel = side < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const blade = i === 1 ? panel.slice(3) : i === stations.length - 1 ? panel.slice(0, 3) : panel;
    faces.push(...blade.map((j) => j + tip));
    const back = points.length;
    points.push(...points.slice(tip, back).map(([x, y, z]) => [x, y - 0.006, z]));
    faces.push(...blade.reverse().map((j) => j + back));
  }
  return mesh(points, faces);
}
function bananaTree() {
  const b = new Builder();
  const stems = [
    [0.11, -0.15, 2.55, 0.18, -0.08, 0.04], [-0.34, -0.025, 2.18, 0.108, -0.14, 0.01], [0.32, -0.28, 1.87, 0.104, 0.14, 0.025],
  ];
  for (const [x, z, h, r, dx, dz] of stems) {
    const g = lathe([[r, 0], [r * 0.73, 0.21], [r * 0.54, h * 0.62], [r * 0.44, h * 0.9], [r * 0.27, h]], 6).clone(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) / h;
      p.setXYZ(i, p.getX(i) + dx * k * k, p.getY(i), p.getZ(i) + dz * k);
    }
    g.computeVertexNormals();
    b.add(g, (px, y, pz) => y < 0.24 ? 0x999458 : y > h * 0.8 ? 0x91a554 : px - x + (pz - z) * 0.6 > 0 ? 0x92a25c : 0x708d51,
      { p: [x, 0, z] });
  }
  const blade = bananaBlade();
  const veinVerts = bladeShape.slice(0, -1).flatMap(([z, y], i) => {
    const w = 0.022 - i * 0.003;
    return [[-w, y + 0.014, z], [w, y + 0.014, z]];
  }), veinFaces = [];
  for (let i = 2; i < veinVerts.length; i += 2) veinFaces.push(i - 2, i, i - 1, i, i + 1, i - 1);
  const vein = mesh(veinVerts, veinFaces);
  const crowns = [
    [0, 2.47, -0.12, -1.16, 0.31, 1.07, 0x66924d], [0.04, 2.47, -0.15, 1.02, 0.28, 1.10, 0x689346],
    [0.04, 2.47, -0.13, -2.70, -0.05, 1.11, 0x83a64d], [0.03, 2.42, -0.10, 2.30, 0.18, 1.10, 0x548247],
    [-0.47, 2.17, 0, -1.24, -0.20, 0.85, 0x799b52], [-0.47, 2.13, -0.04, -2.22, 0.13, 0.72, 0x709451],
    [0.45, 1.84, -0.24, 1.12, -0.32, 0.71, 0x8ca954], [0.44, 1.81, -0.23, 2.4, -0.32, 0.72, 0x62884b],
  ];
  for (const [i, [x, y, z, a, pitch, s, col]] of crowns.entries()) {
    if (i === 4) b.details();
    const p = [x, y, z];
    const pose = { p, r: [pitch, a, (i % 3 - 1) * 0.23, 'YXZ'], s, b: B.frond, v: p };
    b.add(blade, col, pose);
    b.add(vein, i % 2 ? 0xb1b261 : 0xa0aa54, pose);
  }
  b.add(lathe([[0.128, 0.56], [0.126, 0.591]], 6), 0xa4a560, { p: [0.106, 0, -0.141] });
  b.add(cyl(0.009, 0.074, 0.43, 5), 0xb1b458, { p: [0.03, 2.69, -0.116], r: [0.01, 0, 0.071], b: B.frond, v: [0.03, 2.5, -0.116] });
  // The green lower hand and its dark blossom are permanent; the six golden goods sit above it.
  rod(b, [0.035, 2.37, -0.09], [0.01, 2.10, 0.36], 0.043, 0x668047, 5);
  rod(b, [0.01, 2.10, 0.36], [0.015, 1.04, 0.49], 0.038, 0x75894b, 5, 0.021);
  for (const [x, y, z] of bananaSlots) rod(b, [x, y + 0.27, z], [0.013, y + 0.34, 0.38], 0.022, 0x8a9b51, 3, 0.013);
  for (const x of [-0.104, 0.008, 0.104]) {
    rod(b, [0.015, 1.25, 0.50], [x, 1.15, 0.59], 0.042, 0xa6aa4e, 4, 0.053);
    rod(b, [x, 1.15, 0.59], [x * 1.58, 1.22, 0.65], 0.052, 0xc2ab50, 4, 0.026);
  }
  b.add(blob(0.069, 0.118, 0.054, { w: 5, h: 3 }), 0x99636e, { p: [0.025, 1.022, 0.545], r: [0.22, 0, -0.1] });
  return b.build({ rig: true, ao: 0.27, y1: 0.66 });
}

const bulb = mesh([[0, 0.094, 0], [0, -0.087, 0], [0.060, -0.018, 0], [0, -0.018, 0.060], [-0.060, -0.018, 0], [0, -0.018, -0.060]],
  [0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 2, 5, 1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 2]);
const bulbColor = (y) => (x, h) => h > y + 0.06 ? 0xbd824e : h > y - 0.045 ? 0xffdc8c : 0xffb653;
const POLES_X = 9.9, POLES_Y = 4.52, POLES_Z = [-19.78, -15, -8, 0.6, 8.5, 13.0];
const spans = [];
for (const z of POLES_Z.slice(1, -1)) spans.push([[-POLES_X, z], [POLES_X, z], 0.99]);
for (const x of [-POLES_X, POLES_X]) for (let i = 1; i < POLES_Z.length; i++) spans.push([[x, POLES_Z[i - 1]], [x, POLES_Z[i]], 0.52]);
const spanPoint = ([[x, z], [u, v], sag], t) => [x + (u - x) * t, POLES_Y - 4 * sag * t * (1 - t), z + (v - z) * t];
export const LANTERN_BULBS = spans.flatMap((span) => {
  const [a, b] = span, count = Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 1.1);
  return Array.from({ length: count }, (_, i) => {
    const [x, y, z] = spanPoint(span, (i + 0.5) / count);
    return [x, y - 0.074, z];
  });
});
export function lanternStrings() {
  // No shadow: callers put this one detail batch in the non-casting pass (`cast: false`).
  const b = new Builder(); b.details();
  for (const x of [-POLES_X, POLES_X]) for (const z of POLES_Z) {
    b.add(box(0.115, POLES_Y + 0.09, 0.109), (x, y, z) => y > POLES_Y - 0.17 ? END : OAK,
      { p: [x, (POLES_Y + 0.09) / 2, z] });
  }
  for (const span of spans) {
    const [a, c] = span, across = a[1] === c[1], n = across ? 10 : Math.round((c[1] - a[1]) / 2), points = [], faces = [];
    for (let i = 0; i <= n; i++) {
      const [x, y, z] = spanPoint(span, i / n), dx = across ? 0 : 0.013, dz = across ? 0.013 : 0;
      points.push([x - dx, y + 0.005, z - dz], [x + dx, y - 0.005, z + dz]);
      if (i) {
        const j = i * 2;
        faces.push(j - 2, j, j - 1, j, j + 1, j - 1, j - 1, j, j - 2, j - 1, j + 1, j);
      }
    }
    // Separate the reversed ribbon so its pair does not cancel the vertex normals.
    const count = points.length, indices = [];
    for (let i = 0; i < faces.length; i++) indices.push(faces[i] + (i % 12 < 6 ? 0 : count));
    b.add(mesh([...points, ...points], indices), 0x635044);
  }
  for (const p of LANTERN_BULBS) b.add(bulb, bulbColor(p[1]), { p, k: 1.39 });
  return b.build();
}

export const FORNO_MOUTH = [0, 1.16, 0.934];
const CLAY = 0xd58357, LITE = 0xe9a06a, TOAST = 0xba6243, BRICK = 0xa9533d, COAL = 0x342229;
const faceClay = new THREE.Color(0xd39269), firingBrown = new THREE.Color(0xb37b55), faceTint = new THREE.Color();
const firedClay = (x, y, z) => faceTint.copy(faceClay).lerp(firingBrown, Math.min(0.88,
  Math.max(0, (z - 0.34) * 2.3) * (y > 1.65 ? 0.81 : 0.26) + Math.max(0, Math.abs(x) - 0.4) * 1.6));
const mouth = (b, fn) => b.group(FORNO_MOUTH, [-0.42, 0, 0], 1, fn);
// The recessed arch ends on a solid hearth. A front-facing ring across the opening would read as a plaque, not an oven.
function ovenDoor(b, frame) {
  const arch = (r, z) => [[-r, -0.22, z], ...Array.from({ length: 9 }, (_, i) => [r * Math.cos(Math.PI * (1 - i / 8)), r * Math.sin(Math.PI * (1 - i / 8)), z]), [r, -0.22, z]];
  const outer = arch(0.405, 0.039), lip = arch(0.313, 0.055), back = arch(0.276, -0.125);
  mouth(b, () => {
    if (!frame) {
      const faces = [];
      for (let i = 1; i < back.length - 1; i++) faces.push(0, i + 1, i);
      b.add(mesh(back, faces), COAL);
    } else {
      // The lower lip opens on an invisible hinge towards the back of the hearth.
      for (let i = 0; i < outer.length; i++) {
        const j = (i + 1) % outer.length, lower = i === outer.length - 1;
        const rig = lower ? { b: B.spinX, v: [0, 1.02, 0.56] } : undefined;
        b.add(mesh([outer[i], outer[j], lip[j], lip[i]], [0, 2, 1, 0, 3, 2]),
          [LITE, CLAY, 0xf1af77, TOAST][i % 4], rig);
        b.add(mesh([lip[i], lip[j], back[j], back[i]], [0, 2, 1, 0, 3, 2]), lower ? BRICK : 0x683530, rig);
      }
    }
  });
}
const ear = (b, x) => b.add(blob(0.118, 0.125, 0.09, small), TOAST, { p: [x, 1.92, -0.255], r: [-0.30, x * 0.50, -x * 0.35] });
// The capybara's bridge ends in a single broad chisel, not a separate snout button.
function muzzle() {
  const points = [], faces = [];
  for (const [z, w, lo, hi, c] of [[0.22, 0.547, 1.41, 1.817, 0.128], [0.66, 0.538, 1.437, 1.748, 0.10],
    [0.958, 0.511, 1.474, 1.746, 0.068], [1.075, 0.465, 1.521, 1.719, 0.051]]) {
    points.push([-w + c, lo, z], [w - c, lo, z], [w, lo + c, z], [w, hi - c, z], [w - c, hi, z],
      [-w + c, hi, z], [-w, hi - c, z], [-w, lo + c, z]);
  }
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    for (let ring = 0; ring < 24; ring += 8) faces.push(ring + i, ring + j, ring + i + 8, ring + j, ring + j + 8, ring + i + 8);
    if (i > 0 && i < 7) faces.push(24, 24 + i, 24 + j);
  }
  return mesh(points, faces);
}
const lantern = (b, x, z) => {
  b.add(cyl(0.095, 0.123, 0.23, 4), 0xffb748, { p: [x, 0.38, z], r: [0, Math.PI / 4, 0] });
  b.add(cyl(0.07, 0.136, 0.10, 4), IRON, { p: [x, 0.55, z], r: [0, Math.PI / 4, 0] });
  b.add(box(0.18, 0.055, 0.19), DARK, { p: [x, 0.247, z] });
};

// Permanent pieces never replace each other: a bounced slice and the standing model use exactly the same parts.
// This order is also the shadow order; details occupy the tail of the merged mesh.
const fornoSolids = {
  1: (b) => b.add(rbox(1.37, 0.16, 0.62, 0.062), 0x9c7870, { p: [0, 0.17, 0.76] }),
  2: (b) => b.add(blob(0.76, 0.57, 0.77, { n: 2.45, w: 9, h: 6 }), CLAY, { p: [0, 0.67, -0.065] }),
  3: (b) => b.pair(blob(0.28, 0.36, 0.45, small), TOAST, { p: [0.57, 0.47, -0.19] }),
  4: (b) => b.pair(blob(0.20, 0.18, 0.33, small), LITE, { p: [0.52, 0.29, 0.52] }),
  5: (b) => b.add(blob(0.659, 0.626, 0.63, { n: 2.8, w: 10, h: 7 }), firedClay, { p: [0, 1.25, -0.202] }),
  6: (b) => b.add(muzzle(), firedClay),
  7: (b) => ear(b, -0.445),
  8: (b) => ear(b, 0.445),
  10: (b) => b.pair(blob(0.21, 0.22, 0.31, { n: 2.7, ...small }), CLAY, { p: [0.39, 1.225, 0.53] }),
  15: (b) => b.add(box(0.30, 0.54, 0.31), BRICK, { p: [0.06, 1.80, -0.52], r: [0, -0.1, 0.09] }),
};
const fornoDetails = {
  7: (b) => b.add(blob(0.069, 0.073, 0.03, { w: 5, h: 3 }), DARK, { p: [-0.45, 1.947, -0.181], r: [-0.56, -0.25, 0.14] }),
  8: (b) => b.add(blob(0.069, 0.073, 0.03, { w: 5, h: 3 }), DARK, { p: [0.45, 1.947, -0.181], r: [-0.56, 0.25, -0.14] }),
  9: (b) => {
    // Low, heavy lids above round dark pupils, like the farm's capybara.
    const eye = mesh([[-0.126, -0.01, 0], [-0.073, 0.044, 0.008], [0.002, 0.05, 0.01], [0.076, 0.031, 0.007], [0.124, -0.029, 0],
      [0.067, -0.008, 0.027], [0.005, 0.008, 0.032], [-0.07, 0.004, 0.022]], [0, 7, 1, 1, 7, 6, 1, 6, 2, 2, 6, 3, 3, 6, 5, 3, 5, 4]);
    b.pair(eye, 0x503029, { p: [0.494, 1.814, 0.398], r: [-0.80, 0.51, -0.20, 'YXZ'] });
    b.pair(blob(0.066, 0.049, 0.025, { w: 4, h: 3 }), 0x382523,
      { p: [0.496, 1.799, 0.413], r: [-0.80, 0.51, -0.20, 'YXZ'] });
    b.pair(disc(0.011, 3), 0xe2b99a, { p: [0.495, 1.81, 0.439], r: [-0.80, 0.51, -0.20, 'YXZ'] });
  },
  10: (b) => {
    // Follow the bevel of the muzzle so this stays a stain in the clay, not a pink bead.
    for (const side of [-1, 1]) {
      const center = 1.698, near = 0.763;
      const onCheek = (y, z) => [side * (2.186 + (z - 0.66) * 0.01 - y + 0.0035), y, z];
      const points = [onCheek(center, near)], faces = [];
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5, n = (i + 1) % 5;
        points.push(onCheek(center + 0.037 * Math.sin(a), near + 0.088 * Math.cos(a)));
        faces.push(0, (side > 0 ? n : i) + 1, (side > 0 ? i : n) + 1);
      }
      b.add(mesh(points, faces), (x, y, z) => Math.hypot((y - center) * 2, z - near) < 0.02 ? 0xe49c86 : 0xd29671);
    }
  },
  11: (b) => ovenDoor(b, false),
  12: (b) => ovenDoor(b, true),
  13: (b) => {
    // A dark, rounded trapezoid follows the turn from the top to the flat front.
    // The upper band is long enough to read from the overhead camera.
    const edge = [[0.159, 1.751, 0.874], [0.220, 1.750, 0.958], [0.194, 1.720, 1.077], [0.151, 1.667, 1.077]];
    const points = edge.flatMap(([x, y, z]) => [[-x, y, z], [x, y, z]]), faces = [];
    for (let i = 2; i < points.length; i += 2) faces.push(i - 2, i, i - 1, i, i + 1, i - 1);
    b.add(mesh(points, faces), (x, y) => y > 1.718 ? 0x855637 : 0x734931);
    b.add(mesh([[-0.013, 1.667, 1.077], [0.013, 1.667, 1.077], [0.006, 1.581, 1.077], [-0.006, 1.581, 1.077]],
      [0, 2, 1, 0, 3, 2]), 0x956240);
  },
  14: (b) => b.pair(blob(0.046, 0.024, 0.014, { w: 5, h: 3 }), 0x38251e,
    { p: [0.103, 1.738, 1.034], r: [-1.04, 0, -0.08] }),
  16: (b) => {
    b.add(rbox(0.42, 0.095, 0.40, 0.035), TOAST, { p: [0.033, 2.09, -0.52], r: [0, -0.1, 0] });
    b.add(box(0.248, 0.014, 0.23), COAL, { p: [0.033, 2.139, -0.52], r: [0, -0.1, 0] });
  },
  17: (b) => {
    const tile = mesh([[-0.12, 0, -0.105], [0.12, 0, -0.105], [0.12, 0, 0.105], [-0.12, 0, 0.105], [-0.12, -0.037, 0.105], [0.12, -0.037, 0.105]],
      [0, 2, 1, 0, 3, 2, 2, 3, 4, 2, 4, 5]);
    for (const x of [-0.39, -0.13, 0.13, 0.39]) b.add(tile, Math.abs(x) < 0.2 ? 0xe9b96b : 0xa75942, { p: [x, 0.283, 0.914] });
  },
  18: (b) => {
    for (const [x, z] of [[0.94, 0.13], [0.96, -0.12], [0.94, -0.36]])
      b.add(cyl(0.099, 0.088, 0.45, 5), BARK, { p: [x, 0.222, z], r: [Math.PI / 2, 0, -0.28] });
  },
  19: (b) => b.add(cyl(0.091, 0.081, 0.38, 5), END, { p: [0.94, 0.377, -0.06], r: [Math.PI / 2, 0, 0.37] }),
  20: (b) => lantern(b, -0.96, 0.64),
  21: (b) => lantern(b, 0.94, 0.62),
  22: (b) => mouth(b, () => {
    // Coals deep in the open mouth, with a tiny flame tucked among them.
    b.add(mesh([[-0.23, -0.207, -0.109], [0.20, -0.207, -0.109], [0.13, -0.13, -0.109], [-0.15, -0.139, -0.109]], [0, 1, 2, 0, 2, 3]), 0xf08036);
    b.add(mesh([[-0.08, -0.17, -0.105], [0.115, -0.17, -0.105], [0.12, -0.099, -0.105], [0.052, -0.126, -0.105],
      [0.024, 0.018, -0.105], [-0.054, -0.062, -0.105], [-0.091, -0.127, -0.105]], [0, 1, 3, 1, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6]), 0xffbe50);
  }),
};

export function forno(from = 0, to = 22, heap = false, base = from === 0) {
  const b = new Builder();
  if (base) {
    b.add(rbox(2.38, 0.146, 2.19, 0.07), 0xaa8472, { p: [0, 0.073, 0] });
    if (heap) b.add(blob(0.60, 0.22, 0.64, { n: 2.4, w: 8, h: 5 }), CLAY, { p: [0, 0.22, -0.15] });
  }
  for (let i = from + 1; i <= to; i++) fornoSolids[i]?.(b);
  b.details();
  for (let i = from + 1; i <= to; i++) fornoDetails[i]?.(b);
  return b.build({ rig: true, ao: 0.23, y1: 0.62 });
}

export const AUTUMN_MODELS = {
  vine: [vine, true], araucaria: [araucaria, true], tub: [tub, false], table: [table, false], forno: [forno, true],
  longTable: [longTable, true], cart: [cart, true], cartWheel: [cartWheel, false], bananaTree: [bananaTree, true],
};
