// Pooled effects: things that fly in arcs, and little sprites (sparkles, hearts, confetti, puffs).
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const PARTY = [0xff6f86, 0xffc42e, 0x6bbf59, 0x5ab8e8, 0xb58be0, 0xff9a2e].map(hex);
const SAND = [0xe8c88a, 0xd9b06c, 0xf4dca6].map(hex), SMOKE = [0xa49b98, 0xc4bcb6, 0x8d8486].map(hex), FLOUR = [hex(0xfffdf2)], OIL = [0xfff0a0, 0xffd860, 0xfffbe0].map(hex), EMBER = [0xffb03a, 0xff6a1f].map(hex), NOTES = [0x8a3fa8, 0xe5463c, 0x1f8a8f].map(hex);
const GOLD = [0xfff0a8, 0xffd84a, 0xffffff].map(hex), SOFT = [hex(0xffffff)], DROP = [hex(0xd9fbff)], PINK = [0xff9dbb, 0xffc4d4, 0xff7fa6].map(hex), LAMPS = [0x46f0d8, 0xff5fa2, 0xffe14d].map(hex), NONE = [null];
// sprite, colours, count, spread, up speed, gravity, life, size, spin, start radius
const KINDS = {
  spark: ['spark', GOLD, 12, 1.5, 2.6, -3, 0.8, 0.34, 3, 0.5],
  glint: ['spark', GOLD, 1, 0.3, 0.5, 0, 0.8, 0.3, 2, 0.6],
  heart: ['heart', NONE, 3, 0.5, 1.5, 0, 1.3, 0.4, 0.4, 0.35],
  puff: ['puff', SOFT, 8, 1.6, 0.7, 0, 0.6, 0.6, 0.5, 0.3],
  pop: ['puff', SOFT, 3, 0.6, 1, 0, 0.45, 0.4, 0, 0.1],
  splash: ['puff', DROP, 9, 1.7, 2.6, -9, 0.6, 0.2, 0, 0.35],
  confetti: ['paper', PARTY, 26, 3.2, 6.5, -6, 2.0, 0.22, 9, 0.4],
  coin: ['spark', GOLD, 5, 0.9, 1.6, -2, 0.5, 0.24, 3, 0.2],
  // the beach: the parasol scraping, the truck's notes and fumes, the kitchen at work
  sand: ['puff', SAND, 6, 0.9, 1.1, -2, 0.7, 0.42, 0.5, 0.2],
  note: ['note', NOTES, 4, 1.1, 1.3, 0, 1.4, 0.44, 0.5, 0.4],
  smoke: ['puff', SMOKE, 1, 0.15, 0.85, 0.35, 1.5, 0.36, 0.5, 0.08],
  bubbles: ['puff', OIL, 1, 0.05, 0.35, 0, 0.45, 0.13, 0, 0.26],
  flour: ['puff', FLOUR, 2, 0.5, 0.6, -1.5, 0.55, 0.26, 0.5, 0.1],
  ember: ['spark', EMBER, 1, 0.2, 0.9, 0, 0.55, 0.17, 2, 0.35],
  // what special shoes leave behind (shared/wardrobe.js), one step at a time
  drops: ['puff', DROP, 4, 0.8, 1.7, -8, 0.5, 0.17, 0, 0.16],
  lights: ['spark', LAMPS, 2, 0.25, 0.5, 0, 0.55, 0.36, 2, 0.16],
  hearts: ['heart', NONE, 1, 0.2, 0.8, 0, 0.9, 0.24, 0.3, 0.14],
  petals: ['paper', PINK, 2, 0.5, 1.3, -2.5, 1.2, 0.17, 5, 0.2],
};
const F = 13; // x y z vx vy vz age life size rot spin gravity (kind and colour live beside)
export class Particles {
  constructor(max = 300) { this.max = max; this.d = new Float32Array(max * F); this.rect = new Array(max).fill(null); this.col = new Array(max).fill(null); this.next = 0; }
  clear() { this.rect.fill(null); }
  burst(kind, x, y, z, n = 0, wide = 1, delay = 0) {
    const [rect, cols, count, spread, up, grav, life, size, spin, r0] = KINDS[kind], d = this.d;
    for (let k = n || count; k > 0; k--) {
      const j = this.next; this.next = (j + 1) % this.max; const i = j * F, a = Math.random() * 6.283, q = 0.3 + Math.random() * 0.7;
      d[i] = x + Math.cos(a) * r0 * wide * q; d[i + 1] = y + Math.random() * 0.2; d[i + 2] = z + Math.sin(a) * r0 * wide * q;
      d[i + 3] = Math.cos(a) * spread * q; d[i + 4] = up * (0.6 + Math.random() * 0.5); d[i + 5] = Math.sin(a) * spread * q;
      d[i + 6] = -delay - Math.random() * 0.12; d[i + 7] = life * (0.75 + Math.random() * 0.4); d[i + 8] = size * (0.7 + Math.random() * 0.5);
      d[i + 9] = spin ? Math.random() * (kind === 'heart' ? 0.4 : 6) : 0; d[i + 10] = (Math.random() - 0.5) * 2 * spin; d[i + 11] = grav;
      this.rect[j] = rect; this.col[j] = cols[(Math.random() * cols.length) | 0];
    }
  }
  update(dt, layer) {
    const d = this.d, at = layer.atlas.at;
    for (let j = 0; j < this.max; j++) {
      const name = this.rect[j]; if (!name) continue;
      const i = j * F; d[i + 6] += dt; const t = d[i + 6] / d[i + 7]; if (t < 0) continue; if (t >= 1) { this.rect[j] = null; continue; }
      const drag = Math.exp(-dt * 1.6); d[i + 3] *= drag; d[i + 5] *= drag; d[i + 4] += d[i + 11] * dt; if (name === 'paper' && d[i + 4] < -1.4) d[i + 4] = -1.4;
      d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt; d[i + 9] += d[i + 10] * dt;
      const s = d[i + 8] * (name === 'puff' ? 0.6 + t * 0.9 : Math.min(1, t * 6 + 0.2) * (name === 'spark' ? 1 - t * t : 1)), a = name === 'puff' ? (1 - t) * 0.9 : Math.min(1, (1 - t) * 3);
      layer.push(at[name], d[i], d[i + 1], d[i + 2], 0, 0, name === 'paper' ? s * Math.abs(Math.cos(d[i + 9] * 1.7)) : s, s, this.col[j], a, 0, d[i + 9]);
    }
  }
}

export class Flights {
  constructor(max = 96) { this.all = Array.from({ length: max }, () => ({ on: false, item: '', t: 0, dur: 1, sx: 0, sy: 0, sz: 0, x: 0, y: 0, z: 0, to: null, arc: 1, land: null, kind: '' })); this.next = 0; }
  // `to`: an actor (tracked while flying) or null with a fixed target x, y, z. `kind` tells `landed` what to do.
  add(item, sx, sy, sz, to, x, y, z, { dur = 0.38, arc = 1, delay = 0, kind = '' } = {}) {
    let f = this.all[this.next]; this.next = (this.next + 1) % this.all.length;
    if (f.on) this.finish(f);   // the oldest one lands early, so nothing stays hidden
    f.on = true; f.item = item; f.t = -delay; f.dur = dur; f.sx = sx; f.sy = sy; f.sz = sz; f.to = to; f.x = x; f.y = y; f.z = z; f.arc = arc; f.kind = kind;
  }
  clear() { for (const f of this.all) { f.on = false; f.to = null; } }
  finish(f) { f.on = false; if (this.landed) this.landed(f); f.to = null; }
  update(dt, batches) {
    for (let i = 0; i < this.all.length; i++) {
      const f = this.all[i]; if (!f.on) continue; f.t += dt; if (f.t < 0) continue; const k = f.t / f.dur; if (k >= 1) { this.finish(f); continue; }
      const e = k * k * (3 - 2 * k), tx = f.to ? f.to.x : f.x, ty = f.to ? f.to.y + f.to.hand : f.y, tz = f.to ? f.to.z : f.z, b = batches[f.item];
      if (b) b.push(f.sx + (tx - f.sx) * e, f.sy + (ty - f.sy) * e + Math.sin(k * Math.PI) * f.arc, f.sz + (tz - f.sz) * e, k * 5, 0, f.item === 'coin' ? k * 9 : Math.sin(k * 6) * 0.25);
    }
  }
}
