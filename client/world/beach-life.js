// What moves at the beach's second half: the truck, the net, the parasols with their marks, the castle going up and the
// ending at sunset. One per visit of the beach; World calls it from its own frame. Nothing is allocated per frame.
import * as THREE from 'three';
import { SHADE, PLAYER_RADIUS } from '/shared/config.js';
import { distanceTo } from '/shared/move.js';
import { Batch } from './kit.js';
import { MOVING_MODELS, SHRIMP, parasolGeometry } from './beach-things.js';
import { Fireworks } from './fireworks.js';

const PARASOLS = [[0xf2604a, 0xfff1d6], [0x2aa6b4, 0xfff1d6], [0xf3a934, 0xfff6dc]];
const DAY = { sun: new THREE.Color(0xffe9cb), sky: new THREE.Color(0xfdf6ee) };
const EVE = { sun: new THREE.Color(0xff9a2e), sky: new THREE.Color(0x9c8ae6), ground: new THREE.Color(0x6e4478), air: new THREE.Color(0xf29a76) };
const SHADOW = [0.16, 0.12, 0.34], PULSE = [1, 0.86, 0.25], CALM = [0.55, 0.95, 0.45];
const DUSK = 20;                                       // seconds of sunset after the ending
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const own = (table, id) => (table && typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : undefined);

export class BeachLife {
  constructor(world) {
    this.world = world; const { cfg, land, look } = world;
    this.wheels = new Batch(land, MOVING_MODELS.wheel(), look, 4); this.bays = new Batch(land, MOVING_MODELS.bay(), look, 1, { cast: false });
    this.shades = []; this.byPool = Object.create(null); this.truckId = null;
    for (const id in cfg.stations) {
      const s = cfg.stations[id]; if (s.type === 'truck') this.truckId = id; if (!s.shade) continue;
      const mesh = new THREE.Mesh(parasolGeometry(PARASOLS[this.shades.length % PARASOLS.length]), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true }));
      mesh.receiveShadow = false; mesh.visible = false; land.add(mesh);
      const p = { id, s, mesh, back: s.z - s.solid.d / 2, x: 0, mark: 0, ok: true, known: false, faded: 1, age: 9 };
      this.shades.push(p); this.byPool[id] = p;
    }
    this.fireworks = new Fireworks(land, world.atlas);
    this.busy = { x: 0, t: 0 };
    this.reset();
  }
  reset() {
    this.fireworks.clear(); for (const p of this.shades) { p.known = false; p.faded = 1; }
    this.truckX = null; this.spin = 0; this.road = 0; this.honking = 0; this.evening = 0; this.level = 0; this.next = 0.2; this.shot = 0; this.later = 8;
    this.light(0);
  }

  // ---- the frame --------------------------------------------------------------------------------------------------
  update(V, dt, here) {
    this.wheels.begin(); this.bays.begin();
    for (let i = 0; i < this.shades.length; i++) {
      const p = this.shades[i], q = here ? own(V.shades, p.id) : undefined; p.mesh.visible = false;
      if (!q || !Number.isFinite(q.x)) { p.known = false; continue; }
      const max = p.s.solid.w / 2, x = clamp(q.x, -max, max), mark = clamp(Number.isFinite(q.mark) ? q.mark : x, -max, max);
      if (!p.known) { p.x = x; p.mark = mark; p.known = true; }
      // snapshots come 12 times a second: the parasol and its mark glide between them
      const was = p.x, k = 1 - Math.exp(-dt * 10); p.x += (x - p.x) * k; p.mark += (mark - p.mark) * k; p.ok = q.ok !== false;
      if (Math.abs(p.x - was) > dt * 0.15 && Math.random() < dt * 9) this.world.particles.burst('sand', p.s.x + p.x, 0.08, p.back, 1);
    }
    this.sunset(V, dt, here);
  }
  draw(dt) { this.wheels.end(); this.bays.end(); this.fireworks.update(dt); }

  // ---- shade ------------------------------------------------------------------------------------------------------
  // Does somebody at (x, z) stand where the parasol can be pushed from?
  pushes(x, z) {
    for (let i = 0; i < this.shades.length; i++) {
      const p = this.shades[i]; if (!p.known || !p.mesh.visible || z > p.back + 0.05) continue;
      if (Math.hypot(x - p.s.x - p.x, z - p.back) <= SHADE.reach + PLAYER_RADIUS * 0.5) return true;
    }
    return false;
  }
  // Is anybody in the part of the picture the canopy covers? 2: a player, 1: a helper, 0: nobody.
  hidden(V, p) {
    const x = p.s.x + p.x;
    for (const id in V.players) { const q = V.players[id]; if (q && Math.abs(q.x - x) < 1.6 && q.z < p.back + 0.2 && q.z > p.back - 2.8) return 2; }
    for (let i = 0; i < V.helpers.length; i++) { const q = V.helpers[i]; if (q && Math.abs(q.x - x) < 1.6 && q.z < p.back + 0.2 && q.z > p.back - 2.8) return 1; }
    return 0;
  }
  // The deck with its loungers is drawn by World; here the parasol, its shadow, the mark and what tells ok from not ok.
  chairs(V, id, see, grow, dt) {
    const p = own(this.byPool, id); if (!p || !p.known || !see) return;
    const w = this.world, s = p.s, at = w.atlas.at, g = w.onGround, o = w.overlay, t = w.time, x = s.x + p.x, close = w.near > 0.3;
    // see through the canopy when somebody is behind it, and a little while it is being sought
    const behind = this.hidden(V, p), want = behind === 2 ? 0.42 : behind ? 0.66 : p.ok ? 1 : 0.72; p.faded = w.fresh ? want : p.faded + (want - p.faded) * Math.min(1, dt * 7);
    p.mesh.visible = true; p.mesh.position.set(x, 0, p.back + 0.04); p.mesh.scale.setScalar(grow); p.mesh.material.opacity = p.faded; p.mesh.material.depthWrite = p.faded > 0.95;
    p.mesh.rotation.z = p.ok ? Math.sin(t * 1.3 + s.z) * 0.012 : Math.sin(t * 3 + s.z) * 0.022;
    g.push(at.shadeDisc, x, 0.72, s.z + 0.42, 0, 0, 2.55 * grow, 1.85 * grow, SHADOW, 0.34);
    if (close) return;
    const mx = s.x + p.mark, mz = p.back - 0.85, beat = 1 + Math.sin(t * (p.ok ? 2 : 6)) * (p.ok ? 0.03 : 0.09);
    g.push(at.marker, mx, 0.05, mz, 0, 0, 1.9 * beat, 1.9 * beat, p.ok ? CALM : PULSE, 1);
    g.push(p.ok ? at.shadeOk : at.shadeMark, mx, 0.06, mz, 0, 0, 1.3 * beat, 1.3 * beat);
    if (p.ok) { o.push(at.done, mx, 0.1, mz, 0, 0, 0.34, 0.34); return; }
    const gap = mx - x, way = Math.sign(gap);
    // a floating sun over the mark, and chevrons that run from the parasol's foot towards it
    const bob = Math.abs(Math.sin(t * 4)) * 0.14;
    o.push(at.pin, mx, 0.62 + bob, mz, 0, 0, 0.62, 0.62);
    for (let i = 0; i * 0.42 + 0.8 < Math.abs(gap) + 0.2 && i < 5; i++) {
      const step = (i + (t * 1.8) % 1) * 0.42 + 0.3; if (step > Math.abs(gap) - 0.45) break;
      g.push(at.chevron, x + way * step, 0.07, mz + 0.1, 0, 0, 0.42, 0.42, null, 0.95, 0, way > 0 ? 0 : Math.PI);
    }
    for (let i = 0; i < s.seats.length; i++) {
      const sx = s.x + s.seats[i][0], k = 1 + Math.sin(t * 5 + i * 2) * 0.08;
      o.push(at.sun, sx - 0.5, 1.02, s.z, 0, 0, 0.48 * k, 0.48 * k);
    }
    for (let i = 0; i < V.guests.length; i++) {
      const q = V.guests[i]; if (!q || q.pool !== id || q.st !== 'wait') continue;
      const phase = (t * 1.3 + i * 0.37) % 1;
      o.push(at.drop, q.x + 0.42, 1.28 - phase * 0.28, q.z + 0.1, 0, 0, 0.27, 0.27, null, Math.min(1, (1 - phase) * 2.5));
    }
  }

  // ---- truck ------------------------------------------------------------------------------------------------------
  truck(V, id, s, grow, dt) {
    const w = this.world; this.bays.push(s.x, 0, s.z, 0, 0, 0, grow);
    const q = own(V.movers, id); if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z)) { this.truckX = null; return; }
    // it only ever drives west, from x = `from` to -`from`, and the model is made for that side
    const ry = -Math.PI / 2, sin = -1, cos = 0;
    const moved = this.truckX === null || Math.abs(q.x - this.truckX) > 2 ? 0 : q.x - this.truckX; this.truckX = q.x;
    this.road += Math.abs(moved); this.spin = (this.spin + (moved * sin) / 0.31) % 6.28319;
    if ((q.here !== true && !q.moving) || !w.sees(q.x, q.z, 3.4) || w.inTheWay(q.x, q.z)) return;   // away: only its painted place
    const y = q.moving ? Math.abs(Math.sin(this.road * 3.4)) * 0.05 : 0, honk = this.honking > 0 ? Math.abs(Math.sin(this.honking * 16)) * 0.04 : 0;
    w.batches.truck.push(q.x, y + honk, q.z, ry, q.moving ? Math.sin(this.road * 3.4) * 0.008 : 0, 0);
    for (let i = 0; i < 4; i++) {
      const lx = i % 2 ? 0.76 : -0.76, lz = i < 2 ? 1.18 : -1.18;
      this.wheels.push(q.x + lx * cos + lz * sin, 0.31, q.z - lx * sin + lz * cos, ry, this.spin);
    }
    if (q.moving && Math.random() < dt * 7) w.particles.burst('smoke', q.x - sin * 1.95, 0.45, q.z - cos * 1.95, 1);
    if (this.honking > 0) {
      this.honking -= dt; const say = w.atlas.at.honk, a = Math.min(1, this.honking * 4, (2.2 - this.honking) * 8 + 0.4), k = 1 + Math.sin(this.honking * 14) * 0.05;
      w.overlay.push(say, q.x + 1.05, 1.55, q.z + 0.9, 0, 0.35, 0.7 * say.aspect * k, 0.7 * k, null, a);   // in front: the player waits behind
    }
    const src = own(V.sources, id); if (q.here !== true || !src) return;
    // what is left, on the ledge of the hatch that faces the camera
    const n = Math.max(0, Math.round(src.n) || 0), goods = w.batches[s.item], wx = q.x + 0.45, z = q.z + 1.08;
    for (let i = 0; i < Math.min(n, 8); i++) goods.push(wx + ((i % 4) - 1.5) * 0.42, 1.04 + Math.floor(i / 4) * 0.23 + y + honk, z - Math.floor(i / 4) * 0.05, i * 0.7, 0, 0, 0.82);
    if (w.near > 0.3) return;
    const o = w.overlay, at = w.atlas.at, bx = wx + 1.15, by = 0.8, bz = q.z + 1.1;
    o.push(at.badge, bx, by, bz, 0, 0, 0.6, 0.6); o.number(Math.min(99, n), bx, by, bz, 0, 0, 0.42);
  }
  // Where the cheese is taken from.
  hatch(V, id, s, out) { const q = own(V.movers, id); out[0] = q && Number.isFinite(q.x) ? q.x : s.x; out[1] = 1.15; out[2] = s.z - 0.75; return out; }

  // ---- net ----------------------------------------------------------------------------------------------------------
  // Somebody who stands still within reach hauls it.
  hauled(V, id) {
    const w = this.world, s = w.cfg.stations[id];
    for (const pid in V.players) { const q = V.players[pid]; if (q && !q.moving && distanceTo(id, q.x, q.z, w.cfg.stations) <= s.reach) return true; }
    return false;
  }
  net(V, id, s, place, batch, dt) {
    const w = this.world, work = (place.work += ((this.hauled(V, id) ? 1 : 0) - place.work) * (w.fresh ? 1 : Math.min(1, dt * 5)));
    place.phase = (place.phase + dt * (1.5 + work * 6.5)) % 628.319; batch.anim(place.phase, work, 0, 0);
    const bob = Math.sin(place.phase) * 0.07 * work, src = own(V.sources, id), at = w.atlas.at;
    for (let i = 0; i < 3; i++) {
      const t = (w.time * (0.32 + work * 0.75) + i / 3) % 1, size = 1.3 + t * 1.7;
      w.onGround.push(at.marker, s.x, 0.045, s.z, 0, 0, size * 1.2, size * 0.78, null, (1 - t) * (0.34 + work * 0.4));
    }
    if (work > 0.5 && Math.random() < dt * 7) w.particles.burst('splash', s.x + (Math.random() - 0.5) * 1.5, 0.15, s.z + (Math.random() - 0.5) * 0.5, 3);
    if (!src) return;
    const n = Math.max(0, Math.round(src.n) || 0), goods = w.batches[s.item];
    for (let i = 0; i < Math.min(n, SHRIMP.length); i++) {
      const p = SHRIMP[i], flip = Math.sin(w.time * (3 + work * 5) + i * 1.9);
      goods.push(s.x + p[0], p[1] + bob + Math.max(0, flip) * 0.04, s.z + p[2], i * 1.3 + flip * 0.25, 0, flip * 0.2, 0.82);
    }
    w.count(n, s.x + 1.05, 0.34, s.z + 0.55, n < s.max ? src.p : 0);
  }

  // ---- castle -------------------------------------------------------------------------------------------------------
  // Going up is a moment: it rises out of the sand in three pushes, in clouds.
  castle(s, place, batch, dt) {
    const w = this.world, t = place.age / 3;
    if (t >= 1) { batch.push(s.x, 0, s.z); if (Math.random() < dt * 1.6) w.particles.burst('glint', s.x + (Math.random() - 0.5) * 1.6, 0.7 + Math.random() * 1.4, s.z + 0.5); return; }
    const stage = Math.min(2, Math.floor(t * 3)), u = t * 3 - stage;
    const rise = clamp((stage + 1 - Math.pow(1 - u, 3) + Math.sin(u * 9) * Math.exp(-u * 4) * 0.25) / 3 + 0.03, 0.03, 1.08);
    batch.push(s.x, 0, s.z, 0, 0, 0, 0.82 + 0.18 * Math.min(1, t * 2), rise);
    if (Math.random() < dt * 22) { const a = Math.random() * 6.283; w.particles.burst('sand', s.x + Math.cos(a) * 1.15, 0.15 + Math.random() * rise, s.z + Math.sin(a) * 1.05, 2); }
  }

  // ---- ending -------------------------------------------------------------------------------------------------------
  celebrate() { this.evening = DUSK; this.next = 1.2; this.shot = 0; }
  honk() {
    const w = this.world, s = this.truckId && w.cfg.stations[this.truckId]; if (!s) return;
    this.honking = 2.2; const q = this.truckX === null ? s.x : this.truckX; w.particles.burst('note', q - 1.3, 1.9, s.z + 0.5, 4);
  }
  sunset(V, dt, here) {
    const w = this.world, on = this.evening > 0 && here;
    if (this.evening > 0) this.evening -= dt;
    const was = this.level; this.level = clamp(this.level + (on ? dt / 2.5 : -dt / 4), 0, 1);
    if (this.level !== was) this.light(this.level);
    if (on && this.evening < DUSK - 1) {
      this.next -= dt; if (this.next > 0) return; this.next = 0.42 + Math.random() * 0.45; this.volley(this.shot++);
    } else if (here && V.done && this.level === 0) {
      this.later -= dt; if (this.later > 0) return; this.later = 16 + Math.random() * 20; this.volley(this.shot++, 0.62);
    }
  }
  // By turns above the player and out over the sea.
  volley(i, size = 1) {
    const w = this.world, at = w.at, r = Math.random;
    if (i % 3 !== 2) { const side = ((i * 5) % 7) / 6 - 0.5; this.fireworks.launch(at.x + side * w.viewW * 0.78 + (r() - 0.5), 4.2 + r() * 2.2, at.z - 1 - r() * 5.5, size * (0.8 + r() * 0.3)); }
    else this.fireworks.launch((r() - 0.5) * 13 + 2, 3.5 + r() * 2.5, -20 - r() * 4, size * 1.15);
  }
  // 0: the day, 1: sunset. Sky, fog, both lights and the water.
  light(t) {
    const w = this.world, spec = w.spec, e = t * t * (3 - 2 * t); w.look.dusk.value = e;
    w.scene.background.set(spec.sky).lerp(EVE.air, e); w.scene.fog.color.copy(w.scene.background);
    w.sun.color.copy(DAY.sun).lerp(EVE.sun, e); w.sun.intensity = 2.45 + 0.35 * e;
    w.skyLight.color.copy(DAY.sky).lerp(EVE.sky, e); w.skyLight.groundColor.set(spec.grounds).lerp(EVE.ground, e); w.skyLight.intensity = 2.05 - 0.6 * e;
  }
}
