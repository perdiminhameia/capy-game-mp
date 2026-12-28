// Toy palms, the beach kitchen and the rocks around its tide pools.
import * as THREE from 'three';
import { Builder, blob, rbox, cyl, torus, roundShape, BONE as B } from './kit.js';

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
  for (let i = 0, n = 12; i < n; i++) {
    const a = curve(i / n), d = curve((i + 1) / n), r = (t) => 0.12 + 0.123 * (1 - t) ** 2;
    const [dx, dy, dz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], len = Math.hypot(dx, dy, dz);
    const p = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2, (a[2] + d[2]) / 2], rot = [Math.atan2(dz, dy), 0, -Math.asin(dx / len)];
    b.add(cyl(r((i + 1) / n), r(i / n), len + 0.013, 8, true), [0xb37a50, 0xc79564, 0xc28d60][i % 3], { p, r: rot });
    b.add(cyl(r(i / n) + 0.01, r(i / n) + 0.015, 0.03, 8, true), 0xa77048, { p: [a[0], a[1] + 0.04, a[2]], r: rot });
  }
  b.add(blob(0.33, 0.14, 0.32, S), 0xb08a59, { p: [0, 0.04, 0] });
  b.add(blob(0.18, 0.28, 0.18, S), 0x85ab45, { p: [v[0], h - 0.09, v[2]] });
  const bottom = sway ? 7 : 6, top = sway ? 4 : 3;
  for (let i = 0; i < bottom + top; i++) {
    const up = i >= bottom, a = TAU * (up ? (i - bottom) / top : i / bottom) + (up ? 0.35 : 0.14), p = [v[0], h + (up ? 0.13 : 0), v[2]];
    const g = frond((up ? 1.22 : 1.8) + 0.13 * Math.sin(i * 2.7), up ? 0.21 : 0.27, up ? 0.63 : 0.38, up ? 0.05 : 0.58, Math.sin(i * 3.7) * 0.6, sway ? 16 : 12);
    const c = (x, y, z) => {
      const lx = Math.cos(a) * (x - v[0]) - Math.sin(a) * (z - v[2]);
      return Math.abs(lx) < 0.025 ? (up ? 0xa7c958 : 0x85ab45) : lx > 0 ? [0x529c42, 0x62ac4a, 0x72b44b][i % 3] : [0x367c42, 0x469244, 0x52983e][i % 3];
    };
    b.add(g, c, { p, r: [0, a, 0], b: sway ? B.frond : 0, v });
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
    b.add(blob(0.41 + 0.04 * skew, tall, rim, { n: 2.7, w: 8, h: 5 }), c, { p: [x, tall * (0.55 + skew * 0.2), z], r: [0.11 * skew, a + 0.22 * skew, 0.21 * Math.sin(i * 4)] });
    if (i % 4 === 2) b.add(blob(0.14, 0.1, 0.14, S), 0xe0c6a1, { p: [x - 0.13, 0.075, z + (z < 0 ? 0.27 : -0.27)] });
  };
  for (let i = 0; i < 7; i++) for (const sign of [-1, 1]) rock((i - 3) * 0.64 + 0.07 * Math.sin(i * 5.5 + sign * 3), sign * (hz - rim - 0.04 + 0.065 * Math.sin(i * 3.7 + sign * 8)), 0, 2 * i + +(sign > 0));
  for (let i = 0; i < 4; i++) for (const sign of [-1, 1]) rock(sign * (hx - rim), (i - 1.5) * 0.69, Math.PI / 2, 14 + 2 * i + +(sign > 0));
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
  // Lever cutter and its chopping block sit behind the two goods trays.
  b.add(rbox(0.52, 0.09, 0.4, 0.04), WOOD, { p: [0, 0.7, -0.37] }).add(rbox(0.16, 0.62, 0.12, 0.035), TEAL, { p: [0, 1.0, -0.53] });
  b.add(rbox(0.09, 0.19, 0.4, 0.024), STEEL, { p: [0, 1.08, -0.34], r: [-0.15, 0, 0], b: B.piston });
  b.add(rbox(0.43, 0.063, 0.063, 0.027), CORAL, { p: [0, 1.19, -0.19], b: B.piston });
  return b.build({ ao: 0.28, y0: 0, y1: 0.61, rig: true });
}
function freezer() {
  const b = new Builder();
  b.add(rbox(1.65, 0.66, 1.25, 0.095), CORAL, { p: [0, 0.43, 0] }).add(rbox(1.8, 0.14, 1.34, 0.055), CREAM, { p: [0, 0.79, 0] });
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
export const BEACH_MODELS = { palm: [coconutPalm, true], opener: [opener, true], freezer: [freezer, true], tide: [tide, false], bag: [bag, false] };
