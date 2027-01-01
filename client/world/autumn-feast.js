// The cart, the long-table feast, and the capybara oven’s evening. A view is enough to draw a quiet frame;
// events only start short-lived effects, never decide what food is there.
import * as THREE from 'three';
import { clearKit } from './kit.js';
import { UPRIGHT } from './sprites.js';
import {
  AUTUMN_MODELS, CART_TOP, CART_WHEELS, CART_WHEEL_R, FEAST_PIZZA, FORNO_MOUTH, LANTERN_BULBS, giantPizza, lanternStrings,
} from './autumn-stations.js';

const PI = Math.PI;
const PARTS = ['massa', 'mussarela', 'tomate', 'banana', 'calabresa', 'cebola'];
const ALL = ['Mucarela', 'Marguerita', 'Banana', 'Calabresa'];
const EMPTY = Object.freeze([]), STATES = new Set(['away', 'order', 'toOven', 'bake', 'toTable', 'eat']);
const AMBER = [1, 0.68, 0.28], CREAM = [1, 0.96, 0.71], GREEN = [0.78, 0.97, 0.57], MILK = [1, 0.95, 0.88], ROSE = [1, 0.75, 0.68];
const LEMON = [1, 0.91, 0.52], PINK = [1, 0.76, 0.54], SHADE = [0.37, 0.24, 0.19];
const EVE = { sky: new THREE.Color(0xdbabb6), ground: new THREE.Color(0x9a737e), skyColor: new THREE.Color(0xc8c0dc), sun: new THREE.Color(0xffbb76) };
const TO_CART = { dur: 0.32, arc: 0.66, kind: 'festa' };
const TO_PILE = Array.from({ length: 6 }, (_, i) => ({ dur: 0.54, arc: 1.35, delay: i * 0.065, kind: i ? '' : 'coin' }));
const unit = (n) => Math.min(1, Math.max(0, n));
const smooth = (t) => { t = unit(t); return t * t * (3 - 2 * t); };
const nearer = (q, x, z, r) => q && (q.x - x) ** 2 + (q.z - z) ** 2 <= r * r;
const count = (n) => Number.isFinite(n) ? Math.max(0, Math.min(99, Math.floor(n))) : 0;
const FRESH = 3, NIGHT = 23, DAY_AGAIN = 26;

export class AutumnFeast {
  constructor(world, add) {
    this.world = world; this.s = world.cfg.stations.festa; this.lane = this.s.cart;
    add('cart', AUTUMN_MODELS.cart[0](), 1, { rig: true });
    add('cartWheel', AUTUMN_MODELS.cartWheel[0](), 2);
    add('giantPizza', giantPizza(EMPTY, false), 1, { cast: false });
    const pizza = giantPizza(ALL, true), colors = pizza.attributes.color.array;
    // Baked cheese catches the oven’s light even when the yard itself goes quiet.
    for (let i = 0; i < colors.length; i++) colors[i] *= i % 3 === 0 ? 1.55 : i % 3 === 1 ? 1.39 : 1.28;
    add('endingPizza', pizza, 1, { cast: false });
    add('lanternStrings', lanternStrings(), 1, { cast: false });
    this.gazeTarget = { x: world.cfg.stations.forno.x - 0.15, z: world.cfg.stations.forno.z + 2.0 };
    const cfg = world.cfg;
    const sources = Object.values(cfg.stations);
    this.flavours = cfg.menu.filter((k) => Object.hasOwn(cfg.recipes, k)).map((k) => ({ kind: k.slice(5), gates: cfg.recipes[k].parts.map((part) => sources.filter((s) => s.item === part).map((s) => s.unlock)) }));
    this.faces = new Float32Array(96); this.nFaces = 0;
    this.wishes = new Int16Array(PARTS.length); this.missing = new Int16Array(PARTS.length);
    this.flavoursNow = new Array(4); this.quarters = new Array(4); this.key = 0;
    this.target = { x: this.lane.start, y: CART_TOP[1], z: this.lane.z, hand: 0.13, hide: 0, hit: 9 };
    // A low scatter on the grass, not a new pass: all points share the ordinary effects atlas.
    this.fireflies = new Float32Array(42 * 3);
    for (let i = 0; i < 42; i++) {
      this.fireflies[i * 3] = (i * 0.618034 % 1 - 0.5) * 19;
      this.fireflies[i * 3 + 1] = i * 0.754878 % 1;
      this.fireflies[i * 3 + 2] = i < 16 ? 7 + i * 0.414214 % 1 * 7 : -19 + i * 0.414214 % 1 * 32;
    }
    this.reset();
  }
  reset() {
    this.st = null; this.x = this.lane.start; this.rolling = this.lift = this.tilt = 0;
    this.vines = this.level = this.heat = 0; this.bellAt = this.bakedAt = this.cheerAt = -Infinity;
    this.paidAt = this.doneAt = this.doneSince = -Infinity; this.age = Infinity; this.lookAway = false; this.lit = false; this.permanent = false;
    this.filled = 0; this.kick = -Infinity; this.pending = Infinity; this.transferUntil = 0; this.nWishes = 0;
  }
  get(V) {
    const f = V.unlocked?.festa && V.feasts?.festa;
    return Number.isFinite(f?.x) && STATES.has(f.st) ? f : null;
  }
  timing(V) {
    return Math.max(this.world.time - this.doneAt, Number.isFinite(V.time) ? V.time - this.doneSince : 0);
  }
  celebrate(V) {
    this.doneAt = this.world.time; this.doneSince = Number.isFinite(V.time) ? V.time : Infinity; this.lookAway = false;
    return true;
  }
  gaze(V) {
    if (this.world.focus?.moving && this.doneAt > -Infinity) this.lookAway = true;
    if (this.lookAway || V.place !== 'autumn') return 0;
    const age = this.timing(V);
    return age < 8 ? smooth(age / 1.15) * smooth((8 - age) / 1.25) : 0;
  }
  update(V, dt, here) {
    const w = this.world;
    this.age = here ? this.timing(V) : Infinity;
    const level = this.age < FRESH ? smooth(this.age / FRESH) : this.age < NIGHT ? 1 : smooth((DAY_AGAIN - this.age) / (DAY_AGAIN - NIGHT));
    if (level !== this.level) this.light(this.level = level);
    this.lit = here && !!(V.unlocked?.luzes || V.unlocked?.forno || V.done);
    this.permanent = here && !!(V.unlocked?.forno || V.done);
    if (this.lit) this.lanterns(V);
    if (level > 0) this.twilight();
    const s = here ? this.get(V) : null, before = this.st; this.wished = false;
    this.st = s?.st ?? null;
    this.heat = this.st === 'bake' ? 1 : this.st === 'toTable' ? Math.max(0, 1 - (w.time - this.bakedAt) * 0.8) : 0;
    if (!this.st) return;
    if (this.st === 'order' && before === 'away' && w.time - this.bellAt > 3) this.bellAt = w.time;
    const rolling = this.st === 'toOven' || this.st === 'toTable', discontinuity = w.fresh || !before || Math.abs(this.x - s.x) > 3.3;
    const dx = discontinuity ? 0 : (s.x - this.x) * (1 - Math.exp(-dt * 21));
    this.x = this.target.x = discontinuity ? s.x : Math.abs(s.x - this.x) < 0.001 ? s.x : this.x + dx;
    this.rolling += ((dt > 0 ? unit(Math.abs(dx) / dt) : 0) - this.rolling) * (discontinuity ? 1 : Math.min(1, dt * 9));
    const phase = (s.x - this.lane.start) / CART_WHEEL_R;
    this.lift = this.rolling * (0.018 + 0.019 * Math.cos(phase * 2));
    this.tilt = this.rolling * Math.sin(phase * 2) * 0.035;
    this.target.y = CART_TOP[1] + this.lift;
    this.readParts(s, V);
    if (rolling) this.arrows(V, this.st === 'toOven' ? -1 : 1);
    this.cart(s);
    if (!w.fresh && this.st === 'eat' && before && before !== 'eat' && w.time - this.cheerAt > 2) this.cheer(V);
  }
  readParts(s, V) {
    let total = 0, have = 0, n = 0, mask = 0, m = 0;
    for (let i = 0; i < PARTS.length; i++) {
      const part = PARTS[i], wanted = count(s.need?.[part]);
      if (!wanted) continue;
      const got = Math.min(wanted, count(s.has?.[part]));
      this.wishes[n] = i; this.missing[n++] = wanted - got; total += wanted; have += got;
    }
    this.nWishes = n;
    if (!total || !s.has || s.st === 'away') { this.filled = 0; this.pending = Infinity; return; }
    for (let i = 0; i < this.flavours.length; i++) {
      const f = this.flavours[i]; let ready = true;
      for (const gates of f.gates) {
        let open = false;
        for (const unlock of gates) if (!unlock || V.unlocked?.[unlock]) { open = true; break; }
        if (!open) { ready = false; break; }
      }
      if (ready) { this.flavoursNow[m++] = f.kind; mask |= 1 << i; }
    }
    const w = this.world, baked = s.st === 'toTable' || s.st === 'eat';
    const filled = Math.min(4, Math.floor(4 * have / total));
    if (!baked && !w.fresh && filled > this.filled && this.pending === Infinity && w.time < this.transferUntil) this.pending = this.transferUntil;
    if (w.time < this.pending && this.pending !== Infinity && !baked) return;
    this.pending = Infinity;
    if (filled > this.filled && !w.fresh && !baked) {
      this.kick = w.time;
      if (w.sees(this.x, this.lane.z, 1.1)) w.particles.burst('flour', this.x, CART_TOP[1] + 0.16, this.lane.z, 6, 1.5);
    }
    this.filled = filled;
    const key = filled * 32 + (filled ? mask : 0) + (baked ? 16 : 0);
    if (key === this.key) return;
    this.key = key;
    for (let i = 0; i < 4; i++) this.quarters[i] = i < filled && m ? this.flavoursNow[i % m] : null;
    const mesh = w.batches.giantPizza.mesh, old = mesh.geometry;
    mesh.geometry = giantPizza(this.quarters, baked); old.dispose(); clearKit();
  }
  cart(s) {
    const w = this.world, B = w.batches, x = this.x, z = this.lane.z;
    if (!w.sees(x, z, 2.2)) return;
    const { lift, tilt } = this, phase = (x - this.lane.start) / CART_WHEEL_R;
    B.cart.push(x, lift, z, 0, 0, tilt).anim(phase, this.rolling, 0, 0);
    for (const p of CART_WHEELS) B.cartWheel.push(x + p[0], p[1], z + p[2], 0, 0, -phase);
    const at = w.atlas.at, g = w.onGround, o = w.overlay, age = w.time - this.kick;
    if (this.nWishes && s.has && s.st !== 'away' && s.st !== 'eat') {
      const bounce = age < 0.58 ? Math.abs(Math.sin(age * 13)) * Math.exp(-age * 6) * 0.17 : 0;
      B.giantPizza.push(x, CART_TOP[1] + lift + bounce, z, Math.PI * 0.25, 0, tilt, 0.72);
    }
    this.wished = s.st === 'order' && this.nWishes > 0 && !!s.has && w.near < 0.3;   // drawn last of all: draw()
    if (s.st === 'bake' && w.near < 0.3) {
      const y = 1.94, progress = Number.isFinite(s.p) ? unit(s.p) : 0;
      o.push(at.puff, x, y, z, 0, 0, 1.29, 1.29, AMBER, 0.26, -1);
      o.push(at.badge, x, y, z, 0, 0, 1.15, 1.15, null, 0.84);
      o.push(at.hearth, x, y, z, 0, 0.02, 0.65, 0.64);
      if (progress) o.push(at.ring, x, y, z, 0, 0, 1.06, 1.06, AMBER, 1, 1 + progress);
    }
    if (s.st === 'toTable') {
      const hot = Math.max(0, 1 - (w.time - this.bakedAt) * 0.62);
      this.steam(x, 1.01, z, 0.7 + hot * 0.34, hot ? AMBER : MILK);
      if (hot) g.push(at.puff, x, CART_TOP[1] + 0.17, z, 0, 0, 2.3, 1.54, AMBER, 0.56 * hot, -1, UPRIGHT);
    }
    const bell = w.time - this.bellAt;
    if (s.st === 'order' && bell < 3) {
      const a = smooth(bell / 0.18) * smooth((3 - bell) / 0.65), r = 2.5 + bell * 0.88;
      o.push(at.bell, x, this.nWishes > 3 ? 4.48 : 3.72, z, 0, 0.34 + 0.05 * Math.sin(bell * 6), 1.10, 1.10, null, a, 0, Math.sin(bell * 8) * 0.11 * Math.exp(-bell * 0.6));
      g.push(at.marker, x, 0.077, z, 0, 0, r, r, CREAM, a * 0.56);
    }
  }
  // Above the guests' orders, whoever sits beside the lane: everybody has to be able to read it.
  draw() { if (this.wished) this.board(this.x, this.lane.z); }
  board(x, z) {
    const w = this.world, o = w.overlay, at = w.atlas.at, two = this.nWishes > 3;
    const n = two ? Math.ceil(this.nWishes / 2) : this.nWishes, gap = 0.75, width = 0.97 + n * gap, up = 0.34;   // up the screen, clear of bubbles in front
    const y = two ? 2.66 : 2.22;
    o.push(two ? at.feastBoardTall : at.feastBoard, x, y, z, 0, up, width, two ? 1.60 : 0.98);
    o.push(at.pizzaGigante, x, y, z, -width / 2 + 0.52, up, 0.76, 0.76);
    for (let i = 0; i < this.nWishes; i++) {
      const row = i < n ? 0 : 1, dx = -width / 2 + 1.21 + (i % n) * gap, dy = up + (two ? 0.33 - row * 0.64 : 0.07);
      const left = this.missing[i];
      o.push(at[PARTS[this.wishes[i]]], x, y, z, dx, dy, 0.61, 0.61, null, left ? 1 : 0.65);
      if (left) {
        o.push(at.badge, x, y, z, dx + 0.25, dy - 0.21, 0.43, 0.43);
        o.number(left, x, y, z, dx + 0.25, dy - 0.21, 0.37);
      } else o.push(at.done, x, y, z, dx + 0.25, dy - 0.21, 0.40, 0.40);
    }
  }
  arrows(V, way) {
    const w = this.world, { x, lane } = this, z = lane.z;
    if (!w.sees(x, z, 3)) return;
    let near = false;
    for (const id in V.players) if (nearer(V.players[id], x, z, lane.walk)) { near = true; break; }
    if (!near) for (const q of V.helpers || EMPTY) if (q?.role === 'puller' && !q.rest && nearer(q, x, z, lane.walk)) { near = true; break; }
    const g = w.onGround, at = w.atlas.at;
    g.push(at.cartRing, x, 0.073, z, 0, 0, lane.walk * 2, lane.walk * 2, near ? GREEN : CREAM, near ? 0.64 : 0.77);
    const t = w.time * 0.69, length = Math.abs((way < 0 ? lane.oven : lane.table) - x);
    for (let i = 0; i < 3; i++) {
      const f = (t + i / 3) % 1, step = 1.04 + f * 3.12;
      const alpha = smooth(f * 9) * smooth((1 - f) * 6) * (0.89 + 0.11 * Math.sin(w.time * 2.8));
      if (step > length + 0.85) continue;
      g.push(way < 0 ? at.goCartLeft : at.goCart, x + step * way, 0.081, z + 0.10, 0, 0, 1.05, 1.18, near ? null : CREAM, Math.min(1, alpha * (near ? 0.85 : 1.22)));
    }
  }
  table(s, p, dt) {
    const w = this.world, q = w.focus, a = w.time - this.cheerAt;
    if (!w.sees(s.x, s.z, 3.6) || w.inTheWay(s.x, s.z)) return;
    const grow = p.age < 1 ? 1 - Math.exp(-p.age * 6) * Math.cos(p.age * 13) : 1;
    const lift = q && q.z < s.z - 0.8 ? 2.4 * unit(3.6 - Math.abs(q.x - s.x)) * unit(1.7 - Math.abs(q.z - s.z + 1.7) * 0.66) : 0;
    this.vines += (lift - this.vines) * (w.fresh ? 1 : Math.min(1, dt * 14));
    w.batches.longTable.push(s.x, 0, s.z, 0, 0, 0, grow).anim(0, 0, 0, 0, 0, this.vines);
    if (this.st === 'eat' && this.nWishes && this.filled) {
      const h = a < 0.7 ? Math.abs(Math.sin(a * 8)) * Math.exp(-a * 4) * 0.24 : 0;
      w.batches.giantPizza.push(s.x + FEAST_PIZZA[0], FEAST_PIZZA[1] * grow + h, s.z + FEAST_PIZZA[2], PI * 0.25, 0, 0, 0.62 * grow);
    }
  }
  order(q, a, mood) {
    const w = this.world;
    if (!this.st || this.st === 'eat' || this.st === 'away' || this.orderFrame === w.frame || q.want.item !== 'pizzaGigante') return;
    this.orderFrame = w.frame;
    w.bubble(a, q.want, mood, 0, 2.04, false, this.s.x, this.s.z - 0.5, 1.69, true);
  }
  put(ev, V, who) {
    if (ev.to !== 'festa') return false;
    const f = this.get(V), w = this.world;
    if (!who || !f || !PARTS.includes(ev.item) || !count(f.need?.[ev.item])) return true;
    this.target.x = f.x;
    this.transferUntil = w.time + TO_CART.dur;
    w.flights.add(ev.item, who.x, who.y + who.hand, who.z, this.target, f.x, CART_TOP[1] + this.target.hand, this.lane.z, TO_CART);
    return true;
  }
  made(V, item) {
    const f = this.get(V);
    if (f && item === 'pizzaGigante') {
      const w = this.world; this.bakedAt = w.time;
      w.particles.burst('ember', f.x, 1.1, this.lane.z, 8, 1.5);
      w.particles.burst('glint', f.x, 1.2, this.lane.z, 5, 1.15, 0.14);
    }
    return true;
  }
  event(ev, V) {
    const f = this.get(V);
    if (ev.id !== 'festa' || !f) return;
    if (ev.e === 'bell') this.bellAt = this.world.time;
    else if (ev.e === 'feast') { this.cheer(V); this.coins(V, ev.amount); }
  }
  coins(V, amount) {
    const w = this.world, now = Number.isFinite(V.time) ? V.time : w.time;
    const n = Math.min(TO_PILE.length, Math.ceil(count(amount) / 6));
    if (!n || now - this.paidAt < 1 || !this.get(V)) return;
    this.paidAt = now;
    const s = this.s;
    for (let i = 0; i < n; i++) {
      w.flights.add('coin', s.x + FEAST_PIZZA[0] + (i - 2.5) * 0.21, FEAST_PIZZA[1] + 0.25, s.z + FEAST_PIZZA[2], null, s.pile.x, 0.3, s.pile.z, TO_PILE[i]);
    }
    if (n) w.piles.festa.hit = -0.50;
  }
  cheer(V) {
    const w = this.world; this.cheerAt = w.time;
    for (const q of V.guests || EMPTY) {
      if (q?.pool !== 'festa' || !Number.isFinite(q.x) || !Number.isFinite(q.z)) continue;
      const delay = count(q.seat) * 0.062;
      w.particles.burst('heart', q.x, 1.65, q.z, 2, 0.85, delay);
      w.particles.burst('confetti', q.x, 1.46, q.z, 4, 0.40, delay);
    }
  }
  guestHop(q, a) {
    const t = (this.age - 1.1 - a.seed * 0.7) * 1.25;
    const party = t > 0 && t < 26 && t % 4 < 1 ? 0.24 * Math.sin(PI * (t % 4)) * this.level : 0;
    const eat = q.pool === 'festa' ? (this.world.time - this.cheerAt - count(q.seat) * 0.062) * 1.8 : Infinity;
    return party + (eat > 0 && eat < 1 ? Math.sin(PI * eat) * 0.21 : 0);
  }
  steam(x, y, z, k, tint) {
    const w = this.world, g = w.onGround, at = w.atlas.at;
    for (let i = 0; i < 3; i++) {
      const t = (w.time * 0.58 + i / 3) % 1, size = (0.25 + t * 0.62) * k;
      g.push(at.puff, x + k * (i - 1) * 0.28 + Math.sin(t * 4) * 0.26, y + t * k, z, 0, 0, size, size, tint, smooth(t * 7) * (1 - t) * 0.65, 0, UPRIGHT);
    }
  }
  // Distant bulbs can project onto a face on the other side of the lane. Leave those halos out,
  // even if the bulb itself is closer to the camera. Name tags and bubbles draw over the whole layer.
  face(x, y, z) {
    const w = this.world, n = this.nFaces, m = w.vp.elements;
    if (n >= this.faces.length || !w.sees(x, z, 0.5, y)) return;
    const d = m[3] * x + m[7] * y + m[11] * z + m[15];
    this.faces[n] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / d;
    this.faces[n + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / d;
    this.nFaces = n + 2;
  }
  coversFace(x, y, z, r) {
    const w = this.world, m = w.vp.elements, d = m[3] * x + m[7] * y + m[11] * z + m[15];
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / d, py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / d;
    const rx = (r + 0.35) * 2 / w.viewW, ry = (r + 0.32) * 2 / w.viewH;
    for (let i = 0; i < this.nFaces; i += 2) if (Math.abs(px - this.faces[i]) < rx && Math.abs(py - this.faces[i + 1]) < ry) return true;
    return false;
  }
  lanterns(V) {
    const w = this.world;
    this.nFaces = 0;
    for (const id in V.players) { const q = V.players[id]; if (q) this.face(q.x, 0.92, q.z + 0.17); }
    for (const q of V.helpers || EMPTY) if (q) this.face(q.x, q.role === 'cashier' ? 2.17 : q.role === 'puller' ? 1.38 : 0.89, q.z + 0.15);
    for (const q of V.guests || EMPTY) if (q) this.face(q.x, q.st === 'walk' || q.st === 'leave' ? 1 : 1.24, q.z + 0.15);
    w.batches.lanternStrings.push(0, 0, 0);
    const g = w.onGround, at = w.atlas.at, strength = (this.permanent ? 0.21 : 0.10) + this.level * 0.58;
    for (let i = 0; i < LANTERN_BULBS.length; i++) {
      const p = LANTERN_BULBS[i]; if (!w.sees(p[0], p[2], 0.35, p[1])) continue;
      const size = (0.31 + this.level * 0.26) * (0.95 + Math.sin(w.time * 1.4 + i * 0.9) * 0.05);
      if (this.coversFace(p[0], p[1] - 0.02, p[2] + 0.065, size * 0.52)) continue;
      g.push(at.puff, p[0], p[1] - 0.02, p[2] + 0.065, 0, 0, size, size, i % 3 ? LEMON : PINK, strength, -1, UPRIGHT);
    }
  }
  twilight() {
    const w = this.world, g = w.onGround, at = w.atlas.at, t = w.time;
    const face = w.cfg.world.minZ - 0.97;
    for (let i = -1; i <= 1; i += 2) if (w.sees(i * 2.28, face, 1.2, 1.75)) {
      g.push(at.puff, i * 2.28, 1.75, face + 0.08, 0, 0, 2.08, 1.69, AMBER, this.level * 0.73, -1, UPRIGHT);
    }
    for (let i = 0; i < this.fireflies.length; i += 3) {
      const p = this.fireflies, seed = p[i + 1], x = p[i] + Math.sin(t * 0.77 + i) * 0.42, z = p[i + 2] + Math.cos(t + i) * 0.44;
      const y = 0.34 + seed * 1.12 + Math.sin(t * 1.26 + i * 2) * 0.19;
      if (!w.sees(x, z, 0.2, y)) continue;
      const a = smooth(0.76 + Math.sin(t * (1.7 + seed) + i) * 0.5) * this.level, s = 0.16 + 0.13 * seed;
      g.push(at.firefly, x, y, z, 0, 0, s, s, seed > 0.6 ? GREEN : LEMON, a * 0.98, -1, UPRIGHT);
    }
  }
  finale(s) {
    const age = this.age;
    if (age < 0.25 || age >= DAY_AGAIN) return;
    const w = this.world, g = w.onGround, at = w.atlas.at, glow = smooth((age - 0.25) / 1.75) * smooth((DAY_AGAIN - age) / 2.4);
    const y = FORNO_MOUTH[1] - 0.14, z = s.z + FORNO_MOUTH[2] + 0.25;
    g.push(at.puff, s.x, y, z, 0, 0, 1.76, 1.26, AMBER, 0.81 * glow, -1, UPRIGHT);
    g.push(at.puff, s.x, y - 0.07, z + 0.53, 0, 0, 3.64, 2.45, AMBER, 0.48 * glow, -1);
    for (let i = 0; i < 3; i++) {
      const t = ((age - 0.25) * 0.32 + i / 3) % 1, r = 0.28 + t * 0.90;
      g.push(at.heartSmoke, s.x + Math.sin(t * 4 + i) * t * 0.51, 2.22 + t * 2.09, s.z - 0.28 + t * 0.21,
        0, 0, r, r, i % 2 ? ROSE : MILK, glow * smooth(t * 6) * smooth((1 - t) * 2) * 0.79, 0, UPRIGHT);
    }
    if (age < 0.8 || age >= NIGHT + 0.75) return;
    const enter = smooth((age - 0.8) / 2.9), k = enter * smooth((NIGHT + 0.75 - age) / 1.65);
    const bounce = Math.sin(enter * PI) * 0.35 + Math.sin(age * 1.83) * 0.075 * enter;
    const pad = w.cfg.unlocks.forno.pad, atZ = z + (pad.z + 1.30 - z) * enter;
    g.push(at.puff, pad.x, 0.093, atZ, 0, 0, 4.6 * k, 3.09 * k, SHADE, 0.39 * k);
    g.push(at.puff, pad.x, 0.098, atZ, 0, 0, 4.85 * k, 3.75 * k, AMBER, 0.52 * k, -1);
    w.batches.endingPizza.push(s.x, y - 0.22 * enter + bounce, atZ, age * 0.31, -0.05 * enter, Math.sin(age * 1.05) * 0.035, 2.2 * k);
  }
  light(e) {
    const w = this.world, s = w.spec;
    w.look.dusk.value = e; w.sunLow(s.low + (1 - s.low) * e);
    w.scene.background.set(s.sky).lerp(EVE.sky, e); w.scene.fog.color.copy(w.scene.background);
    w.sun.color.set(s.sunColor).lerp(EVE.sun, e); w.sun.intensity = s.sunIntensity - e * 1.35;
    w.skyLight.color.set(s.skyColor).lerp(EVE.skyColor, e); w.skyLight.groundColor.set(s.grounds).lerp(EVE.ground, e); w.skyLight.intensity = s.skyIntensity - e * 1.03;
  }
}
