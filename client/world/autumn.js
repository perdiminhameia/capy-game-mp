// The farm beyond the kitchen stations. All paths inside the fence are only paint.
import * as THREE from 'three';
import { Builder, blob, box, cyl, rbox, torus, shadowParts } from './kit.js';
import { makeRandom } from './garden.js';

export const AUTUMN_LIGHT = {
  sky: 0xf5dfbe, grounds: 0xd0b99a, sunColor: 0xffe8c5, sunIntensity: 2.38,
  skyColor: 0xfff7ed, skyIntensity: 2.46, low: 0.87,
};

const TAU = Math.PI * 2, PI = Math.PI, WOOD = 0xa57248, END = 0xd09b62, DARK = 0x684634;
const GOLD = [0xeaae42, 0xedbb57, 0xd38f34, 0xf1c86a], ORANGE = [0xd66e37, 0xeb943a, 0xe57c3b, 0xeaa64a], RED = [0xb84b37, 0xd26046, 0xcc503b, 0xe47c4c];
const blend = (a, b, t) => a + (b - a) * t;

function paintGround(bounds, gate, stations) {
  const x0 = -32, z0 = -40, w = 64, d = 68, k = 24;
  const c = document.createElement('canvas'); c.width = w * k; c.height = d * k;
  const g = c.getContext('2d'), rnd = makeRandom(354), { minX, maxX, minZ, maxZ } = bounds;
  g.scale(k, k); g.translate(-x0, -z0);
  g.fillStyle = '#b1a667'; g.fillRect(x0, z0, w, d);
  const wash = (x, z, rx, rz, rgb, a) => {
    g.save(); g.translate(x, z); g.scale(rx, rz);
    const ink = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    ink.addColorStop(0, `rgba(${rgb},${a})`); ink.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = ink; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  for (let i = 0; i < 260; i++) wash(x0 + w * rnd(), z0 + d * rnd(), 1.7 + 5 * rnd(), 1.1 + 4 * rnd(),
    ['226,196,109', '122,138,79', '189,145,86', '224,200,125'][i % 4], 0.29 + rnd() * 0.42);
  // A pale, wide farm track forks for the kitchen and narrows as it climbs to the garden.
  const paths = [
    { w: 2.9, p: [[gate.x + 0.2, 28], [gate.x, gate.z + 1], [gate.x, maxZ - 2.8], [-0.45, 6.7], [0.2, 2], [0, -1.7], [-0.9, -6.1], [-0.38, -10.8], [0.25, -15.3], [0.05, minZ - 4]] },
    { w: 1.8, p: [[-7.5, 5.5], [-5.3, 4.65], [-3, 3.65], [0.1, 2.65], [3.7, 2.42], [6.65, 3.8]] },
    { w: 1.65, p: [[-7.35, -7.1], [-4.6, -7.48], [-0.9, -6.35], [1.7, -6.7], [4.3, -7.1], [7, -6.48]] },
    { w: 1.38, p: [[-6.55, -15.5], [-4.1, -13.1], [-0.6, -11.65], [3.95, -12.15], [6.5, -14.5]] },
    { w: 1.75, p: [[-6.9, 10.65], [-3.05, 10.2], [-0.15, 10.58], [3.2, 10.54], [6.95, 10.5]] },
    { w: 1.35, p: [[-7.05, 0.01], [-3.8, -0.02], [0, 0.02], [3.8, -0.02], [6.35, 0.01]] },
  ];
  g.lineCap = g.lineJoin = 'round';
  const stroke = ({ p, w }, width, col) => {
    g.lineWidth = w * width; g.strokeStyle = col; g.beginPath(); g.moveTo(...p[0]);
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    g.lineTo(...p.at(-1)); g.stroke();
  };
  // Dab along each curve for soft, uneven edges and tapered ends rather than road markings.
  for (const [j, { p, w }] of paths.entries()) {
    let [x, z] = p[0];
    for (let i = 1; i < p.length; i++) {
      const [cx, cz] = p[i], [tx, tz] = p[i + 1] ?? p[i], ex = (cx + tx) / 2, ez = (cz + tz) / 2;
      const n = Math.ceil((Math.hypot(cx - x, cz - z) + Math.hypot(ex - cx, ez - cz)) * 6);
      for (let q = 0; q < n; q++) {
        const t = q / n, u = 1 - t, a = x * u * u + 2 * cx * t * u + ex * t * t, b = z * u * u + 2 * cz * t * u + ez * t * t;
        const end = j > 0 && j < 5 ? Math.min(1, 0.46 + 1.6 * Math.min(i - 1 + t, p.length - i - t)) : 1;
        const width = w * end * (0.61 + 0.09 * Math.sin(a * 2.2 + b * 2.8) + rnd() * 0.12);
        wash(a, b, width, width * 0.85, j === 5 ? '204,173,133' : '213,187,149', 0.67 + rnd() * 0.19);
      }
      x = ex; z = ez;
    }
  }
  const oval = (x, z, rx, rz, turn, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, z, rx, rz, turn, 0, TAU); g.fill(); };
  // A scatter of old stone setts at the muddy entrance and the barn's threshold.
  for (const [cx, cz, n, spread] of [[gate.x, gate.z + 0.11, 77, 0.67], [0, minZ - 0.72, 49, 0.58]]) for (let i = 0; i < n; i++) {
    const x = cx + (rnd() + rnd() - 1) * 1.54, z = cz + (rnd() + rnd() - 1) * spread;
    const r = 0.044 + 0.083 * rnd(), turn = rnd() * TAU;
    oval(x + 0.025, z + 0.018, r, r * 0.73, turn, '#8f79576c');
    oval(x, z, r, r * 0.69, turn, ['#c4ad8c', '#bca486', '#d4bc9a'][i % 3]);
  }
  // Baked-clay aprons, deliberately muted against the oven and table models.
  const clay = (s, x, z, w, d) => {
    if (s) { x = s.x; z = s.z; w = s.solid.w + 0.8; d = s.solid.d + 0.7; }
    const left = x - w / 2, top = z - d / 2;
    g.save(); g.beginPath(); g.roundRect(left, top, w, d, 0.28); g.clip(); g.fillStyle = '#a68870'; g.fillRect(left, top, w, d);
    for (let j = 0; j * 0.29 < d; j++) for (let i = -1; i * 0.43 < w; i++) {
      const tx = left + (i + (j % 2) * 0.5) * 0.43, tz = top + j * 0.29;
      g.beginPath(); g.roundRect(tx + 0.02, tz + 0.02, 0.395, 0.252, 0.038);
      g.fillStyle = ['#ba9275', '#c19c7e', '#c6a080', '#be9577', '#c19679'][Math.floor(rnd() * 5)]; g.fill();
      g.fillStyle = '#e7bea45c'; g.fillRect(tx + 0.065, tz + 0.035, 0.3, 0.025);
    }
    g.restore();
  };
  clay(stations?.oven, -6.6, -2.5, 3.2, 2.5); if (stations?.festa) clay(stations.festa);
  // The cart lane is packed in the middle, with a few half-buried stones and two worn wheel tracks.
  for (const side of [-1, 1]) {
    const p = { w: 0.14, p: [[-6.92, side * 0.31], [-3.7, side * 0.36], [0, side * 0.34], [3.3, side * 0.35], [6.1, side * 0.32]] };
    stroke(p, 1.5, '#b79b754e'); stroke(p, 0.52, '#b79b756e');
    for (let i = 0; i < 54; i++) {
      const x = -6.95 + i * 0.247 + rnd() * 0.085, z = side * (0.49 + rnd() * 0.14), r = 0.06 + rnd() * 0.071;
      if (i % 3 === 1 || Math.abs(x) < 1.65) continue;
      oval(x, z + 0.028, r, r * 0.61, 0.3, '#876e524a');
      oval(x, z, r, r * 0.61, 0.3, ['#bea88a', '#c7af93', '#cbb79a'][i % 3]);
    }
  }
  const leaf = (x, z, size, turn, color) => {
    g.save(); g.translate(x, z); g.rotate(turn); g.scale(size, size);
    g.beginPath(); g.moveTo(-0.12, 1.18); g.quadraticCurveTo(-0.31, 0.63, -0.19, 0.33);
    g.lineTo(-0.63, 0.39); g.lineTo(-0.52, -0.07); g.lineTo(-0.69, -0.36); g.lineTo(-0.31, -0.31);
    g.lineTo(-0.05, -1); g.lineTo(0.19, -0.41); g.lineTo(0.55, -0.54); g.lineTo(0.47, -0.09);
    g.lineTo(0.63, 0.08); g.lineTo(0.14, 0.42); g.closePath(); g.fillStyle = color; g.fill();
    g.beginPath(); g.moveTo(-0.12, 1.18); g.quadraticCurveTo(0.09, 0.24, -0.05, -0.72); g.lineWidth = 0.096; g.strokeStyle = '#87653c8c'; g.stroke(); g.restore();
  };
  // Darker grass under the fence and straw tips catching the light outside it.
  for (const x of [minX - 0.45, maxX + 0.45]) for (let z = minZ; z <= gate.z; z += 0.75) {
    wash(x, z, 0.55, 0.97, '115,106,59', 0.26);
  }
  const grass = ['#706c3928', '#f5e2ad55', '#927c453e', '#e6cb864c'];
  for (let i = 0; i < 5900; i++) {
    const x = blend(minX - 4, maxX + 4, rnd()), z = blend(minZ - 9, maxZ + 8, rnd()), s = 0.015 + rnd() * 0.039;
    oval(x, z, s * (1.5 + rnd() * 1.4), s * 0.65, rnd() * TAU, grass[i % 4]);
  }
  for (let i = 0; i < 132; i++) {
    const s = i % 2 ? -1 : 1, x = s * (maxX - 0.68 + rnd() * 4.1), z = blend(minZ, gate.z + 1.2, rnd()), r = 0.12 + rnd() * 0.12;
    g.lineWidth = 0.035; g.strokeStyle = ['#83804c75', '#eed18f92', '#a691527d'][i % 3]; g.beginPath();
    for (let j = -1; j < 2; j++) { g.moveTo(x + j * r * 0.2, z); g.quadraticCurveTo(x + j * r * 0.36, z - r * 0.66, x + j * r * 0.64, z - r + Math.abs(j) * r * 0.36); }
    g.stroke();
  }
  const leaves = ['#b57b43', '#b9653e', '#d6a448', '#e1b963', '#b88848'];
  for (let i = 0; i < 230; i++) {
    const x = blend(minX - 1, maxX + 1, rnd()), z = blend(minZ - 0.5, maxZ + 2, rnd());
    if (i % 3 && Math.abs(x) < maxX - 2.25) continue;
    leaf(x, z, 0.065 + rnd() * 0.1, rnd() * TAU, leaves[i % 5]);
    if (i % 3 === 0) leaf(x + 0.19, z + 0.05, 0.09, rnd() * TAU, leaves[(i + 2) % 5]);
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-PI / 2).translate(x0 + w / 2, 0, z0 + d / 2), new THREE.MeshLambertMaterial({ map }));
}

function beam(b, a, c, w, color, d = w) {
  const [ax, ay, az] = a, [cx, cy, cz] = c, dx = cx - ax, dy = cy - ay, dz = cz - az;
  const h = Math.hypot(dx, dz);
  b.group([(ax + cx) / 2, (ay + cy) / 2, (az + cz) / 2], [0, Math.atan2(dx, dz), 0], 1,
    () => b.add(box(w, Math.hypot(h, dy), d), color, { r: [Math.atan2(h, dy), 0, 0] }));
}

function fence(b, x0, z0, x1, z1, last = false) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2.15), at = (i, h) => [blend(x0, x1, i / n), h, blend(z0, z1, i / n)];
  for (let i = 0; i < n + +last; i++) {
    const h = 0.84 + 0.08 * Math.sin(i * 2.3 + x0);
    b.add(box(0.18, h, 0.19), i % 3 ? WOOD : 0xb47b50, { p: at(i, h / 2) });
    b.add(box(0.176, 0.021, 0.184), END, { p: at(i, h - 0.035) });
  }
  for (let i = 0; i < n; i++) {
    const tilt = 0.022 * Math.sin(i * 2.12 + z0);
    for (const y of [0.32, 0.64]) beam(b, at(i, y), at(i + 1, y + tilt), 0.12, y > 0.5 ? 0xc08b57 : 0xa17048, 0.085);
  }
}

function lantern(b, x, y, z, s = 1, paper = false) {
  b.group([x, y, z], [0, 0, 0], s, () => {
    if (paper) {
      b.add(blob(0.118, 0.134, 0.112, { w: 7, h: 4 }), 0xffc16a, { k: 1.5 });
      b.add(cyl(0.039, 0.047, 0.08, 6), DARK, { p: [0, 0.139, 0] });
    } else {
      b.add(cyl(0.096, 0.12, 0.24, 4), 0xffc573, { r: [0, PI / 4, 0], k: 1.55 });
      b.add(cyl(0.068, 0.155, 0.105, 4), DARK, { p: [0, 0.164, 0], r: [0, PI / 4, 0] });
      b.add(box(0.21, 0.05, 0.21), DARK, { p: [0, -0.12, 0] });
      for (const xx of [-0.075, 0.075]) for (const zz of [-0.075, 0.075]) b.add(box(0.024, 0.24, 0.024), DARK, { p: [xx, 0, zz] });
    }
  });
}

function farmGate(b, gate, bounds) {
  const { x, z } = gate, post = 1.66, a = x - post, c = x + post;
  for (const xx of [a, c]) b.add(rbox(0.24, 2.48, 0.26, 0.04), WOOD, { p: [xx, 1.24, z] });
  beam(b, [a - 0.27, 2.38, z], [x, 2.82, z], 0.31, DARK, 0.2);
  beam(b, [x, 2.82, z], [c + 0.27, 2.38, z], 0.31, DARK, 0.2);
  b.details();
  // A little copper leaf on cream wood, as a farm mark rather than a sign to read.
  b.add(rbox(0.63, 0.43, 0.12, 0.07), 0xe4bf88, { p: [x, 2.7, z + 0.122] });
  b.add(blob(0.137, 0.087, 0.03, { w: 7, h: 3 }), 0xb36137, { p: [x + 0.018, 2.714, z + 0.194], r: [0.02, 0, 0.62] });
  beam(b, [x - 0.115, 2.612, z + 0.214], [x + 0.083, 2.775, z + 0.218], 0.021, 0xe4ad6a);
  for (const s of [-1, 1]) {
    const xx = x + s * post, tip = xx - s * 0.52;
    b.add(rbox(0.33, 0.25, 0.35, 0.045), 0x9b8673, { p: [xx, 0.12, z] });
    beam(b, [xx, 1.87, z], [tip, 2.52, z], 0.12, END);
    beam(b, [xx, 2.05, z], [xx, 2.05, z + 0.26], 0.064, DARK);
    lantern(b, xx, 1.87, z + 0.29, 1.23);
    // Swing both little gates outward, leaving the dirt entrance open.
    b.group([xx, 0, z], [0, s * 1.17, 0], 1, () => {
      for (const y of [0.31, 0.72]) b.add(box(1.1, 0.11, 0.07), END, { p: [-s * 0.56, y, 0] });
      for (const d of [0.19, 0.47, 0.77, 1.07]) b.add(box(0.09, 0.68, 0.075), WOOD, { p: [-s * d, 0.51, 0.04] });
      beam(b, [-s * 0.68, 0.32, 0.09], [-s * 0.1, 0.74, 0.09], 0.066, END);
    });
  }
  fence(b, bounds.minX - 0.45, z, a - 0.07, z); fence(b, c + 0.07, z, bounds.maxX + 0.45, z, true);
}

function autumnTree(b, x, z, s, turn, colors) {
  b.group([x, 0, z], [0, turn, 0], s, () => {
    b.add(cyl(0.105, 0.23, 2.34, 7), 0x896044, { p: [0.03, 1.17, 0], r: [0.027, 0, -0.077] });
    for (const [xx, yy, zz] of [[0.87, 2.44, -0.22], [-0.71, 2.32, 0.26], [0.41, 2.3, 0.68]]) beam(b, [0.07, 1.25, 0], [xx, yy, zz], 0.115, DARK);
    for (const [xx, y, zz, r, j] of [[0.21, 3.22, -0.19, 0.95, 0], [0.97, 2.74, -0.18, 0.73, 1], [-0.64, 2.76, 0.04, 0.82, 0], [0.15, 2.6, 0.67, 0.74, 2], [-0.42, 2.61, -0.68, 0.75, 2], [0.7, 3.65, 0.05, 0.63, 1], [-0.48, 3.37, 0.45, 0.6, 3]]) {
      b.add(blob(1, 0.79, 0.91, { n: 2.4, w: 8, h: 5 }), (_x, yy) => yy > (y + 0.27 * r) * s ? colors[(j + 1) % 4] : colors[j], { p: [xx, y, zz], r: [0.13, r * 3, 0.07], s: r });
    }
  });
}

function pumpkin(b, x, z, s, col) {
  b.group([x, 0, z], [0, 1.2 * s, 0], s, () => {
    const rib = blob(0.16, 0.228, 0.16, { n: 2.4, w: 7, h: 4 });
    for (let i = 0; i < 6; i++) b.add(rib, i % 2 ? col : 0xe28d3f, { p: [Math.cos(i * TAU / 6) * 0.13, 0.229, Math.sin(i * TAU / 6) * 0.13] });
    b.add(cyl(0.031, 0.053, 0.113, 5), 0x6d7645, { p: [0, 0.47, 0], r: [0.14, 0, 0.24] });
  });
}

function hay(b, x, z, turn, s) {
  b.group([x, 0, z], [0, turn, 0], s, () => {
    b.add(rbox(0.98, 0.58, 0.66, 0.11), 0xc9994c, { p: [0, 0.29, 0] });
    for (const tx of [-0.3, 0.29]) {
      b.add(box(0.025, 0.591, 0.667), 0x8a613e, { p: [tx, 0.29, 0] });
      for (const side of [-1, 1]) b.add(box(0.035, 0.55, 0.01), 0xcdac73, { p: [tx - 0.02, 0.29, side * 0.339] });
    }
    for (let i = 0; i < 10; i++) {
      const xx = (i * 7 % 19 - 9) * 0.042, zz = (i * 11 % 19 - 9) * 0.025, h = (i * 5 % 19 + 5) * 0.019;
      b.add(box(0.19 + i % 3 * 0.06, 0.011, 0.019), i % 3 ? 0xeac071 : 0xa97b43, { p: [xx, 0.585, zz], r: [0, Math.sin(i) * 0.2, 0] });
      b.add(box(0.16, 0.014, 0.018), i % 3 ? 0xd5ad61 : 0xe6b95e, { p: [xx, h, 0.332], r: [0, 0, Math.sin(i) * 0.11] });
    }
  });
}

function milkCan(b, x, z, s) {
  const STEEL = 0xa6a8a1;
  b.group([x, 0, z], [0, 0.5, 0], s, () => {
    b.add(cyl(0.16, 0.159, 0.38, 9), STEEL, { p: [0, 0.216, 0] });
    b.add(cyl(0.10, 0.16, 0.105, 9), 0xc4c3af, { p: [0, 0.457, 0] });
    b.add(cyl(0.105, 0.098, 0.13, 9), STEEL, { p: [0, 0.56, 0] });
    b.add(cyl(0.112, 0.119, 0.04, 9), 0x858b88, { p: [0, 0.636, 0] });
    b.add(cyl(0.166, 0.166, 0.046, 9), 0x858b88, { p: [0, 0.024, 0] });
    for (const s of [-1, 1]) b.add(torus(0.061, 0.012, 7, 4), 0x6b7173, { p: [s * 0.133, 0.452, 0] });
  });
}

function barrow(b, x, z) {
  b.group([x, 0, z], [0, -0.76, 0], 1, () => {
    b.add(torus(0.238, 0.057, 12, 5), 0x534638, { p: [0, 0.285, 0.63], r: [0, PI / 2, 0] });
    b.add(cyl(0.192, 0.192, 0.058, 12), 0xa07b52, { p: [0, 0.285, 0.63], r: [0, 0, PI / 2] });
    b.add(cyl(0.067, 0.067, 0.3, 8), DARK, { p: [0, 0.285, 0.63], r: [0, 0, PI / 2] });
    for (const s of [-1, 1]) {
      beam(b, [s * 0.13, 0.3, 0.62], [s * 0.34, 0.57, -0.96], 0.054, DARK);
      beam(b, [s * 0.3, 0.42, -0.55], [s * 0.38, 0.02, -0.47], 0.047, 0x7c664b);
      b.add(box(0.08, 0.35, 0.83), 0x819474, { p: [s * 0.295, 0.566, -0.02], r: [0, 0, s * -0.29] });
    }
    for (const s of [-1, 1]) b.add(box(0.59, 0.345, 0.063), 0x6f856b, { p: [0, 0.56, s * 0.42 - 0.023], r: [s * 0.23, 0, 0] });
    b.add(rbox(0.58, 0.095, 0.84, 0.045), 0x5f765e, { p: [0, 0.425, -0.015] });
    pumpkin(b, -0.04, 0.08, 0.51, 0xe8a046); pumpkin(b, 0.065, -0.22, 0.51, 0xdf7a33);
  });
}

function barn(b, bounds) {
  const face = bounds.minZ - 1.17, d = 3.35, mid = face - d / 2, eave = 2.83, shoulder = 3.96, ridge = 4.63;
  const siding = [0xad5544, 0xb75c49, 0xb35845, 0xc26953], slate = 0x644941, trim = 0xf1d3a3;
  const end = (z, turn) => {
    const s = new THREE.Shape();
    s.moveTo(-3.69, eave - 0.08); s.lineTo(3.69, eave - 0.08); s.lineTo(2.37, shoulder); s.lineTo(0, ridge); s.lineTo(-2.37, shoulder); s.closePath();
    const panel = new THREE.ShapeGeometry(s); b.add(panel, 0xb75c49, { p: [0, 0, z], r: [0, turn, 0] }); panel.dispose();
  };
  b.add(box(7.45, 0.42, d + 0.18), 0x958174, { p: [0, 0.21, mid] });
  b.add(box(7.36, eave - 0.35, d), siding[0], { p: [0, (eave + 0.35) / 2, mid] });
  end(face, 0); end(face - d, PI);
  const roof = (s, adding) => {
    const run = [0, 2.37, 3.98], heights = [ridge, shoulder, eave - 0.205];
    for (let j = 0; j < 2; j++) {
      const a = s * run[j], c = s * run[j + 1], ya = heights[j], yc = heights[j + 1], tilt = Math.atan2(yc - ya, c - a) + (s < 0 ? PI : 0);
      const panel = Math.hypot(c - a, yc - ya) + 0.04;
      adding(a, c, ya, yc, tilt, panel, j);
    }
  };
  for (const s of [-1, 1]) roof(s, (a, c, ya, yc, tilt, panel) => {
    b.add(box(panel, 0.135, d + 0.76), slate, { p: [(a + c) / 2, (ya + yc) / 2 + 0.045, mid], r: [0, 0, tilt] });
  });
  b.add(box(0.49, 1.19, 0.63), 0x9d6a5b, { p: [-1.33, 4.25, mid - 0.85] });
  b.details();
  for (let i = 0; i < 32; i++) {
    const x = -3.55 + 0.229 * i, limit = Math.abs(x) < 2.37 ? blend(ridge, shoulder, Math.abs(x) / 2.37) : blend(shoulder, eave, (Math.abs(x) - 2.37) / 1.32);
    b.add(box(0.223, limit - 0.44, 0.022), siding[(i * 11 % 13) % 4], { p: [x, (limit + 0.44) / 2, face + 0.012] });
  }
  for (const s of [-1, 1]) roof(s, (a, c, ya, yc, tilt, panel, j) => {
    for (let i = 0; i < 7; i++) {
      const z = face + 0.35 - i * 0.58;
      b.add(box(panel + 0.095, 0.045, 0.19), i % 2 ? 0x77564a : 0x846151, { p: [(a + c) / 2, (ya + yc) / 2 + 0.13, z], r: [0, 0, tilt] });
      for (let n = 1; n < 4; n++) {
        const t = (n - 0.34 * (i % 2)) / 4;
        b.add(box(0.014, 0.022, 0.39), 0x533e38, { p: [blend(a, c, t), blend(ya, yc, t) + 0.122, z - 0.24] });
      }
    }
    b.add(box(panel + 0.1, j ? 0.14 : 0.12, 0.102), trim, { p: [(a + c) / 2, (ya + yc) / 2 + 0.019, face + 0.38], r: [0, 0, tilt] });
  });
  b.add(cyl(0.075, 0.075, d + 0.82, 8), 0x815848, { p: [0, ridge + 0.138, mid], r: [PI / 2, 0, 0] });
  b.add(box(0.61, 0.13, 0.73), slate, { p: [-1.33, 4.89, mid - 0.85] });
  b.add(box(7.4, 0.115, 0.07), trim, { p: [0, 2.79, face + 0.047] });
  for (const s of [-1, 1]) b.add(box(0.128, 2.4, 0.083), trim, { p: [s * 3.57, 1.58, face + 0.05] });
  const window = (x, y, s) => {
    b.group([x, y, face], [0, 0, 0], s, () => {
      b.add(rbox(1.29, 1.14, 0.1, 0.032), trim, { p: [0, 0, 0.068] });
      b.add(box(0.98, 0.86, 0.042), 0xffbe58, { p: [0, 0, 0.143], k: 1.33 });
      b.add(box(0.46, 0.38, 0.044), 0xffe6a3, { p: [-0.24, 0.212, 0.148], k: 1.4 });
      for (const x of [-0.69, 0.69]) {
        b.add(box(0.34, 0.97, 0.09), 0x6f8370, { p: [x, 0.005, 0.147] });
        for (const dy of [-0.28, 0.01, 0.28]) b.add(box(0.275, 0.027, 0.026), 0x94a18a, { p: [x, dy, 0.202] });
      }
      b.add(box(0.99, 0.055, 0.067), DARK, { p: [0, 0, 0.174] }); b.add(box(0.053, 0.91, 0.067), DARK, { p: [0, 0, 0.174] });
      b.add(box(1.25, 0.112, 0.3), trim, { p: [0, -0.52, 0.154] });
    });
  };
  window(-2.28, 1.75, 1); window(2.28, 1.75, 1);
  b.add(rbox(1.44, 1.99, 0.09, 0.035), trim, { p: [0, 1.33, face + 0.051] });
  b.add(box(1.17, 1.78, 0.09), 0x7e5142, { p: [0, 1.28, face + 0.104] });
  for (const side of [-1, 1]) {
    for (const y of [0.49, 2.03]) b.add(box(0.54, 0.092, 0.05), END, { p: [side * 0.285, y, face + 0.176] });
    beam(b, [0.051 * side, 1.99, face + 0.176], [0.531 * side, 0.54, face + 0.176], 0.087, END, 0.049);
    b.add(cyl(0.039, 0.043, 0.06, 7), 0xb58449, { p: [side * 0.12, 1.13, face + 0.185], r: [PI / 2, 0, 0] });
  }
  b.add(rbox(1.78, 0.19, 0.55, 0.047), 0xa9947f, { p: [0, 0.28, face + 0.21] });
  b.add(rbox(1.99, 0.18, 0.89, 0.04), 0x9e8976, { p: [0, 0.09, face + 0.26] });
  b.add(cyl(0.418, 0.418, 0.079, 10), trim, { p: [0, 3.65, face + 0.08], r: [PI / 2, 0, 0] });
  b.add(cyl(0.327, 0.327, 0.079, 10), DARK, { p: [0, 3.65, face + 0.125], r: [PI / 2, 0, 0] });
  for (const y of [-0.16, 0, 0.16]) b.add(box(y ? 0.48 : 0.585, 0.048, 0.04), END, { p: [0, 3.65 + y, face + 0.177] });
  lantern(b, 0, 2.53, face + 0.22, 0.95);
  milkCan(b, -1.5, face + 0.49, 0.88); milkCan(b, -1.86, face + 0.6, 0.72);
  hay(b, 1.55, face + 0.49, -0.24, 0.88); pumpkin(b, 2.23, face + 0.58, 0.8, 0xd87a3e);
  // Side stretches of fence and a strand of lights framing the farmhouse, not dangling over a station.
  const edge = bounds.minZ - 0.42;
  for (const s of [-1, 1]) {
    fence(b, s * 3.85, edge, s * (bounds.maxX + 0.45), edge, true);
    const x = s * 8.5;
    b.add(rbox(0.13, 2.52, 0.14, 0.026), WOOD, { p: [x, 1.26, edge] });
    const at = (t) => [s * blend(3.6, 8.5, t), blend(2.71, 2.49, t) - 0.56 * Math.sin(t * PI), edge - 0.18 * Math.cos(t * PI) - 0.26];
    for (let i = 0; i < 10; i++) {
      beam(b, at(i / 10), at((i + 1) / 10), 0.026, DARK);
      if (i % 2 === 0) { const [x, y, z] = at((i + 0.5) / 10); lantern(b, x, y - 0.19, z, 1.01, true); }
    }
  }
}

function araucaria(b, x, y, z, s, turn) {
  b.group([x, y, z], [0, turn, 0], s, () => {
    const bark = 0x786146;
    b.add(cyl(0.065, 0.16, 3.51, 7), bark, { p: [0, 1.75, 0] });
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6, r = 0.89 + 0.13 * Math.cos(i * 2.3), xx = Math.sin(a) * r, zz = Math.cos(a) * r;
      const y = 3.58 - 0.12 * (i % 2);
      beam(b, [0, 2.86, 0], [xx, y, zz], 0.068, bark);
      b.add(blob(0.36, 0.22, 0.61, { w: 7, h: 4 }), i % 2 ? 0x67734f : 0x788258, { p: [xx, y + 0.085, zz], r: [-0.19, a, 0] });
    }
    b.add(blob(0.65, 0.3, 0.63, { w: 8, h: 4 }), 0x7f8a5b, { p: [0, 3.86, 0] });
  });
}

function backdrop(b, bounds) {
  const behind = bounds.minZ;
  const field = (x, z) => {
    const v = z - behind, lump = (a, b, w, d, h) => h * Math.exp(-(((x - a) / w) ** 2 + ((v - b) / d) ** 2));
    const rise = lump(14, -9.4, 11, 5.5, 3.95) + lump(-13, -9.5, 7, 6, 4.65) + lump(0, -15.0, 10.2, 5.2, 6.95) + lump(24, -20.4, 13, 8, 5.5) + lump(-24, -18.5, 13, 9, 5.65);
    const t = Math.min(1, Math.max(0, (-v - 3.8) / 2.9));
    return -0.16 + rise * t * t * (3 - 2 * t);
  };
  const nx = 26, nz = 20, w = 63, d = 27;
  const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-PI / 2).translate(0, 0, behind - 17.3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, field(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const fresh = new THREE.Color(), olive = new THREE.Color(0x778355), straw = new THREE.Color(0xc5b073), hazy = new THREE.Color(0xc9ad97), verge = new THREE.Color(0xb1a667);
  b.add(g, (x, y, z) => {
    const q = 0.52 + 0.13 * Math.cos(x * 0.51 + z * 0.58) + 0.29 * Math.cos(x * 0.34 - z * 0.24 + y * 0.18);
    return fresh.copy(olive).lerp(straw, q).lerp(hazy, Math.min(0.68, Math.max(0, (-z + behind - 14) * 0.085 + y * 0.034)))
      .lerp(verge, 1 - Math.min(1, Math.max(0, y * 0.87)));
  });
  g.dispose();
  // Sample the facets rather than the original curve so that the trellises never float off the hill.
  const surface = (x, z) => {
    const u = (x + w / 2) * nx / w, v = (z - behind + 17.3 + d / 2) * nz / d, i = u | 0, j = v | 0;
    const a = j * (nx + 1) + i, e = a + nx + 1, f = u - i, h = v - j;
    return f + h <= 1 ? p.getY(a) * (1 - f - h) + p.getY(a + 1) * f + p.getY(e) * h
      : p.getY(e + 1) * (f + h - 1) + p.getY(a + 1) * (1 - h) + p.getY(e) * (1 - f);
  };
  // Curved ribbons trace the contour of the hillside; the lumpy crown suggests the individual vines.
  for (const s of [-1, 1]) for (let row = 0; row < 6; row++) {
    const pos = [], ix = [], n = 24;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = s * (5.1 + 18.2 * t);
      const z = behind - 5.2 - row * 1.12 - (s > 0 ? 1 : 0) - 1.83 * t + Math.sin(t * 3.5 + row * 0.13) * 0.38;
      for (const dz of [-0.34, 0, 0.34]) pos.push(x, surface(x, z + dz) + (dz ? -0.057 : 0.35 - 0.14 * (i % 2)), z + dz);
      if (i < n) for (let j = 0; j < 2; j++) {
        const a = i * 3 + j, q = s < 0 ? [a, a + 3, a + 1, a + 1, a + 3, a + 4] : [a, a + 1, a + 3, a + 1, a + 4, a + 3];
        ix.push(...q);
      }
      if (i % 4 === 0) b.add(box(0.073, 0.57, 0.078), 0x917452, { p: [x, surface(x, z) + 0.24, z - 0.1] });
      if (row < 2 && i % 3 === 1) b.add(blob(0.29, 0.13, 0.17, { w: 5, h: 3 }), i % 2 ? 0x998451 : 0x807c44, { p: [x, surface(x, z) + 0.33, z + 0.03] });
    }
    const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); strip.setIndex(ix); strip.computeVertexNormals();
    b.add(strip, (x, _y, z) => [0x86834e, 0x8f8953, 0xa09354, 0x89804e][Math.floor(Math.abs(x * 2.1 + z)) % 4]); strip.dispose();
  }
  for (const [x, v, s, turn] of [[6.1, -2.6, 0.73, 0.7], [12.5, -12.2, 1.08, 0.3], [-11.4, -9.3, 1.05, 1.2], [-5.55, -2.9, 0.78, 1.9], [4.7, -16.5, 0.86, 2.3]]) {
    const z = behind + v, y = v > -3.8 ? 0 : Math.max(0, surface(x, z));
    araucaria(b, x, y - 0.06, z, s, turn);
  }
}

function fallingLeaves(time, rnd) {
  const n = 29, g = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(n * 4);
  // A small pointed, folded leaf with a stem. The shader turns and drops the whole batch.
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, -0.104, 0, -0.066, -0.018, 0, -0.05, 0.04, 0, 0.015, 0.118, 0, 0.062, 0.034, 0, 0.066, -0.03, 0, 0, 0, 0.023, -0.015, -0.141, 0,
  ], 3));
  g.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6, 7, 0, 5]);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime: time, uAt: { value: new THREE.Vector3() } },
    vertexShader: `attribute vec4 iSeed; uniform float uTime; uniform vec3 uAt; varying float vSeed, vSide;
      void main() {
        vec3 size = vec3(24., 4.25, 25.);
        float w = iSeed.w, t = uTime, a = t * (.85 + w * .6) + w * 47.;
        vec3 drift = vec3(t * (.25 + .2 * w) + .44 * sin(a * .72), -t * (.36 + w * .33), .14 * t + .25 * cos(a * .88));
        vec3 lo = uAt + vec3(-12., .04, -14.);
        vec3 p = lo + mod(iSeed.xyz * size + drift - lo, size);
        vec3 q = position; q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
        q.yz = mat2(.67, .74, -.74, .67) * q.yz;
        vSeed = w; vSide = position.x;
        q *= (.55 + .43 * w) * smoothstep(.08, .52, p.y) * (1. - smoothstep(3.7, 4.28, p.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.);
      }`,
    fragmentShader: `varying float vSeed, vSide;
      void main() {
        vec3 col = mix(vec3(.64, .214, .036), vec3(.96, .65, .175), vSeed);
        col *= .84 + .16 * step(0., vSide);
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; // GPU positions follow the camera, not the rest geometry.
  return mesh;
}

export class Autumn {
  constructor(scene, look, { world, gate, stations }) {
    this.front = [];
    const props = (name, z, fn, cast = false) => {
      const b = new Builder(); fn(b);
      const m = new THREE.InstancedMesh(b.build({ ao: name === 'hills' ? 0 : 0.23, y0: -0.03, y1: 0.69 }), look.plain, 1);
      m.name = name; m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.castShadow = cast; m.receiveShadow = name !== 'hills'; m.computeBoundingSphere();
      shadowParts(m); scene.add(m);
      if (z !== null) this.front.push({ z, m });
    };
    const ground = paintGround(world, gate, stations); ground.name = 'farm ground'; ground.receiveShadow = true; scene.add(ground);
    const { minX, maxX, minZ } = world;
    props('hills', null, (b) => backdrop(b, world));
    props('barn', null, (b) => barn(b, world), true);
    const cuts = [minZ - 0.42, -8.4, 3.25, gate.z];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = s < 0 ? minX - 0.45 : maxX + 0.45, z = cuts[i] + 0.04;
      props(`${s < 0 ? 'west' : 'east'} ${i + 1}`, cuts[i + 1], (b) => {
        const treeX = x + s * 2.13;
        if (s < 0) {
          if (i === 0) { autumnTree(b, treeX - 0.59, -15.25, 1.12, -0.52, GOLD); autumnTree(b, treeX, -10.45, 0.81, 0.31, RED); }
          if (i === 1) autumnTree(b, treeX - 0.12, -3.7, 1.12, 0.72, ORANGE);
          if (i === 2) autumnTree(b, treeX - 0.13, 6.2, 0.67, 1.9, GOLD);
        } else {
          if (i === 0) { autumnTree(b, treeX + 0.02, -15.97, 1.24, 0.43, RED); autumnTree(b, treeX + 0.35, -10.64, 0.96, 3.2, ORANGE); }
          if (i === 1) { autumnTree(b, treeX + 0.32, -6.8, 0.91, 1.25, GOLD); autumnTree(b, treeX, -0.04, 1.02, 0.69, RED); }
          if (i === 2) autumnTree(b, treeX + 0.44, 7.55, 0.62, 2.15, ORANGE);
        }
        b.details(); fence(b, x, z, x, cuts[i + 1] - 0.03, i === 2);
        if (i === 0 && s < 0) barrow(b, x - 0.88, -15.7);
        if (i === 1 && s < 0) { hay(b, x - 0.53, -1.25, -0.3, 0.9); milkCan(b, x - 0.55, -0.51, 0.87); }
        if (i === 1 && s > 0) { hay(b, x + 0.58, -5.0, 0.14, 0.93); pumpkin(b, x + 0.56, -4.24, 0.72, 0xe89d4f); }
        if (i === 2) {
          const zz = s < 0 ? 12.7 : 11.3;
          hay(b, x + s * 0.63, zz, 0.25 * s, 1); pumpkin(b, x + s * 0.49, zz - 1, 1.13, 0xeaa34e);
          pumpkin(b, x + s * 1.12, zz - 0.84, 0.82, 0xd6793a);
        }
      }, s < 0 && i !== 2);
    }
    props('gate', gate.z + 1.14, (b) => farmGate(b, gate, world), true);
    this.leaves = fallingLeaves(look.time, makeRandom(163)); this.leaves.name = 'falling leaves'; scene.add(this.leaves);
  }
  // Do not hide the ground, house or distant skyline; only nearby sections before the player.
  openFront(z) {
    for (let i = 0; i < this.front.length; i++) {
      const p = this.front[i]; p.m.visible = z === null || p.z < z;
    }
  }
  update(at) { this.leaves.material.uniforms.uAt.value.copy(at); }
}
