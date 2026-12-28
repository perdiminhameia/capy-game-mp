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
};
// Placeholders for now.
for (const [id, like] of [['tigela', 'aguaCoco'], ['acai', 'aguaCoco'], ['queijo', 'picole'], ['espetinho', 'picole'], ['queijoCoalho', 'picole'], ['camaraoCru', 'biscoito'], ['empanado', 'biscoito'], ['camarao', 'biscoito']]) BEACH_GOODS[id] = BEACH_GOODS[like];
