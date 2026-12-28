// The beach around the stations. Unwalkable scenery follows the bounds, the deck follows the gap between the sea boxes.
import * as THREE from 'three';
import { Builder, blob, box, rbox, cyl, torus, shadowParts } from './kit.js';
import { makeRandom } from './garden.js';
import { palm } from './beach-stations.js';

const TAU = Math.PI * 2, UP = [-Math.PI / 2, 0, 0], S = { w: 8, h: 5 };
const CREAM = 0xffefd1, WOOD = 0xc28e58, WOODS = [0xc89761, 0xd6a675, 0xe1b585, 0xd3a171, 0xbf8e5f], ROPE = 0xe9d2a4;
const FLAG = [0xf46d67, 0xfec553, 0x40bab2, 0x499acc, 0xf3a8c4];
const roadLine = (x, rnd) => (Math.cos(x * 1.41) * 0.32 + 0.07 * rnd());
const mix = (a, b, c) => a + (b - a) * c;

function sand(bounds, gate, shore, pierX) {
  const mid = (bounds.minX + bounds.maxX) / 2, side = (bounds.maxX - bounds.minX) / 2 + 12, z0 = shore - 3, z1 = gate.z + 10, scale = 1024 / (2 * side), promenade = bounds.maxZ + 0.24;
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.ceil((z1 - z0) * scale); const g = c.getContext('2d');
  const rnd = makeRandom(172), x0 = mid - side, w = c.width, h = c.height;
  g.scale(scale, scale); g.translate(-x0, -z0);
  g.fillStyle = '#efd6a6'; g.fillRect(x0, z0, w / scale, h / scale);
  const tint = (x, z, rx, rz, rgb, a) => {
    g.save(); g.translate(x, z); g.scale(rx, rz); const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, `rgba(${rgb},${a})`); grad.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = grad; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  for (let i = 0; i < 160; i++) tint(x0 + rnd() * 2 * side, shore + rnd() * (z1 - shore), 0.65 + rnd() * 4, 0.45 + rnd() * 2.3, ['207,152,98', '255,245,196', '224,175,118'][i % 3], 0.17 + rnd() * 0.17);
  // Patches of pale, worn sand hint at the way between the gate, kitchen and pier.
  for (let i = 0, z = shore + 0.5; z < promenade; z += 0.3, i++) {
    const x = mix(pierX, gate.x, Math.min(1, (z - shore) / 15)) + 0.22 * Math.sin(i * 0.17);
    tint(x, z, 1.35, 0.86, '255,243,208', 0.13);
  }
  const wet = g.createLinearGradient(0, shore - 0.2, 0, shore + 1.9);
  wet.addColorStop(0, '#c49b73'); wet.addColorStop(0.38, '#d6ab7e'); wet.addColorStop(0.76, '#dab68770'); wet.addColorStop(1, '#dab68700');
  g.fillStyle = wet; g.fillRect(x0, z0, 2 * side, shore + 1.9 - z0);
  for (let i = 0; i < 3600; i++) {
    const x = x0 + rnd() * 2 * side, z = shore + rnd() * (z1 - shore), r = 0.01 + rnd() * 0.034;
    g.fillStyle = ['#96705130', '#fff7d998', '#c5926850'][i % 3]; g.beginPath(); g.ellipse(x, z, r * 1.45, r, 0, 0, TAU); g.fill();
  }
  // Thin crests and shadows hint at little wind-ridges without competing with the overlays.
  g.lineWidth = 0.032;
  for (let i = 0; i < 270; i++) {
    const x = x0 + rnd() * 2 * side, z = shore + rnd() * (z1 - shore), len = 0.13 + rnd() * 0.46;
    for (let k = 0; k < 2; k++) { g.strokeStyle = k ? '#fff6cf80' : '#ba956a35'; g.beginPath(); g.moveTo(x - len / 2, z + 0.039 * k); g.quadraticCurveTo(x, z + 0.12 + 0.039 * k, x + len / 2, z + 0.027 + 0.039 * k); g.stroke(); }
  }
  const track = (x, z, ry, n, step) => {
    g.save(); g.translate(x, z); g.rotate(ry);
    for (let i = 0; i < n; i++) {
      const a = (i % 2 ? 1 : -1) * 0.135 + Math.sin(i * 0.58) * 0.18, b = i * step;
      g.save(); g.translate(a, b); g.rotate(i % 2 ? 0.21 : -0.21);
      for (let j = 0; j < 2; j++) {
        g.fillStyle = j ? '#ac815d5f' : '#fff0c38b'; const d = j ? -0.021 : 0;
        g.beginPath(); g.ellipse(0, 0.067 + d, 0.056, 0.07, 0.12, 0, TAU); g.ellipse(0, -0.047 + d, 0.078, 0.1, -0.1, 0, TAU); g.fill();
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(-0.052 + k * 0.041, -0.142 - (k === 1 ? 0.022 : 0) + d, 0.035 - k * 0.004, 0, TAU); g.fill(); }
      }
      g.restore();
    }
    g.restore();
  };
  track(gate.x + 0.3, bounds.maxZ - 5.3, -0.06, 9, 0.6); track(gate.x - 1.7, -0.6, 0.33, 7, 0.52); track(pierX - 0.1, shore + 0.6, 0.38, 7, 0.54);
  track(bounds.minX + 1.2, shore + 0.6, -1.25, 7, 0.42); track(bounds.maxX - 1.9, 1.5, -2.35, 7, 0.55);
  // Little shells and sea stars are low enough to walk over. Paint both their shadow and sunlit edge.
  const shell = (x, z, s, a, star, col) => {
    g.save(); g.translate(x, z); g.rotate(a); g.scale(s, s);
    const stamp = () => {
      g.beginPath();
      if (star) for (let j = 0; j < 10; j++) { const r = j % 2 ? 0.46 : 1, t = 0.6283 * j; g.lineTo(r * Math.sin(t), -r * Math.cos(t)); }
      else { g.moveTo(0.05, 0.54); g.bezierCurveTo(-1.6, -0.2, -0.82, -0.94, -0.38, -0.81); g.quadraticCurveTo(-0.15, -1.07, 0.13, -0.91); g.quadraticCurveTo(0.38, -1.01, 0.59, -0.75); g.bezierCurveTo(1.25, -0.73, 0.99, 0.21, 0.05, 0.54); }
      g.closePath(); g.fill();
    };
    g.save(); g.translate(0.12, 0.17); g.fillStyle = '#805d5558'; stamp(); g.restore(); g.fillStyle = col; stamp();
    g.strokeStyle = '#fff3ceac'; g.lineWidth = star ? 0.18 : 0.12; g.lineCap = 'round';
    for (let j = 0; j < 5; j++) { const a = j * 1.2566; g.beginPath(); g.moveTo(0, star ? 0 : 0.26); g.lineTo(star ? Math.sin(a) * 0.6 : (j - 2) * 0.3, star ? -Math.cos(a) * 0.6 : -0.56 + (j - 2) ** 2 * 0.065); g.stroke(); }
    g.restore();
  };
  for (let i = 0; i < 95; i++) {
    const x = (rnd() * 2 - 1) * (side - 7), z = shore + 0.6 + rnd() * (promenade - shore - 1.5), a = rnd() * TAU;
    if (Math.abs(x - gate.x) < 1.2 && z > shore + 8 && i % 3) continue;
    shell(x, z, 0.055 + rnd() * 0.088, a, i % 5 === 0, ['#ed947d', '#fff2dd', '#eac3a8', '#fff1d2', '#d89e84'][i % 5]);
    if (i % 4 === 1) shell(x + 0.35, z - 0.08, 0.075, a + 0.6, false, '#f9e3cc');
  }
  // A few little arrangements that children might leave behind for the tide.
  for (const [x, z, turn] of [[bounds.maxX - 2.8, shore + 4.2, 0.8], [bounds.maxX - 3.5, bounds.maxZ - 4.1, 2.4], [gate.x - 1.8, bounds.maxZ - 2.2, 4.3]]) {
    shell(x, z, 0.21, turn, true, '#e68c7d'); shell(x + 0.31, z + 0.12, 0.12, -turn, false, '#fff5dc'); shell(x + 0.41, z - 0.08, 0.09, turn + 0.3, false, '#dfb49f');
  }
  // The black-and-ivory Portuguese stone pavement of Copacabana, cut into irregular little tesserae.
  const roadEnd = gate.z + 3.8;
  g.fillStyle = '#bbaf95'; g.fillRect(x0, promenade - 0.24, 2 * side, roadEnd - promenade + 0.48);
  g.fillStyle = '#f7e6c9'; g.fillRect(x0, promenade - 0.19, 2 * side, roadEnd - promenade + 0.38);
  g.fillStyle = '#f3ead9'; g.fillRect(x0, promenade, 2 * side, roadEnd - promenade);
  const tile = 0.125;
  for (let z = promenade; z < roadEnd - tile; z += tile) for (let x = x0; x < x0 + 2 * side; x += tile) {
    const wave = roadLine(x, rnd), d = z - promenade;
    const white = d > 0.17 && d < roadEnd - promenade - 0.16 && !(d >= 0.55 + wave && d <= 1.19 + wave || d >= 2.01 - wave && d <= 2.68 - wave || d >= 3.6 + wave && d <= 4.27 + wave || d >= 5.15 - wave && d <= 5.76 - wave);
    g.fillStyle = (white ? ['#f4ebdb', '#e9e0d0', '#f9f1e5', '#fff5e5'] : ['#34333a', '#3d3b3f', '#2f3038', '#4a4547'])[(rnd() * 4) | 0];
    const a = rnd() * 0.043, b = rnd() * 0.036, y = z + (rnd() - 0.5) * 0.037;
    g.beginPath(); g.moveTo(x + a, y); g.lineTo(x + tile, y + b); g.lineTo(x + tile - a * 0.2, y + tile); g.lineTo(x + b * 0.3, y + tile - a); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { t, geo: new THREE.PlaneGeometry(w / scale, h / scale).rotateX(-Math.PI / 2).translate(mid, 0, z0 + h / scale / 2) };
}

const color = '#include <colorspace_fragment>';
// At sunset the water turns warm, and a path of glitter runs towards the low sun in the west.
const seaMaterial = (time, dusk, shore) => new THREE.ShaderMaterial({
  uniforms: { uTime: time, uDusk: dusk, uShore: { value: shore } },
  vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform float uTime, uShore, uDusk; varying vec2 vP;
    void main() {
      float t = uTime * .72, x = vP.x, d = uShore - vP.y;
      float lip = d + sin(x * 1.8 + t) * .09 + sin(x * .73 - t * .8) * .17;
      if (lip < -.08) discard;
      float depth = smoothstep(.0, 9., d), far = smoothstep(12., 48., d);
      vec3 col = mix(mix(vec3(.57,.85,.67), vec3(.035,.56,.65), depth), vec3(.08,.44,.62), far);
      vec2 p = vP * vec2(1.15, 3.5);
      float swell = sin(p.y + sin(p.x * .46 + t) * .7 - t * 2.1);
      float bits = sin(p.x * 1.15 + p.y * .22 + t) * .5 + sin(p.x * .49 - p.y * .15 - t * .7) * .5;
      float crest = smoothstep(.935, .998, swell + .04 * bits) * smoothstep(-.32, .8, bits);
      col += (.02 * swell + .14 * crest) * vec3(.53,.83,.83) * (1. - far * .75);
      float spots = sin(x * 7.7 + sin(lip * 13. - t)) * cos(lip * 12. + sin(x * 9.2 + t * 1.7));
      float edge = 1. - smoothstep(.014, .117 + .041 * spots, abs(lip - .075));
      float curl = sin(lip * 14. + t * 2.95 + cos(x * 1.4 - .8 * t) * 1.2);
      float shore = (smoothstep(.58, 1., curl + spots * .12) * (1. - smoothstep(.1, 1.28, lip))) * .51;
      col = mix(col, vec3(.92,.99,.94), max(edge * .94, shore));
      if (uDusk > 0.) {
        // peach near the sand, then rose, then the violet of the sky far out
        vec3 warm = mix(vec3(.96,.66,.52), vec3(.74,.39,.62), smoothstep(.4, 4., d));
        warm = mix(warm, vec3(.34,.23,.58), smoothstep(3.5, 13., d));
        warm = mix(col, warm, .86) + swell * .04;
        // the low sun's path: short broken dashes of gold, and a few white sparkles everywhere, never in a pattern
        float path = exp(-pow((x + 1.5 + d * .16 + sin(d * 2.3 - t * 2.) * .16) / (.9 + d * .14), 2.)) * smoothstep(.3, 2., d);
        float row = d * 7.5 - t * .9 + sin(x * 1.9) * .45;
        vec2 c = vec2(x * 2.6 + sin(d * 3.1) * .7 + fract(floor(row) * .618) * 1.7, row), f = fract(c) - .5; float h = fract(sin(dot(floor(c), vec2(12.99, 78.23))) * 43758.55);
        float dash = smoothstep(.5, .25, abs(f.x + (h - .5) * .3)) * smoothstep(.42, .12, abs(f.y)) * step(.5, h) * (.55 + .45 * sin(t * 5. + h * 60.));
        float spark = smoothstep(.34, .1, length(f)) * step(.965, h) * max(0., sin(t * 4. + h * 190.));
        warm += vec3(1., .66, .25) * path * (.2 + 1.3 * dash) + vec3(1., .9, .7) * spark * .8 + vec3(.3,.14,.2) * crest;
        col = mix(col, warm, uDusk);
      }
      gl_FragColor = vec4(col, 1.);
      ${color}
    }`,
});

export const tideMaterial = (time, dusk) => new THREE.ShaderMaterial({
  uniforms: { uTime: time, uDusk: dusk }, transparent: true, depthWrite: false,
  vertexShader: `varying vec2 vP; varying vec2 vW;
    void main() { vP = position.xz; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform float uTime, uDusk; varying vec2 vP; varying vec2 vW;
    void main() {
      vec2 q = abs(vP) - vec2(1.72,1.02);
      float d = .44 - (length(max(q,0.)) + min(max(q.x,q.y),0.));
      vec2 a = vW * 3.2; float t = uTime * .6;
      vec2 b = a + vec2(sin(a.y * .7 + t), sin(a.x * .83 - t)) * .65;
      float cells = abs(sin(b.x + b.y * .7 + sin(b.y))) * abs(cos(b.y - b.x * .61 + cos(b.x + t)));
      float lines = 1. - smoothstep(.023, .13, cells);
      vec3 col = mix(vec3(.46,.80,.65), vec3(.06,.58,.51), smoothstep(0.,.62,d));
      col += lines * vec3(.1,.19,.15);
      float edge = (1. - smoothstep(.016,.115,d)) * (.42 + .3 * sin(a.x * 1.8 + a.y * 1.6 + t));
      col = mix(col, vec3(.89,1.,.94), edge);
      col = mix(col, col * vec3(1.06,.84,.9) + vec3(.22,.1,.08), uDusk);
      gl_FragColor = vec4(col, .86);
      ${color}
    }`,
});

// A beam between two points, aligned by a group whose z-axis follows the horizontal heading.
function cord(b, a, c, r, col) {
  const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], horiz = Math.hypot(dx, dz), len = Math.hypot(horiz, dy);
  b.group([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [0, Math.atan2(dx, dz), 0], 1,
    () => b.add(cyl(r, r, len, 5, true), col, { r: [Math.atan2(horiz, dy), 0, 0] }));
}
function fence(b, x0, z0, x1, z1, last = false) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.85), at = (i, h) => [mix(x0, x1, i / n), h, mix(z0, z1, i / n)];
  for (let i = 0; i < n + +last; i++) {
    b.add(cyl(0.075, 0.092, 0.66, 8), WOOD, { p: at(i, 0.33) }); b.add(blob(0.076, 0.029, 0.076, { w: 6, h: 3 }), 0xe1b383, { p: at(i, 0.656) });
    b.add(torus(0.085, 0.016, 6, 3), ROPE, { p: at(i, 0.485), r: UP });
  }
  for (let i = 0; i < n; i++) for (const h of [0.27, 0.49]) { cord(b, at(i, h), at(i + 0.5, h - 0.108), 0.024, ROPE); cord(b, at(i + 0.5, h - 0.108), at(i + 1, h), 0.024, ROPE); }
}

function pier(b, left, right, z0, shore) {
  const wid = right - left, mid = (left + right) / 2, end = z0 - 0.14, start = shore + 0.65, n = Math.ceil((start - end) / 0.33), d = (start - end) / n;
  for (const x of [left - 0.10, right + 0.10]) fence(b, x, end, x, shore, true);
  fence(b, left - 0.10, end, right + 0.10, end + 0.005, true);
  b.details();                                        // the deck lies on the water: nothing to throw a shadow on
  b.add(rbox(wid, 0.18, start - end, 0.065), 0xa27850, { p: [mid, -0.112, (start + end) / 2] });
  for (let i = 0; i < n; i++) {
    const z = end + (i + 0.5) * d;
    b.add(box(wid - 0.028, 0.057, d - 0.018), WOODS[i * 7 % 5], { p: [mid, 0.006, z] });
    for (const x of [left + 0.12, right - 0.12]) b.add(cyl(0.02, 0.02, 0.009, 5), 0x826348, { p: [x, 0.039, z] });
  }
  // A little orange life ring on the end post, not in the path.
  b.add(torus(0.22, 0.057, 14, 5), 0xf07e5b, { p: [left - 0.1, 0.53, end + 0.14] });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; b.add(torus(0.22, 0.06, 4, 5, 0.36), 0xfff4d1, { p: [left - 0.1, 0.53, end + 0.145], r: [0, 0, a] }); }
}

// A coloured shape is visible from both directions; the material in the rest of the world stays front-sided.
function flag(b, points, c) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(points.length === 3 ? [0, 1, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
  // Duplicate vertices keep the two sides' normals from cancelling.
  const mesh = g.toNonIndexed(); mesh.computeVertexNormals(); b.add(mesh, c);
}
function gate(b, g, bounds) {
  const z = mix(bounds.maxZ, g.z, 0.57), pz = z + 0.12, x0 = g.x - 2.12, x1 = g.x + 2.12;
  for (const x of [x0, x1]) {
    b.add(cyl(0.1, 0.12, 2.44, 8), WOOD, { p: [x, 1.22, z] }).add(blob(0.115, 0.105, 0.115, S), 0xffd897, { p: [x, 2.45, z] });
    const s = Math.sign(x - g.x), rot = [0.13, s * -0.16, s * 0.21];
    b.group([x + s * 0.35, 1.04, z - 0.03], rot, 1, () => {
      b.add(blob(0.29, 1.03, 0.077, { n: 2.2, w: 12, h: 8 }), s > 0 ? FLAG[2] : FLAG[0]);
      b.add(blob(0.057, 0.884, 0.013, S), CREAM, { p: [0.025, 0, 0.068] });
      for (const y of [-0.24, 0.29]) b.add(blob(0.201, 0.045, 0.02, S), 0xffcb66, { p: [0.04, y, 0.067], r: [0, 0, 0.29] });
    });
  }
  const y = (t) => 2.37 - 0.43 * Math.sin(t * Math.PI);
  b.details();   // posts and boards cast; the string of little flags need not
  for (let i = 0; i < 9; i++) {
    const t = i / 9, n = (i + 1) / 9, x = mix(x0, x1, t), xx = mix(x0, x1, n), h = y(t), hh = y(n);
    cord(b, [x, h, pz], [xx, hh, pz], 0.022, 0xbb9069);
    flag(b, [[x + 0.081, mix(h, hh, 0.17), pz], [xx - 0.052, mix(h, hh, 0.9), pz], [(x + xx) / 2 + 0.055, (h + hh) / 2 - 0.38 + 0.05 * Math.sin(i * 3), pz + 0.14 * Math.sin(i + 0.6)]], FLAG[i % 5]);
  }
}

function almond(b, x, z, s, a) {
  b.group([x, 0, z], [0, a, 0], s, () => {
    const bark = 0xa2714d;
    b.add(cyl(0.11, 0.22, 2.15, 8), bark, { p: [0, 1.075, 0], r: [0.07, 0, 0.08] });
    for (const [ox, oz, h, r] of [[0, 0, 2.78, 1.05], [-0.76, -0.29, 2.13, 0.96], [0.69, -0.49, 2.24, 0.9], [0.28, 0.76, 2.12, 1.0], [0.2, -0.96, 2.03, 0.8]]) {
      cord(b, [-0.06, 1.34, 0], [ox, h, oz], 0.063, bark);
      b.add(blob(r, 0.34, r * 0.82, { w: 10, h: 6 }), (x, y, z) => y > h + 0.13 ? 0x81b85b : Math.sin(x * 3 + z * 5) > 0 ? 0x4b985d : 0x5fa65c, { p: [ox, h, oz] });
      b.add(blob(r * 0.61, 0.25, r * 0.54, S), 0x79b466, { p: [ox + 0.16, h + 0.25, oz - 0.05] });
    }
  });
}
function duneGrass(b, x, z, s, rnd) {
  const colors = [0x98a95b, 0x6d9e53, 0xc6bd72, 0xb2bc64];
  for (let i = 0; i < 5; i++) {
    const r = s * (0.54 + rnd() * 0.67), a = i * 2.4;
    b.add(blob(0.039, 0.33, 0.026, { w: 4, h: 3, f: (v) => { v.z -= v.y * v.y * 1.4; } }), colors[i % 4], { p: [x + Math.cos(a) * 0.09, r * 0.25, z + Math.sin(a) * 0.09], r: [0.46, a, 0.16], s: r });
  }
}
function volley(b, x, z) {
  const f = (x_, z_, h) => [x + x_, h, z + z_];
  b.add(cyl(0.07, 0.085, 1.98, 7), 0x64acc1, { p: f(0, -1.7, 0.99) }).add(cyl(0.07, 0.085, 1.98, 7), 0x64acc1, { p: f(0, 1.7, 0.99) });
  for (let i = 0; i < 18; i++) { const p = -1.7 + i * 0.2; cord(b, f(0, p, 1.1), f(0, p, 1.86), 0.012, 0xddc7a2); }
  for (let i = 0; i <= 5; i++) cord(b, f(0, -1.7, 1.1 + i * 0.153), f(0, 1.7, 1.1 + i * 0.153), i === 5 ? 0.045 : 0.013, i === 5 ? 0xfff4d8 : 0xdcc7a4);
  b.add(blob(0.18, 0.18, 0.18, S), (x, y, z) => Math.sin(x * 17 + z * 9 + y * 8) < -.38 ? 0x418ccb : 0xfecf68, { p: f(-0.37, 1.03, 0.18) });
}

function kite(b, edge, z) {
  const x = edge - 0.65, h = 3.37, cz = z + 0.28, p = (dx, dy, dz) => [x + dx, h + dy, cz + dz];
  const top = p(0.23, 0.55, -0.07), left = p(-0.5, 0.16, -0.09), right = p(0.57, -0.13, 0.12), tail = p(-0.24, -0.68, 0.25), middle = p(0.04, 0.06, 0.075);
  flag(b, [top, left, middle], FLAG[2]); flag(b, [top, right, middle], FLAG[4]); flag(b, [left, middle, tail], FLAG[1]); flag(b, [right, middle, tail], FLAG[0]);
  cord(b, top, tail, 0.019, 0xf6d29e); cord(b, left, right, 0.012, 0xf6d29e);
  const t = [[edge + 0.12, 0.58, z + 2.47], [edge - 0.39, 1.54, z + 1.83], [x - 0.16, 2.44, z + 1.14], middle];
  for (let i = 0; i < 3; i++) cord(b, t[i], t[i + 1], 0.013, 0xb59660);
  b.add(cyl(0.06, 0.074, 0.63, 7), WOOD, { p: [edge + 0.12, 0.31, z + 2.47] });
  b.add(cyl(0.12, 0.12, 0.14, 9), FLAG[0], { p: [edge + 0.12, 0.54, z + 2.47], r: [Math.PI / 2, 0, 0] });
  const thread = [tail, p(-0.27, -0.89, 0.35), p(-0.51, -1.06, 0.45), p(-0.58, -1.26, 0.6), p(-0.88, -1.35, 0.56)];
  for (let i = 0; i < 4; i++) {
    cord(b, thread[i], thread[i + 1], 0.019, 0xe69076);
    const x = thread[i + 1][0], y = thread[i + 1][1], z = thread[i + 1][2];
    flag(b, [[x - 0.11, y + 0.1, z], [x + 0.11, y - 0.1, z], [x, y, z + 0.036]], FLAG[(i + 1) % 5]);
  }
}

function islands(b, bounds, shore) {
  const w = bounds.maxX - bounds.minX;
  const hill = (x, z, rx, ry, rz, c) => b.add(blob(rx, ry, rz, { n: 2.14, w: 16, h: 9 }), c, { p: [x, 0, z], r: [0, 0.06, 0.08] });
  // Sugarloaf-like silhouettes behind the miniature coast, not a real horizon at this pitch.
  const mid = (bounds.minX + bounds.maxX) / 2;
  hill(mid + 2.02, shore - 8.8, w * 0.18, 0.22, 1.8, 0xcebf9d);
  hill(mid + 0.77, shore - 9.13, w * 0.12, 1.2, 1.39, 0x6ca69b);
  hill(mid + 2.43, shore - 9.7, w * 0.125, 0.84, 1.65, 0x79aaa2);
  hill(mid + 3.33, shore - 9.0, 1.46, 2.9, 1.37, (x, y, z) => y > 1.36 + Math.sin(z * 4) * 0.1 ? 0x78a691 : 0x9bb7aa);
  const x = bounds.maxX * 0.82, z = shore - 7.6;
  b.add(blob(0.75, 0.12, 0.24, { n: 2.7, w: 8, h: 6 }), 0xeaa273, { p: [x, 0.055, z], r: [0, 0.23, 0] });
  b.add(blob(0.59, 0.045, 0.16, S), 0xffe6bf, { p: [x, 0.155, z], r: [0, 0.23, 0] });
  cord(b, [x, 0.12, z], [x, 1.37, z], 0.024, 0xd7a57c);
  flag(b, [[x + 0.055, 1.35, z], [x + 0.086, 0.23, z + 0.06], [x + 0.64, 0.22, z + 0.3]], 0xfff4d2);
  flag(b, [[x - 0.05, 1.14, z], [x - 0.1, 0.23, z], [x - 0.49, 0.22, z + 0.08]], 0xf0bd63);
}

export class Beach {
  constructor(scene, look, { world: b, gate: g, stations }) {
    const a = stations.seaLeft, c = stations.seaRight, left = a.x + a.solid.w / 2, right = c.x - c.solid.w / 2, shore = Math.max(a.z + a.solid.d / 2, c.z + c.solid.d / 2), px = (left + right) / 2;
    const { geo, t } = sand(b, g, shore, px), plane = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t }));
    plane.receiveShadow = true; scene.add(plane);
    const far = new THREE.Mesh(new THREE.PlaneGeometry(160, 120).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe9cfa3 })); far.position.y = -0.09; scene.add(far);
    const geoSea = new THREE.PlaneGeometry(160, 65).rotateX(-Math.PI / 2).translate(0, 0.01, shore - 31.3);
    const sea = new THREE.Mesh(geoSea, seaMaterial(look.time, look.dusk, shore)); scene.add(sea);
    // Each section casts a single shadow and goes away in a close view if it is in front of the player.
    const props = (z, fn, cast = true, hides = cast) => {
      const p = new Builder(); fn(p); const m = new THREE.InstancedMesh(p.build({ ao: 0.25, y0: 0, y1: 0.54 }), look.plain, 1);
      m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); shadowParts(m); scene.add(m);
      if (hides) this.front.push({ z, m });
    };
    this.front = []; const rnd = makeRandom(78), edge = b.maxZ + 0.12, x0 = b.minX - 0.14, x1 = b.maxX + 0.14;
    props(-Infinity, (p) => islands(p, b, shore), false);
    props(shore, (p) => pier(p, left, right, b.minZ, shore));
    props(edge, (p) => { gate(p, g, b); fence(p, x0, edge, g.x - 2.77, edge, true); fence(p, g.x + 2.77, edge, x1, edge, true); });
    const slices = 6;
    for (let i = 0; i < slices; i++) {
      const from = mix(shore + 0.4, edge, i / slices), to = mix(shore + 0.4, edge, (i + 1) / slices), z = (from + to) / 2;
      for (const s of [-1, 1]) {
        const x = s < 0 ? x0 : x1, treeX = x + s * (1.29 + rnd() * 0.62), tz = z - 0.95 + 1.9 * rnd();
        props(from, (p) => {
          if ((i + (s < 0 ? 1 : 0)) % 3) p.group([treeX, 0, tz], [0, (i + s) * 1.7, 0], 0.94 + rnd() * 0.38, () => palm(p));
          else almond(p, treeX + s * 0.28, tz, 0.91 + rnd() * 0.25, i * 2.2);
          p.details(); fence(p, x, from, x, to);
          if (i === 3 && s > 0) volley(p, x + 0.9, z + 0.32);
        }, s < 0, true);   // the sun stands in the west: on the east side every shadow falls away from the beach
        props(from, (p) => {
          if (i === 1 && s > 0) kite(p, x, z);
          for (let k = 0; k < 6; k++) duneGrass(p, x + s * (0.2 + rnd() * 1.1), mix(from, to, rnd()), 0.63 + rnd() * 0.61, rnd);
          for (let k = 0; k < 3; k++) {
            const r = 0.38 + rnd() * 0.38, p0 = [x + s * (0.44 + rnd() * 1.4), r * 0.21, mix(from, to, rnd())];
            p.add(blob(r, r * 0.43, r * 0.64, S), k % 3 ? 0x8eae63 : 0xa1b76d, { p: p0, r: [0, i, 0] });
            if (k % 3 === 1) for (let j = 0; j < 5; j++) p.add(blob(0.09, 0.036, 0.074, { w: 6, h: 4 }), j % 2 ? 0xf497a6 : 0xe77591, { p: [p0[0] + r * 0.31 * Math.cos(j * 2.6), p0[1] + r * 0.44, p0[2] + r * 0.36 * Math.sin(j * 2.6)] });
          }
        }, false);
      }
    }
  }
  openFront(z) { for (const p of this.front) p.m.visible = z === null || p.z < z; }
  update() {}
}
