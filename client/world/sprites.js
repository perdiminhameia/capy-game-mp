// Flat things: one painted atlas and two instanced sprite layers (on the ground, and always on top).
import * as THREE from 'three';
import { PLACES } from '/shared/config.js';
import { BEACH_PAINT } from './beach-paint.js';
import { AUTUMN_PAINT } from './autumn-paint.js';

const SIZE = 1024, TAU = Math.PI * 2, INK = '#4b3027';
const FONT = 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", "Nunito", "Varela Round", system-ui, sans-serif';

// 2D painters on a 128 x 128 field ------------------------------------------------------------------------------
const pen = (g, fill, line = 6, stroke = INK) => { if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.lineWidth = line; g.strokeStyle = stroke; g.stroke(); } };
const oval = (g, x, y, rx, ry = rx, fill, line, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); pen(g, fill, line); };
const poly = (g, pts, fill, line) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); pen(g, fill, line); };
const box = (g, x, y, w, h, r, fill, line) => { g.beginPath(); g.roundRect(x, y, w, h, r); pen(g, fill, line); };
const shine = (g, x, y, rx, ry, rot = -0.6) => { g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); };
const heart = (g, x, y, s) => { g.beginPath(); g.moveTo(x, y + s * 0.85); g.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.85, y - s * 1.15, x, y - s * 0.4); g.bezierCurveTo(x + s * 0.85, y - s * 1.15, x + s * 1.5, y - s * 0.1, x, y + s * 0.85); g.closePath(); };
const face = (g, x, y, s, joy) => {
  g.fillStyle = g.strokeStyle = INK; g.lineWidth = 5 * s;
  for (const k of [-1, 1]) { g.beginPath(); if (joy) { g.arc(x + k * 19 * s, y + 3 * s, 8 * s, Math.PI, 0); g.stroke(); } else { g.arc(x + k * 19 * s, y, 6 * s, 0, TAU); g.fill(); } }
};
const PAINT = {
  orange(g) { oval(g, 64, 72, 46, 43, '#ff9a2e'); shine(g, 45, 54, 11, 7); g.beginPath(); g.moveTo(64, 32); g.quadraticCurveTo(84, 4, 108, 20); g.quadraticCurveTo(94, 42, 64, 32); pen(g, '#74b84c', 5); },
  juice(g) {
    g.lineWidth = 15; g.strokeStyle = INK; g.beginPath(); g.moveTo(62, 60); g.lineTo(50, 10); g.stroke(); g.lineWidth = 7; g.strokeStyle = '#f2574b'; g.stroke();
    poly(g, [[28, 38], [96, 38], [87, 118], [37, 118]], '#fff8e8', 0); poly(g, [[31, 52], [93, 52], [86, 116], [38, 116]], '#ffab2e', 0); poly(g, [[28, 38], [96, 38], [87, 118], [37, 118]], null, 6);
    oval(g, 96, 38, 23, 23, '#ff8c1f'); oval(g, 96, 38, 14, 14, '#ffdc9c', 0); g.strokeStyle = '#ff8c1f'; g.lineWidth = 3; for (let i = 0; i < 3; i++) { const a = i * 1.05; g.beginPath(); g.moveTo(96 - Math.cos(a) * 14, 38 - Math.sin(a) * 14); g.lineTo(96 + Math.cos(a) * 14, 38 + Math.sin(a) * 14); g.stroke(); }
    shine(g, 46, 84, 5, 18, 0.1);
  },
  egg(g) { g.beginPath(); g.moveTo(64, 12); g.bezierCurveTo(98, 14, 110, 118, 64, 118); g.bezierCurveTo(18, 118, 30, 14, 64, 12); pen(g, '#fff3e0'); shine(g, 50, 52, 8, 15, 0.3); },
  onsenEgg(g) {
    g.beginPath(); g.moveTo(10, 62); g.bezierCurveTo(14, 128, 114, 128, 118, 62); g.closePath(); pen(g, '#4a7fc1');
    g.strokeStyle = '#d9e8fb'; g.lineWidth = 5; g.beginPath(); g.moveTo(24, 86); g.quadraticCurveTo(64, 104, 104, 86); g.stroke();
    oval(g, 64, 58, 53, 27, '#ffffff'); oval(g, 66, 50, 27, 21, '#ffb21f', 4); shine(g, 56, 43, 8, 5);
  },
  melon(g) {
    g.lineWidth = 9; g.strokeStyle = INK; g.beginPath(); g.moveTo(64, 28); g.lineTo(64, 12); g.moveTo(46, 12); g.lineTo(82, 12); g.stroke();
    oval(g, 64, 74, 50, 46, '#86c95a', 0); g.strokeStyle = '#4c9a45'; g.lineWidth = 9; for (const r of [6, 30]) { g.beginPath(); g.ellipse(64, 74, r, 44, 0, 0, TAU); g.stroke(); } oval(g, 64, 74, 50, 46, null); shine(g, 40, 54, 9, 6);
  },
  melonIce(g) {
    g.beginPath(); g.moveTo(24, 68); g.bezierCurveTo(30, 20, 98, 20, 104, 68); g.closePath(); pen(g, '#f7fffb');
    g.beginPath(); g.moveTo(36, 44); g.bezierCurveTo(48, 22, 80, 22, 92, 44); g.quadraticCurveTo(88, 62, 78, 50); g.quadraticCurveTo(68, 70, 58, 50); g.quadraticCurveTo(46, 62, 36, 44); pen(g, '#7dd45f', 0);
    g.beginPath(); g.moveTo(24, 68); g.bezierCurveTo(30, 20, 98, 20, 104, 68); pen(g, null);
    g.beginPath(); g.moveTo(16, 68); g.lineTo(112, 68); g.quadraticCurveTo(104, 100, 72, 102); g.lineTo(72, 110); g.lineTo(88, 119); g.lineTo(40, 119); g.lineTo(56, 110); g.lineTo(56, 102); g.quadraticCurveTo(24, 100, 16, 68); g.closePath(); pen(g, '#a9e0f0');
    oval(g, 64, 20, 12, 12, '#e8364a', 5);
  },
  coin(g) { oval(g, 64, 64, 50, 50, '#ffc42e'); oval(g, 64, 64, 34, 34, '#ffe07a', 5, 0); g.fillStyle = '#e09a1c'; for (const [x, y, r] of [[64, 74, 13], [46, 60, 6], [58, 50, 6], [71, 50, 6], [83, 60, 6]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } shine(g, 34, 42, 5, 12, 0.7); },
  heart(g) { heart(g, 64, 66, 42); pen(g, '#ff6f86'); shine(g, 42, 46, 9, 6); },
  wave(g) {
    g.save(); g.translate(64, 70); g.rotate(-0.2);
    for (const [x, y, r] of [[-27, -20, -0.3], [-9, -34, -0.1], [10, -34, 0.1], [28, -22, 0.35]]) oval(g, x, y, 11, 17, '#e0a468', 6, r);
    oval(g, 0, 14, 36, 32, '#e0a468'); oval(g, 0, 18, 18, 15, '#7a4a35', 0); for (const [x, y, r] of [[-27, -20, -0.3], [-9, -34, -0.1], [10, -34, 0.1], [28, -22, 0.35]]) oval(g, x, y - 1, 5, 7, '#7a4a35', 0, r);
    g.restore(); g.lineWidth = 6; g.strokeStyle = '#5aa9e0'; for (const [a, b] of [[-0.5, 0.25], [Math.PI + 0.25, Math.PI + 0.9]]) { g.beginPath(); g.arc(64, 66, 58, a - 0.2, b - 0.2); g.stroke(); }
  },
  laugh(g) { box(g, 14, 22, 100, 90, 38, '#e0a468'); oval(g, 26, 24, 12, 12, '#b97a48', 5); oval(g, 102, 24, 12, 12, '#b97a48', 5); face(g, 64, 56, 1.25, true); g.beginPath(); g.moveTo(40, 72); g.quadraticCurveTo(64, 78, 88, 72); g.quadraticCurveTo(86, 102, 64, 102); g.quadraticCurveTo(42, 102, 40, 72); pen(g, '#a63a3a', 5); oval(g, 64, 94, 12, 6, '#ff8f94', 0); oval(g, 20, 66, 7, 10, '#7cc8f0', 4, 0.4); oval(g, 108, 66, 7, 10, '#7cc8f0', 4, -0.4); },
  sleep(g) { g.lineCap = 'round'; for (const [x, y, s] of [[24, 48, 46], [80, 18, 28]]) for (const [w, c] of [[24, INK], [12, '#7cb8ea']]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y); g.lineTo(x, y + s * 1.15); g.lineTo(x + s, y + s * 1.15); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } },
  // pads
  pool(g) { oval(g, 64, 82, 54, 32, '#c9c2b6'); oval(g, 64, 80, 41, 21, '#56c1c4', 5); g.strokeStyle = '#fff'; g.lineWidth = 8; g.lineCap = 'round'; for (const x of [40, 64, 88]) { g.beginPath(); g.moveTo(x, 56); g.bezierCurveTo(x - 14, 42, x + 14, 32, x, 14); g.lineWidth = 13; g.strokeStyle = INK; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); } },
  tree(g) { box(g, 54, 74, 20, 46, 5, '#9a6640'); g.beginPath(); for (const [x, y, r] of [[38, 60, 26], [90, 60, 26], [64, 38, 30], [64, 66, 26]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } pen(g, null, 12); g.fillStyle = '#66b552'; g.fill(); for (const [x, y] of [[40, 62], [70, 36], [88, 64], [62, 72]]) oval(g, x, y, 10, 10, '#ff9a2e', 4); },
  press(g) { box(g, 20, 66, 88, 50, 10, '#e58a35'); box(g, 14, 58, 100, 16, 6, '#e0b07a'); oval(g, 48, 40, 25, 24, '#ffab3d'); g.lineWidth = 6; g.strokeStyle = INK; g.beginPath(); g.moveTo(48, 16); g.lineTo(48, 8); g.moveTo(34, 8); g.lineTo(62, 8); g.stroke(); poly(g, [[80, 32], [106, 32], [102, 58], [84, 58]], '#ffd27a', 5); oval(g, 64, 92, 14, 14, '#fff6e2', 5); oval(g, 64, 92, 8, 8, '#ff8c1f', 0); },
  hen(g) { oval(g, 40, 82, 16, 26, '#f3e6d2', 6, -0.7); oval(g, 66, 84, 40, 32, '#ffffff'); for (const [x, y] of [[74, 20], [86, 14], [98, 22]]) oval(g, x, y, 9, 10, '#e5463c', 5); oval(g, 84, 48, 24, 28, '#ffffff'); g.fillStyle = '#fff'; g.fillRect(64, 58, 36, 24); poly(g, [[104, 44], [124, 53], [104, 60]], '#ffa52e', 5); oval(g, 90, 44, 4.5, 5.5, INK, 0); oval(g, 58, 88, 17, 11, '#f3e6d2', 5, 0.3); },
  ice(g) { PAINT.melonIce(g); },
  statue(g) { box(g, 26, 98, 76, 22, 6, '#c9c3b8'); box(g, 30, 36, 68, 66, 26, '#ffd257'); oval(g, 36, 36, 10, 10, '#f0b53a', 5); oval(g, 92, 36, 10, 10, '#f0b53a', 5); box(g, 42, 62, 44, 34, 14, '#ffe28a', 5); oval(g, 55, 74, 3, 3, INK, 0); oval(g, 73, 74, 3, 3, INK, 0); g.lineWidth = 6; g.beginPath(); g.moveTo(40, 58); g.lineTo(50, 58); g.moveTo(78, 58); g.lineTo(88, 58); g.stroke(); oval(g, 64, 24, 14, 12, '#ff9a2e', 5); },
  otter(g) { oval(g, 24, 52, 12, 12, '#8d6043'); oval(g, 104, 52, 12, 12, '#8d6043'); oval(g, 64, 70, 48, 44, '#8d6043'); oval(g, 64, 88, 32, 23, '#f1dcbc', 0); face(g, 64, 66, 1.1); oval(g, 64, 80, 9, 6, INK, 0); g.beginPath(); g.moveTo(18, 48); g.quadraticCurveTo(64, -10, 110, 48); g.quadraticCurveTo(64, 34, 18, 48); pen(g, '#2f9c95'); oval(g, 64, 28, 8, 8, '#ffd257', 4); },
  monkey(g) { oval(g, 16, 72, 14, 16, '#f0a58c'); oval(g, 112, 72, 14, 16, '#f0a58c'); oval(g, 64, 72, 45, 44, '#a9714a'); oval(g, 48, 68, 19, 21, '#f6cfa8', 0); oval(g, 80, 68, 19, 21, '#f6cfa8', 0); oval(g, 64, 90, 31, 20, '#f6cfa8', 0); face(g, 64, 68, 1); g.lineWidth = 5; g.beginPath(); g.arc(64, 84, 12, 0.3, Math.PI - 0.3); g.stroke(); oval(g, 64, 42, 58, 13, '#f0cf7c'); g.beginPath(); g.moveTo(34, 38); g.bezierCurveTo(36, 2, 92, 2, 94, 38); g.closePath(); pen(g, '#f0cf7c'); g.fillStyle = '#d9553f'; g.fillRect(36, 28, 56, 9); },
  tanuki(g) { oval(g, 26, 34, 14, 16, '#4d3c38', 6, -0.5); oval(g, 102, 34, 14, 16, '#4d3c38', 6, 0.5); oval(g, 64, 74, 52, 43, '#a58c74'); oval(g, 32, 90, 20, 17, '#efe0c8', 0); oval(g, 96, 90, 20, 17, '#efe0c8', 0); oval(g, 42, 70, 21, 14, '#4d3c38', 0, -0.5); oval(g, 86, 70, 21, 14, '#4d3c38', 0, 0.5); oval(g, 45, 68, 8, 8, '#fff', 0); oval(g, 83, 68, 8, 8, '#fff', 0); oval(g, 45, 69, 5, 5, INK, 0); oval(g, 83, 69, 5, 5, INK, 0); oval(g, 64, 92, 17, 13, '#efe0c8', 0); oval(g, 64, 86, 8, 6, INK, 0); g.beginPath(); g.moveTo(38, 30); g.quadraticCurveTo(64, 0, 98, 18); g.quadraticCurveTo(76, 42, 38, 30); pen(g, '#74b84c', 5); },
  // effects
  spark(g) { g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 15 : 58, a = (i * Math.PI) / 4; g.lineTo(64 + Math.sin(a) * r, 64 - Math.cos(a) * r); } g.closePath(); g.fillStyle = '#fff'; g.fill(); },
  puff(g) { const q = g.createRadialGradient(64, 64, 8, 64, 64, 62); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(0.55, 'rgba(255,255,255,.75)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); },
  paper(g) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(30, 16, 68, 96, 14); g.fill(); },
  ring(g) { g.lineWidth = 17; g.strokeStyle = '#fff'; g.beginPath(); g.arc(64, 64, 50, 0, TAU); g.stroke(); },
  marker(g) { g.lineWidth = 8; g.strokeStyle = '#fff'; g.beginPath(); g.arc(64, 64, 54, 0, TAU); g.stroke(); const q = g.createRadialGradient(64, 64, 20, 64, 64, 54); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(255,255,255,.4)'); g.fillStyle = q; g.beginPath(); g.arc(64, 64, 54, 0, TAU); g.fill(); },
  badge(g) { oval(g, 64, 64, 54, 54, '#4b3027', 10); g.lineWidth = 8; g.strokeStyle = '#fff'; g.beginPath(); g.arc(64, 64, 56, 0, TAU); g.stroke(); },
  done(g) { oval(g, 64, 64, 54, 54, '#6bbf59', 0); g.strokeStyle = '#fff'; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(38, 66); g.lineTo(57, 84); g.lineTo(92, 46); g.stroke(); },
};
export const PAD_ICON = (id) => ({ tree: 'tree', pool: 'pool', juicer: 'press', otter: 'otter', eggs: 'hen', monkey: 'monkey', tanuki: 'tanuki', coop: 'hen', melons: 'melonIce', melon: 'melon', statue: 'statue' }[id.startsWith('pool') ? 'pool' : id.replace(/\d+$/, '')] || 'spark');

// The beach's own signs: the parasol's mark, the sun that bothers, the truck's notes.
const sunAt = (g, x, y, r, rays = 8) => {
  g.lineCap = 'round';
  for (const [w, c] of [[r * 0.5, INK], [r * 0.26, '#ffb21f']]) { g.lineWidth = w; g.strokeStyle = c; for (let i = 0; i < rays; i++) { const a = (i * TAU) / rays; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3); g.lineTo(x + Math.cos(a) * r * 1.68, y + Math.sin(a) * r * 1.68); g.stroke(); } }
  oval(g, x, y, r, r, '#ffd83d', r * 0.2);
};
const disc = (g, fill, ring) => { oval(g, 64, 64, 60, 60, fill, 0); g.setLineDash([20, 12]); oval(g, 64, 64, 54, 54, null, 0); g.lineWidth = 11; g.strokeStyle = ring; g.stroke(); g.setLineDash([]); };
const BEACH_SIGNS = {
  sun(g) { sunAt(g, 64, 64, 33); face(g, 64, 62, 0.75); g.beginPath(); g.moveTo(52, 82); g.quadraticCurveTo(64, 74, 76, 82); g.lineWidth = 5; g.strokeStyle = INK; g.stroke(); },
  // a parasol with arrows to both sides: push it here
  shadeMark(g) {
    disc(g, 'rgba(255,214,70,.75)', '#f2721c');
    g.lineWidth = 9; g.strokeStyle = INK; g.beginPath(); g.moveTo(64, 52); g.lineTo(64, 98); g.stroke();
    g.beginPath(); g.moveTo(32, 62); g.bezierCurveTo(34, 16, 94, 16, 96, 62); g.quadraticCurveTo(85, 52, 75, 62); g.quadraticCurveTo(64, 52, 53, 62); g.quadraticCurveTo(43, 52, 32, 62); pen(g, '#f2604a', 7);
    for (const k of [-1, 1]) poly(g, [[64 + k * 14, 76], [64 + k * 29, 76], [64 + k * 29, 68], [64 + k * 46, 83], [64 + k * 29, 98], [64 + k * 29, 90], [64 + k * 14, 90]], '#fffdf2', 5);
  },
  shadeOk(g) { disc(g, 'rgba(120,214,100,.7)', '#2f8f45'); g.lineCap = g.lineJoin = 'round'; for (const [w, c] of [[28, INK], [16, '#fffdf2']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(36, 66); g.lineTo(56, 86); g.lineTo(94, 46); g.stroke(); } },
  // the parasol's shadow, scalloped like its rim; white, tinted when drawn
  shadeDisc(g) {
    const q = g.createRadialGradient(64, 64, 34, 64, 64, 62); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.8, 'rgba(255,255,255,.95)'); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.beginPath(); for (let i = 0; i <= 96; i++) { const a = (i / 96) * TAU, r = 57 + 5 * Math.abs(Math.sin(a * 6)); g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fillStyle = q; g.fill();
  },
  note(g) { g.lineCap = 'round'; g.lineWidth = 12; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(54, 92); g.lineTo(54, 30); g.lineTo(98, 18); g.lineTo(98, 80); g.stroke(); g.lineWidth = 18; g.beginPath(); g.moveTo(54, 38); g.lineTo(98, 27); g.stroke(); oval(g, 40, 94, 19, 15, '#fff', 0, -0.35); oval(g, 84, 82, 19, 15, '#fff', 0, -0.35); },
};

const TOOLS = { pen, oval, poly, box, shine, heart, face, INK };
const SPRING_PAINT = new Set(['orange', 'juice', 'egg', 'onsenEgg', 'melon', 'melonIce', 'pool', 'tree', 'press', 'hen', 'ice', 'statue', 'otter', 'monkey', 'tanuki']);

export class Atlas {
  constructor(unlocks = PLACES.spring.unlocks, paint = undefined) {
    const beach = paint === 'beach' || paint === true, autumn = paint === 'autumn';
    const c = document.createElement('canvas'); c.width = SIZE; this.g = c.getContext('2d');
    c.height = this.height = autumn ? 2048 : beach ? 1536 : SIZE;   // the beach's pictures and names fill 1408, the farm's more than 1536, and fonts differ between phones
    this.at = {}; this.x = this.y = this.row = 0; this.glyphs = {};
    for (const k in PAINT) if (k !== 'ice' && !((beach || autumn) && SPRING_PAINT.has(k))) this.icon(k, PAINT[k]);
    if (beach) {
      for (const k in BEACH_PAINT) this.icon(k, BEACH_PAINT[k]);
      for (const k in BEACH_SIGNS) this.icon(k, BEACH_SIGNS[k]);
      this.speech('vendorCall', 'Olha o biscoito!'); this.speech('honk', 'Bip bip!');
    }
    if (autumn) {
      for (const k in AUTUMN_PAINT) this.icon(k, AUTUMN_PAINT[k]);
      this.paint('recipeBoard', 256, 76, (g) => {
        box(g, 3, 3, 250, 70, 19, '#865034', 4);
        box(g, 9, 8, 238, 58, 13, '#fff4db', 3, '#d89b58');
        for (const x of [13, 243]) for (const y of [12, 61]) oval(g, x, y, 3, 3, '#e6b96d', 0);
      });
      this.icon('goCartLeft', (g) => { g.translate(128, 0); g.scale(-1, 1); AUTUMN_PAINT.goCart(g, TOOLS); });
      const sign = (id, w, h, wide) => this.paint(id, w, h, (g) => {
        box(g, 3, 3, w - 6, h - 6, 15, '#8b5434', 4);
        box(g, 8, 8, w - 16, h - 16, 12, '#fff4db', 3, '#d89b58');
        box(g, 10, 10, wide - 10, h - 20, 9, '#f8dfaa', 0);
        g.fillStyle = '#d59a68'; g.fillRect(wide, 13, 2, h - 26);
      });
      sign('feastBoard', 256, 80, 75); sign('feastBoardTall', 224, 112, 64);
      sign('benchBoardTall', 168, 96, 57);
      this.icon('cartRing', (g) => {
        g.lineWidth = 4; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.setLineDash([7, 7]);
        g.beginPath(); g.arc(64, 64, 61.7, 0, TAU); g.stroke(); g.setLineDash([]);
        g.fillStyle = 'rgba(255,255,255,.1)'; g.fill();
        for (let i = 0; i < 8; i++) {
          g.save(); g.translate(64, 64); g.rotate(i * TAU / 8); g.translate(0, -51);
          oval(g, 0, 1, 4.9, 3.4, '#fff', 0); for (const x of [-4, 0, 4]) oval(g, x, -4, 1.7, 1.7, '#fff', 0);
          g.restore();
        }
      });
      this.paint('firefly', 36, 36, (g) => {
        const q = g.createRadialGradient(18, 18, 0, 18, 18, 18);
        q.addColorStop(0, '#fff'); q.addColorStop(0.22, 'rgba(255,255,255,.92)'); q.addColorStop(0.43, 'rgba(255,255,255,.23)'); q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q; g.fillRect(0, 0, 36, 36);
      });
      this.paint('heartSmoke', 64, 64, (g) => {
        const q = g.createRadialGradient(31, 26, 9, 32, 32, 34);
        q.addColorStop(0, 'rgba(255,255,255,.81)'); q.addColorStop(1, 'rgba(255,255,255,.12)');
        heart(g, 32, 33, 27); g.fillStyle = q; g.fill();
      });
      this.icon('hearth', (g) => {
        const grad = g.createLinearGradient(0, 18, 0, 123); grad.addColorStop(0, '#ffa439'); grad.addColorStop(0.59, '#ff8722'); grad.addColorStop(1, '#c14024');
        g.beginPath(); g.moveTo(11, 110); g.quadraticCurveTo(5, 84, 29, 65); g.quadraticCurveTo(42, 85, 53, 45); g.quadraticCurveTo(60, 31, 57, 13);
        g.quadraticCurveTo(91, 37, 82, 72); g.quadraticCurveTo(98, 71, 102, 56); g.quadraticCurveTo(129, 87, 112, 112); g.quadraticCurveTo(64, 124, 11, 110); pen(g, grad, 0);
        g.beginPath(); g.moveTo(40, 110); g.quadraticCurveTo(31, 91, 58, 73); g.quadraticCurveTo(65, 62, 69, 48); g.quadraticCurveTo(94, 95, 87, 109); g.closePath(); pen(g, '#ffd57b', 0);
        oval(g, 64, 110, 37, 5, '#ffc054', 0);
      });
    }
    // the bubble: white disc with a tail, and a pale track for the mood ring
    for (const kind of ['bubble', 'say']) this.paint(kind, 132, 152, (g) => {
      g.beginPath(); g.arc(66, 66, 58, Math.PI * 0.62, Math.PI * 0.38); g.lineTo(66, 146); g.closePath(); g.lineJoin = 'round'; pen(g, '#fffdf6', 7, 'rgba(75,48,39,.85)');
      if (kind === 'say') return; g.lineWidth = 10; g.strokeStyle = '#eee3d2'; g.beginPath(); g.arc(66, 66, 48, 0, TAU); g.stroke();
    });
    this.paint('padEdge', 224, 224, (g) => { g.lineWidth = 11; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.setLineDash([25.5, 21.2]); g.beginPath(); g.roundRect(10, 10, 204, 204, 52); g.stroke(); });
    this.paint('padFill', 224, 224, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(4, 4, 216, 216, 58); g.fill(); });
    this.paint('pill', 132, 64, (g) => { g.fillStyle = '#4b3027'; g.beginPath(); g.roundRect(2, 2, 128, 60, 30); g.fill(); });
    for (const ch of '0123456789') this.text('n' + ch, ch, 62, 0, 8, this.glyphs);
    this.text('full', 'Cheio por agora', 34, 0, 7);
    this.names = {};
    for (const id in unlocks) { const n = unlocks[id].name; if (!this.names[n]) this.names[n] = this.text('t' + n, n, 34, 0, 7); }
    // slots for players' names, painted when somebody new appears
    this.slots = []; for (let i = 0; i < 8; i++) this.slots.push({ rect: this.place(250, 50), text: null, w: 0, used: 0 });
    this.tick = 0;
    this.texture = new THREE.CanvasTexture(c); this.texture.colorSpace = THREE.NoColorSpace; this.texture.premultiplyAlpha = true;
    this.texture.anisotropy = 4; this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  icon(k, paint) { this.paint(k, 112, 112, (g) => { g.scale(112 / 128, 112 / 128); g.lineJoin = 'round'; paint(g, TOOLS); }); }
  speech(k, text) {
    const px = 32, h = 65; this.g.font = `800 ${px}px ${FONT}`; const w = Math.ceil(this.g.measureText(text).width + 30);
    this.paint(k, w, h, (g) => {
      g.beginPath(); g.roundRect(3, 3, w - 6, 45, 21); pen(g, '#fffdf6', 5);
      poly(g, [[w / 2 - 10, 46], [w / 2, 61], [w / 2 + 10, 46]], '#fffdf6', 5);
      g.fillRect(w / 2 - 11, 42, 22, 6); g.font = `800 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText(text, w / 2, 27);
    });
  }
  place(w, h) {
    if (this.x + w + 6 > SIZE) { this.x = 0; this.y += this.row; this.row = 0; }
    const r = { x: this.x + 3, y: this.y + 3, w, h, uv: new Float32Array([(this.x + 3) / SIZE, 1 - (this.y + 3 + h) / this.height, w / SIZE, h / this.height]), aspect: w / h };
    this.x += w + 6; this.row = Math.max(this.row, h + 6);
    if (this.y + this.row > this.height) throw new Error('sprite atlas is full'); return r;
  }
  draw(r, fn) { const g = this.g; g.save(); g.beginPath(); g.rect(r.x - 3, r.y - 3, r.w + 6, r.h + 6); g.clip(); g.clearRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6); g.translate(r.x, r.y); fn(g); g.restore(); }
  paint(name, w, h, fn) { const r = (this.at[name] = this.place(w, h)); this.draw(r, fn); return r; }
  write(g, text, px, x, y, line) { g.font = `800 ${px}px ${FONT}`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = line; g.strokeStyle = INK; g.strokeText(text, x, y); g.fillStyle = '#fff'; g.fillText(text, x, y); }
  text(name, text, px, _, line, keep) {
    this.g.font = `800 ${px}px ${FONT}`; const adv = this.g.measureText(text).width;
    const r = this.paint(name, Math.ceil(adv + line + 2), Math.ceil(px * 1.14), (g) => this.write(g, text, px, line / 2 + 1, px * 0.6, line));
    r.adv = adv / r.h; if (keep) keep[text] = r; return r;
  }
  // A slot holding `name`; the least recently used one is repainted when it is new.
  nameSlot(name) {
    this.tick++; let old = this.slots[0];
    for (const s of this.slots) { if (s.text === name) { s.used = this.tick; return s; } if (s.used < old.used) old = s; }
    let t = name, px = 36; const g = this.g;
    const wide = () => { g.font = `800 ${px}px ${FONT}`; return g.measureText(t).width + 12; };
    while (wide() > 248 && px > 26) px -= 2;
    if (wide() > 248) { while (t.length > 1 && (g.font = g.font, g.measureText(t + '…').width + 12) > 248) t = t.slice(0, -1); t += '…'; }
    old.text = name; old.used = this.tick; const w = Math.min(248, wide());
    this.draw(old.rect, (c) => this.write(c, t, px, 125 - (w - 12) / 2, 26, 8)); this.texture.needsUpdate = true; return old;
  }
}

const STRIDE = 17;
export const UPRIGHT = 99;   // as `rot` in the ground layer: faces the camera, but things in front still hide it
export class Sprites {
  constructor(scene, atlas, max, ground) {
    this.atlas = atlas; this.max = max; this.n = 0; this.d = new Float32Array(max * STRIDE);
    const g = new THREE.InstancedBufferGeometry(), buf = (this.buf = new THREE.InstancedInterleavedBuffer(this.d, STRIDE, 1)); buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    [['iPos', 3, 0], ['iBox', 4, 3], ['iUv', 4, 7], ['iCol', 4, 11], ['iFx', 2, 15]].forEach(([k, s, o]) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, s, o)));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas.texture } }, transparent: true, depthWrite: false, depthTest: !!ground,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 iPos; attribute vec4 iBox; attribute vec4 iUv; attribute vec4 iCol; attribute vec2 iFx; varying vec2 vUv; varying vec2 vC; varying vec4 vCol; varying float vFx;
        void main() {
          float turn = iFx.y < 50. ? iFx.y : 0., s = sin(turn), c = cos(turn); vec2 q = position.xy * iBox.zw; q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + iBox.xy;
          vec4 m = viewMatrix * vec4(iPos, 1.); m.xy += q;
          ${ground ? 'if (iFx.y < 50.) m = viewMatrix * vec4(iPos + vec3(q.x, 0., -q.y), 1.);' : ''}
          gl_Position = projectionMatrix * m; vC = position.xy + .5; vUv = iUv.xy + vC * iUv.zw; vCol = iCol; vFx = iFx.x;
        }`,
      // fx 1..2: a clock-like ring filled to fx - 1; fx 3..4: filled from the bottom to fx - 3; fx below 0: adds light
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec2 vC; varying vec4 vCol; varying float vFx;
        void main() {
          vec4 t = texture2D(map, vUv); float a = vCol.a;
          if (vFx > 2.5) a *= step(vC.y, vFx - 3.); else if (vFx > .5) { vec2 p = vC - .5; a *= step(atan(p.x, p.y) / 6.28319 + (p.x < 0. ? 1. : 0.), vFx - 1.); }
          t *= a; if (t.a < .004) discard; gl_FragColor = vec4(t.rgb * vCol.rgb, vFx < -.5 ? t.a * .15 : t.a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = ground ? 1 : 10; this.range = { start: 0, count: 0 }; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  // Anchor x, y, z; ox, oy, w, h in metres in the sprite's own plane.
  push(rect, x, y, z, ox, oy, w, h, col = null, alpha = 1, fx = 0, rot = 0) {
    if (this.n >= this.max) return;
    const d = this.d, u = rect.uv; let i = this.n++ * STRIDE;
    d[i++] = x; d[i++] = y; d[i++] = z; d[i++] = ox; d[i++] = oy; d[i++] = w; d[i++] = h; d[i++] = u[0]; d[i++] = u[1]; d[i++] = u[2]; d[i++] = u[3];
    if (col) { d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2]; } else { d[i++] = 1; d[i++] = 1; d[i++] = 1; }
    d[i++] = alpha; d[i++] = fx; d[i++] = rot;
  }
  numberWidth(v, h) { let w = 0; do { w += this.atlas.glyphs[v % 10].adv * h; v = Math.floor(v / 10); } while (v > 0); return w; }
  // A whole number, centred at (ox, oy).
  number(v, x, y, z, ox, oy, h, tall = 1, rot = 0) {
    let right = ox + this.numberWidth(v, h) / 2;
    do { const g = this.atlas.glyphs[v % 10], w = g.adv * h; this.push(g, x, y, z, right - w / 2, oy, h * g.aspect, h * tall, null, 1, 0, rot); right -= w; v = Math.floor(v / 10); } while (v > 0);
  }
  end() {
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; if (!this.n) return;
    this.range.count = this.n * STRIDE; this.buf.updateRanges.length = 0; this.buf.updateRanges.push(this.range); this.buf.needsUpdate = true;
  }
}
