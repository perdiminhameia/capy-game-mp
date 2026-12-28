// Models of everything that can be unlocked, plus where their goods lie (offsets from the station's centre).
import * as THREE from 'three';
import { Builder, blob, rbox, cyl, torus, lathe, roundShape, BONE as B } from './kit.js';

const WOOD = 0xc08552, WOOD_D = 0x8f5d3a, WOOD_L = 0xe0b07a, CREAM = 0xfff1d6, STONE = 0xb9b3aa;
const S = { w: 8, h: 5 };
export const WATER_Y = 0.27;

function pool() {
  const b = new Builder(), hw = 2.16, hd = 1.46, r = 1.05, rnd = (i) => (Math.sin(i * 127.1) * 43758.5) % 1;
  // walk the rounded outline and set stones on it
  const segs = [[hw * 2 - 2 * r, 0], [hd * 2 - 2 * r, 1], [hw * 2 - 2 * r, 2], [hd * 2 - 2 * r, 3]], arc = (Math.PI * r) / 2;
  const total = segs[0][0] * 2 + segs[1][0] * 2 + arc * 4, count = 23;
  const at = (d) => {
    const corners = [[hw - r, hd - r], [-hw + r, hd - r], [-hw + r, -hd + r], [hw - r, -hd + r]];
    for (let i = 0; i < 4; i++) {
      const len = segs[i][0], a0 = Math.PI / 2 + (i * Math.PI) / 2;
      const start = [[hw - r, hd], [-hw, hd - r], [-hw + r, -hd], [hw, -hd + r]][i], dir = [[-1, 0], [0, -1], [1, 0], [0, 1]][i];
      if (d < len) return [start[0] + dir[0] * d, start[1] + dir[1] * d, a0]; d -= len;
      const c = corners[(i + 1) % 4], a = a0 + (d / arc) * (Math.PI / 2);
      if (d < arc) return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, a]; d -= arc;
    }
    return [hw - r, hd, Math.PI / 2];
  };
  const greys = [0xc9c2b6, 0xb3ada6, 0xd8cfbf, 0xa8a5a3, 0xc4b7a6];
  for (let i = 0; i < count; i++) {
    const j = Math.abs(rnd(i + 1)), [x, z, a] = at((i / count) * total);
    b.add(blob(0.3, 0.235, 0.27, { n: 2.6, w: 7, h: 4 }), greys[i % 5], { p: [x, 0.17, z], r: [0, -a + Math.PI / 2, 0], s: [0.95 + j * 0.25, 0.9 + j * 0.4, 0.92 + Math.abs(rnd(i + 9)) * 0.2] });
  }
  b.add(new THREE.ShapeGeometry(roundShape(hw - 0.05, hd - 0.05, r), 4), 0x2f7f86, { p: [0, 0.02, 0], r: [-Math.PI / 2, 0, 0] });
  // bamboo spout at the back
  b.add(cyl(0.07, 0.07, 0.75, 7), 0x86b256, { p: [0.95, 0.5, -1.62] }).add(cyl(0.06, 0.06, 0.8, 7), 0xa3cb6b, { p: [0.95, 0.72, -1.35], r: [Math.PI / 2 + 0.25, 0, 0] });
  b.add(cyl(0.035, 0.07, 0.42, 7), 0xe9fffb, { p: [0.95, 0.43, -0.95] });
  // bucket and soap on the rim
  b.add(lathe([[0, 0], [0.15, 0], [0.18, 0.2], [0.155, 0.2], [0.14, 0.05]], 10), WOOD_L, { p: [-1.0, 0.36, -1.45] }).add(torus(0.172, 0.014, 10, 4), WOOD_D, { p: [-1.0, 0.46, -1.45], r: [Math.PI / 2, 0, 0] });
  b.add(blob(0.13, 0.05, 0.06, { w: 8, h: 5 }), 0xf7a8b8, { p: [-0.62, 0.45, -1.47], r: [0, 0.4, 0] });
  return b.build({ ao: 0.35, y0: 0, y1: 0.4 });
}
export function waterGeometry() {
  const g = new THREE.ShapeGeometry(roundShape(2.15, 1.45, 1.05), 5); g.rotateX(-Math.PI / 2); return g;
}

const TREE_FRUIT = [[0.05, 1.5, 0.83], [-0.62, 1.32, 0.52], [0.66, 1.32, 0.5], [-0.33, 1.98, 0.5], [0.38, 1.96, 0.5]];
function orangeTree() {
  const b = new Builder(), sway = { b: B.sway, v: [0, 0.5, 0] };
  b.add(blob(0.62, 0.1, 0.62, { w: 12, h: 5 }), 0x9a6a45, { p: [0, 0.03, 0] });
  b.add(cyl(0.1, 0.17, 0.9, 8), 0x8f5d3a, { p: [0, 0.45, 0] }).add(cyl(0.05, 0.08, 0.5, 6), 0x8f5d3a, { p: [0.2, 0.85, 0.05], r: [0, 0, -0.7] });
  const leaf = [[0, 1.42, 0, 0.74, 0x5fae4e], [-0.42, 1.28, 0.24, 0.45, 0x57a448], [0.45, 1.27, 0.2, 0.46, 0x63b252], [0.05, 1.22, 0.42, 0.42, 0x6cba57], [-0.12, 1.86, 0.06, 0.48, 0x74c25c], [0.3, 1.78, 0.02, 0.42, 0x7ecb64]];
  for (const [x, y, z, r, c] of leaf) b.add(blob(r, r * 0.86, r, { w: 10, h: 6 }), c, { p: [x, y, z], ...sway });
  for (const [x, y, z] of [[-0.3, 1.62, 0.66], [0.4, 1.6, 0.66], [0.72, 1.5, 0.22], [-0.68, 1.5, 0.25], [0.05, 2.2, 0.2]]) b.add(blob(0.05, 0.035, 0.05, { w: 5, h: 4 }), 0xfffbe8, { p: [x, y, z], ...sway });
  return b.build({ ao: 0.38, y0: 0.6, y1: 1.7, rig: true });
}

const EGGS = [[-0.62, 0.32, 0.5], [-0.22, 0.32, 0.56], [0.2, 0.32, 0.5], [0.62, 0.32, 0.56], [-0.42, 0.32, 0.27], [0.42, 0.32, 0.27]];
function hen(b, x, y, z, ry, s = 1) {
  b.group([x, y, z], [0, ry, 0], s, () => {
    b.add(blob(0.2, 0.18, 0.25, S), 0xffffff, { p: [0, 0.2, 0] }).add(blob(0.07, 0.16, 0.08, { w: 6, h: 4 }), 0xf3e6d2, { p: [0, 0.32, -0.23], r: [-0.6, 0, 0] });
    b.pair(blob(0.05, 0.1, 0.15, { w: 6, h: 4 }), 0xf3e6d2, { p: [0.19, 0.21, -0.02] });
    const P = { b: B.piston, v: [0, 0, 0] };
    b.add(blob(0.115, 0.15, 0.115, S), 0xffffff, { p: [0, 0.4, 0.17], ...P }).add(cyl(0.005, 0.045, 0.1, 6), 0xffa52e, { p: [0, 0.41, 0.31], r: [Math.PI / 2, 0, 0], ...P });
    for (const [cy, cz, r] of [[0.55, 0.2, 0.05], [0.56, 0.12, 0.055]]) b.add(blob(0.028, r, r, { w: 5, h: 4 }), 0xe5463c, { p: [0, cy, cz], ...P });
    b.pair(blob(0.022, 0.026, 0.015, { w: 5, h: 3 }), 0x33241f, { p: [0.075, 0.44, 0.255], ...P });
  });
}
function coop() {
  const b = new Builder(), roof = 0xd9604a;
  b.add(rbox(1.9, 0.08, 1.5, 0.04), WOOD_D, { p: [0, 0.05, 0] });
  b.add(rbox(1.3, 0.75, 0.68, 0.05), 0xf0c98d, { p: [0, 0.5, -0.4] });
  for (const x of [-0.6, 0.6]) b.add(rbox(0.09, 0.8, 0.72, 0.03), WOOD, { p: [x, 0.5, -0.4] });
  b.add(cyl(0.17, 0.17, 0.02, 12), 0x5a3a2a, { p: [0, 0.6, -0.055], r: [Math.PI / 2, 0, 0] }).add(rbox(0.34, 0.26, 0.02, 0.01), 0x5a3a2a, { p: [0, 0.47, -0.055] });
  b.pair(rbox(0.94, 0.09, 1.0, 0.04), roof, { p: [0.4, 1.06, -0.38], r: [0, 0, -0.5] });
  b.pair(rbox(0.94, 0.03, 0.1, 0.012), 0xb84a38, { p: [0.41, 1.115, -0.06], r: [0, 0, -0.5] });
  b.pair(rbox(0.94, 0.03, 0.1, 0.012), 0xb84a38, { p: [0.41, 1.115, -0.68], r: [0, 0, -0.5] });
  b.add(cyl(0.06, 0.06, 1.04, 7), 0xf3d08a, { p: [0, 1.29, -0.38], r: [Math.PI / 2, 0, 0] });
  // straw nest with a wooden edge
  b.add(rbox(1.72, 0.22, 0.72, 0.1), 0xf2ce6b, { p: [0, 0.2, 0.4] });
  b.add(rbox(1.84, 0.26, 0.09, 0.035), WOOD, { p: [0, 0.18, 0.78] }); b.pair(rbox(0.09, 0.26, 0.76, 0.035), WOOD, { p: [0.88, 0.18, 0.4] });
  for (let i = 0; i < 7; i++) b.add(rbox(0.3, 0.025, 0.025, 0.01), i % 2 ? 0xffe39a : 0xdcae49, { p: [-0.72 + i * 0.23, 0.315, 0.2 + ((i * 37) % 10) * 0.045], r: [0.1, i * 1.7, 0.12] });
  hen(b, -0.68, 0.1, -0.02, 0.5, 0.85); hen(b, 0.72, 0.1, -0.06, -0.6, 0.85); hen(b, 0.12, 1.24, -0.45, 0.2, 0.8);
  return b.build({ ao: 0.25, y0: 0, y1: 0.5, rig: true });
}

const MELONS = [[-0.7, 0.2, 0.36], [0, 0.2, 0.44], [0.7, 0.2, 0.36], [-0.68, 0.2, -0.34], [0.02, 0.2, -0.28], [0.7, 0.2, -0.34]];
function melonPatch() {
  const b = new Builder();
  b.add(rbox(2.06, 0.22, 1.66, 0.09), 0x8a5c3e, { p: [0, 0.1, 0] });
  for (const z of [-0.84, 0.84]) b.add(cyl(0.085, 0.085, 2.2, 7), WOOD, { p: [0, 0.14, z], r: [0, 0, Math.PI / 2] });
  for (const x of [-1.04, 1.04]) b.add(cyl(0.085, 0.085, 1.7, 8), WOOD, { p: [x, 0.14, 0], r: [Math.PI / 2, 0, 0] });
  for (const z of [-0.02, 0.66, -0.62]) b.add(rbox(1.9, 0.06, 0.16, 0.03), 0x74492f, { p: [0, 0.215, z] });
  const sway = { b: B.sway, v: [0, 0.2, 0] };
  for (let i = 0; i < 17; i++) {
    const x = -0.92 + ((i * 0.618) % 1) * 1.84, z = -0.68 + (((i * 7) % 17) / 17) * 1.36, a = i * 2.4;
    if (MELONS.some(([mx, , mz]) => Math.hypot(mx - x, mz - z) < 0.27)) continue;
    b.add(blob(0.18, 0.035, 0.15, { w: 7, h: 4 }), i % 3 ? 0x69b24f : 0x86c95f, { p: [x, 0.33 + (i % 3) * 0.04, z], r: [0.25, a, 0.2], ...sway });
  }
  for (const [x, z] of [[-0.35, 0.05], [0.37, 0.02], [0.35, 0.66]]) b.add(blob(0.07, 0.03, 0.07, { w: 5, h: 4 }), 0xffd84f, { p: [x, 0.4, z], ...sway });
  // little trellis at the back
  b.pair(cyl(0.035, 0.035, 0.9, 6), 0x9cbf62, { p: [0.85, 0.5, -0.76] }).add(cyl(0.03, 0.03, 1.8, 6), 0x9cbf62, { p: [0, 0.85, -0.76], r: [0, 0, Math.PI / 2] });
  for (const x of [-0.7, -0.35, 0.05, 0.4, 0.72]) b.add(blob(0.16, 0.12, 0.09, { w: 8, h: 5 }), 0x7cc25a, { p: [x, 0.84 + Math.sin(x * 9) * 0.06, -0.74], ...sway });
  return b.build({ ao: 0.2, y0: 0, y1: 0.35, rig: true });
}

// Machines: goods in on the left, the works in the middle, finished goods on the right.
function counter(b, front, trim) {
  b.add(rbox(1.8, 0.5, 1.36, 0.07), front, { p: [0, 0.27, 0] }).add(rbox(1.86, 0.09, 1.42, 0.045), WOOD_L, { p: [0, 0.55, 0] });
  for (let i = 0; i < 6; i++) b.add(rbox(0.15, 0.36, 0.03, 0.012), i % 2 ? trim : CREAM, { p: [-0.7 + i * 0.28, 0.27, 0.685] });
  b.add(rbox(0.68, 0.1, 0.78, 0.035), WOOD, { p: [-0.55, 0.6, 0.25] }).add(rbox(0.68, 0.04, 0.78, 0.02), 0xfaf3e4, { p: [0.55, 0.615, 0.25] });
}
function juicer() {
  const b = new Builder(); counter(b, 0xe58a35, 0xf7b24c);
  b.add(rbox(0.62, 0.5, 0.5, 0.12, 2), 0xff9a2e, { p: [0, 0.84, -0.36] }).add(cyl(0.3, 0.24, 0.12, 14), CREAM, { p: [0, 1.13, -0.36] });
  b.add(blob(0.3, 0.3, 0.3, { w: 12, h: 8 }), 0xffab3d, { p: [0, 1.3, -0.36], b: B.spinY, v: [0, 1.3, -0.36] });
  for (let i = 0; i < 6; i++) b.add(rbox(0.05, 0.42, 0.05, 0.02), 0xffd58a, { p: [Math.sin(i * 1.047) * 0.27, 1.33, -0.36 + Math.cos(i * 1.047) * 0.27], r: [Math.cos(i * 1.047) * -0.25, 0, Math.sin(i * 1.047) * 0.25], b: B.spinY, v: [0, 1.3, -0.36] });
  b.add(cyl(0.05, 0.05, 0.22, 8), 0x8c8f94, { p: [0, 1.66, -0.36], b: B.piston }).add(blob(0.1, 0.08, 0.1, S), 0xe5463c, { p: [0, 1.79, -0.36], b: B.piston });
  b.add(cyl(0.045, 0.045, 0.24, 8), 0x8c8f94, { p: [0.18, 0.78, -0.08], r: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.12, 0.12, 0.03, 12), 0xfff6e2, { p: [0, 0.9, -0.1], r: [Math.PI / 2, 0, 0] }).add(cyl(0.09, 0.09, 0.035, 12), 0xff8c1f, { p: [0, 0.9, -0.098], r: [Math.PI / 2, 0, 0] });
  return b.build({ ao: 0.25, y0: 0, y1: 0.5, rig: true });
}
function steamer() {
  const b = new Builder(); counter(b, 0xa8644a, 0xd98a5e);
  b.add(cyl(0.4, 0.44, 0.22, 14), 0x6e6a70, { p: [0, 0.68, -0.34] }).add(torus(0.41, 0.035, 14, 4), 0x8c878d, { p: [0, 0.79, -0.34], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 2; i++) {
    b.add(cyl(0.37, 0.37, 0.24, 14), i ? 0xe9c587 : 0xdfb570, { p: [0, 0.92 + i * 0.26, -0.34] });
    b.add(torus(0.375, 0.022, 14, 4), 0xb98647, { p: [0, 0.83 + i * 0.26, -0.34], r: [Math.PI / 2, 0, 0] });
  }
  const lid = { b: B.piston };
  b.add(blob(0.38, 0.15, 0.38, { w: 14, h: 6 }), 0xf0d49c, { p: [0, 1.32, -0.34], ...lid }).add(torus(0.37, 0.03, 14, 4), 0xb98647, { p: [0, 1.32, -0.34], r: [Math.PI / 2, 0, 0], ...lid });
  b.add(torus(0.075, 0.025, 8, 4, Math.PI), WOOD_D, { p: [0, 1.45, -0.34], ...lid });
  return b.build({ ao: 0.25, y0: 0, y1: 0.5, rig: true });
}
function icebar() {
  const b = new Builder(); counter(b, 0x7fc8d8, 0xffffff);
  b.pair(cyl(0.04, 0.04, 1.35, 7), 0xffffff, { p: [0.82, 1.2, -0.56] });
  for (let i = 0; i < 7; i++) b.add(rbox(0.275, 0.05, 0.62, 0.02), i % 2 ? 0xffffff : 0x79c96a, { p: [-0.81 + i * 0.27, 1.86, -0.42], r: [0.28, 0, 0] });
  for (let i = 0; i < 7; i++) b.add(blob(0.135, 0.08, 0.04, { w: 8, h: 4 }), i % 2 ? 0xffffff : 0x79c96a, { p: [-0.81 + i * 0.27, 1.76, -0.115] });
  // shaver: ice block pressed by a hand wheel
  b.add(rbox(0.46, 0.1, 0.42, 0.04), 0x3f7fb3, { p: [0, 0.66, -0.36] }).add(rbox(0.09, 0.85, 0.12, 0.03), 0x3f7fb3, { p: [0, 1.02, -0.56] }).add(rbox(0.1, 0.1, 0.36, 0.03), 0x3f7fb3, { p: [0, 1.42, -0.42] });
  b.add(rbox(0.32, 0.32, 0.3, 0.05), 0xd9f6ff, { p: [0, 1.02, -0.34], b: B.piston }).add(cyl(0.13, 0.13, 0.05, 10), 0x2f6591, { p: [0, 1.25, -0.34], b: B.piston });
  b.add(torus(0.19, 0.03, 12, 4), 0xe5463c, { p: [0.12, 1.42, -0.3], r: [0, Math.PI / 2, 0], b: B.spinX, v: [0.12, 1.42, -0.3] }).add(rbox(0.03, 0.36, 0.045, 0.012), 0xe5463c, { p: [0.12, 1.42, -0.3], b: B.spinX, v: [0.12, 1.42, -0.3] });
  return b.build({ ao: 0.2, y0: 0, y1: 0.5, rig: true });
}
function pedestal() {
  const b = new Builder();
  b.add(rbox(1.4, 0.26, 1.4, 0.09), 0xa9a49d, { p: [0, 0.13, 0] }).add(rbox(1.14, 0.32, 1.14, 0.08), 0xc9c3b8, { p: [0, 0.4, 0] }).add(rbox(1.26, 0.1, 1.26, 0.045), 0xe3dccd, { p: [0, 0.58, 0] });
  b.add(rbox(0.6, 0.2, 0.04, 0.02), 0xffd257, { p: [0, 0.4, 0.575] }).add(blob(0.05, 0.05, 0.02, { w: 8, h: 4 }), 0xb9792a, { p: [0, 0.4, 0.6] });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.add(blob(0.13, 0.12, 0.13, { w: 8, h: 5 }), [0xf7a8b8, 0xffffff, 0xf2657a, 0xffd84f][i], { p: [Math.cos(a) * 0.86, 0.3, Math.sin(a) * 0.86] }); }
  return b.build({ ao: 0.3, y0: 0, y1: 0.4 });
}

function compost() {
  const b = new Builder(), h = 0.56;
  for (const x of [-h, h]) for (const z of [-h, h]) b.add(rbox(0.13, 0.86, 0.13, 0.035), WOOD_D, { p: [x, 0.43, z] });
  for (let i = 0; i < 3; i++) { const y = 0.17 + i * 0.25, c = i % 2 ? WOOD_L : WOOD; b.pair(rbox(0.07, 0.18, 1.06, 0.025), c, { p: [h, y, 0] }); for (const z of [-h, h]) b.add(rbox(1.06, 0.18, 0.07, 0.025), c, { p: [0, y, z] }); }
  // a heap of leaves and peel, with something already growing out of it
  b.add(blob(0.5, 0.26, 0.5, { n: 2.6, w: 10, h: 5 }), 0x7a5238, { p: [0, 0.62, 0] });
  for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.12 * Math.sqrt(i); b.add(blob(0.13, 0.03, 0.08, { w: 6, h: 4 }), [0x86c95f, 0xff9a2e, 0x5fae4e, 0xf2ce6b][i % 4], { p: [Math.cos(a) * r, 0.88 - r * 0.3, Math.sin(a) * r], r: [0.3, a, 0.25] }); }
  b.add(cyl(0.022, 0.03, 0.34, 5), 0x6fb35a, { p: [0, 1.02, 0] }); b.pair(blob(0.15, 0.03, 0.08, { w: 7, h: 4 }), 0x8ccb6c, { p: [0.13, 1.2, 0], r: [0, 0, 0.45] });
  // a leaf on the front tells what it is for
  b.add(rbox(0.46, 0.4, 0.05, 0.03), CREAM, { p: [0, 0.44, h + 0.06] }).add(blob(0.13, 0.085, 0.02, { w: 8, h: 4 }), 0x5fae4e, { p: [0, 0.45, h + 0.09], r: [0, 0, 0.6] });
  return b.build({ ao: 0.3, y0: 0, y1: 0.4 });
}

export const STATION_MODELS = { compost: [compost, false], pool: [pool, false], tree: [orangeTree, true], coop: [coop, true], patch: [melonPatch, true], juicer: [juicer, true], steamer: [steamer, true], icebar: [icebar, true], statue: [pedestal, false] };
export const modelOf = (id) => (id.startsWith('pool') ? 'pool' : id.startsWith('melon') ? 'patch' : id.replace(/\d+$/, ''));
export const SLOTS = { tree: TREE_FRUIT, coop: EGGS, patch: MELONS };
// Goods on a counter: k-th thing in the crate / on the tray.
// The height of the two trays, where it is not spring's.
const TRAYS = { freezer: [0.88, 0.885], opener: [0.69, 0.675], toppings: [0.69, 0.685], skewer: [0.69, 0.685], grill: [0.69, 0.685], breading: [0.69, 0.685], fryer: [0.69, 0.685] };
export const inSlot = (k, out, model) => { out[0] = -0.7 + (k % 2) * 0.3; out[1] = (TRAYS[model]?.[0] ?? 0.65) + Math.floor(k / 4) * 0.25; out[2] = 0.42 - (Math.floor(k / 2) % 2) * 0.32; return out; };
export const outSlot = (k, out, model) => { out[0] = 0.4 + (k % 2) * 0.31; out[1] = (TRAYS[model]?.[1] ?? 0.635) + Math.floor(k / 4) * 0.42; out[2] = 0.42 - (Math.floor(k / 2) % 2) * 0.32; return out; };
