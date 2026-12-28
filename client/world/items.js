// Goods and coins, resting on y = 0, about .4 m wide.
import { Builder, blob, rbox, cyl, disc, torus, lathe } from './kit.js';

const S = { w: 8, h: 5 };
const make = {
  orange(b) {
    b.add(blob(0.19, 0.175, 0.19, { w: 10, h: 6 }), 0xff9a2e, { p: [0, 0.175, 0] });
    b.add(blob(0.035, 0.02, 0.035, { w: 5, h: 3 }), 0x5d8a37, { p: [0, 0.345, 0] });
    b.add(blob(0.1, 0.018, 0.05, { w: 6, h: 4 }), 0x6fb04a, { p: [0.08, 0.37, 0], r: [0, 0.4, 0.3] });
  },
  juice(b) {
    b.add(lathe([[0, 0], [0.11, 0], [0.155, 0.38]], 10), 0xffb03b);
    b.add(cyl(0.15, 0.15, 0.02, 10), 0xffd27a, { p: [0, 0.35, 0] });
    b.add(torus(0.155, 0.017, 10, 3), 0xfff6e2, { p: [0, 0.385, 0], r: [Math.PI / 2, 0, 0] });
    b.add(cyl(0.022, 0.022, 0.36, 6), 0xf2574b, { p: [-0.05, 0.46, 0], r: [0, 0, 0.25] });
    b.add(cyl(0.11, 0.11, 0.035, 9), 0xff8c1f, { p: [0.13, 0.43, 0.02], r: [Math.PI / 2, 0, 0.1] });
    b.add(cyl(0.08, 0.08, 0.04, 8), 0xffd890, { p: [0.13, 0.43, 0.02], r: [Math.PI / 2, 0, 0.1] });
  },
  egg(b) {
    b.add(blob(0.145, 0.19, 0.145, { w: 9, h: 7, f: (v) => { const k = 1 - v.y * 0.9; v.x *= k; v.z *= k; } }), 0xfff3e0, { p: [0, 0.185, 0] });
  },
  // soft egg with a golden yolk in a blue bowl
  onsenEgg(b) {
    b.add(lathe([[0, 0], [0.1, 0], [0.105, 0.04], [0.19, 0.13], [0.225, 0.24], [0.2, 0.235]], 11), 0x4a7fc1);
    b.add(torus(0.213, 0.02, 11, 3), 0xf3f7ff, { p: [0, 0.24, 0], r: [Math.PI / 2, 0, 0] });
    b.add(blob(0.195, 0.09, 0.195, { w: 10, h: 5 }), 0xffffff, { p: [0, 0.225, 0] });
    b.add(blob(0.11, 0.085, 0.11, S), 0xffb21f, { p: [0.01, 0.285, 0.02] });
  },
  melon(b) {
    const stripe = (x, y, z) => (Math.cos(Math.atan2(z, x) * 8) > 0 ? 0xa5dc6c : 0x3f8f43);
    b.add(blob(0.235, 0.22, 0.235, { w: 16, h: 6 }), stripe, { p: [0, 0.22, 0] });
    b.add(cyl(0.018, 0.025, 0.09, 5), 0x7d6b3c, { p: [0, 0.46, 0] }).add(cyl(0.02, 0.02, 0.15, 4), 0x7d6b3c, { p: [0, 0.5, 0], r: [0, 0, Math.PI / 2] });
  },
  // shaved ice: footed glass, a tall mound with green syrup, a cherry on top
  melonIce(b) {
    b.add(lathe([[0, 0], [0.12, 0], [0.11, 0.025], [0.035, 0.05], [0.04, 0.1], [0.17, 0.17], [0.2, 0.25]], 10), 0xbfe9f2);
    b.add(blob(0.2, 0.25, 0.2, { w: 10, h: 7, f: (v) => { const k = 1 - Math.max(0, v.y) * 1.6; v.x *= k; v.z *= k; } }), (x, y, z) => (y > 0.36 + Math.sin(Math.atan2(z, x) * 4) * 0.05 ? 0x86d96a : 0xf7fffb), { p: [0, 0.26, 0] });
    b.add(blob(0.055, 0.055, 0.055, { w: 8, h: 6 }), 0xe8364a, { p: [0, 0.53, 0] });
    b.add(rbox(0.05, 0.24, 0.02, 0.008), 0xe0a052, { p: [0.12, 0.44, -0.02], r: [0, 0, -0.4] });
  },
};
export const ITEM_MODELS = Object.keys(make);
export const itemGeometry = (id) => { const b = new Builder(); make[id](b); return b.build({ ao: 0.12, y0: 0, y1: 0.2 }); };
export function coinGeometry() {
  const b = new Builder();
  b.add(cyl(0.142, 0.15, 0.055, 8, true), 0xe99a17, { p: [0, 0.028, 0] }).add(disc(0.142, 8), 0xf7b52a, { p: [0, 0.055, 0], r: [-Math.PI / 2, 0, 0] }).add(disc(0.1, 8), 0xffe063, { p: [0, 0.059, 0], r: [-Math.PI / 2, 0, 0] });
  return b.build();
}
// Coins of a pile: seven little stacks that fill from the middle; [x, y, z] per coin.
export const PILE = [];
{
  const spots = [[0, 0, 11], [0.3, 0.05, 9], [-0.29, 0.09, 9], [0.12, 0.29, 8], [-0.16, -0.28, 9], [0.17, -0.27, 8], [-0.17, 0.33, 7], [0.42, -0.22, 5], [-0.45, -0.16, 5], [0.4, 0.33, 4]];
  for (let level = 0; level < 11; level++) for (let s = 0; s < spots.length; s++) {
    const start = Math.floor(s * 0.55); if (level < start || level - start >= spots[s][2] - start) continue;
    PILE.push([spots[s][0] + Math.sin(level * 5 + s) * 0.018, (level - start) * 0.058, spots[s][1] + Math.cos(level * 7 + s) * 0.018]);
  }
}
export const pileCount = (amount) => (amount <= 0 ? 0 : Math.min(PILE.length, amount <= 6 ? Math.ceil(amount) : Math.ceil(2.6 * Math.sqrt(amount))));
