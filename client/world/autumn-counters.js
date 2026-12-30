// Farm kitchen counters. All coordinates are local, with the customer at +z.
import { Builder, box, blob, cyl, BONE as B } from './kit.js';

const W = 0xaa7046, DARK = 0x70452f, LIGHT = 0xe1b47e, CREAM = 0xf5e6c8, STONE = 0xa9a397, IRON = 0x393b3c, RED = 0xb85f45;
const small = { w: 8, h: 5 };
const finish = (b, rig = false) => b.build({ ao: 0.24, y0: 0, y1: 0.65, rig });
const block = (b, w, h, d, x, y, z, c = W) => b.add(box(w, h, d), c, { p: [x, y, z] });
function table(b, width, depth, height = 0.7) {
  for (const x of [-width / 2 + 0.1, width / 2 - 0.1]) for (const z of [-depth / 2 + 0.1, depth / 2 - 0.1]) block(b, 0.14, height - 0.08, 0.14, x, (height - 0.08) / 2, z, DARK);
  block(b, width, 0.08, depth, 0, height - 0.04, 0, W);
}
function machineBase(b) {
  block(b, 1.76, 0.57, 1.36, 0, 0.285, 0, W);
  block(b, 1.8, 0.06, 1.4, 0, 0.6, 0, LIGHT);
  b.details();
  block(b, 0.7, 0.02, 0.76, -0.53, 0.64, 0.25, DARK);
  block(b, 0.7, 0.01, 0.76, 0.53, 0.63, 0.25, CREAM);
}
function press() {
  const b = new Builder(); machineBase(b);
  b.add(cyl(0.24, 0.22, 0.48, 10), W, { p: [0, 0.89, -0.44] });
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; block(b, 0.035, 0.43, 0.035, Math.sin(a) * 0.23, 0.89, -0.44 + Math.cos(a) * 0.23, LIGHT); }
  for (const y of [0.72, 1.05]) b.add(cyl(0.255, 0.255, 0.035, 10, true), IRON, { p: [0, y, -0.44] });
  for (const x of [-0.44, 0.37]) block(b, 0.09, 1.1, 0.09, x, 1.17, -0.52, DARK);
  block(b, 0.82, 0.1, 0.1, 0, 1.7, -0.52, DARK);
  b.add(cyl(0.045, 0.045, 0.65, 8), IRON, { p: [0, 1.43, -0.44], b: B.piston });
  b.add(box(0.58, 0.07, 0.07), LIGHT, { p: [0, 1.77, -0.44], b: B.piston });
  b.add(cyl(0.04, 0.04, 0.12, 6), DARK, { p: [0.22, 0.72, -0.23], r: [Math.PI / 2, 0, 0] });
  return finish(b, true);
}
function pot() {
  const b = new Builder(); machineBase(b);
  block(b, 0.65, 0.16, 0.38, 0, 0.7, -0.44, STONE);
  b.add(cyl(0.24, 0.2, 0.35, 10), IRON, { p: [0, 0.94, -0.44] });
  b.add(blob(0.24, 0.1, 0.23, small), IRON, { p: [0, 1.13, -0.44], b: B.piston });
  b.add(blob(0.065, 0.06, 0.065, small), LIGHT, { p: [0, 1.24, -0.44], b: B.piston });
  block(b, 0.2, 0.09, 0.02, 0, 0.72, -0.235, 0xf39b39);
  for (const x of [-0.31, 0.31]) b.add(blob(0.12, 0.1, 0.1, small), STONE, { p: [x, 0.73, -0.24] });
  return finish(b, true);
}
export const COUNTER_SLOTS = {
  dough: [[-0.65,0.7,0.4],[0,0.7,0.4],[0.65,0.7,0.4],[-0.65,0.7,-0.05],[0,0.7,-0.05],[0.65,0.7,-0.05]],
  dairy: [[-0.8,0.75,0.55],[0,0.75,0.55],[0.8,0.75,0.55],[-0.8,0.75,0.1],[0,0.75,0.1],[0.8,0.75,0.1]],
  bed: [[-0.7,0.31,0.38],[0,0.31,0.38],[0.7,0.31,0.38],[-0.7,0.31,-0.12],[0,0.31,-0.12],[0.7,0.31,-0.12]],
};
function dough() {
  const b = new Builder(); table(b, 2, 1.4); b.details();
  b.add(cyl(0.22, 0.14, 0.18, 9), CREAM, { p: [-0.65, 0.79, -0.4] });
  b.add(cyl(0.055, 0.055, 0.55, 8), LIGHT, { p: [0, 0.76, -0.43], r: [0, 0, Math.PI / 2] });
  b.add(blob(0.19, 0.24, 0.17, { n: 3, w: 8, h: 5 }), CREAM, { p: [0.67, 0.92, -0.42] });
  block(b, 0.3, 0.025, 0.23, 0, 0.713, -0.08, 0xf6ead5);
  return finish(b);
}
function dairy() {
  const b = new Builder(); block(b, 2.3, 0.7, 1.7, 0, 0.35, 0, CREAM); block(b, 2.4, 0.05, 1.8, 0, 0.725, 0, W);
  b.details();
  for (const x of [-1.05, 0, 1.05]) block(b, 0.1, 0.7, 0.04, x, 0.35, 0.86, DARK);
  block(b, 2.25, 0.08, 0.04, 0, 0.12, 0.86, DARK);
  for (const x of [-0.55, 0.55]) b.add(box(0.75, 0.07, 0.04), DARK, { p: [x, 0.36, 0.87], r: [0, 0, x < 0 ? 0.65 : -0.65] });
  const rig = { b: B.sway, v: [0, 0.75, -0.55] };
  b.add(blob(0.35, 0.36, 0.25, small), CREAM, { p: [0, 1.06, -0.56], ...rig });
  b.add(blob(0.25, 0.15, 0.1, small), 0xeaa69a, { p: [0, 0.96, -0.29], ...rig });
  for (const x of [-0.19, 0.19]) {
    b.add(blob(0.07, 0.09, 0.11, small), DARK, { p: [x * 1.9, 1.24, -0.55], ...rig });
    b.add(blob(0.035, 0.04, 0.025, small), IRON, { p: [x, 1.15, -0.32], ...rig });
  }
  for (const x of [-0.8, 0.8]) b.add(cyl(0.16, 0.16, 0.1, 8), 0xf0c95a, { p: [x, 0.8, -0.55] });
  return finish(b, true);
}
function bed() {
  const b = new Builder(); block(b, 2.2, 0.3, 1.4, 0, 0.15, 0, W); block(b, 2.05, 0.03, 1.25, 0, 0.305, 0, DARK); b.details();
  for (const x of [-0.7, 0, 0.7]) {
    b.add(cyl(0.025, 0.025, 0.85, 5), LIGHT, { p: [x, 0.72, -0.47] });
    for (const dx of [-0.16, 0.16]) b.add(blob(0.2, 0.12, 0.14, small), 0x5b9b49, { p: [x + dx, 0.62, -0.44], r: [0, 0, dx * 2] });
  }
  return finish(b);
}
export const BENCH_BOARD = [0, 0.76, 0.08, 0.42];
function bench() {
  const b = new Builder(); table(b, 2.2, 1.4); b.details();
  b.add(cyl(0.42, 0.42, 0.06, 16), LIGHT, { p: [0, 0.73, 0.08] });
  b.add(cyl(0.16, 0.13, 0.2, 9), RED, { p: [0.8, 0.8, -0.35] });
  b.add(cyl(0.13, 0.13, 0.01, 9), 0xaa3325, { p: [0.8, 0.905, -0.35] });
  b.add(cyl(0.022, 0.022, 0.4, 5), DARK, { p: [0.7, 1.02, -0.35], r: [0, 0, 0.5] });
  return finish(b);
}
export const OVEN_SPOTS = { mouth: [0, 0.82, 0.66], in: [[-0.87,0.71,-0.35],[-0.87,0.71,0.35],[-0.87,0.79,-0.35],[-0.87,0.79,0.35]], out: [[0.87,0.71,-0.35],[0.87,0.71,0.35],[0.87,0.79,-0.35],[0.87,0.79,0.35]] };
function oven() {
  const b = new Builder(); block(b, 1.2, 0.65, 1.7, 0, 0.325, 0, RED);
  for (const x of [-0.9, 0.9]) { block(b, 0.5, 0.62, 0.14, x, 0.31, -0.55, DARK); block(b, 0.58, 0.09, 1.65, x, 0.665, 0, STONE); }
  b.add(blob(0.62, 0.65, 0.76, { w: 12, h: 6 }), RED, { p: [0, 0.78, -0.08] });
  b.details();
  // A dark arched face and a glowing inset, oriented toward the customer.
  block(b, 0.62, 0.36, 0.025, 0, 0.79, 0.684, IRON);
  b.add(cyl(0.31, 0.31, 0.025, 12), IRON, { p: [0, 0.97, 0.684], r: [Math.PI / 2, 0, 0] });
  block(b, 0.42, 0.12, 0.03, 0, 0.7, 0.705, 0xf58a32);
  block(b, 0.25, 0.45, 0.25, 0, 1.48, -0.3, RED);
  for (let i = 0; i < 4; i++) block(b, 0.15, 0.035, 0.026, -0.48 + i * 0.32, 0.43, 0.855, 0xe19a70);
  return finish(b);
}
export const AUTUMN_COUNTERS = { press: [press, true], pot: [pot, true], dough: [dough, false], dairy: [dairy, true], bed: [bed, false], bench: [bench, false], oven: [oven, false] };
