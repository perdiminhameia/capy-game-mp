// Autumn animals face +z, with feet on the ground and the head pivot at (0, .85, 0).
import { Builder, blob, cyl, torus, BONE as B } from './kit.js';
import { H, INK } from './animals.js';

const LOW = { w: 6, h: 4 }, ROUND = { w: 8, h: 5 };
const torso = (b, c, x, y, z) => b.add(blob(x, y, z, ROUND), c, { p: [0, 0.48, 0] });
const feet = (b, c) => b.pair(blob(.12, .09, .16, LOW), c, { p: [.17, .09, .06], b: B.legL, v: [.17, .37, 0] });
const ear = (p, r, v) => ({ p, r, b: B.ear, v });
const tail = (p, r, v) => ({ p, r, b: B.tail, v });
const smile = (b, y, z) => b.add(torus(.045, .009, 5, 3, Math.PI), INK, H({ p: [0, y, z], r: [0, 0, Math.PI] }));
const tuft = (x, y, z) => blob(x, y, z, LOW);
const face = (b, x = .16, y = 1.13, z = .28, size = .046) => {
  b.pair(blob(size, size * 1.2, .025, LOW), INK, { p: [x, y, z], b: B.eye, v: [x, y, z] });
  b.pair(blob(.037, .018, .015, LOW), INK, { p: [x, y, z], b: B.joy, v: [x, y, z] });
};
const arms = (b, c) => b.pair(blob(.10, .21, .11, LOW), c, { p: [.31, .5, .03], r: [0, 0, .2], b: B.armL, v: [.27, .71, 0] });
const smallTail = (b, c) => b.add(blob(.09, .09, .1, LOW), c, tail([0, .36, -.31], [0, 0, 0], [0, .35, -.25]));
const MODELS = {
  sheep(b) {
    const wool = 0xf4e9d0, faceColor = 0x9d7666;
    torso(b, wool, .36, .37, .30); feet(b, faceColor); arms(b, wool); smallTail(b, wool);
    b.pair(blob(.14, .16, .15, LOW), wool, { p: [.27, .57, -.04] });
    b.add(blob(.30, .28, .27, ROUND), faceColor, H({ p: [0, 1.06, 0] }));
    b.pair(tuft(.12, .10, .07), faceColor, ear([.31, 1.19, 0], [0, 0, -.6], [.25, 1.15, 0]));
    b.add(blob(.32, .15, .27, ROUND), wool, H({ p: [0, 1.30, -.03] }));
    b.pair(blob(.12, .12, .12, LOW), wool, H({ p: [.23, 1.27, .09] }));
    b.details(); face(b);
    b.add(blob(.06, .04, .03, LOW), 0x63483f, H({ p: [0, 1.0, .275] }));
    smile(b, .955, .273);
  },
  owl(b) {
    const brown = 0x94704e, cream = 0xf0d5a3;
    torso(b, brown, .36, .37, .30); feet(b, 0xc88840); arms(b, brown); smallTail(b, brown);
    b.add(blob(.35, .30, .28, ROUND), brown, H({ p: [0, 1.08, 0] }));
    b.pair(cyl(0, .11, .23, 5), brown, ear([.26, 1.39, -.04], [0, 0, -.3], [.23, 1.24, 0]));
    b.details();
    b.add(blob(.22, .25, .045, LOW), cream, { p: [0, .49, .27] });
    b.pair(blob(.145, .16, .045, LOW), cream, H({ p: [.16, 1.13, .23] }));
    face(b, .16, 1.14, .28, .065);
    b.add(cyl(0, .075, .15, 5), 0xd78c36, H({ p: [0, 1.02, .30], r: [Math.PI, 0, 0] }));
  },
  deer(b) {
    const fur = 0xc58b58, light = 0xf1d6ac, horn = 0x795439;
    torso(b, fur, .32, .37, .28); feet(b, horn); arms(b, fur); smallTail(b, light);
    b.add(blob(.31, .28, .28, ROUND), fur, H({ p: [0, 1.06, 0] }));
    b.pair(tuft(.13, .10, .06), fur, ear([.31, 1.24, 0], [0, 0, -.45], [.24, 1.19, 0]));
    b.pair(cyl(.025, .04, .30, 5), horn, H({ p: [.20, 1.40, -.08], r: [0, 0, -.20] }));
    b.pair(cyl(.018, .032, .14, 5), horn, H({ p: [.26, 1.48, -.08], r: [0, 0, -.75] }));
    b.details(); face(b);
    b.add(blob(.15, .10, .07, LOW), light, H({ p: [0, .98, .25] }));
    b.add(blob(.055, .035, .025, LOW), INK, H({ p: [0, 1.035, .31] }));
    smile(b, .96, .32);
  },
};
export const AUTUMN_CREATURES = Object.fromEntries(Object.entries(MODELS).map(([id, make]) => [id, () => { const b = new Builder(); make(b); return b.build({ ao: .25, y0: 0, y1: .6, rig: true }); }]));
export const AUTUMN_TOP = { sheep: 1.39, owl: 1.36, deer: 1.34 };
