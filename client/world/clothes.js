// Hats, shirts and shoes (shared/wardrobe.js), built around the capybara of animals.js and moved by the same bones.
import { Builder, blob, rbox, cyl, disc, torus, lathe, BONE as B } from './kit.js';
import { orange } from './animals.js';

const INK = 0x33241f, WHITE = 0xfffaf0;
const S6 = { w: 6, h: 4 }, S8 = { w: 8, h: 5 };
const H = (o = {}) => ({ b: B.head, ...o });
const pear = (v) => { const k = 1 - v.y * 0.35; v.x *= k; v.z *= k; };
const FLAT = Math.PI / 2;

// A shirt is the body once more, a little bigger: `y` its middle, `h` half its height.
const shirt = (b, color, { y = 0.56, h = 0.33, grow = 1, w = 14, rows = 7 } = {}) =>
  b.add(blob(0.43 * grow, h, 0.415 * grow, { n: 2.6, w, h: rows, f: pear }), color, { p: [0, y, 0.015] });
const sleeves = (b, color, r = 0.118) => b.pair(blob(r, 0.13, r, S8), color, { p: [0.4, 0.655, 0.05], r: [0, 0, 0.28], b: B.armL, v: [0.34, 0.74, 0.03] });
const ring = (b, y, r, t, color, squash = 0.96) => b.add(torus(r, t, 14, 4), color, { p: [0, y, 0.015], r: [FLAT, 0, 0], s: [1, squash, 1] });
// A point on a shirt's surface: `turn` around the body (0: in front), `at` its height; with the turn that faces outwards.
const onShirt = (turn, at, { y = 0.56, h = 0.33, grow = 1 } = {}) => {
  const n = 2.6, up = (at - y) / h, s = Math.sin(turn), c = Math.cos(turn), k = (1 - (at - y) * 0.35) * ((1 - Math.abs(up) ** n) / (Math.abs(s) ** n + Math.abs(c) ** n)) ** (1 / n);
  return [[s * k * 0.43 * grow * 1.02, at, 0.015 + c * k * 0.415 * grow * 1.02], [-up * 0.7, turn, 0]];
};
const flower = (b, p, r, petal, heart, o = {}) => b.group(p, r, 1, (g) => {
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(disc(0.045, 6), petal, { p: [Math.cos(a) * 0.047, Math.sin(a) * 0.047, 0.012], ...o }); }
  g.add(blob(0.028, 0.028, 0.024, { w: 5, h: 3 }), heart, { p: [0, 0, 0.016], ...o });
});
// Shoes sit on the leg bones; both sides at once.
const L = (o = {}) => ({ b: B.legL, v: [0.17, 0.38, 0], ...o });
const sole = (b, color, h = 0.05, w = 0.3, d = 0.47) => b.pair(blob(w / 2, h / 2, d / 2, { n: 3.4, w: 12, h: 4 }), color, L({ p: [0.18, h / 2, 0.11] }));

const make = {
  orange(b) { orange(b, 1.45, 0.04); },
  towel(b) {
    b.add(rbox(0.46, 0.085, 0.34, 0.035), 0xf3ecdf, H({ p: [0, 1.375, 0.03] })).add(rbox(0.43, 0.075, 0.31, 0.03), 0xffffff, H({ p: [0.005, 1.445, 0.03] }));
    b.pair(rbox(0.06, 0.09, 0.32, 0.012), 0xf2657a, H({ p: [0.12, 1.445, 0.03] }));
  },
  cap(b) {
    b.add(lathe([[0.36, 0], [0.355, 0.09], [0.29, 0.2], [0.15, 0.265], [0, 0.275]], 14), (x) => (Math.abs(x) < 0.13 ? 0xfff4dc : 0xe5484d), H({ p: [0, 1.225, -0.02], r: [-0.12, 0, 0] }));
    b.add(blob(0.27, 0.028, 0.23, { n: 2.4, w: 12, h: 4 }), 0x2f6fb5, H({ p: [0, 1.225, -0.42], r: [-0.35, 0, 0] }));
    b.add(blob(0.045, 0.03, 0.045, S6), 0x2f6fb5, H({ p: [0, 1.505, -0.05] }));
    b.add(torus(0.1, 0.022, 10, 4, Math.PI), 0x2f6fb5, H({ p: [0, 1.27, 0.33], r: [-0.35, 0, 0] }));
  },
  frog(b) {
    const f = 0x74c44d, l = 0xe9f2b0;
    b.add(lathe([[0.4, 0], [0.41, 0.08], [0.36, 0.2], [0.2, 0.3], [0, 0.32]], 14), f, H({ p: [0, 1.17, -0.03], r: [-0.12, 0, 0] }));
    b.add(torus(0.395, 0.035, 14, 4), l, H({ p: [0, 1.185, -0.03], r: [FLAT - 0.12, 0, 0] }));
    b.pair(blob(0.125, 0.135, 0.12, S8), f, H({ p: [0.2, 1.5, 0.06] }));
    b.pair(blob(0.092, 0.098, 0.05, S8), 0xffffff, H({ p: [0.205, 1.52, 0.15], r: [-0.3, 0.1, 0] }));
    b.pair(blob(0.05, 0.06, 0.03, S6), INK, H({ p: [0.205, 1.53, 0.19], r: [-0.3, 0.1, 0] }));
    b.pair(blob(0.05, 0.03, 0.02, S6), 0xf29a9a, H({ p: [0.16, 1.4, 0.27], r: [-0.6, 0.2, 0] }));
  },
  pineapple(b) {
    b.add(blob(0.235, 0.27, 0.235, { n: 2.3, w: 12, h: 9 }), (x, y, z) => { const a = Math.atan2(z, x) * 6 / Math.PI; return (Math.round(a) + Math.round((y - 1.3) * 15)) % 2 ? 0xffc93a : 0xe0912a; }, H({ p: [0, 1.56, 0.02] }));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.add(cyl(0.004, 0.055, 0.27, 4), i % 2 ? 0x4fa04a : 0x6dbb52, H({ p: [Math.sin(a) * 0.1, 1.9, 0.02 + Math.cos(a) * 0.1], r: [Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55] })); }
    b.add(cyl(0.004, 0.06, 0.34, 4), 0x7fca5c, H({ p: [0, 1.95, 0.02] }));
  },
  // one of the three; the world stacks and wobbles them
  ducks(b) {
    const f = 0xffd63d;
    b.add(blob(0.18, 0.115, 0.205, S8), f, { p: [0, 0.105, -0.02] });
    b.add(blob(0.075, 0.06, 0.08, S6), f, { p: [0, 0.16, -0.2], r: [0.7, 0, 0] });
    b.add(blob(0.115, 0.105, 0.11, S8), f, { p: [0, 0.255, 0.075] });
    b.add(blob(0.065, 0.024, 0.055, S6), 0xff8a2b, { p: [0, 0.24, 0.195] });
    b.pair(blob(0.02, 0.026, 0.014, { w: 5, h: 3 }), INK, { p: [0.055, 0.285, 0.165], r: [0, 0.4, 0] });
    b.pair(blob(0.03, 0.06, 0.095, S6), 0xf5bd22, { p: [0.17, 0.125, -0.03] });
  },
  crown(b) {
    const g = 0xffcb3d, d = 0xe9a21f, n = 6, R = 0.27, T = { w: 5, h: 3 };
    b.add(blob(0.235, 0.16, 0.235, { w: 10, h: 5 }), 0xc93a5b, H({ p: [0, 1.4, 0] }));
    b.add(cyl(R + 0.015, R, 0.13, 14, true), g, H({ p: [0, 1.4, 0] })).add(torus(R + 0.005, 0.028, 14, 3), d, H({ p: [0, 1.345, 0], r: [FLAT, 0, 0] })).add(torus(R + 0.018, 0.018, 14, 3), d, H({ p: [0, 1.46, 0], r: [FLAT, 0, 0] }));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = Math.sin(a) * (R + 0.02), z = Math.cos(a) * (R + 0.02);
      b.add(cyl(0.006, 0.075, 0.19, 4), g, H({ p: [x, 1.55, z], r: [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14] })).add(blob(0.038, 0.038, 0.038, T), 0xfff0b0, H({ p: [x * 1.06, 1.655, z * 1.06] }));
      b.add(blob(0.036, 0.04, 0.02, T), [0xe8364a, 0x39a7e0, 0x4fbf6a][i % 3], H({ p: [x * 1.03, 1.4, z * 1.03], r: [0, a, 0] }));
    }
  },
  beach(b) {
    const straw = 0xf6d98c;
    b.add(lathe([[0.62, 0.02], [0.6, 0.05], [0.33, 0.075], [0.3, 0.22], [0.2, 0.295], [0, 0.305]], 18), straw, H({ p: [0, 1.27, -0.09], r: [-0.2, 0, 0] }));
    b.add(torus(0.61, 0.022, 18, 4), 0xe7bd60, H({ p: [0, 1.3, -0.095], r: [FLAT - 0.2, 0, 0] }));
    b.add(cyl(0.318, 0.34, 0.075, 16, true), 0x2fb3b0, H({ p: [0, 1.375, -0.115], r: [-0.2, 0, 0] }));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.add(blob(0.03, 0.062, 0.02, { w: 5, h: 3 }), 0xff7f6b, H({ p: [0.14 - Math.sin(a) * 0.055, 1.44 + Math.cos(a) * 0.055, 0.185], r: [-0.2, 0.3, a] })); }
    b.add(blob(0.03, 0.03, 0.022, { w: 5, h: 3 }), 0xffc3b5, H({ p: [0.14, 1.44, 0.195] }));
  },
  // the beach's prize: a little castle of sand, with the sea around its foot, a flag and a shell
  sandcastle(b) {
    const sand = 0xf7d98e, pale = 0xffe9ad, deep = 0xd9a85a, door = 0x8a5a36, red = 0xf0554a, T = { w: 8, h: 4 };
    b.add(lathe([[0.285, 0], [0.275, 0.05], [0.22, 0.09], [0, 0.1]], 12), sand, H({ p: [0, 1.31, 0.01] }));
    b.add(torus(0.283, 0.024, 12, 3), 0x58c3d6, H({ p: [0, 1.325, 0.01], r: [FLAT, 0, 0] }));
    b.add(cyl(0.125, 0.145, 0.22, 9), pale, H({ p: [0, 1.5, -0.01] }));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.63; b.add(cyl(0.032, 0.035, 0.062, 4), sand, H({ p: [Math.sin(a) * 0.103, 1.64, -0.01 + Math.cos(a) * 0.103], r: [0, a + FLAT / 2, 0] })); }
    for (const x of [-0.17, 0.17]) {
      b.add(cyl(0.066, 0.076, 0.16, 7), sand, H({ p: [x, 1.45, 0.06] }));
      b.add(cyl(0.004, 0.092, 0.11, 7), deep, H({ p: [x, 1.58, 0.06] }));
    }
    b.add(blob(0.042, 0.066, 0.02, { w: 6, h: 4 }), door, H({ p: [0, 1.45, 0.128], r: [-0.08, 0, 0] }));
    b.pair(disc(0.017, 6), door, H({ p: [0.055, 1.555, 0.121], r: [0, 0.45, 0] }));
    b.add(cyl(0.009, 0.009, 0.2, 4), door, H({ p: [0, 1.71, -0.01] }));
    b.add(cyl(0.001, 0.056, 0.15, 3), red, H({ p: [0.078, 1.765, -0.01], r: [0, 0, -FLAT], s: [1, 1, 0.3] }));
    // a scallop shell leaning against the sand in front
    b.add(blob(0.075, 0.068, 0.026, { w: 12, h: 5, f: (v) => { const a = Math.atan2(v.y + 0.05, v.x), k = 1 + 0.13 * Math.cos(a * 11); v.x *= k * (0.55 + 0.45 * Math.min(1, (v.y + 0.068) / 0.09)); v.y *= k; } }),
      (x, y) => (Math.cos(Math.atan2(y - 1.33, x + 0.09) * 9) > 0 ? 0xff9f9a : 0xffd0c2), H({ p: [-0.09, 1.385, 0.262], r: [-0.32, -0.25, 0.1] }));
    b.add(blob(0.034, 0.018, 0.02, T), 0xff9f9a, H({ p: [-0.09, 1.33, 0.272] }));
  },

  // A whole pizza, tilted over one ear; all parts follow the head.
  pizza(b) {
    b.group([.08,1.42,0],[.1,0,.26],1,g => {
      g.add(cyl(.35,.33,.065,14),0xc67b35,H());
      g.add(torus(.32,.045,14,4),0xe5a94e,H({p:[0,.04,0],r:[FLAT,0,0]}));
      g.add(cyl(.29,.29,.02,14),0xffdb75,H({p:[0,.07,0]}));
      for (const [x,z] of [[-.14,-.12],[.13,-.12],[-.12,.12],[.13,.13]]) g.add(cyl(.065,.065,.015,8),0xa73b30,H({p:[x,.088,z]}));
      for (const [x,z] of [[-.14,-.12],[.13,-.12],[-.12,.12],[.13,.13]]) g.add(disc(.018,4),0xdb7960,H({p:[x,.097,z],r:[-FLAT,0,0]}));
      for (const [x,z,r] of [[-.08,.02,.5],[.05,-.02,-.7]]) g.add(blob(.05,.014,.085,S6),0x4e9d4a,H({p:[x,.1,z],r:[0,r,0]}));
      g.add(torus(.026,.009,8,3),0x393329,H({p:[.04,.105,.08],r:[FLAT,0,0]}));
      for (const [x,h] of [[-.2,.1],[0,.19],[.2,.14]]) g.add(blob(.05,h,.025,S6),0xffdb75,H({p:[x,-h*.30,.31]}));
    });
  },

  striped(b) {
    shirt(b, 0xfffaf0); sleeves(b, 0x3d7fc4);
    for (const [y, r] of [[0.4, 0.44], [0.535, 0.437], [0.67, 0.398]]) ring(b, y, r, 0.038, 0x3d7fc4, 0.985);
    ring(b, 0.79, 0.27, 0.035, 0x3d7fc4);
  },
  hawaii(b) {
    const c = 0x1fa7a0; shirt(b, c, { grow: 1.02 }); sleeves(b, c, 0.135);
    b.add(rbox(0.05, 0.4, 0.03, 0.012), 0xfff2d4, { p: [0, 0.55, 0.435], r: [-0.22, 0, 0] });
    b.pair(rbox(0.05, 0.17, 0.05, 0.015), 0xfff2d4, { p: [0.12, 0.79, 0.3], r: [-0.5, 0, -0.7] });
    for (const [turn, at, k] of [[0.55, 0.66, 0], [-0.6, 0.5, 1], [0.62, 0.42, 1], [-0.55, 0.72, 1], [1.4, 0.45, 0], [-1.5, 0.44, 0], [2.5, 0.6, 0], [3.7, 0.5, 1], [-0.25, 0.36, 0]]) flower(b, ...onShirt(turn, at, { grow: 1.02 }), k ? 0xffd34f : 0xff8096, 0xfff6e0);
  },
  kimono(b) {
    const c = 0x5a4fa3, t = 0xf7c4d4;
    shirt(b, c, { y: 0.5, h: 0.42, grow: 1.03 }); b.pair(blob(0.15, 0.17, 0.15, S8), c, { p: [0.42, 0.63, 0.05], r: [0, 0, 0.28], b: B.armL, v: [0.34, 0.74, 0.03] });
    b.pair(rbox(0.075, 0.36, 0.05, 0.02), t, { p: [0.1, 0.7, 0.375], r: [-0.42, 0, 0.42] });
    ring(b, 0.47, 0.425, 0.062, 0xf0647e); b.add(torus(0.462, 0.03, 12, 3), 0xffd98a, { p: [0, 0.47, 0.015], r: [FLAT, 0, 0], s: [1, 0.96, 1] });
    b.pair(blob(0.13, 0.09, 0.06, S8), 0xf0647e, { p: [0.12, 0.5, -0.49], r: [0, 0, 0.35] }).add(blob(0.05, 0.06, 0.05, S6), 0xffd98a, { p: [0, 0.49, -0.52] });
    for (const [turn, at] of [[0.5, 0.29], [-0.55, 0.33], [-0.05, 0.22], [1.35, 0.28], [-1.4, 0.26], [3.1, 0.26]]) flower(b, ...onShirt(turn, at, { y: 0.5, h: 0.42, grow: 1.03 }), t, 0xffe08a);
  },
  bee(b) {
    shirt(b, 0xffcf3a, { grow: 1.03 }); sleeves(b, 0x3b2f2b);
    for (const [y, r] of [[0.38, 0.442], [0.55, 0.436], [0.71, 0.375]]) ring(b, y, r, 0.05, 0x3b2f2b);
    for (const k of [1, -1]) { // the tail's bone lets them flutter all the time
      b.add(blob(0.25, 0.155, 0.022, { w: 10, h: 5 }), 0xe6f7ff, { p: [k * 0.31, 0.88, -0.46], r: [0, k * 0.35, k * 0.55], b: B.tail, v: [0, 0.7, -0.4] });
      b.add(blob(0.17, 0.11, 0.02, { w: 8, h: 4 }), 0xcdeefc, { p: [k * 0.27, 0.64, -0.47], r: [0, k * 0.35, -k * 0.3], b: B.tail, v: [0, 0.7, -0.4] });
    }
  },
  float(b) {
    const f = 0xffd63d;
    b.add(torus(0.5, 0.135, 16, 7), f, { p: [0, 0.46, 0.02], r: [FLAT, 0, 0], s: [1, 0.96, 0.95] });
    for (let i = 0; i < 4; i++) { const a = 0.8 + i * 1.571; b.add(torus(0.137, 0.014, 9, 3), 0xffffff, { p: [Math.sin(a) * 0.5, 0.46, 0.02 + Math.cos(a) * 0.48], r: [0, a + FLAT, 0] }); }
    b.add(blob(0.17, 0.16, 0.165, S8), f, { p: [0, 0.7, 0.66] });
    b.add(blob(0.1, 0.035, 0.085, S8), 0xff8a2b, { p: [0, 0.68, 0.84] });
    b.pair(blob(0.03, 0.038, 0.02, S6), INK, { p: [0.08, 0.745, 0.795], r: [0, 0.4, 0] });
    b.add(blob(0.1, 0.09, 0.14, S6), f, { p: [0, 0.62, -0.58], r: [0.8, 0, 0] });
  },

  socks(b) {
    b.pair(blob(0.15, 0.135, 0.2, S8), 0xffffff, L({ p: [0.175, 0.15, 0.08] })); sole(b, 0x3d7fc4);
    b.pair(torus(0.155, 0.034, 9, 4, Math.PI), 0xf2657a, L({ p: [0.18, 0.1, 0.18], r: [-0.25, 0, 0] }));
  },
  boots(b) {
    const y = 0xffc62b;
    b.pair(blob(0.165, 0.13, 0.235, { n: 2.4, w: 10, h: 6 }), y, L({ p: [0.18, 0.13, 0.12] })); b.pair(cyl(0.165, 0.15, 0.2, 10), y, L({ p: [0.18, 0.24, 0.02] }));
    b.pair(torus(0.16, 0.028, 10, 4), 0xfff0b8, L({ p: [0.18, 0.335, 0.02], r: [FLAT, 0, 0] })); sole(b, 0xd98a1e, 0.05, 0.32, 0.48);
  },
  lights(b) {
    b.pair(blob(0.16, 0.125, 0.23, { n: 2.4, w: 10, h: 6 }), 0x5a55c9, L({ p: [0.18, 0.155, 0.11] })); sole(b, 0xffffff, 0.075, 0.33, 0.49);
    b.pair(rbox(0.34, 0.035, 0.3, 0.012), 0x46f0d8, L({ p: [0.18, 0.045, 0.02] })); b.pair(rbox(0.17, 0.035, 0.05, 0.012), 0xff5fa2, L({ p: [0.18, 0.265, 0.17], r: [0.5, 0, 0] }));
    b.pair(rbox(0.19, 0.035, 0.05, 0.012), 0xff5fa2, L({ p: [0.18, 0.225, 0.245], r: [0.6, 0, 0] }));
  },
  bunny(b) {
    const p = 0xf9b7c8;
    b.pair(blob(0.175, 0.145, 0.25, S8), p, L({ p: [0.18, 0.14, 0.13] })); b.pair(blob(0.06, 0.055, 0.055, S6), 0xffffff, L({ p: [0.18, 0.16, -0.13] }));
    for (const dx of [-0.065, 0.065]) b.pair(blob(0.038, 0.14, 0.03, S6), 0xfff0f3, L({ p: [0.18 + dx, 0.34, 0.12], r: [-0.55, 0, -dx * 4] }));
    for (const dx of [-0.055, 0.055]) b.pair(blob(0.018, 0.022, 0.014, { w: 5, h: 3 }), INK, L({ p: [0.18 + dx, 0.19, 0.345] }));
    b.pair(blob(0.024, 0.018, 0.016, { w: 5, h: 3 }), 0xe8607c, L({ p: [0.18, 0.145, 0.377] }));
  },
  petals(b) {
    sole(b, 0xc98a55, 0.055); b.pair(rbox(0.32, 0.045, 0.09, 0.015), 0x7fc46a, L({ p: [0.18, 0.185, 0.14] }));
    for (const k of [1, -1]) flower(b, [k * 0.18, 0.22, 0.17], [-FLAT + 0.55, 0, 0], 0xff8fb0, 0xffd34f, { s: 1.75, b: k > 0 ? B.legL : B.legR, v: [k * 0.17, 0.38, 0] });
  },
};
export const clothesGeometry = (id) => { const b = new Builder(); make[id](b); return b.build({ rig: true }); };
// Where a tray rests on each hat, or on the bare head.
export const HAT_TOP = { orange: 1.6, towel: 1.49, cap: 1.52, frog: 1.62, pineapple: 1.98, ducks: 2.2, crown: 1.66, beach: 1.58, sandcastle: 1.81, pizza: 1.6 };
export const BARE_TOP = 1.44;
export const DUCKS = { n: 3, y: 1.32, step: 0.285, size: 1 };
