// Autumn animals face +z, with feet on the ground and the head pivot at (0, .85, 0).
import { Builder, blob, cyl, disc, torus, BONE as B } from './kit.js';
import { H, INK } from './animals.js';

const LOW = { w: 6, h: 4 }, ROUND = { w: 12, h: 7 }, PATCH = { w: 10, h: 6 };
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
    b.add(blob(.29, .12, .24, LOW), wool, H({ p: [0, 1.30, -.03] }));
    b.pair(blob(.12, .12, .12, LOW), wool, H({ p: [.23, 1.27, .09] }));
    b.pair(blob(.12, .11, .10, LOW), wool, H({ p: [.115, 1.34, .17] }));
    b.add(blob(.12, .11, .10, LOW), wool, H({ p: [0, 1.35, .17] }));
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
    b.add(blob(.22, .25, .045, PATCH), cream, { p: [0, .49, .27] });
    b.pair(blob(.145, .16, .045, PATCH), cream, H({ p: [.16, 1.13, .23] }));
    face(b, .16, 1.14, .28, .065);
    b.add(cyl(0, .075, .15, 5), 0xd78c36, H({ p: [0, 1.02, .30], r: [Math.PI, 0, 0] }));
  },
  deer(b) {
    const fur = 0xc58b58, light = 0xf1d6ac, horn = 0x795439;
    torso(b, fur, .32, .37, .28); feet(b, horn); arms(b, fur); smallTail(b, light);
    b.add(blob(.31, .28, .28, ROUND), fur, H({ p: [0, 1.06, 0] }));
    b.pair(tuft(.13, .10, .06), fur, ear([.31, 1.24, 0], [0, 0, -.45], [.24, 1.19, 0]));
    b.pair(cyl(.035, .052, .30, 5), horn, H({ p: [.20, 1.40, -.08], r: [0, 0, -.20] }));
    b.pair(cyl(.026, .04, .14, 5), horn, H({ p: [.26, 1.48, -.08], r: [0, 0, -.75] }));
    b.details(); face(b);
    b.add(blob(.19, .21, .035, PATCH), 0xffedcf, { p: [0, .48, .265] });
    for (const [x, y] of [[.12, .58], [.22, .49], [.10, .40]]) b.pair(disc(.035, 6), 0xffedcf, { p: [x, y, -.28], r: [0, Math.PI, 0] });
    b.add(blob(.15, .10, .07, PATCH), light, H({ p: [0, .98, .25] }));
    b.add(blob(.055, .035, .025, LOW), INK, H({ p: [0, 1.035, .31] }));
    smile(b, .96, .32);
  },
  squirrel(b) {
    const fur = 0xb96f3c, cream = 0xf6dbb4;
    torso(b, fur, .31, .36, .28); feet(b, fur); arms(b, fur);
    b.add(blob(.24, .42, .18, ROUND), fur, tail([.42, .67, -.32], [-.18, 0, -.25], [0, .30, -.22]));
    b.add(blob(.17, .20, .15, LOW), cream, tail([.50, .95, -.32], [-.15, 0, -.35], [0, .30, -.22]));
    b.add(blob(.31, .28, .28, ROUND), fur, H({ p: [0, 1.06, 0] }));
    b.pair(cyl(0, .10, .22, 5), fur, ear([.24, 1.37, -.04], [0, 0, -.22], [.21, 1.22, 0]));
    b.details(); face(b); b.add(blob(.19, .22, .04, PATCH), cream, { p: [0, .48, .27] });
    b.add(blob(.12, .08, .05, PATCH), cream, H({ p: [0, .99, .26] }));
    b.add(blob(.04, .03, .02, LOW), INK, H({ p: [0, 1.04, .31] })); smile(b, .97, .31);
  },
  porcupine(b) {
    const fur = 0x805b4c, quill = 0xb29a81;
    torso(b, fur, .34, .37, .29); feet(b, fur); arms(b, fur);
    b.add(blob(.09, .09, .34, PATCH), fur, tail([.12, .25, -.53], [.28, 0, -.10], [0, .30, -.22]));
    b.add(blob(.31, .29, .28, ROUND), fur, H({ p: [0, 1.06, 0] }));
    b.pair(tuft(.08, .09, .045), fur, ear([.27, 1.24, -.05], [0, 0, -.3], [.23, 1.18, 0]));
    b.pair(cyl(.01, .075, .22, 5), quill, H({ p: [.23, 1.36, -.11], r: [-.25, 0, -.5] }));
    b.add(cyl(.01, .08, .22, 5), quill, H({ p: [0, 1.40, -.12], r: [-.25, 0, 0] }));
    b.pair(cyl(.01, .075, .22, 5), quill, { p: [.27, .72, -.20], r: [-.65, 0, -.6] });
    b.details(); face(b);
    b.add(blob(.16, .12, .11, PATCH), 0xe6b2a2, H({ p: [0, 1.0, .29] }));
    b.add(blob(.055, .045, .035, LOW), 0x80504e, H({ p: [0, 1.045, .39] }));
  },
  guineafowl(b) {
    const dark = 0x51545a, pale = 0xc9e5e3;
    const dotted = (x, y, z) => (Math.sin(x * 65) * Math.sin(y * 68) * Math.sin(z * 63) > .62 ? 0xf1ede0 : dark);
    torso(b, dotted, .35, .38, .30); feet(b, 0x987b65);
    b.pair(blob(.10, .23, .14, LOW), dotted, { p: [.31, .50, -.08], r: [0, 0, .22], b: B.armL, v: [.26, .70, 0] });
    smallTail(b, dark);
    b.add(blob(.29, .27, .27, ROUND), dark, H({ p: [0, 1.08, 0] }));
    b.pair(tuft(.055, .08, .035), dark, ear([.25, 1.19, -.10], [0, 0, -.2], [.22, 1.16, -.08]));
    b.add(cyl(0, .085, .18, 5), 0xb45e50, H({ p: [0, 1.40, -.04] }));
    b.details();
    // The little pale spots are discs on the curved breast, not a texture.
    for (const [x, y] of [[0, .27], [-.14, .34], [.14, .34], [0, .40], [-.22, .44], [.22, .44], [-.11, .50], [.11, .50], [0, .57], [-.20, .61], [.20, .61], [-.10, .68], [.10, .68]]) {
      const z = .30 * Math.sqrt(Math.max(0, 1 - (x / .35) ** 2 - ((y - .48) / .38) ** 2));
      b.add(disc(.024, 6), 0xf3f0e7, { p: [x, y, z + .008], r: [-(y - .48) * 1.5, x * 1.8, 0] });
    }
    b.add(blob(.23, .21, .08, PATCH), pale, H({ p: [0, 1.10, .23] }));
    face(b, .14, 1.14, .30); b.add(cyl(0, .065, .14, 5), 0xd2a060, H({ p: [0, 1.01, .32], r: [Math.PI, 0, 0] }));
    b.pair(blob(.04, .08, .025, LOW), 0xcd5148, H({ p: [.105, .99, .29] }));
  },
};
export const AUTUMN_CREATURES = Object.fromEntries(Object.entries(MODELS).map(([id, make]) => [id, () => { const b = new Builder(); make(b); return b.build({ ao: .25, y0: 0, y1: .6, rig: true }); }]));
export const AUTUMN_TOP = { sheep: 1.39, owl: 1.36, deer: 1.34, squirrel: 1.34, porcupine: 1.35, guineafowl: 1.35 };
