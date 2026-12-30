// Autumn animals face +z, with feet on the ground and the head pivot at (0, .85, 0).
import { Builder, blob, cyl, disc, rbox, torus, BONE as B } from './kit.js';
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
    // Short tapered spines in three rows; pale tips share the same low-poly cone.
    for (const [y, z] of [[1.37, -.17], [1.23, -.27], [.78, -.29]]) {
      for (const x of [-.25, -.15, -.05, .05, .15, .25]) {
        const o = y > 1 ? H({ p: [x, y, z], r: [-.35, 0, -x] }) : { p: [x, y, z], r: [-.8, 0, -x] };
        b.add(cyl(0, .047, .15, 3), (px, py) => py > y + .005 ? 0xf6e6ce : quill, o);
      }
    }
    b.details(); face(b);
    b.add(blob(.20, .22, .04, LOW), 0xc6a28c, { p: [0, .48, .27] });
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
  gralha(b) {
    const blue = 0x0876c3, black = 0x20232d;
    torso(b, blue, .31, .37, .28); feet(b, 0x514b4a);
    b.pair(blob(.14, .26, .13, PATCH), blue, { p: [.37, .54, -.12], r: [0, 0, .58], b: B.wingL, v: [.24, .71, -.10] });
    b.add(blob(.12, .30, .07, PATCH), blue, tail([0, .32, -.38], [-.8, 0, 0], [0, .4, -.22]));
    b.add(blob(.27, .25, .25, ROUND), black, H({ p: [0, 1.07, 0] }));
    b.pair(tuft(.05, .07, .03), black, ear([.23, 1.19, -.10], [0, 0, -.2], [.21, 1.15, -.08]));
    b.add(cyl(0, .09, .27, 5), black, H({ p: [0, 1.38, .10], r: [-.28, 0, 0] }));
    b.details(); b.add(blob(.20, .22, .04, PATCH), black, { p: [0, .65, .25] });
    b.pair(blob(.07, .075, .025, LOW), 0xf1ead9, H({ p: [.15, 1.13, .235] }));
    face(b, .15, 1.13, .27, .04);
    b.add(cyl(0, .09, .23, 5), 0x171c23, H({ p: [0, 1.01, .30], r: [Math.PI / 2, 0, 0] }));
  },
  cutia(b) {
    const fur = 0xa45130, dark = 0x55352a;
    torso(b, fur, .27, .35, .24); feet(b, dark);
    b.pair(blob(.065, .20, .07, LOW), dark, { p: [.17, .25, 0], b: B.legL, v: [.17, .42, 0] });
    arms(b, fur);
    b.add(blob(.28, .26, .27, ROUND), fur, H({ p: [0, 1.07, 0] }));
    b.pair(tuft(.075, .08, .04), fur, ear([.25, 1.24, -.05], [0, 0, -.2], [.21, 1.19, -.03]));
    b.add(blob(.11, .095, .25, PATCH), fur, H({ p: [0, .99, .29] }));
    b.details(); face(b, .15, 1.14, .26);
    b.add(blob(.045, .035, .03, LOW), dark, H({ p: [0, 1.02, .53] }));
    b.add(torus(.21, .035, 10, 3), 0x43865a, { p: [0, .79, 0], r: [Math.PI / 2, 0, 0] });
    b.add(cyl(0, .08, .16, 5), 0x43865a, { p: [0, .70, .24], r: [Math.PI, 0, 0] });
  },
  gamba(b) {
    const fur = 0x8d8a87, pale = 0xf0e8dc, black = 0x51464a;
    torso(b, fur, .32, .37, .28); feet(b, black); arms(b, fur);
    b.add(blob(.055, .06, .37, PATCH), 0xdca29c, tail([.25, .20, -.52], [.22, 0, -.13], [0, .29, -.22]));
    b.add(blob(.31, .27, .27, ROUND), pale, H({ p: [0, 1.07, 0] }));
    b.pair(tuft(.11, .12, .045), pale, ear([.28, 1.27, -.04], [0, 0, -.25], [.24, 1.20, 0]));
    b.details();
    b.pair(tuft(.075, .085, .025), black, ear([.28, 1.27, .002], [0, 0, -.25], [.24, 1.20, 0]));
    b.pair(blob(.09, .15, .035, LOW), black, H({ p: [.15, 1.12, .235], r: [0, 0, -.2] }));
    face(b, .15, 1.14, .27); b.add(blob(.13, .09, .14, PATCH), pale, H({ p: [0, .98, .25] }));
    b.add(blob(.05, .035, .03, LOW), 0xd38587, H({ p: [0, 1.01, .38] }));
    b.add(rbox(.38, .33, .045, .04), 0xb94740, { p: [0, .45, .27] });
  },
  burrinho(b) {
    const fur = 0x9a8778, cream = 0xe9d6b7, mane = 0x5c4c48;
    torso(b, fur, .32, .37, .28); feet(b, mane); arms(b, fur); smallTail(b, mane);
    b.add(blob(.30, .29, .28, ROUND), fur, H({ p: [0, 1.07, 0] }));
    b.pair(tuft(.09, .25, .07), fur, ear([.24, 1.47, -.02], [0, 0, -.16], [.21, 1.25, 0]));
    b.add(blob(.095, .22, .08, LOW), mane, H({ p: [0, 1.30, -.19] }));
    b.add(cyl(.30, .33, .045, 10), 0xd8b778, H({ p: [0, 1.31, -.03] }));
    b.add(cyl(.20, .22, .11, 10), 0xe6c885, H({ p: [0, 1.37, -.03] }));
    b.details(); face(b);
    b.add(blob(.19, .22, .04, PATCH), cream, { p: [0, .48, .27] });
    b.add(blob(.16, .11, .10, PATCH), cream, H({ p: [0, .98, .27] }));
    b.add(blob(.05, .035, .025, LOW), mane, H({ p: [0, 1.03, .36] }));
    b.add(torus(.21, .035, 10, 3), 0xb94a3e, { p: [0, .79, 0], r: [Math.PI / 2, 0, 0] });
    b.add(cyl(0, .085, .16, 5), 0xb94a3e, { p: [0, .70, .24], r: [Math.PI, 0, 0] });
  },
};
export const AUTUMN_CREATURES = Object.fromEntries(Object.entries(MODELS).map(([id, make]) => [id, () => { const b = new Builder(); make(b);
  if (['sheep', 'owl', 'deer', 'squirrel', 'porcupine', 'guineafowl'].includes(id)) {
    for (let i = 0; i < b.rig.length; i += 4) if ([B.head, B.ear, B.eye, B.joy].includes(b.rig[i])) {
      const j = i / 4 * 3; b.pos[j] *= 1.12; b.pos[j + 1] = 1.06 + (b.pos[j + 1] - 1.06) * 1.1; b.pos[j + 2] *= 1.1;
      if (b.rig[i] !== B.head) { b.rig[i + 1] *= 1.12; b.rig[i + 2] = 1.06 + (b.rig[i + 2] - 1.06) * 1.1; b.rig[i + 3] *= 1.1; }
    }
  }
  return b.build({ ao: .25, y0: 0, y1: .6, rig: true }); }]));
export const AUTUMN_TOP = { sheep: 1.43, owl: 1.40, deer: 1.38, squirrel: 1.38, porcupine: 1.39, guineafowl: 1.39, gralha: 1.55, cutia: 1.35, gamba: 1.36, burrinho: 1.73 };
