// Goods of the beach, resting on y = 0 like the goods in items.js.
import { Builder, blob, rbox, cyl, disc, torus, lathe } from './kit.js';

const UP = [-Math.PI / 2, 0, 0], GREEN = 0x81b64e, FLESH = 0xfff3d6;
const build = (make) => () => { const b = new Builder(); make(b); return b.build({ ao: 0.12, y0: 0, y1: 0.20 }); };
// A smooth, faintly three-sided husk, wider at the bottom than at the end with the stem.
const husk = (v) => {
  const k = 1 - v.y * 0.96 + 0.075 * Math.sin(3 * Math.atan2(v.z, v.x));
  v.x *= k; v.z *= k;
};
const green = (x, y, z) => Math.sin(3 * Math.atan2(z, x)) > 0.5 ? 0x9fc453 : GREEN;
const PI = Math.PI;
// The açaí bowl: half a coconut shell with a pale rim, filled with smooth purple.
const bowl = (b, heap) => {
  b.add(lathe([[0, 0], [0.11, 0], [0.185, 0.045], [0.214, 0.11], [0.214, 0.158]], 9), 0x8c5433);
  b.add(lathe([[0.214, 0.156], [0.205, 0.182], [0.176, 0.166]], 9), 0xfff0d0);
  b.add(blob(0.184, heap, 0.184, { w: 9, h: 4 }), 0x5c1f6e, { p: [0, 0.158, 0] });
};
// A bar of cheese on its stick, lying at a slant: a long thin end to hold, a short tip.
const skewer = (b, cheese, mark, grilled) => b.group([0, 0, 0], [0, 0.62, 0], 1, () => {
  b.add(cyl(0.017, 0.017, 0.5, 5), 0xa86c38, { p: [0, 0.07, 0.035], r: [PI / 2, 0, 0] });
  b.add(cyl(0.001, 0.017, 0.045, 5), 0xb77d46, { p: [0, 0.07, -0.237], r: [-PI / 2, 0, 0] });
  b.add(rbox(0.168, 0.136, 0.3, 0.036), cheese, { p: [0, 0.07, -0.04] });
  for (const z of [-0.135, -0.04, 0.055]) b.add(rbox(grilled ? 0.178 : 0.172, 0.012, grilled ? 0.036 : 0.012, 0.004), mark,
    { p: [0, 0.137, z], r: [0, grilled ? 0.55 : 0, 0] });
});
const RINGED = [[0, 0], [0.55, 0.012], [0.92, 0.07], [1, 0.16], [0.86, 0.25], [0.92, 0.34], [0.77, 0.45], [0.82, 0.54], [0.66, 0.66], [0.67, 0.74], [0.48, 0.86], [0.3, 1]];
// the fried ones are smaller and of fewer facets
const SMALL = [[0, 0], [0.9, 0.06], [1, 0.22], [0.82, 0.4], [0.84, 0.52], [0.6, 0.76], [0.3, 1]];
// A curled shrimp lying on its side: one bent, ringed body from the head (angle `from`) to the tail fan (`to`).
const R = 0.122, FROM = -0.5, TO = 4.1;
const curl = (b, colors, fan, r, lumpy = 0) => {
  const g = lathe(RINGED.map(([x, y]) => [x * r, y]), 7).clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i), k = 1 + lumpy * Math.sin(i * 7.3), x = p.getX(i) * k, z = p.getZ(i) * k, a = FROM + (TO - FROM) * u;
    p.setXYZ(i, Math.cos(a) * (R + x), z * 0.82 + r * 0.82 - u * 0.01, Math.sin(a) * (R + x));
  }
  // Bending mirrored the lathe: turn its faces outwards again.
  const at = g.index.array;
  for (let i = 0; i < at.length; i += 3) [at[i + 1], at[i + 2]] = [at[i + 2], at[i + 1]];
  g.computeVertexNormals();
  // The lathe's vertices come ring by ring: every other ring of the back is a stripe.
  let n = 0;
  b.add(g, () => { const i = n++ % RINGED.length; return colors[i > 3 && (i % 2 === 0 || i === RINGED.length - 1) ? 1 : 0]; });
  const x = Math.cos(TO) * R, z = Math.sin(TO) * R;
  for (const k of [-0.55, 0.55]) {
    const dx = -Math.sin(TO + k), dz = Math.cos(TO + k);
    b.add(blob(0.03, 0.017, 0.062, { w: 4, h: 3 }), fan, { p: [x + dx * 0.045, r * 0.55, z + dz * 0.045], r: [0, Math.atan2(dx, dz), 0] });
  }
};
// A fried one, from the middle of the dish out over the rim: a plump comma that rises to its red tail.
const fried = (b) => {
  const g = lathe(SMALL.map(([x, y]) => [x * 0.084, y]), 5).clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i), x = p.getX(i), z = p.getZ(i);
    p.setXYZ(i, -0.02 + u * 0.175, 0.145 + 0.07 * u ** 3 + z * 0.92, x + 0.07 * Math.sin(u * PI * 0.85));
  }
  g.computeVertexNormals();
  let n = 0;
  b.add(g, () => (n++ % SMALL.length % 2 ? 0xf59422 : 0xffbb45));
  for (const k of [-1, 1]) b.add(blob(0.031, 0.018, 0.066, { w: 4, h: 3 }), 0xe8402f, { p: [0.176, 0.228, 0.035 + k * 0.03], r: [-0.55, PI / 2 - 0.3 - k * 0.55, 0] });
};
// A black bead of an eye and two feelers on the shrimp's head.
const head = (b, feeler) => {
  const x = Math.cos(FROM) * R, z = Math.sin(FROM) * R;
  for (const k of [-1, 1]) b.add(blob(0.022, 0.024, 0.022, { w: 4, h: 3 }), 0x2b1d20, { p: [x * (1 + k * 0.36) + 0.012, 0.11, z * (1 + k * 0.34)] });
  for (const k of [-1, 1]) b.add(cyl(0.006, 0.008, 0.15, 3, true), feeler, { p: [x + 0.035 + k * 0.022, 0.05, z - 0.065], r: [PI / 2, 0, -0.35 - k * 0.3] });
};

export const BEACH_GOODS = {
  coco: build((b) => {
    b.add(blob(0.193, 0.194, 0.182, { w: 12, h: 7, f: husk }), green, { p: [0, 0.194, 0] });
    b.add(blob(0.039, 0.023, 0.032, { w: 6, h: 4 }), 0x737b3c, { p: [0, 0.388, 0] });
    b.add(cyl(0.016, 0.026, 0.039, 5), 0x966940, { p: [0.008, 0.407, 0.003], r: [0.19, 0, -0.32] });
  }),
  aguaCoco: build((b) => {
    b.add(lathe([[0, 0], [0.119, 0], [0.169, 0.036], [0.204, 0.145], [0.194, 0.232], [0.151, 0.305], [0, 0.305]], 10), green);
    // Lip and angled cut into the white flesh; the shaded shallow centre reads as an opening.
    b.add(lathe([[0.176, 0.267], [0.143, 0.321], [0.101, 0.327], [0.078, 0.307]], 10), FLESH);
    b.add(disc(0.081, 10), 0xa8a770, { p: [0, 0.308, 0], r: UP });
    b.add(cyl(0.019, 0.019, 0.189, 6), 0xec6555, { p: [0.026, 0.386, -0.011], r: [0.12, 0, -0.29] });
    b.add(cyl(0.019, 0.019, 0.088, 6), 0xec6555, { p: [0.09, 0.489, -0.018], r: [0, 0.05, -1.15] });
    b.add(disc(0.009, 6), 0x953529, { p: [0.1303, 0.507, -0.020], r: [-Math.PI / 2, 0.05, -1.15] });
  }),
  biscoito: build((b) => {
    // An opaque vertex-colour model: the cookies show through an open face, framed by crimped seams
    // and cool reflections, rather than a second blended pass over the batch.
    const bag = blob(0.197, 0.059, 0.219, { n: 4, w: 9, h: 5, f: (v) => { if (v.y > 0) v.y *= 0.29; } });
    b.add(bag, (x, y, z) => Math.abs(x) > 0.158 ? 0xc7e7e7 : 0xb9d7d5, { p: [0, 0.059, 0] });
    for (const z of [-0.199, 0.199]) b.add(rbox(0.378, 0.026, 0.062, 0.012), z < 0 ? 0xe9c063 : 0xf3cd70, { p: [0, 0.051, z], r: [0.07, 0, 0] });
    for (const [x, z, size, r] of [[-0.091, -0.102, 1, 0.25], [0.069, -0.095, 0.9, -0.12], [-0.068, 0.062, 0.98, -0.18], [0.087, 0.070, 1, 0.22]]) {
      b.add(torus(0.049, 0.023, 8, 3), FLESH, { p: [x, 0.086, z], r: [UP[0] + r, r * 0.5, 0], s: size });
    }
    b.add(disc(1, 4), 0xf2ffff, { p: [-0.157, 0.083, 0], r: [-Math.PI / 2, 0, -0.04], s: [0.012, 0.135, 1] });
    b.add(disc(1, 4), 0xe2f6f5, { p: [0.164, 0.082, -0.013], r: [-Math.PI / 2, 0, 0.03], s: [0.011, 0.119, 1] });
  }),
  picole: build((b) => {
    const n = 3.4, x = 0.148, y = 0.066, z = 0.173, center = -0.051;
    b.add(rbox(0.071, 0.030, 0.165, 0.014), 0xc58c54, { p: [0, 0.057, 0.159] });
    b.add(blob(x, y, z, { n, w: 12, h: 8, f: (v) => { v.x *= 1 - Math.max(0, v.z) * 0.9; } }), FLESH, { p: [0, y, center] });
    for (const [u, v, s, a] of [[-0.069, -0.088, 1.0, 0.4], [0.044, -0.090, 0.85, 1.2], [0.087, -0.008, 1.05, 0.3],
      [-0.083, 0.024, 0.92, 2.2], [0.011, 0.009, 0.95, 1.8], [0.050, 0.079, 1.08, 2.8], [-0.047, 0.103, 0.85, 0.8]]) {
      // Project onto the top of the superellipsoid (the few low-poly flakes sit slightly proud of it).
      const h = y + y * (1 - (Math.abs(u) / x) ** n - (Math.abs(v) / z) ** n) ** (1 / n);
      b.add(disc(1, 5), 0xcbae8c, { p: [u, h + 0.005, v + center], r: [-Math.PI / 2, 0, a], s: [0.014 * s, 0.009 * s, 1] });
    }
  }),
  tigela: build((b) => {
    bowl(b, 0.035);
    b.add(torus(0.083, 0.017, 9, 3, PI * 1.45), 0xa35bb4, { p: [0, 0.192, 0], r: UP });
    b.add(blob(0.03, 0.012, 0.03, { w: 5, h: 3 }), 0xa35bb4, { p: [0.008, 0.195, 0] });
  }),
  acai: build((b) => {
    bowl(b, 0.062);
    // banana slices fanned on one side, golden granola on the other
    for (const [x, y, z, tilt] of [[-0.108, 0.212, -0.062, -0.2], [-0.09, 0.224, 0.046, 0.05], [-0.022, 0.232, 0.11, 0.3]]) {
      b.add(cyl(0.068, 0.068, 0.028, 7), 0xffe68a, { p: [x, y, z], r: [0.2 + z, 0, tilt - x] });
      b.add(disc(0.026, 5), 0xc99a45, { p: [x, y + 0.019, z], r: [UP[0] + 0.2 + z, tilt - x, 0] });
    }
    for (const [x, y, z, s] of [[0.062, 0.222, -0.075, 1.1], [0.11, 0.21, 0.005, 1], [0.052, 0.232, 0.012, 1.15], [0.072, 0.21, 0.083, 0.9],
      [0, 0.222, -0.11, 0.85], [0.01, 0.23, -0.035, 0.8]]) {
      b.add(blob(0.037, 0.028, 0.033, { w: 4, h: 3 }), s > 0.95 ? 0xd99a42 : 0xb06f2c, { p: [x, y, z], r: [x * 7, z * 9, 0], s });
    }
  }),
  queijo: build((b) => {
    b.add(rbox(0.43, 0.035, 0.31, 0.015), 0xb57a45, { p: [0, 0.0175, 0] });
    b.add(rbox(0.25, 0.14, 0.22, 0.028), 0xfffdf2, { p: [-0.05, 0.105, 0] });
    b.add(rbox(0.07, 0.14, 0.22, 0.022), 0xfff6da, { p: [0.14, 0.098, 0.008], r: [0, 0.1, -0.3] });
    for (const [x, z, r] of [[-0.11, -0.05, 0.019], [-0.01, 0.045, 0.024], [0.02, -0.06, 0.013]]) b.add(disc(r, 6), 0xe8d596, { p: [x, 0.177, z], r: UP });
  }),
  espetinho: build((b) => skewer(b, 0xfffbec, 0xe9dcae)),
  queijoCoalho: build((b) => skewer(b, (x, y) => (y > 0.1 ? 0xf7b03e : 0xd8842a), 0x7c3a18, true)),
  camaraoCru: build((b) => {
    curl(b, [0xe9cbd0, 0xa17e8e], 0xf08f95, 0.082);
    head(b, 0xd9828a);
  }),
  empanado: build((b) => {
    curl(b, [0xffeab4, 0xffda8c], 0xf4867a, 0.084, 0.11);
    // loose crumbs standing proud of the coating
    for (let i = 0; i < 8; i++) {
      const a = -0.15 + i * 0.47, out = 0.118 + Math.sin(i * 4.1) * 0.035;
      b.add(blob(0.02, 0.014, 0.02, { w: 4, h: 3 }), i % 2 ? 0xf0b656 : 0xfffadc, { p: [Math.cos(a) * out, 0.14 - i * 0.008, Math.sin(a) * out], r: [i, i * 2, 0] });
    }
  }),
  // fried and golden in a little red dish, tails in the air
  camarao: build((b) => {
    b.add(lathe([[0, 0], [0.135, 0], [0.2, 0.112]], 9), 0xe4463c);
    b.add(lathe([[0.2, 0.105], [0.215, 0.135], [0.188, 0.128]], 9), 0xfff6e2);
    b.add(disc(0.195, 9), 0xfbe3b4, { p: [0, 0.095, 0], r: UP });
    for (let i = 0; i < 3; i++) b.group([0, 0, 0], [0, i * PI * 2 / 3 + 0.55, 0], 1, () => fried(b));
  }),
};
