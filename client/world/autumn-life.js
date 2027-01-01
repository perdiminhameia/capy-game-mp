// The moving parts of the farm kitchen. Like BeachLife, one per visit, with temporary geometry only on construction steps.
import * as THREE from 'three';
import { padPieces } from '/shared/config.js';
import { clearKit, shadowParts } from './kit.js';
import { BENCH_BOARD, OVEN_SPOTS, benchTopping } from './autumn-counters.js';
import { forno, FORNO_MOUTH, TABLE_PIZZA, TUB_SEATS } from './autumn-stations.js';
import { UPRIGHT } from './sprites.js';
import { AutumnFeast } from './autumn-feast.js';

const EMPTY = Object.freeze({}), NONE = Object.freeze([]), NOOP = () => {}, FORNO_LAST = 22;
const WARM = [1, 0.52, 0.15], CLAY = [0.86, 0.49, 0.30], SMOKE = [0.92, 0.86, 0.80], GRAPE = [0.75, 0.28, 0.76];
const TOPPING = { banana: 'benchBanana', calabresa: 'benchCalabresa', cebola: 'benchCebola' };
const DOUGH = 'massa', CHEESE = 'mussarela', TOMATO = 'tomate';
const own = (o, id) => (o && typeof id === 'string' && Object.hasOwn(o, id) ? o[id] : undefined);
const index = (n, len) => Math.max(0, Math.min(len - 1, n));
const bounce = (t) => 1 - Math.exp(-9 * t) * Math.cos(17 * t);
const TO_TABLE = { dur: 0.4, arc: 0.95, kind: 'serve' }, TO_TRAY = { dur: 0.33, arc: 0.36, kind: 'put' };
const OVEN_STOCK = [OVEN_SPOTS.in, OVEN_SPOTS.out];

// Compact rows on the pale trays, not the taller pile layout of Spring.
export function autumnInSlot(i, into) {
  i = index(i, 6); into[0] = -0.53 + (i % 2 ? 0.137 : -0.137); into[1] = 0.65; into[2] = 0.54 - (i >> 1) * 0.26; return into;
}
export function autumnOutSlot(i, into) {
  i = index(i, 4); into[0] = 0.53 + (i % 2 ? 0.154 : -0.154); into[1] = 0.64; into[2] = 0.53 - (i >> 1) * 0.34; return into;
}

// Bath water sits inside an oval barrel. A quiet copper reflection joins the turquoise at the edges.
export function autumnWater(time, dusk) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uDusk: dusk }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vP; varying vec2 vW;
      void main() { vP = position.xz; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uDusk; varying vec2 vP, vW;
      float ripple(float x) {
        float d = length(vP - vec2(x, -.53));
        return smoothstep(.82, 1., sin(d * 14. - uTime * 2.5)) * (1. - smoothstep(.25, .77, d));
      }
      void main() {
        float edge = length((vP + vec2(0., .30)) / vec2(1.70, 1.125));
        vec2 p = vW * 2.5; float t = uTime * .52;
        p += .48 * vec2(sin(p.y * 1.34 + t), cos(p.x * 1.14 - t));
        float lines = 1. - smoothstep(.02, .20, abs(sin(p.x + sin(p.y * 1.4 + t)) * sin(p.y * 1.1 + cos(p.x * 1.2 - t))));
        vec3 c = mix(vec3(.08, .49, .48), vec3(.37, .71, .58), smoothstep(.42, 1.04, edge));
        float rims = (ripple(-1.03) + ripple(0.) + ripple(1.03)) * .18 + smoothstep(.95, 1.0, edge) * .27;
        c = mix(c, vec3(.87, .96, .77), clamp(lines * .27 + rims, 0., .75));
        gl_FragColor = vec4(mix(c, c * vec3(1.15, .79, .73), uDusk * .72), .91);
        #include <colorspace_fragment>
      }`,
  });
}

// A smaller, warmer puff than Spring's tall steam cloud; one material for both baths and the pot.
export function autumnSteam(time, dusk) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uDusk: dusk }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 iSeed; uniform float uTime; varying vec2 vUv; varying float vA;
      void main() {
        float t = fract(uTime * (.19 + iSeed.w * .05) + iSeed.w * 7.31);
        vec3 p = iSeed.xyz + vec3(sin(uTime * .9 + iSeed.w * 40.) * .32 * t, t * 1.29, 0.);
        vec4 m = viewMatrix * vec4(p, 1.); m.xy += position.xy * (.46 + t * .93);
        vUv = position.xy; vA = smoothstep(0., .25, t) * (1. - t); gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: `uniform float uDusk; varying vec2 vUv; varying float vA;
      void main() {
        float d = 1. - length(vUv) * 2.; if (d <= 0.) discard;
        gl_FragColor = vec4(1., .975 - .08 * uDusk, .91 - .14 * uDusk, d * d * (3. - 2. * d) * vA * (.84 + .65 * uDusk));
      }`,
  });
}

export class AutumnLife {
  constructor(world, add) {
    this.world = world;
    this.feast = new AutumnFeast(world, add); this.gazeTarget = this.feast.gazeTarget;
    for (const id in TOPPING) add(TOPPING[id], benchTopping(id), 8, { cast: false });
    const cfg = world.cfg, recipes = cfg.recipes || EMPTY, keys = Object.keys(recipes);
    this.commonParts = (recipes[keys[0]]?.parts || NONE).filter((part) => keys.every((id) => recipes[id]?.parts?.includes(part)));
    this.tableById = Object.create(null); this.tables = []; this.tubs = []; this.pots = [];
    for (const id of world.stationIds) {
      const s = cfg.stations[id];
      if (s.type === 'feast') continue;
      if (s.group) {
        const table = { s, group: null, item: null, happy: false, ready: 0, orderFrame: -1 };
        this.tableById[id] = table; this.tables.push(table);
      } else if (s.type === 'pool') this.tubs.push(s);
      else if (s.model === 'pot') this.pots.push(id);
    }
    this.ending = cfg.stations[cfg.ending]; this.box = cfg.unlocks[cfg.ending]; this.nShares = Object.keys(this.box?.fills || EMPTY).length;
    this.savings = { place: 'autumn', pads: Object.create(null), unlocked: EMPTY };
    this.previewForno = -1; // Gallery only: the Taste's live savings do not visit every sculpted slice.
    this.reset();
  }
  reset() {
    this.fornoOpen = false; this.fornoStep = -1; this.fornoAge = 2; this.feast.reset();
    for (const table of this.tables) { table.group = table.item = null; table.happy = false; table.ready = 0; table.orderFrame = -1; }
    this.world.daylight();
  }
  update(V, dt, here) {
    if (here) { this.fornoUpdate(V, dt); this.tableUpdate(V); }
    this.feast.update(V, dt, here);
  }
  draw() { this.feast.draw(); }
  gaze(dt, V) { return this.feast.gaze(V); }
  celebrate(V) { return this.feast.celebrate(V); }

  // All the puffs use the existing steam draw call, including the working pot.
  steams(V) {
    const w = this.world, data = w.seeds.array; let n = 0;
    for (const s of this.tubs) {
      if ((s.unlock && !V.unlocked?.[s.unlock]) || !w.sees(s.x, s.z, 3)) continue;
      for (let i = 0; i < TUB_SEATS.length + 1; i++) {
        data[n++] = s.x + (i - 1.5) * 0.72; data[n++] = 0.66; data[n++] = s.z + (i % 2 ? 0.56 : 0.10);
        data[n++] = (i * 0.143 + s.x * 0.117 + s.z * 0.17) % 1;
      }
    }
    for (const id of this.pots) {
      const p = w.places[id], s = w.cfg.stations[id]; if (!p.open || p.work < 0.4 || !own(V.machines, id) || !w.sees(s.x, s.z, 2)) continue;
      for (let i = 0; i < 3; i++) {
        data[n++] = s.x + (i - 1) * 0.11; data[n++] = 1.22; data[n++] = s.z - 0.44; data[n++] = 0.19 + i * 0.28;
      }
    }
    w.steam.geometry.instanceCount = n / 4; w.seeds.needsUpdate = true;
  }
  source(model, s, grow) {
    if (model === 'smokehouse') this.smoke(s.x - 0.66 * grow, 2.25 * grow, s.z - 0.57 * grow, 0.66 * grow);
  }
  working(model, s) {
    if (model !== 'press') return;
    const w = this.world, p = (w.time * 3.2) % 1, z = s.z - 0.13 + p * 0.08;
    w.onGround.push(w.atlas.at.puff, s.x + 0.23, 0.74 - p * 0.17, z, 0, 0, 0.095, 0.19, GRAPE, 0.85, 0, UPRIGHT);
  }

  // The order lives with the group, not with the position of its spokesperson.
  tableUpdate(V) {
    for (const table of this.tables) table.happy = false;
    const guests = V.guests || NONE;
    for (let i = 0; i < guests.length; i++) {
      const q = guests[i], table = q && own(this.tableById, q.pool); if (!table || typeof q.group !== 'string') continue;
      if (q.st === 'wait' && own(this.world.cfg.recipes, q.want?.item)) {
        table.group = q.group; table.item = q.want.item; table.ready = 0;
      } else if (q.st === 'happy') {
        if (q.group !== table.group && own(this.world.cfg.recipes, q.ate)) { table.group = q.group; table.item = q.ate; table.ready = 0; }
        if (q.group === table.group) table.happy = true;
      }
    }
  }
  table(V, id, see, grow) {
    const w = this.world, p = this.tableById[id];
    if (!see || !p?.happy || !p.item || w.time < p.ready) return;
    const s = p.s, age = w.time - p.ready, k = p.ready > 0 && age < 0.45 ? bounce(age + 0.06) : 1;
    w.batches[p.item]?.push(s.x + TABLE_PIZZA[0], TABLE_PIZZA[1] * grow, s.z + TABLE_PIZZA[2] * grow, 0.4, 0, 0, 1.35 * k);
  }
  tableOrder(q, a, mood) {
    if (q.pool === 'festa') { this.feast.order(q, a, mood); return; }
    const w = this.world, p = own(this.tableById, q.pool); if (!p || p.orderFrame === w.frame || typeof q.group !== 'string' || !own(w.cfg.recipes, q.want.item)) return;
    p.orderFrame = w.frame;
    w.bubble(a, q.want, mood, 0, 1.81, false, p.s.x, p.s.z - 0.85, 1.54, true);
  }
  serve(item, q, who, x, z) {
    const w = this.world, p = q && own(this.tableById, q.pool); if (!p || !own(w.cfg.recipes, item)) return false;
    const s = p.s, tx = s.x + TABLE_PIZZA[0], ty = TABLE_PIZZA[1], tz = s.z + TABLE_PIZZA[2];
    p.group = q.group; p.item = item; p.ready = w.time + TO_TABLE.dur;
    w.flights.add(item, who?.x ?? x, who ? who.y + who.hand : 1.4, who?.z ?? z, null, tx, ty, tz, TO_TABLE);
    return true;
  }

  // The countertop pizza lies flat: the dough is pressed down and the other goods become little dabs and slices.
  bench(V, id, s, p, grow) {
    const b = own(V.benches, id); if (!b) { p.finished = null; return; }
    const w = this.world, B = w.batches, [x, base, z] = BENCH_BOARD;
    const atX = s.x + x * grow, atY = base * grow, atZ = s.z + z * grow;
    if (own(w.goods, b.out)) {
      if (p.finished !== b.out) { p.finished = b.out; p.hit = w.fresh ? 9 : 0; }
      const age = p.hit, lift = age < 0.52 ? Math.abs(Math.sin(age * 15)) * Math.exp(-age * 6) * 0.15 : 0;
      B[b.out].push(atX, atY + lift, atZ, age < 0.52 ? lift * 1.4 : 0, 0, 0, 1.34 * grow);
      return;
    }
    p.finished = null;
    const have = Array.isArray(b.has) ? b.has : NONE, dough = have.includes(DOUGH);
    if (dough) B[DOUGH].push(atX, atY, atZ, 0, 0, 0, 1.58 * grow, 0.35 * grow, 1.58 * grow);
    for (let i = 0; i < have.length; i++) {
      const item = have[i]; if (item === DOUGH || !own(w.goods, item)) continue;
      const y = atY + (dough ? 0.05 * grow : 0);
      if (item === CHEESE) {
        for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2; B[item].push(atX + Math.cos(a) * 0.12 * grow, y, atZ + Math.sin(a) * 0.12 * grow, a, 0, 0, 0.48 * grow, 0.105 * grow, 0.48 * grow); }
      } else if (item === TOMATO) {
        for (let j = 0; j < 3; j++) { const a = 0.65 + j * Math.PI * 2 / 3; B[item].push(atX + Math.cos(a) * 0.153 * grow, y + 0.025, atZ + Math.sin(a) * 0.153 * grow, a, 0, 0, 0.36 * grow, 0.117 * grow, 0.36 * grow); }
      } else if (own(TOPPING, item)) {
        const offset = item === 'cebola' ? 0.63 : item === 'calabresa' ? -0.21 : 0.38;
        for (let j = 0; j < 4; j++) {
          const a = offset + j * Math.PI / 2, r = item === 'cebola' ? 0.121 : 0.193;
          B[TOPPING[item]].push(atX + Math.cos(a) * r * grow, y + 0.031 * grow, atZ + Math.sin(a) * r * grow, -a, 0, 0, 0.9 * grow);
        }
      }
    }
    if (w.near > 0.3) return;
    const aim = own(w.cfg.recipes, b.for), parts = aim?.parts || this.commonParts;
    if (!parts.length) return;
    const o = w.overlay, at = w.atlas.at, two = parts.length > 3, by = (two ? 1.78 : 1.55) * grow, bz = s.z - 0.47 * grow;
    const cols = two ? 2 : parts.length, target = aim ? 0.64 : 0, gap = (two ? 0.59 : 0.43) * grow;
    const width = cols * gap + (target + 0.22) * grow, start = (target * grow - (cols - 1) * gap) / 2;
    o.push(two ? at.benchBoardTall : at.recipeBoard, s.x, by, bz, 0, 0, width, (two ? 1.16 : 0.63) * grow);
    if (aim && own(at, b.for)) o.push(at[b.for], s.x, by, bz, -width / 2 + 0.36 * grow, 0, 0.58 * grow, 0.58 * grow);
    for (let i = 0; i < parts.length; i++) {
      const icon = own(at, parts[i]); if (!icon) continue;
      const done = have.includes(parts[i]), dx = start + (i % cols) * gap, dy = two ? (i < cols ? 0.26 : -0.25) * grow : 0;
      o.push(icon, s.x, by, bz, dx, dy, 0.49 * grow, 0.49 * grow, null, done ? 1 : 0.40);
      if (done) o.push(at.done, s.x, by, bz, dx + 0.17 * grow, dy - 0.17 * grow, 0.23 * grow, 0.23 * grow);
    }
  }

  oven(V, id, s, p, grow) {
    const w = this.world, m = own(V.ovens, id);
    const incoming = Array.isArray(m?.in) ? m.in : NONE, outgoing = Array.isArray(m?.out) ? m.out : NONE;
    const busy = incoming.length > 0 && outgoing.length < s.maxOut;
    const heat = this.feast.heat;
    this.hearth(s.x, 0.81 * grow, s.z + OVEN_SPOTS.mouth[2] * grow, grow, heat ? 1 + heat * 1.1 : busy ? 1 : 0.22);
    if (heat) w.onGround.push(w.atlas.at.puff, s.x, 0.86 * grow, s.z + 0.77 * grow, 0, 0, 1.54 * grow, 1.17 * grow, WARM, 0.67 * heat, -1, UPRIGHT);
    if (busy || heat) this.smoke(s.x, 1.78 * grow, s.z - 0.30 * grow, grow);
    if (!m) return;
    for (let side = 0; side < 2; side++) {
      const list = side ? outgoing : incoming, spots = OVEN_STOCK[side];
      for (let i = 0; i < Math.min(spots.length, list.length); i++) {
        const item = list[i], a = spots[i]; if (!own(w.goods, item)) continue;
        if (side && p.baking === item && p.hit < TO_TRAY.dur && i === list.length - 1) continue;
        const k = i > 1 ? 1.27 : 1.33;
        w.batches[item].push(s.x + a[0] * grow, a[1] * grow, s.z + a[2] * grow, (i % 2) * 0.18, 0, 0, k * grow);
      }
    }
    w.count(incoming.length, s.x - 0.84, 0.34, s.z + 0.90, busy ? m.p : 0);
    w.count(outgoing.length, s.x + 0.84, 0.34, s.z + 0.90, 0);
  }
  hearth(x, y, z, k, heat) {
    const w = this.world, g = w.onGround, at = w.atlas.at, t = w.time, pulse = 0.91 + 0.09 * Math.sin(t * 13 + x) + 0.035 * Math.sin(t * 29);
    g.push(at.puff, x, y, z + 0.04, 0, 0, (0.72 + heat * 0.29) * k, 0.59 * k, WARM, (0.38 + 0.42 * heat) * pulse, -1, UPRIGHT);
    g.push(at.hearth, x, y, z, 0, 0.03 * k, 0.64 * k, (0.33 + 0.19 * heat) * pulse * k, null, 0.68 + 0.30 * heat, 0, UPRIGHT);
  }
  smoke(x, y, z, k) {
    const w = this.world, at = w.atlas.at;
    for (let i = 0; i < 3; i++) {
      const t = (w.time * 0.67 + i / 3) % 1, size = (0.16 + t * 0.46) * k;
      w.onGround.push(at.puff, x + Math.sin(t * 3.5) * 0.6 * t * k, y + t * 0.82 * k, z, 0, 0, size, size, SMOKE, Math.min(t * 6, 1 - t) * 0.64, 0, UPRIGHT);
    }
  }

  // Position for a stock transfer event. Events arrive with the post-transfer arrays.
  kitchenSlot(V, id, s, input, slot, item) {
    let a;
    if (s.type === 'bench') {
      const part = input && item !== DOUGH, i = own(V.benches, id)?.has?.indexOf?.(item) ?? -1;
      slot[0] = s.x + BENCH_BOARD[0] + (part ? Math.cos(i * 4) * 0.12 : 0);
      slot[1] = BENCH_BOARD[1] + (part ? 0.09 : 0); slot[2] = s.z + BENCH_BOARD[2] + (part ? Math.sin(i * 4) * 0.12 : 0); return true;
    }
    if (s.type === 'oven') {
      const m = own(V.ovens, id), list = input ? m?.in : m?.out, spots = input ? OVEN_SPOTS.in : OVEN_SPOTS.out;
      a = spots[index((Array.isArray(list) ? list.length : 1) - (input ? 1 : 0), spots.length)];
    } else if (s.type === 'machine') {
      const m = own(V.machines, id);
      if (input) autumnInSlot((m?.in || 1) - 1, slot); else autumnOutSlot(m?.out || 0, slot);
      a = slot;
    } else return false;
    slot[0] = s.x + a[0]; slot[1] = a[1]; slot[2] = s.z + a[2]; return true;
  }
  made(V, id, s, item) {
    if (s.type === 'feast') return this.feast.made(V, item);
    if (s.type !== 'bench' && s.type !== 'oven') return false;
    if (!own(this.world.goods, item)) return true;
    const w = this.world;
    if (s.type === 'bench') {
      w.particles.burst('flour', s.x + BENCH_BOARD[0], BENCH_BOARD[1] + 0.04, s.z + BENCH_BOARD[2], 4); return true;
    }
    const list = own(V.ovens, id)?.out, p = w.places[id], a = OVEN_SPOTS.out[index((Array.isArray(list) ? list.length : 1) - 1, OVEN_SPOTS.out.length)];
    p.baking = item;
    w.flights.add(item, s.x, OVEN_SPOTS.mouth[1], s.z + OVEN_SPOTS.mouth[2], null, s.x + a[0], a[1], s.z + a[2], TO_TRAY);
    w.particles.burst('ember', s.x, OVEN_SPOTS.mouth[1], s.z + OVEN_SPOTS.mouth[2], 3); return true;
  }

  // The final sculpt is more detailed than the savings schedule: each full share lifts one slice of it.
  fornoUpdate(V, dt) {
    if (!this.ending || !this.box || !this.nShares) return;
    const w = this.world, q = this.savings, id = w.cfg.ending, before = this.fornoStep;
    q.unlocked = V.unlocked || EMPTY;
    const paid = own(V.pads, id); q.pads[id] = Number.isFinite(paid) ? Math.max(0, paid) : 0;
    this.fornoOpen = !!own(q.unlocked, id);
    if (!this.fornoOpen) {
      this.fornoOpen = true;
      for (const key of this.box.after) if (!own(q.unlocked, key)) { this.fornoOpen = false; break; }
    }
    if (!this.fornoOpen) { this.fornoStep = -1; return; }
    const wanted = this.previewForno >= 0 ? this.previewForno : own(q.unlocked, id) ? FORNO_LAST : Math.round(padPieces(q, id) * (FORNO_LAST - 1) / this.nShares);
    const n = !w.fresh && before >= 0 && this.fornoAge < 0.68 ? before : wanted;
    if (n !== before || w.fresh) {
      const animate = before >= 0 && n > before && !w.fresh;
      this.fornoAge = animate ? 0 : 2;
      this.fornoGeometry(w.batches.forno, forno(0, animate ? before : n, n === 0));
      if (animate) this.fornoGeometry(w.batches.fornoPiece, forno(before, n, false, false));
      this.fornoStep = n; clearKit();
    }
    const age = this.fornoAge;
    this.fornoAge = Math.min(2, age + dt);
    if (age < 0.68 && this.fornoAge >= 0.68) { this.fornoGeometry(w.batches.forno, forno(0, n)); clearKit(); }
  }
  fornoGeometry(batch, geometry) {
    const mesh = batch.mesh, old = mesh.geometry;
    geometry.setAttribute('iAnim', old.getAttribute('iAnim')); geometry.setAttribute('iMisc', old.getAttribute('iMisc'));
    mesh.geometry = geometry; old.dispose();
    mesh.castShadow = geometry.userData.casting > 0; shadowParts(mesh, NOOP);
  }
  forno(s, dt) {
    if (!this.fornoOpen) return;
    const w = this.world, B = w.batches, age = this.fornoAge;
    const e = this.feast.level, open = this.fornoStep === FORNO_LAST && age >= 0.68;
    B.forno.push(s.x, 0, s.z).anim(open ? e * 0.52 : 0, 0, 0, 0);
    if (age < 0.68) {
      const t = age / 0.68, y = -0.99 * (1 - t) ** 3 + Math.sin(t * Math.PI * 3) * Math.exp(-t * 4.8) * 0.18;
      B.fornoPiece.push(s.x, y, s.z).anim(0, 0, 0, 0);
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4, r = 0.42 + t * (0.67 + i % 3 * 0.24), size = 0.28 + t * 0.38;
        w.onGround.push(w.atlas.at.puff, s.x + Math.sin(a) * r, 0.12 + t * 0.32, s.z + Math.cos(a) * r, 0, 0, size, size * 0.73, CLAY, (1 - t) * 0.72, 0, UPRIGHT);
      }
    } else if (this.fornoStep === FORNO_LAST) {
      const x = s.x + FORNO_MOUTH[0], y = FORNO_MOUTH[1] - 0.10, z = s.z + FORNO_MOUTH[2] + 0.045;
      this.hearth(x, y - e * 0.052, z + e * 0.15, 1 + e * 0.4, 0.34 + e * 0.95);
      if (Math.random() < dt * (e > 0 ? 4 : 0.85)) w.particles.burst('ember', x, y, z, 1);
      this.feast.finale(s);
    }
  }
}
