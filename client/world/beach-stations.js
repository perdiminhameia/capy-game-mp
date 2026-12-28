// Toy palms, the beach kitchen and the rocks around its tide pools.
import * as THREE from 'three';
import { Builder, blob, box, rbox, cyl, torus, lathe, roundShape, BONE as B } from './kit.js';

const S = { w: 8, h: 5 }, TEAL = 0x238f94, CORAL = 0xea6768, CREAM = 0xffefd1, WOOD = 0xc58c57, DARK = 0x986039, STEEL = 0x8eb1b4;
const TAU = Math.PI * 2;

// A curved and folded frond; alternating cuts give the silhouette its leaflets without separate meshes.
function frond(len, width, rise, fall, twist, n) {
  const p = [], ix = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = width * Math.sin(Math.PI * t ** 0.68) * (i % 2 ? 0.74 : 1), y = Math.sin(t * Math.PI * 0.9) * rise - t * t * fall;
    p.push(-w, y - w * (0.44 + twist * t), t * len, 0, y, t * len, w, y - w * (0.44 - twist * t), t * len);
    if (i) { const j = (i - 1) * 3; ix.push(j, j + 3, j + 1, j + 1, j + 3, j + 4, j + 1, j + 4, j + 2, j + 2, j + 4, j + 5); }
  }
  // No separate material for the undersides.
  const m = p.length / 3, k = ix.length;
  for (let i = 0; i < m; i++) p.push(p[i * 3], p[i * 3 + 1] - 0.009, p[i * 3 + 2]);
  for (let i = 0; i < k; i += 3) ix.push(m + ix[i + 2], m + ix[i + 1], m + ix[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

export function palm(b, sway = false) {
  const h = 2.74, curve = (t) => [-0.34 * t ** 1.6, t * h, -0.47 * t * t], v = curve(1);
  const r = (t) => 0.12 + 0.123 * (1 - t) ** 2;
  for (let i = 0, n = 12; i < n; i++) {
    const a = curve(i / n), d = curve((i + 1) / n);
    const [dx, dy, dz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], len = Math.hypot(dx, dy, dz);
    const p = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2, (a[2] + d[2]) / 2], rot = [Math.atan2(dz, dy), 0, -Math.asin(dx / len)];
    b.add(cyl(r((i + 1) / n), r(i / n), len + 0.013, 8, true), [0xb37a50, 0xc79564, 0xc28d60][i % 3], { p, r: rot });
  }
  b.add(blob(0.33, 0.14, 0.32, S), 0xb08a59, { p: [0, 0.04, 0] });
  b.add(blob(0.18, 0.28, 0.18, S), 0x85ab45, { p: [v[0], h - 0.09, v[2]] });
  const bottom = sway ? 7 : 6, top = sway ? 4 : 3;
  for (let i = 0; i < bottom + top; i++) {
    const up = i >= bottom, a = TAU * (up ? (i - bottom) / top : i / bottom) + (up ? 0.35 : 0.14), p = [v[0], h + (up ? 0.13 : 0), v[2]];
    const g = frond((up ? 1.22 : 1.8) + 0.13 * Math.sin(i * 2.7), up ? 0.21 : 0.27, up ? 0.63 : 0.38, up ? 0.05 : 0.58, Math.sin(i * 3.7) * 0.6, 12);
    const c = (x, y, z) => {
      const lx = Math.cos(a) * (x - v[0]) - Math.sin(a) * (z - v[2]);
      return Math.abs(lx) < 0.025 ? (up ? 0xa7c958 : 0x85ab45) : lx > 0 ? [0x529c42, 0x62ac4a, 0x72b44b][i % 3] : [0x367c42, 0x469244, 0x52983e][i % 3];
    };
    b.add(g, c, { p, r: [0, a, 0], b: sway ? B.frond : 0, v });
  }
  if (sway) b.details();
  for (let i = 0, n = 12; i < n; i++) {
    const a = curve(i / n), d = curve((i + 1) / n), len = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const rot = [Math.atan2(d[2] - a[2], d[1] - a[1]), 0, -Math.asin((d[0] - a[0]) / len)];
    b.add(cyl(r(i / n) + 0.01, r(i / n) + 0.015, 0.03, 8, true), 0xa77048, { p: [a[0], a[1] + 0.04, a[2]], r: rot });
  }
}

export const COCONUTS = [[-0.14, 1.91, 0.34], [-0.57, 1.94, 0.29], [0.25, 1.98, -0.01], [-0.36, 2.29, 0.08], [0.02, 2.3, -0.14]];
function coconutPalm() {
  const b = new Builder(); palm(b, true);
  for (let i = 0; i < COCONUTS.length; i++) {
    const [x, y, z] = COCONUTS[i]; b.add(cyl(0.015, 0.028, 2.64 - y - 0.3, 5), 0x89974a,
      { p: [x - 0.06, (y + 0.3 + 2.64) * 0.5, z - 0.065], r: [-0.35, 0, 0.42] });
  }
  return b.build({ ao: 0.25, y0: 0, y1: 0.6, rig: true });
}

function tide() {
  const b = new Builder(), hx = 2.4, hz = 1.7, rim = 0.25;
  b.add(new THREE.ShapeGeometry(roundShape(hx - 0.02, hz - 0.02, 0.4), 4), 0xb4bf91, { p: [0, 0.019, 0], r: [-Math.PI / 2, 0, 0] });
  // The pale ledge reaches the collision box; the rocks overlap to leave no apparent path through.
  const rock = (x, z, a, i) => {
    const tall = 0.19 + (0.06 + 0.045 * Math.sin(i * 3.7)) * (z < 0 ? 2.1 : 1), c = [0xbbae9d, 0xd2be9f, 0xb0a996, 0xe1c9ab, 0xa69d93][i % 5];
    const skew = Math.sin(i * 4.18);
    b.add(blob(0.41 + 0.04 * skew, tall, rim, { n: 2.7, w: 7, h: 4 }), c, { p: [x, tall * (0.55 + skew * 0.2), z], r: [0.11 * skew, a + 0.22 * skew, 0.21 * Math.sin(i * 4)] });
  };
  const row = (sign) => { for (let i = 0; i < 7; i++) rock((i - 3) * 0.64 + 0.07 * Math.sin(i * 5.5 + sign * 3), sign * (hz - rim - 0.04 + 0.065 * Math.sin(i * 3.7 + sign * 8)), 0, 2 * i + +(sign > 0)); };
  row(-1);
  for (let i = 0; i < 4; i++) for (const sign of [-1, 1]) rock(sign * (hx - rim), (i - 1.5) * 0.69, Math.PI / 2, 14 + 2 * i + +(sign > 0));
  b.details();   // the low rocks in front and the little stones throw next to nothing
  row(1);
  for (const [x, z] of [[-1.41, -1.19], [1.15, 1.18], [-0.77, 1.16], [1.79, -1.2], [-2.0, 0.55]]) b.add(blob(0.14, 0.1, 0.14, S), 0xe0c6a1, { p: [x, 0.075, z] });
  return b.build({ ao: 0.24, y0: 0, y1: 0.4 });
}
export function tideGeometry() { return new THREE.ShapeGeometry(roundShape(2.17, 1.47, 0.45), 5).rotateX(-Math.PI / 2); }

function opener() {
  const b = new Builder();
  b.add(rbox(1.76, 0.57, 1.36, 0.065), TEAL, { p: [0, 0.31, 0] }).add(rbox(1.8, 0.1, 1.4, 0.045), CREAM, { p: [0, 0.61, 0] });
  for (let i = 0; i < 8; i++) b.add(rbox(0.16, 0.43, 0.028, 0.011), i % 2 ? 0xf5ba62 : 0xfad18b, { p: [-0.735 + i * 0.21, 0.31, 0.68] });
  b.pair(cyl(0.031, 0.04, 1.35, 8), 0xfdf3d8, { p: [0.8, 1.17, -0.57] });
  for (let i = 0; i < 7; i++) {
    const c = i % 2 ? CREAM : 0x42b8aa, x = -0.768 + i * 0.256;
    b.add(rbox(0.26, 0.065, 0.57, 0.03), c, { p: [x, 1.85, -0.42], r: [0.34, 0, 0] });
    b.add(blob(0.127, 0.095, 0.035, { w: 7, h: 4 }), c, { p: [x, 1.73, -0.15] });
  }
  b.details();
  // Lever cutter and its chopping block sit behind the two goods trays.
  b.add(rbox(0.52, 0.09, 0.4, 0.04), WOOD, { p: [0, 0.7, -0.37] }).add(rbox(0.16, 0.62, 0.12, 0.035), TEAL, { p: [0, 1.0, -0.53] });
  b.add(rbox(0.09, 0.19, 0.4, 0.024), STEEL, { p: [0, 1.08, -0.34], r: [-0.15, 0, 0], b: B.piston });
  b.add(rbox(0.43, 0.063, 0.063, 0.027), CORAL, { p: [0, 1.19, -0.19], b: B.piston });
  return b.build({ ao: 0.28, y0: 0, y1: 0.61, rig: true });
}
function freezer() {
  const b = new Builder();
  b.add(rbox(1.65, 0.66, 1.25, 0.095), CORAL, { p: [0, 0.43, 0] }).add(rbox(1.8, 0.14, 1.34, 0.055), CREAM, { p: [0, 0.79, 0] }).details();
  for (const x of [-0.57, 0.57]) b.add(cyl(0.21, 0.21, 0.12, 12), 0x33616d, { p: [x, 0.22, 0.604], r: [Math.PI / 2, 0, 0] }).add(cyl(0.108, 0.108, 0.018, 10), 0xf9d895, { p: [x, 0.22, 0.671], r: [Math.PI / 2, 0, 0] });
  b.add(rbox(1.54, 0.035, 0.13, 0.014), TEAL, { p: [0, 0.864, -0.49] });
  b.add(rbox(0.62, 0.026, 0.8, 0.013), 0xc8ebe9, { p: [0.45, 0.872, 0.05] }).add(rbox(0.54, 0.05, 0.08, 0.024), 0x7bc7c1, { p: [0.45, 0.908, -0.35] });
  b.pair(cyl(0.035, 0.035, 0.22, 7), TEAL, { p: [0.83, 0.68, -0.55], r: [0, 0, Math.PI / 2] });
  for (const x of [-0.18, 0.02, 0.22]) {
    const r = [0, 0, x * -2];
    b.add(rbox(0.125, 0.23, 0.035, 0.016), x < 0 ? 0xffdea1 : x > 0.1 ? 0xfdb6ac : CREAM, { p: [x, 0.53, 0.63], r });
    b.add(rbox(0.037, 0.085, 0.03, 0.013), 0xd2a36b, { p: [x * 0.73, 0.39, 0.636], r });
  }
  b.add(blob(0.075, 0.045, 0.058, S), 0x43ada2, { p: [0, 0.894, -0.49], b: B.piston });
  return b.build({ ao: 0.27, y0: 0, y1: 0.6, rig: true });
}

// A bright canvas bag strapped to the seller's side, with packets in its open mouth.
export const PACKETS = [[0.51, 0.67, 0.28, 0.2, -0.9, 0.1, 0.85], [0.55, 0.76, 0.04, 0, -0.84, -0.25, 0.85], [0.68, 0.75, 0.22, 0.8, -0.1, 0.26, 0.78], [0.49, 0.79, -0.12, -0.3, -0.52, -0.16, 0.79], [0.67, 0.85, 0.04, 0.3, -0.45, 0.22, 0.7], [0.58, 0.88, -0.09, 0.48, -0.35, 0.2, 0.7]];
function bag() {
  const b = new Builder(), ochre = 0xffbc43;
  b.add(torus(0.44, 0.036, 18, 4), 0xaa6132, { p: [0.08, 0.68, -0.06], r: [1.21, 0.21, -0.55], s: [0.92, 1.29, 1] });
  b.add(blob(0.34, 0.32, 0.29, { n: 3.1, w: 10, h: 6 }), ochre, { p: [0.6, 0.47, 0.06], r: [-0.12, -0.3, 0.13] });
  b.add(torus(0.25, 0.043, 15, 4), 0xe18936, { p: [0.58, 0.737, 0.039], r: [1.41, -0.06, -0.27], s: [1.1, 0.93, 1] });
  b.add(rbox(0.38, 0.19, 0.045, 0.045), 0xffe9b0, { p: [0.62, 0.46, 0.317], r: [0, 0.18, 0.11] });
  for (let i = 0; i < 3; i++) b.add(torus(0.04, 0.015, 8, 3), 0xc07839, { p: [0.52 + i * 0.1, 0.45 + i % 2 * 0.03, 0.347 - i * 0.015] });
  return b.build({ ao: 0.2 });
}
// The second half's kitchen: the same stand for every machine, goods in on the left, out on the right, the work behind.
const PURPLE = 0x7b3a92, ACAI = 0x4b1650, STRAW = [0xe8c56c, 0xd6ac52, 0xf2d585], BAMBOO = 0xc9a45c, IRON = 0x45424a, BANANA = 0xffd94a;
// The stand itself throws the shadow; all that follows lies on it.
function stand(b, front, stripe, top = CREAM) {
  b.add(rbox(1.76, 0.57, 1.36, 0.065), front, { p: [0, 0.31, 0] }).add(rbox(1.8, 0.1, 1.4, 0.045), top, { p: [0, 0.61, 0] }).details();
  for (let i = 0; i < 6; i++) b.add(box(0.15, 0.4, 0.028), i % 2 ? stripe : CREAM, { p: [-0.7 + i * 0.28, 0.31, 0.68] });
  b.add(box(0.7, 0.035, 0.76), WOOD, { p: [-0.53, 0.667, 0.25] }).add(box(0.7, 0.03, 0.76), 0xfffaf0, { p: [0.53, 0.667, 0.25] });
}
const build = (b) => b.build({ ao: 0.27, y0: 0, y1: 0.6, rig: true });
const banana = (b, x, y, z, a, s = 1) => b.add(torus(0.15 * s, 0.042 * s, 8, 5, 2.1), BANANA, { p: [x, y, z], r: [-Math.PI / 2, 0, a] })
  .add(blob(0.03 * s, 0.03 * s, 0.03 * s, { w: 5, h: 4 }), 0x8a6a30, { p: [x + 0.15 * s * Math.cos(a), y, z - 0.15 * s * Math.sin(a)] });

// Where the ready bowls stand on the açaí stall's counter.
export const BOWLS = [[-0.34, 0.72, 0.47], [0.34, 0.72, 0.47], [-0.82, 0.72, 0.36], [0.82, 0.72, 0.36], [-0.8, 0.72, -0.08], [0.8, 0.72, -0.08]];
function acaiBar() {
  const b = new Builder();
  b.add(rbox(2.14, 0.6, 1.5, 0.08), PURPLE, { p: [0, 0.32, 0] }).add(rbox(2.2, 0.1, 1.58, 0.045), CREAM, { p: [0, 0.66, 0] });
  // bamboo posts and a little straw roof at the back, out of the way of the counter
  b.pair(cyl(0.05, 0.06, 1.95, 6), BAMBOO, { p: [1.02, 0.98, -0.72] });
  b.add(rbox(2.3, 0.09, 0.62, 0.04), STRAW[1], { p: [0, 2.0, -0.62], r: [0.36, 0, 0] }).add(rbox(2.24, 0.1, 0.34, 0.045), STRAW[0], { p: [0, 2.12, -0.82], r: [0.36, 0, 0] });
  b.add(cyl(0.45, 0.38, 0.46, 12), 0xf4ead6, { p: [0, 0.94, -0.28] });
  b.details();
  for (let i = 0; i < 12; i++) b.add(box(0.055, 0.02, 0.6), STRAW[i % 2 ? 2 : 0], { p: [-1.06 + i * 0.193, 2.052, -0.62], r: [0.36, (i % 3 - 1) * 0.05, 0] });
  for (const h of [0.95, 1.55]) b.pair(torus(0.058, 0.014, 6, 3), 0x9a7a3c, { p: [1.02, h, -0.72], r: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.05, 0.05, 2.34, 6, true), BAMBOO, { p: [0, 2.17, -0.93], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 17; i++) b.add(cyl(0.07, 0.006, 0.24 + (i % 3) * 0.05, 4, true), STRAW[i % 3], { p: [-1.09 + i * 0.136, 1.8 - (i % 3) * 0.02, -0.33], r: [0.12, i, 0] });
  b.add(blob(0.2, 0.13, 0.04, S), PURPLE, { p: [0, 2.1, -0.34], r: [0.3, 0, 0] }).add(blob(0.09, 0.06, 0.03, { w: 6, h: 4 }), 0xfff0fa, { p: [0, 2.12, -0.3], r: [0.3, 0, 0] });
  // the sign on the front: a bowl of açaí with banana, and açaí berries beside it
  b.add(cyl(0.25, 0.25, 0.03, 12), CREAM, { p: [0, 0.34, 0.765], r: [Math.PI / 2, 0, 0] }).add(blob(0.17, 0.09, 0.03, { w: 7, h: 4 }), ACAI, { p: [0, 0.3, 0.785] });
  for (let i = -1; i <= 1; i++) b.add(blob(0.045, 0.045, 0.02, { w: 6, h: 3 }), BANANA, { p: [i * 0.09, 0.38 + (i ? 0 : 0.03), 0.79] });
  for (const x of [-0.72, -0.45, 0.45, 0.72]) b.add(blob(0.075, 0.075, 0.025, { w: 6, h: 4 }), 0x5c2670, { p: [x, 0.34, 0.755] }).add(box(0.07, 0.03, 0.02), 0x5fae4e, { p: [x + 0.03, 0.42, 0.765], r: [0, 0, 0.6] });
  // the big tub with a scoop that keeps stirring
  b.add(torus(0.45, 0.04, 14, 4), PURPLE, { p: [0, 1.16, -0.28], r: [Math.PI / 2, 0, 0] }).add(torus(0.415, 0.022, 14, 3), 0xffd257, { p: [0, 0.82, -0.28], r: [Math.PI / 2, 0, 0] });
  b.add(blob(0.41, 0.15, 0.41, { w: 12, h: 5 }), ACAI, { p: [0, 1.15, -0.28] }).add(blob(0.14, 0.1, 0.14, { w: 7, h: 4 }), 0x5d2266, { p: [-0.1, 1.27, -0.3] });
  b.add(cyl(0.028, 0.028, 0.52, 6), STEEL, { p: [0.21, 1.4, -0.24], r: [0, 0, -0.6], b: B.piston }).add(blob(0.07, 0.055, 0.07, { w: 7, h: 4 }), STEEL, { p: [0.08, 1.21, -0.24], b: B.piston });
  return build(b);
}
function toppings() {
  const b = new Builder(); stand(b, PURPLE, 0xc68ad6);
  // bananas
  b.add(rbox(0.56, 0.05, 0.42, 0.02), 0xb9854f, { p: [-0.52, 0.69, -0.4] });
  for (let i = 0; i < 4; i++) banana(b, -0.62 + i * 0.075, 0.76 + (i % 2) * 0.045, -0.36 - i * 0.03, 0.5 + i * 0.14, 1.15);
  // the granola jar
  b.add(cyl(0.19, 0.19, 0.36, 12), 0xc98d45, { p: [0.06, 0.86, -0.42] });
  for (let i = 0; i < 16; i++) b.add(box(0.045, 0.04, 0.025), [0xf2cf86, 0x9d6430, 0xe9b866][i % 3], { p: [0.06 + Math.sin(i * 0.9) * 0.19, 0.74 + (i % 5) * 0.055, -0.42 + Math.cos(i * 0.9) * 0.19] });
  b.add(cyl(0.205, 0.205, 0.07, 12), CORAL, { p: [0.06, 1.08, -0.42] }).add(blob(0.05, 0.04, 0.05, S), 0xffd257, { p: [0.06, 1.14, -0.42] });
  // honey, and the dipper that drizzles it
  b.add(lathe([[0, 0], [0.14, 0], [0.19, 0.1], [0.17, 0.22], [0.11, 0.26], [0, 0.26]], 11), 0xf2a62a, { p: [0.55, 0.66, -0.38] });
  b.add(torus(0.12, 0.025, 12, 4), 0x9a6a30, { p: [0.55, 0.92, -0.38], r: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.022, 0.022, 0.4, 6), 0xd9a25c, { p: [0.64, 1.14, -0.4], r: [0, 0, -0.45], b: B.piston }).add(blob(0.07, 0.085, 0.07, S), 0xffb52e, { p: [0.55, 0.97, -0.4], b: B.piston });
  return build(b);
}
function skewer() {
  const b = new Builder(); stand(b, 0xd8574a, 0xf7a46a, WOOD);
  b.add(rbox(0.78, 0.06, 0.48, 0.02), 0xe7bd82, { p: [-0.18, 0.69, -0.36] });
  for (let i = 0; i < 3; i++) b.add(box(0.13, 0.11, 0.13), 0xffe39a, { p: [-0.42 + i * 0.17, 0.775, -0.42] });
  b.add(cyl(0.012, 0.012, 0.62, 4), 0xc99a62, { p: [-0.18, 0.74, -0.22], r: [0, 0, Math.PI / 2] });
  // a knife that goes up and down, and a pot full of sticks
  b.add(rbox(0.04, 0.17, 0.36, 0.012), STEEL, { p: [0.08, 0.92, -0.38], b: B.piston }).add(rbox(0.06, 0.07, 0.2, 0.02), DARK, { p: [0.08, 0.99, -0.12], b: B.piston });
  b.add(cyl(0.16, 0.13, 0.3, 10), TEAL, { p: [0.55, 0.81, -0.42] });
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.028 * Math.sqrt(i) * 1.4; b.add(cyl(0.012, 0.012, 0.6, 3, true), 0xe0b47a, { p: [0.55 + Math.cos(a) * r, 1.12 + (i % 3) * 0.03, -0.42 + Math.sin(a) * r], r: [Math.sin(a) * r * 2.4, 0, -Math.cos(a) * r * 2.4] }); }
  return build(b);
}
function grill() {
  const b = new Builder(); stand(b, 0xbd6145, 0xd98a63, 0xe9d3b4);
  for (let i = 0; i < 4; i++) b.add(box(1.78, 0.012, 0.02), 0x8d4634, { p: [0, 0.15 + i * 0.115, 0.684] });
  // half a barrel of glowing coals under the grate
  b.add(rbox(1.3, 0.2, 0.6, 0.08), IRON, { p: [0, 0.78, -0.34] }).add(rbox(1.18, 0.05, 0.48, 0.02), 0x2e2a30, { p: [0, 0.875, -0.34] });
  for (let i = 0; i < 18; i++) b.add(blob(0.085, 0.05, 0.075, { w: 5, h: 4 }), [0xff7a26, 0xffb02e, 0x5a4a48, 0xff5a1f][(i * 7) % 4], { p: [-0.5 + (i % 6) * 0.2, 0.9, -0.5 + Math.floor(i / 6) * 0.16], k: (i * 7) % 4 === 2 ? 1 : 1.7 });
  for (let i = 0; i < 9; i++) b.add(cyl(0.011, 0.011, 0.56, 4, true), 0x8f8b93, { p: [-0.56 + i * 0.14, 0.975, -0.34], r: [Math.PI / 2, 0, 0] });
  b.pair(cyl(0.02, 0.02, 0.6, 5), 0x8f8b93, { p: [0.63, 0.975, -0.34], r: [Math.PI / 2, 0, 0] });
  // two sticks of cheese already browning
  for (const x of [-0.24, 0.24]) {
    b.add(cyl(0.011, 0.011, 0.66, 4), 0xc99a62, { p: [x, 1.02, -0.34], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 3; i++) b.add(box(0.14, 0.085, 0.12), 0xf3c862, { p: [x, 1.03, -0.5 + i * 0.15] }).add(box(0.11, 0.012, 0.025), 0xa86a2c, { p: [x, 1.075, -0.5 + i * 0.15] });
  }
  b.pair(cyl(0.035, 0.035, 0.34, 6), DARK, { p: [0.76, 0.8, -0.34], r: [Math.PI / 2, 0, 0] });
  return build(b);
}
function breading() {
  const b = new Builder(); stand(b, 0x4aa3c8, 0xffd27a, WOOD);
  const tray = (x, col, rim) => {
    b.add(rbox(0.6, 0.09, 0.5, 0.03), rim, { p: [x, 0.705, -0.36] }).add(rbox(0.52, 0.03, 0.42, 0.012), col, { p: [x, 0.75, -0.36] });
    b.add(blob(0.2, 0.14, 0.17, S), col, { p: [x - 0.03, 0.75, -0.39] }).add(blob(0.11, 0.08, 0.1, S), col, { p: [x + 0.12, 0.76, -0.3] });
  };
  tray(-0.48, 0xfffcf2, STEEL); tray(0.2, 0xf0b552, CORAL);
  for (let i = 0; i < 10; i++) b.add(blob(0.022, 0.018, 0.022, { w: 4, h: 3 }), i % 2 ? 0xc8862f : 0xffd98a, { p: [0.04 + (i % 4) * 0.11, 0.845 + (i % 3) * 0.016, -0.48 + Math.floor(i / 4) * 0.1] });
  // a sieve that shakes flour, and a bowl of egg
  b.add(torus(0.15, 0.028, 12, 4), BAMBOO, { p: [-0.48, 1.12, -0.38], r: [Math.PI / 2, 0, 0], b: B.piston }).add(cyl(0.14, 0.14, 0.015, 12), 0xeee6d2, { p: [-0.48, 1.1, -0.38], b: B.piston });
  b.add(rbox(0.26, 0.045, 0.06, 0.018), DARK, { p: [-0.72, 1.12, -0.38], b: B.piston });
  b.add(lathe([[0, 0], [0.1, 0], [0.19, 0.15], [0.16, 0.14], [0, 0.08]], 11), CORAL, { p: [0.66, 0.66, -0.42] }).add(blob(0.13, 0.03, 0.13, S), 0xffc02e, { p: [0.66, 0.76, -0.42] });
  return build(b);
}
function fryer() {
  const b = new Builder(); stand(b, TEAL, 0x7fd0c4);
  b.add(rbox(1.04, 0.16, 0.66, 0.05), 0x6d6a72, { p: [-0.06, 0.74, -0.34] });
  b.add(cyl(0.44, 0.34, 0.24, 16, true), IRON, { p: [-0.06, 0.93, -0.34] }).add(cyl(0.34, 0.34, 0.02, 16), IRON, { p: [-0.06, 0.82, -0.34] });
  b.add(torus(0.44, 0.032, 18, 4), 0x87838c, { p: [-0.06, 1.05, -0.34], r: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.4, 0.4, 0.015, 16), 0xf3b32c, { p: [-0.06, 0.995, -0.34], k: 1.25 });
  for (let i = 0; i < 4; i++) b.add(torus(0.075, 0.033, 8, 4, 4.3), i % 2 ? 0xf08a3c : 0xffa94a, { p: [-0.23 + (i % 2) * 0.33, 1.015, -0.47 + Math.floor(i / 2) * 0.23], r: [-Math.PI / 2, 0, i * 1.7], b: B.piston });
  b.add(rbox(0.5, 0.05, 0.075, 0.02), DARK, { p: [0.62, 1.05, -0.34] });
  b.add(rbox(0.22, 0.34, 0.16, 0.04), CORAL, { p: [0.72, 0.83, -0.48] }).add(cyl(0.07, 0.07, 0.04, 10), CREAM, { p: [0.72, 0.9, -0.39], r: [Math.PI / 2, 0, 0] });
  return build(b);
}
export const BEACH_MODELS = { palm: [coconutPalm, true], opener: [opener, true], freezer: [freezer, true], tide: [tide, false], bag: [bag, false],
  acaiBar: [acaiBar, true], toppings: [toppings, true], skewer: [skewer, true], grill: [grill, true], breading: [breading, true], fryer: [fryer, true] };
