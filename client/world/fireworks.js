// Fireworks for the beach's ending: rockets that climb, burst and fall as sparks. Pooled; its own sprite layer, under the
// bubbles and numbers, so those stay readable.
import { Sprites } from './sprites.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const COLORS = [0xff4f7b, 0xffc21f, 0x35e0d0, 0x8cff5a, 0xc27bff, 0xff7a2a, 0x58a8ff].map(hex), WHITE = hex(0xffffff), CORE = hex(0xfff6d0);
const N = 420, R = 8, F = 9, GLOW = -1;   // a spark: x y z vx vy vz age life size

export class Fireworks {
  constructor(scene, atlas) {
    this.layer = new Sprites(scene, atlas, 1400, false); this.layer.mesh.renderOrder = 9;
    this.d = new Float32Array(N * F); this.col = new Array(N).fill(null); this.next = 0;
    this.rockets = Array.from({ length: R }, () => ({ on: false, x: 0, y: 0, z: 0, t: 0, size: 1, col: 0, boom: 1 }));
    this.count = 0;                                   // bursts since the last clear()
    this.clear();
  }
  clear() { this.col.fill(null); for (const r of this.rockets) r.on = false; this.count = 0; }
  launch(x, y, z, size = 1) {
    for (const r of this.rockets) {
      if (r.on && !(r.boom > 0.35)) continue;         // still climbing or just burst; a fading glow may be cut short
      r.on = true; r.x = x; r.y = y; r.z = z; r.t = 0; r.boom = 0; r.size = size; r.col = (r.col + 3 + (Math.random() * 3 | 0)) % COLORS.length; return;
    }
  }
  burst(r) {
    const d = this.d, outer = Math.round(44 * Math.min(1.2, r.size)), inner = Math.round(outer * 0.4); this.count++;
    for (let k = 0; k < outer + inner; k++) {
      const j = this.next; this.next = (j + 1) % N; const i = j * F, in_ = k >= outer, n = in_ ? inner : outer, m = in_ ? k - outer : k;
      const a = (m / n) * 6.283 + (in_ ? 0.3 : 0), depth = Math.sin(m * 2.4) * 0.45, speed = (in_ ? 1.9 : 3.9) * r.size * (0.86 + Math.random() * 0.28);
      d[i] = r.x; d[i + 1] = r.y; d[i + 2] = r.z; d[i + 3] = Math.cos(a) * speed; d[i + 4] = Math.sin(a) * speed * 0.92 + 0.5; d[i + 5] = depth * speed;
      d[i + 6] = 0; d[i + 7] = 1.25 + Math.random() * 0.5; d[i + 8] = (in_ ? 0.36 : 0.46) * r.size;
      this.col[j] = in_ ? (r.col % 2 ? WHITE : CORE) : COLORS[r.col];
    }
  }
  update(dt) {
    const o = this.layer, at = o.atlas.at, d = this.d; o.begin();
    for (let j = 0; j < R; j++) {
      const r = this.rockets[j]; if (!r.on) continue;
      if (r.t < 0.6) {                                 // climbing, with a short tail
        r.t += dt; const k = Math.min(1, r.t / 0.6), y = r.y - 4 * (1 - k) * (1 - k);
        for (let i = 0; i < 5; i++) { const s = 0.34 - i * 0.05; o.push(at.spark, r.x, y - i * 0.22 * (1.2 - k), r.z, 0, 0, s, s, COLORS[r.col], 1 - i * 0.18); }
        if (r.t >= 0.6) { this.burst(r); r.boom = 0.001; }
        continue;
      }
      r.boom += dt; if (r.boom > 0.55) { r.on = false; continue; }
      const k = r.boom / 0.55, s = (1.4 + k * 3.2) * r.size; o.push(at.puff, r.x, r.y, r.z, 0, 0, s, s, COLORS[r.col], (1 - k) * 0.75, GLOW);
    }
    const drag = Math.exp(-dt * 1.7);
    for (let j = 0; j < N; j++) {
      const col = this.col[j]; if (!col) continue;
      const i = j * F; d[i + 6] += dt; const t = d[i + 6] / d[i + 7]; if (t >= 1) { this.col[j] = null; continue; }
      d[i + 3] *= drag; d[i + 4] = d[i + 4] * drag - 1.7 * dt; d[i + 5] *= drag; d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
      const twinkle = t > 0.55 && ((j * 7 + (d[i + 6] * 14 | 0)) & 3) === 0 ? 0.35 : 1, a = (1 - t * t * t) * twinkle, s = d[i + 8] * (1 - t * 0.45);
      // a short glowing tail behind each spark draws the bloom's rays
      const long = Math.min(0.13, d[i + 6] * 0.4);
      for (let n = 2; n >= 1; n--) { const back = long * n, w = s * (0.62 - n * 0.12); o.push(at.puff, d[i] - d[i + 3] * back, d[i + 1] - d[i + 4] * back, d[i + 2] - d[i + 5] * back, 0, 0, w, w, col, a * (1.05 - n * 0.28)); }
      o.push(at.spark, d[i], d[i + 1], d[i + 2], 0, 0, s, s, col, a, 0, j);
      if (t < 0.7 && j % 2) o.push(at.spark, d[i], d[i + 1], d[i + 2], 0, 0, s * 0.5, s * 0.5, WHITE, a * 0.9, 0, j);
    }
    o.end();
  }
}
