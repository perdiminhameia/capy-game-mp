// The big things of the beach's second half: the cheese truck and its parking bay, the shrimp net, the beach chairs with their
// parasols and the sand castle. Behaviour is in beach-life.js.
import * as THREE from 'three';
import { Builder, blob, box, rbox, cyl, torus, BONE as B } from './kit.js';

const S = { w: 6, h: 5 }, CREAM = 0xffefd1, WHITE = 0xfffaf0, TEAL = 0x238f94, CORAL = 0xea6768, WOOD = 0xc58c57, DARK = 0x7a5034;
const CHEESE = 0xffd04a, RIND = 0xe8a327, ROPE = 0xf0dcae, TAU = Math.PI * 2;
const UP = [-Math.PI / 2, 0, 0];

// A rod between two points.
function rod(b, a, c, r, col, o = {}, sides = 4) {
  const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], horiz = Math.hypot(dx, dz), len = Math.hypot(horiz, dy);
  b.group([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [0, Math.atan2(dx, dz), 0], 1,
    () => b.add(cyl(r, r, len, sides, true), col, { ...o, r: [Math.atan2(horiz, dy), 0, 0] }));
}
// A little wedge of cheese with holes, its round side up.
function wedge(b, x, y, z, s, a = 0) {
  b.group([x, y, z], [0, a, 0], s, () => {
    b.add(cyl(0.5, 0.5, 0.34, 3), CHEESE, { r: [Math.PI / 2, 0, Math.PI] }).add(cyl(0.53, 0.53, 0.07, 3), RIND, { p: [0, 0, -0.18], r: [Math.PI / 2, 0, Math.PI] });
    for (const [u, v, r] of [[-0.12, -0.08, 0.09], [0.14, -0.14, 0.06], [0.03, 0.17, 0.065]]) b.add(blob(r, r, 0.025, { w: 7, h: 4 }), RIND, { p: [u, v, 0.175] });
  });
}

// The truck faces +z. It only ever drives west, so the side that then looks at the camera is +x: there the flap is folded down
// into a counter. Behind the little cab the bed lies open: what one sees from the fence is the cheese, not a roof.
function truck() {
  const b = new Builder(), mustard = 0xffb52e, deck = 0x6e3f2a, z = -0.6;
  b.add(rbox(1.42, 0.2, 3.3, 0.06), 0x4a4046, { p: [0, 0.4, 0] });
  b.add(rbox(1.66, 0.4, 2.5, 0.1), mustard, { p: [0, 0.66, z] });
  b.add(rbox(1.66, 0.62, 1.22, 0.24, 2), mustard, { p: [0, 0.76, 1.23] });
  b.add(rbox(1.56, 0.62, 1.06, 0.24, 2), CREAM, { p: [0, 1.26, 1.19] });
  b.add(rbox(1.4, 0.12, 0.88, 0.06), TEAL, { p: [0, 1.6, 1.17] });
  b.details();
  // the bed: dark wood, so the white cheese stands out, with a step for the back row and a low rim
  b.add(box(1.56, 0.05, 2.38), deck, { p: [0, 0.875, z] }).add(box(0.62, 0.13, 2.36), 0x8a5236, { p: [-0.45, 0.95, z] });
  b.add(box(0.07, 0.3, 2.5), mustard, { p: [-0.8, 0.98, z] }).add(box(1.66, 0.2, 0.07), mustard, { p: [0, 0.93, z - 1.22] });
  b.add(box(0.09, 0.05, 2.52), TEAL, { p: [-0.8, 1.15, z] }).add(box(1.68, 0.05, 0.09), TEAL, { p: [0, 1.05, z - 1.22] });
  // the open hatch: a counter with a striped valance below it
  b.add(box(0.34, 0.055, 2.46), WOOD, { p: [0.98, 0.86, z] });
  for (let i = 0; i < 9; i++) {
    const c = i % 2 ? WHITE : CORAL, at = z - 1.09 + i * 0.2725;
    b.add(box(0.035, 0.15, 0.27), c, { p: [1.14, 0.76, at] }).add(cyl(0.135, 0.01, 0.09, 4), c, { p: [1.14, 0.645, at], r: [0, Math.PI / 4, 0], s: [0.14, 1, 1] });
  }
  // the face: windscreen, round lamps and a grin
  b.add(rbox(1.3, 0.36, 0.07, 0.03), 0x3f6b80, { p: [0, 1.3, 1.73] }).add(box(0.05, 0.36, 0.08), CREAM, { p: [0, 1.3, 1.74] });
  b.add(rbox(1.62, 0.16, 0.14, 0.06), 0xe9e4da, { p: [0, 0.48, 1.85] }).add(rbox(1.62, 0.16, 0.14, 0.06), 0xe9e4da, { p: [0, 0.48, -1.82] });
  b.pair(blob(0.15, 0.15, 0.07, { w: 7, h: 4 }), 0xfff3b0, { p: [0.52, 0.8, 1.84], k: 1.3 }).pair(torus(0.155, 0.025, 9, 3), 0xc9c4bc, { p: [0.52, 0.8, 1.86] });
  b.add(torus(0.2, 0.028, 10, 4, Math.PI * 0.8), 0x5a3a30, { p: [0, 0.82, 1.855], r: [0, 0, Math.PI * 1.1] });
  b.pair(box(0.14, 0.14, 0.05), 0xe5463c, { p: [0.62, 0.66, -1.86] });
  b.pair(box(0.04, 0.34, 0.6), 0x3f6b80, { p: [0.785, 1.3, 1.2] }).pair(box(0.045, 0.05, 0.18), DARK, { p: [0.84, 0.92, 0.9] });
  for (const w of [-1.18, 1.18]) b.pair(torus(0.36, 0.055, 7, 3, Math.PI), TEAL, { p: [0.84, 0.4, w], r: [0, Math.PI / 2, 0] });
  // a little wedge on the cab and a pennant at the tail
  wedge(b, 0, 1.84, 1.17, 0.46, 1.1);
  rod(b, [-0.72, 1.1, -1.76], [-0.72, 1.85, -1.76], 0.022, DARK);
  b.add(box(0.03, 0.2, 0.32), CORAL, { p: [-0.72, 1.74, -1.59] });
  return b.build({ ao: 0.22, y0: 0, y1: 0.8 });
}
function wheel() {
  const b = new Builder();
  b.add(cyl(0.31, 0.31, 0.24, 12), 0x3a343a, { r: [0, 0, Math.PI / 2] }).details();
  b.add(cyl(0.17, 0.17, 0.26, 10), 0xf4efe4, { r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 4; i++) b.add(box(0.28, 0.05, 0.1), 0x9aa9ac, { p: [0, Math.cos(i * TAU / 4) * 0.09, Math.sin(i * TAU / 4) * 0.09], r: [i * TAU / 4, 0, 0] });
  b.add(cyl(0.05, 0.05, 0.28, 6), CORAL, { r: [0, 0, Math.PI / 2] });
  return b.build();
}
// The painted place where the truck stands, and its sign: one sees at once that something is expected here.
function bay() {
  const b = new Builder(), paint = 0xffd23c, hx = 2.15, hz = 1.02;
  for (let i = 0; i < 8; i++) for (const z of [-hz, hz]) b.add(box(0.36, 0.014, 0.1), paint, { p: [-hx + 0.3 + i * 0.53, 0.012, z] });
  for (let i = 0; i < 4; i++) for (const x of [-hx, hx]) b.add(box(0.1, 0.014, 0.34), paint, { p: [x, 0.012, -0.77 + i * 0.51] });
  const x = -2.38, z = -1.14;
  b.add(cyl(0.045, 0.06, 1.5, 8), 0x6f8f96, { p: [x, 0.75, z] }).add(blob(0.16, 0.07, 0.16, S), 0x9d968c, { p: [x, 0.04, z] });
  b.add(cyl(0.42, 0.42, 0.07, 18), TEAL, { p: [x, 1.66, z], r: [Math.PI / 2 - 0.45, 0, 0] });
  b.add(cyl(0.35, 0.35, 0.02, 18), WHITE, { p: [x, 1.68, z + 0.04], r: [Math.PI / 2 - 0.45, 0, 0] });
  b.group([x, 1.69, z + 0.075], [-0.45, 0, 0], 1, () => wedge(b, 0, 0.02, 0, 0.5));
  return b.build({ ao: 0.2, y0: 0, y1: 0.4 });
}

// Two posts at the head of the pier and a net that hangs between them, its belly just in the water. It bobs while somebody hauls.
export const SHRIMP = [[-0.42, 0.22, 0.02], [0.05, 0.19, -0.08], [0.45, 0.23, 0.05], [-0.16, 0.2, 0.17], [0.25, 0.2, 0.2], [-0.55, 0.33, -0.12], [0.55, 0.34, -0.14], [0, 0.3, 0.0]];
function net() {
  const b = new Builder(), o = { b: B.piston }, hw = 0.92, hd = 0.44, rim = 0.64;
  const at = (u, v) => [u * hw, rim - 0.54 * (1 - u * u) ** 0.6 * (1 - v * v) ** 0.6, v * hd];
  const mesh = 0xa9793f;
  // the masts throw the shadow: a mesh of ropes would only smear one on the water
  b.add(cyl(0.085, 0.11, 2.1, 7), WOOD, { p: [-0.96, 0.7, -0.42] }).add(cyl(0.075, 0.095, 1.0, 7), WOOD, { p: [0.98, 0.2, -0.4] });
  rod(b, [-0.96, 1.62, -0.42], [0, 1.92, -0.02], 0.045, DARK);
  b.details();
  for (let i = 0; i <= 8; i++) for (let j = 0; j < 4; j++) rod(b, at(i / 4 - 1, j / 2 - 1), at(i / 4 - 1, (j + 1) / 2 - 1), 0.014, mesh, o, 3);
  for (let j = 1; j < 4; j++) for (let i = 0; i < 8; i++) rod(b, at(i / 4 - 1, j / 2 - 1), at((i + 1) / 4 - 1, j / 2 - 1), 0.014, mesh, o, 3);
  for (const z of [-hd, hd]) rod(b, [-hw, rim, z], [hw, rim, z], 0.048, CORAL, o);
  for (const x of [-hw, hw]) rod(b, [x, rim, -hd], [x, rim, hd], 0.042, CORAL, o);
  // one mast behind with an arm over the middle, and the rope that lifts the net by its corners
  b.add(cyl(0.1, 0.1, 0.09, 7), CORAL, { p: [-0.96, 1.77, -0.42] });
  rod(b, [-0.96, 1.1, -0.42], [-0.5, 1.75, -0.22], 0.028, DARK);
  b.add(torus(0.08, 0.025, 8, 3), 0xffd257, { p: [0, 1.88, -0.02] });
  rod(b, [0, 1.86, -0.02], [0, 1.34, 0], 0.018, ROPE, o);
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) rod(b, [0, 1.34, 0], [x, rim, z], 0.016, ROPE, o);
  b.add(cyl(0.1, 0.1, 0.08, 7), CORAL, { p: [0.98, 0.71, -0.4] });
  // floats
  for (const [x, z, c] of [[-0.93, 0.47, 0xff8b3d], [0.93, 0.47, 0xfff4d8], [0.3, -0.48, 0xff8b3d], [-0.35, 0.49, 0xfff4d8]]) b.add(blob(0.13, 0.11, 0.13, { w: 6, h: 4 }), c, { p: [x, 0.09, z] }).add(torus(0.132, 0.018, 8, 3), CORAL, { p: [x, 0.09, z], r: UP });
  return b.build({ ao: 0.15, y0: 0, y1: 0.4, rig: true });
}

// Three loungers on a low wooden deck with a rope around its back and sides: a place of its own, 4.0 x 2.2 m.
export const CHAIR_X = [-1.4, 0, 1.4], SEAT_Y = 0.1;
function chairs() {
  const b = new Builder(), colors = [[CORAL, 0xffd9c2], [0x35aeb0, 0xd4f3ea], [0xf3a934, 0xfff0bf]];
  const post = (x, z) => b.add(cyl(0.06, 0.07, 0.44, 6), WOOD, { p: [x, 0.3, z] }).add(cyl(0.01, 0.07, 0.05, 6, true), 0xe7bd82, { p: [x, 0.545, z] });
  // the backs of the loungers and the posts throw the shadows
  CHAIR_X.forEach((x, i) => {
    const [c, l] = colors[i];
    for (let k = -1; k < 2; k++) b.add(box(k ? 0.3 : 0.27, 0.96, 0.07), k ? c : l, { p: [x + k * 0.284, 0.7, -0.53], r: [-0.55, 0, 0] });
  });
  for (const x of [-1.92, 1.92]) for (const z of [-1.02, 0, 1.02]) post(x, z);
  b.details();
  for (let i = 0; i < 6; i++) b.add(box(0.655, 0.09, 2.18), [0xd9ab74, 0xe4bb84, 0xcf9f6b][i % 3], { p: [-1.66 + i * 0.664, 0.045, 0] });
  for (const z of [-1.04, 1.04]) b.add(box(3.98, 0.07, 0.09), 0xa9774c, { p: [0, 0.055, z] });
  for (const x of [-1.92, 1.92]) { rod(b, [x, 0.44, -1.02], [x, 0.36, 0], 0.022, ROPE); rod(b, [x, 0.36, 0], [x, 0.44, 1.02], 0.022, ROPE); }
  CHAIR_X.forEach((x, i) => {
    const [c, l] = colors[i];
    for (const sx of [-0.45, 0.45]) {
      b.add(box(0.07, 0.07, 1.05), DARK, { p: [x + sx, 0.25, 0.16] }).add(box(0.065, 0.2, 0.065), DARK, { p: [x + sx, 0.16, 0.62] });
      b.add(box(0.065, 0.2, 0.065), DARK, { p: [x + sx, 0.16, -0.26] }).add(box(0.07, 1.0, 0.065), DARK, { p: [x + sx, 0.66, -0.55], r: [-0.55, 0, 0] });
    }
    for (let k = -1; k < 2; k++) b.add(box(k ? 0.3 : 0.27, 0.07, 0.96), k ? c : l, { p: [x + k * 0.284, 0.29, 0.17] });
    b.add(rbox(0.9, 0.09, 0.09, 0.035), c, { p: [x, 1.11, -0.8], r: [-0.55, 0, 0] });
  });
  // little tables with something cool between the chairs
  for (const x of [-0.7, 0.7]) {
    b.add(cyl(0.05, 0.07, 0.3, 6, true), WOOD, { p: [x, 0.23, 0.72] }).add(cyl(0.17, 0.17, 0.05, 10), CREAM, { p: [x, 0.4, 0.72] });
    b.add(blob(0.085, 0.085, 0.085, { w: 6, h: 5 }), 0x78ba4e, { p: [x - 0.02, 0.5, 0.71] }).add(cyl(0.012, 0.012, 0.17, 4, true), CORAL, { p: [x + 0.04, 0.62, 0.71], r: [0, 0, -0.45] });
  }
  return b.build({ ao: 0.2, y0: 0, y1: 0.35 });
}

// The parasol: its foot at the origin, the canopy leaning forward over the chairs. Both windings, so it has an underside.
export function parasolGeometry(colors = [0xf2604a, 0xfff1d6]) {
  const b = new Builder(), n = 12, top = [0, 1.98, 0.5];
  rod(b, [0, 0, 0], top, 0.05, 0xe2b57c);
  b.add(cyl(0.11, 0.13, 0.14, 10), 0xa9774c, { p: [0, 0.07, 0.015] }).add(torus(0.075, 0.025, 10, 4), CORAL, { p: [0, 0.95, 0.24], r: UP });
  b.group(top, [0.3, 0, 0], 1, () => {
    for (let i = 0; i < n; i++) {
      const at = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r], a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2;
      const p = [[0, 0.4, 0], at(a0, 0.68, 0.26), at(a1, 0.68, 0.26), at(a0, 1.2, -0.02), at(am, 1.26, 0.01), at(a1, 1.2, -0.02), at(am, 1.2, -0.11)];
      const faces = [0, 1, 2, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 5];
      for (const under of [false, true]) {
        const g = new THREE.BufferGeometry(), v = [];
        for (let k = 0; k < faces.length; k += 3) for (const j of under ? [0, 2, 1] : [0, 1, 2]) { const q = p[faces[k + j]]; v.push(q[0], q[1] - (under ? 0.012 : 0), q[2]); }
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
        b.add(g, colors[i % 2], { k: under ? 0.82 : 1 });
      }
      b.add(blob(0.045, 0.045, 0.045, { w: 6, h: 4 }), 0xffd257, { p: at(a0, 1.21, -0.04) });
    }
    b.add(blob(0.09, 0.09, 0.09, S), 0xffd257, { p: [0, 0.47, 0] });
  });
  return b.build();
}

// A giant capybara of sand, with an orange on its head, sitting in a little sand fort. It fits 2.2 x 2.2 m.
function castle(level = 4) {
  const b = new Builder(), sand = 0xe3b769, lite = 0xf0cc85, shade = 0xc99a55, ink = 0x7c5630;
  b.add(rbox(2.18, 0.14, 2.18, 0.07), 0xd3a760, { p: [0, 0.07, 0] });
  const flags = [0xf46d67, 0x40bab2, 0xfec553, 0x8a5cc4], towers = [[-0.88, -0.88, 0.95], [0.88, -0.88, 0.95], [-0.88, 0.88, 0.58], [0.88, 0.88, 0.58]];
  const walls = [[-0.93, -0.93, 0.93, -0.93], [-0.93, -0.93, -0.93, 0.93], [0.93, -0.93, 0.93, 0.93], [-0.93, 0.93, -0.5, 0.93], [0.5, 0.93, 0.93, 0.93]];
  // first the big shapes, which throw the shadow: the capybara, the towers and the walls
  for (const [x0, z0, x1, z1] of walls) b.add(box(0.19, 0.26, Math.hypot(x1 - x0, z1 - z0)), sand, { p: [(x0 + x1) / 2, 0.26, (z0 + z1) / 2], r: [0, Math.atan2(x1 - x0, z1 - z0), 0] });
  if (level >= 2) for (const [x, z, h] of towers) b.add(cyl(0.2, 0.23, h, 9, true), sand, { p: [x, h / 2 + 0.08, z] }).add(cyl(0, 0.2, 0.3, 9, true), shade, { p: [x, h + 0.29, z] });
  if (level >= 3) b.add(blob(0.68, 0.54, 0.66, { n: 2.4, w: 12, h: 8 }), sand, { p: [0, 0.55, -0.14] });
  if (level >= 4) b.add(blob(0.46, 0.38, 0.45, { n: 2.9, w: 12, h: 8 }), lite, { p: [0, 1.3, 0.1] });
  b.details();
  // merlons on the walls, open in front so the capybara's paws show
  for (const [x0, z0, x1, z1] of walls) {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.27), a = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i < n; i += 2) b.add(box(0.21, 0.13, 0.15), lite, { p: [x0 + (x1 - x0) * (i + 0.5) / n, 0.45, z0 + (z1 - z0) * (i + 0.5) / n], r: [0, a, 0] });
  }
  if (level >= 2) towers.forEach(([x, z, h], i) => {
    b.add(cyl(0.25, 0.22, 0.09, 9), lite, { p: [x, h + 0.1, z] });
    if (level >= 3) { b.add(cyl(0.015, 0.015, 0.36, 4, true), ink, { p: [x, h + 0.55, z] });
    b.add(box(0.26, 0.15, 0.016), flags[i], { p: [x + 0.135, h + 0.64, z], b: B.sway, v: [0, h + 0.35, 0] }); }
    b.add(box(0.09, 0.14, 0.02), ink, { p: [x, h * 0.62, z + 0.215] });
  });
  if (level < 4) return b.build({ ao: 0.3, y0: 0, y1: 0.7, rig: true });
  // the capybara's paws and face: big blunt head, muzzle, ears, sleepy eyes
  for (const x of [-0.27, 0.27]) b.add(blob(0.17, 0.12, 0.3, S), lite, { p: [x, 0.24, 0.55] }).add(blob(0.2, 0.2, 0.3, S), sand, { p: [x * 2.05, 0.3, -0.05] });
  b.add(blob(0.35, 0.25, 0.3, { n: 3.3, w: 10, h: 7 }), lite, { p: [0, 1.19, 0.47] });
  b.add(blob(0.23, 0.075, 0.05, { n: 2.8, w: 10, h: 5 }), shade, { p: [0, 1.34, 0.755], r: [-0.45, 0, 0] });
  for (const x of [-0.11, 0.11]) b.add(blob(0.036, 0.03, 0.024, { w: 6, h: 4 }), ink, { p: [x, 1.36, 0.8] });
  b.add(box(0.024, 0.1, 0.02), ink, { p: [0, 1.21, 0.768] });
  for (const x of [-1, 1]) {
    b.add(torus(0.075, 0.022, 7, 3, Math.PI), ink, { p: [x * 0.27, 1.48, 0.5], r: [-0.28, x * 0.4, Math.PI] });
    b.add(torus(0.07, 0.016, 7, 3, Math.PI), ink, { p: [x * 0.08, 1.11, 0.765], r: [0, 0, Math.PI] });
    b.add(blob(0.12, 0.13, 0.07, { w: 7, h: 4 }), sand, { p: [x * 0.34, 1.68, -0.06], r: [-0.2, x * 0.3, x * -0.3] }).add(blob(0.06, 0.07, 0.025, { w: 6, h: 4 }), shade, { p: [x * 0.343, 1.68, 0.0], r: [-0.2, x * 0.3, x * -0.3] });
    b.add(blob(0.1, 0.06, 0.02, { w: 8, h: 4 }), 0xf29a86, { p: [x * 0.4, 1.3, 0.47], r: [0, x * 0.9, 0] });
  }
  b.add(blob(0.23, 0.2, 0.23, { w: 10, h: 6 }), 0xff9a2e, { p: [0, 1.85, 0.06] }).add(cyl(0.018, 0.024, 0.08, 5), 0x6b4a2c, { p: [0, 2.07, 0.06] });
  b.add(blob(0.14, 0.028, 0.072, S), 0x6fb04a, { p: [0.12, 2.09, 0.06], r: [0, 0.4, 0.25] });
  // shells pressed into the sand, and a sea star
  const shell = (x, y, z, c, s = 1) => { for (let i = -1; i <= 1; i++) b.add(blob(0.045 * s, 0.095 * s, 0.028 * s, { w: 5, h: 3 }), i ? c : WHITE, { p: [x + i * 0.05 * s, y + (1 - Math.abs(i)) * 0.018 * s, z], r: [0, 0, -i * 0.42] }); };
  shell(-0.73, 0.28, 1.04, 0xf29a86); shell(0.73, 0.28, 1.04, 0xc9a0e0); shell(-0.33, 0.68, 0.5, 0xf6b7a0, 0.9); shell(0.02, 0.84, 0.5, WHITE); shell(0.36, 0.67, 0.49, 0xf29a86, 0.9);
  for (let i = 0; i < 5; i++) b.add(blob(0.04, 0.115, 0.025, { w: 6, h: 4 }), 0xf0705a, { p: [Math.sin(i * TAU / 5) * 0.08, 0.18 + Math.cos(i * TAU / 5) * 0.08, 1.07], r: [0, 0, -i * TAU / 5] });
  for (let i = 0; i < 8; i++) b.add(blob(0.042, 0.032, 0.042, { w: 5, h: 3 }), [WHITE, 0xf29a86, 0xa9dbe0][i % 3], { p: [(i % 2 ? 1 : -1) * 1.035, 0.33, -0.66 + Math.floor(i / 2) * 0.38] });
  return b.build({ ao: 0.3, y0: 0, y1: 0.7, rig: true });
}

function castleSite() {
  const b = new Builder();
  b.add(rbox(2.18, 0.14, 2.18, 0.07), 0xd3a760, { p: [0, 0.07, 0] });
  b.details();
  // A little bucket and spade left on the edge of the building site.
  b.add(cyl(0.16, 0.12, 0.25, 9), 0x49afa8, { p: [-0.79, 0.25, 0.72] });
  b.add(torus(0.16, 0.025, 10, 4), 0xf7ddaa, { p: [-0.79, 0.38, 0.72], r: UP });
  b.add(cyl(0.018, 0.018, 0.48, 5), 0x9b693e, { p: [0.76, 0.19, 0.65], r: [0.85, 0, -0.4] });
  b.add(rbox(0.17, 0.035, 0.21, 0.025), 0xf07761, { p: [0.83, 0.13, 0.84], r: [0, 0.25, 0] });
  return b.build({ ao: 0.3, y0: 0, y1: 0.7 });
}
function castleHeap() {
  const b = new Builder();
  b.add(blob(0.65, 0.32, 0.59, { n: 2.3, w: 12, h: 7 }), 0xe3b769, { p: [0, 0.17, -0.08] });
  b.add(blob(0.28, 0.12, 0.25, { w: 9, h: 5 }), 0xf0cc85, { p: [-0.14, 0.35, -0.1] });
  return b.build({ ao: 0.3, y0: 0, y1: 0.7 });
}
export const CASTLE_MODELS = { castleSite, castleHeap, castleWalls: () => castle(1), castleTowers: () => castle(2), castleFlags: () => castle(3) };

export const THING_MODELS = { net: [net, true], chairs: [chairs, false], castle: [castle, true], truck: [truck, false] };
export const MOVING_MODELS = { wheel, bay };
