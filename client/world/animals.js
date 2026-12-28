// Every animal is built facing +z, feet at y = 0, about 1.4 m tall, neck at (0, .85, 0).
import { Builder, blob, rbox, cyl, torus, lathe, BONE as B } from './kit.js';

export const INK = 0x33241f, WHITE = 0xfffaf0, PINK = 0xf29a9a;
export const S8 = { w: 6, h: 5 }, S10 = { w: 8, h: 5 };
const pear = (v) => { const k = 1 - v.y * 0.35; v.x *= k; v.z *= k; };

export const COLOR_HEX = { caramel: 0xd2904e, cocoa: 0x8a5a3c, cream: 0xf0d9ac, rose: 0xeb9c9c, mint: 0x8fd0ae, sky: 0x8bbde4 };

function body(b, { fur, belly, limb = fur, arm = limb, t = 0, r = 0.37 }) {
  b.add(blob(r, 0.4, r * 0.9, { n: 2.3, w: 12, h: 7, f: pear }), fur, { p: [0, 0.5, 0], t });
  if (belly) b.add(blob(r * 0.74, 0.31, 0.12, S10), belly, { p: [0, 0.47, r * 0.76], r: [-0.16, 0, 0], t });
  b.pair(blob(0.135, 0.1, 0.19, S8), limb, { p: [0.17, 0.09, 0.07], b: B.legL, v: [0.17, 0.38, 0], t });
  b.pair(blob(0.095, 0.21, 0.1, S8), arm, { p: [r + 0.005, 0.57, 0.05], r: [0, 0, 0.28], b: B.armL, v: [r - 0.06, 0.74, 0.03], t });
}
// Round open eyes, swapped by the rig for happy closed arcs while soaking.
export function eyes(b, x, y, z, r = 0.05, { yaw = 0.35, white = 0 } = {}) {
  if (white) b.pair(blob(white, white, white * 0.5, S8), WHITE, { p: [x, y, z - 0.02], r: [-0.15, yaw, 0], b: B.head });
  b.pair(blob(r, r * 1.25, r * 0.6, S8), INK, { p: [x, y, z], r: [-0.1, yaw, 0], b: B.eye, v: [x, y, z] });
  b.pair(blob(r * 0.36, r * 0.36, r * 0.25, { w: 5, h: 4 }), 0xffffff, { p: [x + r * 0.2, y + r * 0.55, z + r * 0.5], b: B.eye, v: [x, y, z] });
  b.pair(torus(r * 1.25, r * 0.36, 6, 3, Math.PI), INK, { p: [x, y - r * 0.5, z + r * 0.35], r: [-0.1, yaw, 0], b: B.joy, v: [x, y, z] });
}
const cheeks = (b, x, y, z, yaw = 0.6, c = PINK) => b.pair(blob(0.06, 0.04, 0.02, { w: 8, h: 4 }), c, { p: [x, y, z], r: [0, yaw, 0], b: B.head });
export const H = (o = {}) => ({ b: B.head, ...o });
export const orange = (b, y, z, s = 1) => {
  b.add(blob(0.15 * s, 0.135 * s, 0.15 * s, S10), 0xff9a2e, H({ p: [0, y, z] }));
  b.add(cyl(0.012, 0.016, 0.06, 5), 0x6b4a2c, H({ p: [0, y + 0.15 * s, z] }));
  b.add(blob(0.085, 0.018, 0.045, S8), 0x6fb04a, H({ p: [0.07, y + 0.16 * s, z], r: [0, 0.4, 0.25] }));
};

// gold: the statue's version, all metal and without the player's tint. bare: without the orange, for players with a wardrobe.
export function capybara({ gold = false, bare = false } = {}) {
  const b = new Builder(), t = gold ? 0 : 1;
  const c = (k) => (gold ? [0xffd257, 0xf0b53a, 0xd9962a][k] : [0xffffff, 0xd9cdc6, 0xa08d86][k]);
  const ink = gold ? 0x9c6218 : INK;
  body(b, { fur: c(0), limb: c(1), arm: c(0), t, r: 0.4 });
  b.add(blob(0.29, 0.3, 0.1, S10), gold ? c(0) : 0xffffff, { p: [0, 0.46, 0.3], r: [-0.14, 0, 0], t: gold ? 0 : 0.55 });
  // the blunt, boxy head is what makes it a capybara
  b.add(blob(0.335, 0.27, 0.36, { n: 3, w: 12, h: 8 }), c(0), H({ p: [0, 1.07, 0.02], t }));
  b.add(blob(0.262, 0.2, 0.27, { n: 3.6, w: 12, h: 7 }), c(0), H({ p: [0, 0.99, 0.34], r: [0.05, 0, 0], t }));
  b.add(blob(0.19, 0.07, 0.05, { n: 2.8, w: 10, h: 5 }), c(2), H({ p: [0, 1.105, 0.585], r: [-0.5, 0, 0], t }));
  b.pair(blob(0.024, 0.022, 0.018, { w: 6, h: 4 }), ink, H({ p: [0.085, 1.125, 0.622], r: [-0.4, 0, 0] }));
  b.add(rbox(0.016, 0.07, 0.02, 0.006), ink, H({ p: [0, 1.02, 0.612] }));
  b.pair(torus(0.05, 0.012, 5, 3, Math.PI), ink, H({ p: [0.05, 0.975, 0.608], r: [0, 0, Math.PI] }));
  // sleepy eyes: dark beads under a heavy lid, set high enough to look over the muzzle
  b.pair(blob(0.064, 0.066, 0.04, S8), ink, { p: [0.222, 1.232, 0.29], r: [-0.3, 0.45, 0], b: B.eye, v: [0.222, 1.225, 0.29] });
  b.pair(blob(0.016, 0.016, 0.01, { w: 5, h: 4 }), 0xffffff, { p: [0.232, 1.222, 0.333], b: B.eye, v: [0.222, 1.225, 0.29] });
  b.pair(blob(0.08, 0.046, 0.052, S8), c(0), H({ p: [0.224, 1.272, 0.272], r: [-0.3, 0.45, -0.07], t, k: 0.97 }));
  b.pair(torus(0.052, 0.016, 6, 3, Math.PI), ink, { p: [0.222, 1.235, 0.308], r: [-0.2, 0.45, Math.PI], b: B.joy, v: [0.222, 1.225, 0.3] });
  if (!gold) cheeks(b, 0.268, 1.07, 0.35, 1.0);
  b.pair(blob(0.075, 0.085, 0.045, S8), c(1), { p: [0.235, 1.345, -0.13], r: [-0.2, 0.3, -0.25], b: B.ear, v: [0.2, 1.28, -0.13], t });
  b.pair(blob(0.042, 0.05, 0.02, { w: 5, h: 4 }), gold ? c(2) : 0xd98c86, { p: [0.238, 1.345, -0.095], r: [-0.2, 0.3, -0.25], b: B.ear, v: [0.2, 1.28, -0.13] });
  if (!bare) orange(b, 1.45, 0.04);
  return b.build({ ao: 0.28, y0: 0, y1: 0.7, rig: true });
}

const GUEST = {
  rabbit(b) {
    const f = 0xf6efe6;
    body(b, { fur: f, belly: 0xffffff, r: 0.34 });
    b.add(blob(0.33, 0.3, 0.31, { w: 12, h: 8 }), f, H({ p: [0, 1.08, 0.02] }));
    b.pair(blob(0.1, 0.34, 0.06, S10), f, { p: [0.15, 1.58, -0.05], r: [-0.12, 0, -0.16], b: B.ear, v: [0.12, 1.32, -0.05] });
    b.pair(blob(0.055, 0.25, 0.03, S8), 0xf5a9ae, { p: [0.153, 1.58, -0.005], r: [-0.12, 0, -0.16], b: B.ear, v: [0.12, 1.32, -0.05] });
    b.pair(blob(0.11, 0.08, 0.08, S8), 0xffffff, H({ p: [0.075, 0.98, 0.29] }));
    b.add(blob(0.045, 0.032, 0.03, S8), 0xee7f8c, H({ p: [0, 1.05, 0.35] }));
    b.add(rbox(0.07, 0.07, 0.03, 0.01), 0xffffff, H({ p: [0, 0.9, 0.33] }));
    eyes(b, 0.17, 1.14, 0.275); cheeks(b, 0.24, 1.02, 0.225);
    b.add(blob(0.12, 0.12, 0.12, S8), 0xffffff, { p: [0, 0.35, -0.37], b: B.tail, v: [0, 0.35, -0.3] });
  },
  fox(b) {
    const f = 0xf0803a, d = 0x4a3029;
    body(b, { fur: f, belly: WHITE, limb: d, r: 0.33 });
    b.add(blob(0.36, 0.28, 0.3, { w: 12, h: 8 }), f, H({ p: [0, 1.07, 0] }));
    b.pair(blob(0.2, 0.15, 0.17, S10), WHITE, H({ p: [0.17, 0.97, 0.14] }));
    b.add(blob(0.11, 0.09, 0.2, S10), WHITE, H({ p: [0, 0.99, 0.31], r: [0.08, 0, 0] }));
    b.add(blob(0.1, 0.05, 0.17, S8), f, H({ p: [0, 1.055, 0.3], r: [0.15, 0, 0] }));
    b.add(blob(0.05, 0.042, 0.04, S8), INK, H({ p: [0, 1.03, 0.5] }));
    b.pair(cyl(0.02, 0.15, 0.32, 8), f, { p: [0.23, 1.38, -0.05], r: [-0.05, 0, -0.22], b: B.ear, v: [0.2, 1.25, -0.05] });
    b.pair(cyl(0.012, 0.06, 0.13, 8), d, { p: [0.266, 1.505, -0.05], r: [-0.05, 0, -0.22], b: B.ear, v: [0.2, 1.25, -0.05] });
    b.pair(cyl(0.01, 0.085, 0.2, 6), WHITE, { p: [0.225, 1.35, 0.045], r: [-0.05, 0, -0.22], b: B.ear, v: [0.2, 1.25, -0.05] });
    eyes(b, 0.16, 1.13, 0.262);
    b.add(blob(0.17, 0.34, 0.17, S10), f, { p: [0.05, 0.62, -0.5], r: [-0.5, 0, 0], b: B.tail, v: [0, 0.3, -0.3] });
    b.add(blob(0.13, 0.15, 0.13, S10), WHITE, { p: [0.05, 0.87, -0.63], r: [-0.5, 0, 0], b: B.tail, v: [0, 0.3, -0.3] });
  },
  panda(b) {
    const k = 0x3b3436;
    body(b, { fur: WHITE, limb: k, r: 0.39 });
    b.add(blob(0.405, 0.16, 0.36, S10), k, { p: [0, 0.76, 0] });
    b.add(blob(0.39, 0.32, 0.33, { w: 12, h: 8 }), WHITE, H({ p: [0, 1.09, 0] }));
    b.pair(blob(0.125, 0.125, 0.07, S10), k, { p: [0.3, 1.37, -0.04], b: B.ear, v: [0.25, 1.28, -0.04] });
    b.pair(blob(0.1, 0.125, 0.05, S10), k, H({ p: [0.165, 1.1, 0.275], r: [-0.05, 0.4, 0.5] }));
    eyes(b, 0.158, 1.125, 0.325, 0.04, { white: 0.055 });
    b.pair(torus(0.05, 0.016, 6, 3, Math.PI), WHITE, { p: [0.158, 1.105, 0.335], r: [-0.1, 0.35, 0], b: B.joy, v: [0.158, 1.12, 0.33] });
    b.add(blob(0.12, 0.085, 0.07, S10), 0xffffff, H({ p: [0, 0.98, 0.3] }));
    b.add(blob(0.05, 0.034, 0.03, S8), INK, H({ p: [0, 1.02, 0.36] }));
    cheeks(b, 0.29, 0.98, 0.215, 0.8);
  },
  frog(b) {
    const f = 0x7cc651, l = 0xe9f2b0;
    body(b, { fur: f, belly: l, r: 0.36 });
    b.add(blob(0.43, 0.25, 0.33, { n: 2.3, w: 12, h: 8 }), f, H({ p: [0, 1.04, 0] }));
    b.add(blob(0.37, 0.12, 0.29, { w: 14, h: 6 }), l, H({ p: [0, 0.94, 0.06] }));
    b.pair(blob(0.14, 0.15, 0.13, S10), f, H({ p: [0.23, 1.28, 0.07] }));
    b.pair(blob(0.105, 0.105, 0.05, S10), 0xffffff, H({ p: [0.24, 1.3, 0.165], r: [-0.15, 0.15, 0] }));
    eyes(b, 0.24, 1.3, 0.21, 0.058, { yaw: 0.15 });
    b.add(torus(0.23, 0.016, 12, 4, Math.PI * 0.8), INK, H({ p: [0, 1.145, 0.292], r: [0.3, 0, Math.PI * 1.1] }));
    b.pair(blob(0.018, 0.014, 0.01, { w: 5, h: 4 }), 0x3f6d2a, H({ p: [0.04, 1.1, 0.335] }));
    cheeks(b, 0.33, 1.02, 0.23, 0.8);
  },
  bear(b) {
    const f = 0x7a4a33, l = 0xe6bf93;
    body(b, { fur: f, belly: l, r: 0.41 });
    b.add(blob(0.38, 0.33, 0.34, { w: 12, h: 8 }), f, H({ p: [0, 1.1, 0] }));
    b.pair(blob(0.13, 0.13, 0.07, S10), f, { p: [0.29, 1.38, -0.03], b: B.ear, v: [0.25, 1.28, -0.03] });
    b.pair(blob(0.078, 0.078, 0.04, S8), l, { p: [0.29, 1.38, 0.025], b: B.ear, v: [0.25, 1.28, -0.03] });
    b.add(blob(0.175, 0.13, 0.12, S10), l, H({ p: [0, 1.0, 0.3] }));
    b.add(blob(0.068, 0.045, 0.04, S8), INK, H({ p: [0, 1.065, 0.4] }));
    b.add(rbox(0.018, 0.07, 0.02, 0.005), INK, H({ p: [0, 1.0, 0.415] }));
    eyes(b, 0.18, 1.17, 0.285); cheeks(b, 0.27, 1.05, 0.24, 0.8, 0xe58a78);
  },
  cat(b) {
    const f = 0x9aa3b8, d = 0x69728a;
    body(b, { fur: f, belly: WHITE, limb: WHITE, arm: f, r: 0.33 });
    b.add(blob(0.36, 0.29, 0.3, { w: 12, h: 8 }), f, H({ p: [0, 1.07, 0] }));
    b.pair(cyl(0.015, 0.13, 0.24, 4), f, { p: [0.22, 1.38, -0.01], r: [0, 0.3, -0.25], b: B.ear, v: [0.2, 1.25, 0] });
    b.pair(cyl(0.01, 0.08, 0.15, 4), 0xf5a9ae, { p: [0.215, 1.36, 0.05], r: [0, 0.3, -0.25], b: B.ear, v: [0.2, 1.25, 0] });
    b.add(rbox(0.05, 0.05, 0.2, 0.02), d, H({ p: [0, 1.345, 0.09], r: [0.35, 0, 0] }));
    b.pair(rbox(0.045, 0.05, 0.17, 0.02), d, H({ p: [0.1, 1.335, 0.075], r: [0.35, 0, -0.25] }));
    b.pair(rbox(0.12, 0.035, 0.05, 0.015), d, H({ p: [0.335, 1.06, 0.1], r: [0, 0.9, 0.1] }));
    b.pair(blob(0.1, 0.075, 0.07, S8), WHITE, H({ p: [0.065, 0.97, 0.27] }));
    b.add(blob(0.038, 0.028, 0.03, S8), 0xee7f8c, H({ p: [0, 1.025, 0.34] }));
    b.pair(rbox(0.22, 0.014, 0.014, 0.005), WHITE, H({ p: [0.29, 0.98, 0.27], r: [0, 0.35, 0.1] }));
    b.pair(rbox(0.21, 0.014, 0.014, 0.005), WHITE, H({ p: [0.285, 0.94, 0.27], r: [0, 0.35, -0.12] }));
    eyes(b, 0.165, 1.12, 0.265, 0.052);
    b.add(blob(0.06, 0.3, 0.06, S8), f, { p: [0.12, 0.6, -0.42], r: [-0.35, 0, -0.2], b: B.tail, v: [0, 0.32, -0.3] });
    b.add(blob(0.065, 0.1, 0.065, S8), d, { p: [0.17, 0.85, -0.5], r: [-0.35, 0, -0.2], b: B.tail, v: [0, 0.32, -0.3] });
  },
  duck(b) {
    const f = 0xffd84f, o = 0xff9433;
    body(b, { fur: f, belly: 0xffeea6, limb: o, arm: 0xf5c63a, r: 0.36 });
    b.add(blob(0.32, 0.31, 0.31, { w: 12, h: 8 }), f, H({ p: [0, 1.1, 0] }));
    b.add(blob(0.19, 0.045, 0.17, { n: 2.6, w: 12, h: 5 }), o, H({ p: [0, 1.055, 0.36], r: [-0.08, 0, 0] }));
    b.add(blob(0.15, 0.035, 0.13, S10), 0xe5742a, H({ p: [0, 0.995, 0.33], r: [0.12, 0, 0] }));
    b.add(blob(0.05, 0.12, 0.05, S8), f, H({ p: [0, 1.44, -0.02], r: [-0.4, 0, 0] }));
    b.pair(blob(0.04, 0.1, 0.04, S8), f, H({ p: [0.05, 1.42, -0.04], r: [-0.4, 0, -0.6] }));
    eyes(b, 0.165, 1.17, 0.255); cheeks(b, 0.23, 1.04, 0.215);
    b.add(blob(0.12, 0.09, 0.16, S8), f, { p: [0, 0.48, -0.4], r: [0.6, 0, 0], b: B.tail, v: [0, 0.4, -0.3] });
  },
};
// top: where a towel lies; bubble and stack heights follow from it. tz: towel's depth.
export const GUEST_TOP = { rabbit: 1.37, fox: 1.34, panda: 1.4, frog: 1.28, bear: 1.42, cat: 1.36, duck: 1.4 };
export const guest = (kind) => { const b = new Builder(); GUEST[kind](b); return b.build({ ao: 0.25, y0: 0, y1: 0.6, rig: true }); };

const HELPER = {
  // cashier: slim otter with a teal apron, coin pouch and a visor
  otter(b) {
    const f = 0x8d6043, l = 0xf1dcbc, a = 0x2f9c95;
    body(b, { fur: f, belly: l, r: 0.31 });
    b.add(blob(0.345, 0.2, 0.31, { n: 2.6, w: 14, h: 6 }), a, { p: [0, 0.36, 0.035] });
    b.add(rbox(0.36, 0.26, 0.06, 0.03), a, { p: [0, 0.6, 0.285], r: [-0.22, 0, 0] });
    b.add(blob(0.13, 0.1, 0.07, S10), 0xffd257, { p: [0, 0.37, 0.35] });
    b.add(blob(0.32, 0.26, 0.29, { w: 12, h: 8 }), f, H({ p: [0, 1.06, 0] }));
    b.add(blob(0.24, 0.15, 0.13, S10), l, H({ p: [0, 0.98, 0.215] }));
    b.add(blob(0.065, 0.045, 0.04, S8), INK, H({ p: [0, 1.065, 0.34] }));
    b.pair(blob(0.06, 0.06, 0.04, S8), f, { p: [0.28, 1.2, -0.03], b: B.ear, v: [0.25, 1.16, 0] });
    b.pair(rbox(0.2, 0.012, 0.012, 0.004), WHITE, H({ p: [0.25, 0.99, 0.26], r: [0, 0.4, 0.1] }));
    eyes(b, 0.15, 1.125, 0.255); cheeks(b, 0.23, 1.02, 0.23);
    b.add(lathe([[0.3, 0], [0.33, 0.09], [0.3, 0.17], [0.16, 0.205], [0, 0.21]], 12), a, H({ p: [0, 1.2, -0.01] }));
    b.add(blob(0.24, 0.025, 0.2, { w: 12, h: 4 }), 0x24807a, H({ p: [0, 1.24, 0.29], r: [0.25, 0, 0] }));
    b.add(cyl(0.055, 0.055, 0.03, 10), 0xffd257, H({ p: [0, 1.3, 0.325], r: [Math.PI / 2 - 0.1, 0, 0] }));
    b.add(blob(0.1, 0.08, 0.36, S10), 0x7b5138, { p: [0, 0.17, -0.5], r: [0.12, 0, 0], b: B.tail, v: [0, 0.2, -0.25] });
  },
  // picker: monkey with a green neckerchief and a straw hat
  monkey(b) {
    const f = 0xa9714a, l = 0xf6cfa8;
    body(b, { fur: f, belly: l, r: 0.31 });
    b.add(torus(0.23, 0.07, 14, 5), 0x4d9e4b, { p: [0, 0.82, 0.02], r: [Math.PI / 2 + 0.1, 0, 0] });
    b.add(cyl(0.02, 0.12, 0.2, 5), 0x4d9e4b, { p: [0, 0.7, 0.31], r: [Math.PI - 0.15, 0, 0] });
    b.add(blob(0.31, 0.28, 0.28, { w: 12, h: 8 }), f, H({ p: [0, 1.07, 0] }));
    b.pair(blob(0.13, 0.14, 0.05, S10), f, { p: [0.36, 1.07, -0.01], r: [0, -0.3, 0], b: B.ear, v: [0.28, 1.07, 0] });
    b.pair(blob(0.085, 0.095, 0.03, S8), 0xf0a58c, { p: [0.365, 1.07, 0.035], r: [0, -0.3, 0], b: B.ear, v: [0.28, 1.07, 0] });
    b.pair(blob(0.13, 0.13, 0.08, S10), l, H({ p: [0.095, 1.11, 0.215], r: [0, 0.3, 0] }));
    b.add(blob(0.2, 0.12, 0.12, S10), l, H({ p: [0, 0.965, 0.22] }));
    b.pair(blob(0.014, 0.018, 0.01, { w: 5, h: 4 }), 0x8c5a3c, H({ p: [0.025, 1.02, 0.325] }));
    b.add(torus(0.075, 0.012, 8, 4, Math.PI), INK, H({ p: [0, 0.965, 0.332], r: [0, 0, Math.PI] }));
    eyes(b, 0.105, 1.12, 0.28); cheeks(b, 0.19, 0.99, 0.27);
    b.add(lathe([[0.5, 0], [0.49, 0.03], [0.27, 0.07], [0.25, 0.2], [0.17, 0.26], [0, 0.27]], 16), 0xf0cf7c, H({ p: [0, 1.22, -0.03], r: [-0.1, 0, 0] }));
    b.add(cyl(0.262, 0.28, 0.06, 14, true), 0xd9553f, H({ p: [0, 1.325, -0.04], r: [-0.1, 0, 0] }));
    b.add(torus(0.17, 0.04, 9, 5, Math.PI * 1.4), f, { p: [0, 0.45, -0.46], r: [0, Math.PI / 2, 0], b: B.tail, v: [0, 0.3, -0.28] });
  },
  // waiter: masked tanuki with a red happi coat, a ringed tail and the magic leaf on its head
  tanuki(b) {
    const f = 0xa58c74, d = 0x4d3c38, l = 0xefe0c8, a = 0xd8483e;
    body(b, { fur: f, belly: l, limb: d, r: 0.36 });
    b.add(blob(0.405, 0.3, 0.355, { n: 2.4, w: 12, h: 7 }), a, { p: [0, 0.58, -0.035] });
    b.pair(rbox(0.07, 0.42, 0.05, 0.02), WHITE, { p: [0.12, 0.6, 0.33], r: [-0.2, 0, 0.12] });
    b.add(torus(0.37, 0.04, 16, 4), 0x33456b, { p: [0, 0.42, 0], r: [Math.PI / 2, 0, 0] });
    b.add(blob(0.37, 0.28, 0.3, { w: 12, h: 8 }), f, H({ p: [0, 1.07, 0] }));
    b.pair(blob(0.17, 0.12, 0.12, S10), l, H({ p: [0.21, 0.97, 0.14] }));
    b.pair(blob(0.13, 0.085, 0.06, S10), d, H({ p: [0.16, 1.09, 0.255], r: [0, 0.45, -0.35] }));
    b.add(blob(0.1, 0.075, 0.14, S10), l, H({ p: [0, 0.99, 0.31] }));
    b.add(blob(0.05, 0.04, 0.035, S8), INK, H({ p: [0, 1.03, 0.44] }));
    b.pair(blob(0.1, 0.11, 0.055, S8), d, { p: [0.27, 1.3, -0.02], r: [0, 0, -0.3], b: B.ear, v: [0.24, 1.22, 0] });
    b.pair(blob(0.06, 0.065, 0.03, S8), l, { p: [0.268, 1.295, 0.03], r: [0, 0, -0.3], b: B.ear, v: [0.24, 1.22, 0] });
    eyes(b, 0.15, 1.115, 0.305, 0.036, { white: 0.05 });
    b.add(blob(0.17, 0.02, 0.11, S10), 0x6fb04a, H({ p: [0, 1.365, 0.05], r: [0.1, 0.5, 0.06] }));
    b.add(rbox(0.13, 0.015, 0.02, 0.005), 0x4f8a36, H({ p: [-0.17, 1.375, 0.14], r: [0, 0.5, 0.1] }));
    b.add(blob(0.17, 0.17, 0.36, { w: 8, h: 7 }), (x, y, z) => (Math.sin(z * 26) > 0 ? d : f), { p: [0, 0.32, -0.55], r: [0.35, 0, 0], b: B.tail, v: [0, 0.3, -0.28] });
  },
};
export const ROLE_KIND = { cashier: 'otter', picker: 'monkey', waiter: 'tanuki' };
export const HELPER_TOP = { otter: 1.42, monkey: 1.5, tanuki: 1.42 };
export const helper = (kind) => { const b = new Builder(); HELPER[kind](b); return b.build({ ao: 0.25, y0: 0, y1: 0.6, rig: true }); };

// Folded towel with a coloured stripe (tinted per guest).
export function towel() {
  const b = new Builder();
  b.add(rbox(0.4, 0.07, 0.26, 0.03), 0xf3ecdf, { p: [0, 0.035, 0] }).add(rbox(0.37, 0.06, 0.24, 0.028), 0xffffff, { p: [0.005, 0.09, 0] });
  b.pair(rbox(0.055, 0.075, 0.25, 0.012), 0xffffff, { p: [0.1, 0.09, 0], t: 1 });
  return b.build();
}
export function tray() {
  const b = new Builder();
  b.add(rbox(0.92, 0.05, 0.62, 0.025), 0xb97a45).add(rbox(0.82, 0.03, 0.52, 0.015), 0xdba067, { p: [0, 0.02, 0] });
  return b.build();
}
