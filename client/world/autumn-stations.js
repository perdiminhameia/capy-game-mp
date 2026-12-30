// The vineyard, wooden baths, farm table and the capybara savings oven. All face +z.
import * as THREE from 'three';
import { Builder, BONE as B, blob, box, cyl, lathe, rbox } from './kit.js';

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
export const AUTUMN_SLOTS = { vine: vineSlots, araucaria: araucariaSlots };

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

export const FORNO_MOUTH = [0, 1.16, 0.934];
const CLAY = 0xd58357, LITE = 0xe9a06a, TOAST = 0xba6243, BRICK = 0xa9533d, COAL = 0x342229;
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
      for (let i = 0; i < outer.length; i++) {
        const j = (i + 1) % outer.length;
        b.add(mesh([outer[i], outer[j], lip[j], lip[i]], [0, 2, 1, 0, 3, 2]),
          [LITE, CLAY, 0xf1af77, TOAST][i % 4]);
        b.add(mesh([lip[i], lip[j], back[j], back[i]], [0, 2, 1, 0, 3, 2]), i === outer.length - 1 ? BRICK : 0x683530);
      }
    }
  });
}
const ear = (b, x) => b.add(blob(0.14, 0.17, 0.10, small), CLAY, { p: [x, 1.88, -0.02], r: [0.09, x * 0.50, -x * 0.68] });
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
  5: (b) => b.add(blob(0.65, 0.55, 0.63, { n: 2.5, w: 8, h: 6 }), CLAY, { p: [0, 1.14, -0.22] }),
  6: (b) => b.add(blob(0.64, 0.318, 0.63, { n: 3.1, w: 10, h: 6 }), LITE, { p: [0, 1.54, 0.19] }),
  7: (b) => ear(b, -0.445),
  8: (b) => ear(b, 0.445),
  10: (b) => b.pair(blob(0.21, 0.22, 0.31, { n: 2.7, ...small }), CLAY, { p: [0.39, 1.225, 0.53] }),
  15: (b) => b.add(box(0.30, 0.54, 0.31), BRICK, { p: [0.06, 1.80, -0.52], r: [0, -0.1, 0.09] }),
};
const fornoDetails = {
  7: (b) => b.add(blob(0.078, 0.10, 0.04, { w: 5, h: 3 }), BRICK, { p: [-0.455, 1.919, 0.052], r: [-0.40, -0.25, 0.30] }),
  8: (b) => b.add(blob(0.078, 0.10, 0.04, { w: 5, h: 3 }), BRICK, { p: [0.455, 1.919, 0.052], r: [-0.40, 0.25, -0.30] }),
  9: (b) => {
    // Carved sleepy eyes follow the forward-facing slope of the cheeks.
    const eye = mesh([[-0.106, 0, 0], [-0.062, 0.043, 0.007], [0.003, 0.052, 0.009], [0.066, 0.028, 0.003], [0.106, -0.022, 0],
      [0.05, -0.003, 0.014], [-0.003, 0.016, 0.023], [-0.06, 0.011, 0.019]], [0, 7, 1, 1, 7, 6, 1, 6, 2, 2, 6, 3, 3, 6, 5, 3, 5, 4]);
    b.pair(eye, DARK, { p: [0.386, 1.754, 0.59], r: [-0.83, 0.34, -0.18, 'YXZ'] });
  },
  11: (b) => ovenDoor(b, false),
  12: (b) => ovenDoor(b, true),
  13: (b) => b.add(blob(0.24, 0.068, 0.082, { n: 2.6, w: 7, h: 4 }), TOAST, { p: [0, 1.59, 0.802], r: [-0.50, 0, 0] }),
  14: (b) => b.pair(blob(0.041, 0.027, 0.035, { w: 5, h: 3 }), DARK, { p: [0.093, 1.618, 0.864] }),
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

export const AUTUMN_MODELS = { vine: [vine, true], araucaria: [araucaria, true], tub: [tub, false], table: [table, false], forno: [forno, true] };
