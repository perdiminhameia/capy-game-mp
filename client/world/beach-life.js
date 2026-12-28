// What moves at the beach's second half: the truck, the net, the parasols with their marks, the castle going up and the
// ending at sunset. One per visit of the beach; World calls it from its own frame. Nothing is allocated per frame.
import * as THREE from 'three';
import { SHADE, padPieces } from '/shared/config.js';
import { distanceTo } from '/shared/move.js';
import { Batch } from './kit.js';
import { MOVING_MODELS, SHRIMP, parasolGeometry, castle } from './beach-things.js';
import { Fireworks } from './fireworks.js';

const PARASOLS = [[0xf2604a, 0xfff1d6], [0x2aa6b4, 0xfff1d6], [0xf3a934, 0xfff6dc]];
const DAY = { sun: new THREE.Color(0xffe9cb), sky: new THREE.Color(0xfdf6ee) };
// Golden hour: a low gold sun, lavender in the shadows, peach from the sand, a violet-pink sky.
const EVE = { sun: new THREE.Color(0xffdc92), sky: new THREE.Color(0xe6d0ee), ground: new THREE.Color(0xe8ab80), air: new THREE.Color(0xdca0d4) };
const EMPTY = {};
const SHADOW = [0.16, 0.12, 0.34], GLINT = [[-0.27, 0.02], [0.27, 0], [0, 0.2], [0.03, 0.02]];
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
    this.busy = { x: 0, t: 0 }; this.castleView = { place: 'summer', pads: { castle: 0 }, unlocked: {} };
    this.reset();
  }
  reset() {
    this.fireworks.clear(); for (const p of this.shades) { p.known = false; p.faded = 1; }
    this.truckX = null; this.spin = 0; this.road = 0; this.honking = 0; this.evening = 0; this.watching = 0; this.look = 0; this.gone = false; this.level = 0; this.next = 0.2; this.shot = 0; this.later = 8;
    this.castleStep = -1; this.castleAge = 2; this.castleFrom = 0;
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
    if (here) this.castleUpdate(V, dt);
    this.sunset(V, dt, here);
  }
  draw(dt) { this.wheels.end(); this.bays.end(); this.fireworks.update(dt); }

  // ---- shade ------------------------------------------------------------------------------------------------------
  // Is somebody at (x, z) at work on a parasol: at its foot, or on the mark while it is on its way there?
  pushes(x, z, foot) {
    for (let i = 0; i < this.shades.length; i++) {
      const p = this.shades[i]; if (!p.known || !p.mesh.visible || !foot && Math.abs(p.mark - p.x) < 0.05) continue;
      if (foot ? z < p.back + 0.05 && Math.hypot(x - p.s.x - p.x, z - p.back) <= 1.4 : Math.hypot(x - p.s.x - p.mark, z - p.back + SHADE.back) <= SHADE.reach) return true;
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
  // Coins the canopy hangs over, on the screen, are drawn once more on top of it: nothing waiting is ever hidden.
  coins(V, p) {
    const w = this.world, x = p.s.x + p.x, z = p.back - 1.85, coin = w.atlas.at.coin;   // (x, z): where the camera sees the canopy's middle on the ground
    for (const id in w.piles) {
      const pile = w.cfg.stations[id].pile; if (!(V.piles[id] > 0) || Math.abs(pile.x - x) > 1.65 || Math.abs(pile.z - z) > 1.55) continue;
      for (let i = 0; i < GLINT.length; i++) w.overlay.push(coin, pile.x + GLINT[i][0], 0.2, pile.z, 0, GLINT[i][1], 0.42, 0.42);
    }
  }
  // The deck with its loungers is drawn by World; here the parasol, its shadow, the mark and what tells ok from not ok.
  chairs(V, id, see, grow, dt) {
    const p = own(this.byPool, id); if (!p || !p.known || !see) return;
    const w = this.world, s = p.s, at = w.atlas.at, g = w.onGround, o = w.overlay, t = w.time, x = s.x + p.x, close = w.near > 0.3;
    // see through the canopy when somebody is behind it, and a little while it is being sought
    const behind = this.hidden(V, p), want = behind === 2 ? 0.42 : p.ok ? (behind ? 0.86 : 1) : 0.72; p.faded = w.fresh ? want : p.faded + (want - p.faded) * Math.min(1, dt * 7);
    p.mesh.visible = true; p.mesh.position.set(x, 0, p.back + 0.04); p.mesh.scale.setScalar(grow); p.mesh.material.opacity = p.faded; p.mesh.material.depthWrite = p.faded > 0.95;
    p.mesh.rotation.z = p.ok ? Math.sin(t * 1.3 + s.z) * 0.012 : Math.sin(t * 3 + s.z) * 0.022;
    g.push(at.shadeDisc, x, 0.72, s.z + 0.42, 0, 0, 2.55 * grow, 1.85 * grow, SHADOW, 0.34);
    if (close) return;
    this.coins(V, p);
    // one sign for the mark, glowing on the sand behind the chairs; a little sun by each guest who has no shade
    const mx = s.x + p.mark, mz = p.back - SHADE.back, size = 1.55 * (p.ok ? 1 : 1 + Math.sin(t * 6) * 0.09);
    g.push(p.ok ? at.shadeOk : at.shadeMark, mx, 0.06, mz, 0, 0, size, size);
    if (p.ok) return;
    for (let i = 0; i < V.guests.length; i++) {
      const q = V.guests[i]; if (!q || q.pool !== id || q.st !== 'wait') continue;
      const k = 1 + Math.sin(t * 5 + i * 2) * 0.08; o.push(at.sun, q.x - 0.5, 1.02, q.z - 0.1, 0, 0, 0.5 * k, 0.5 * k);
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
      w.overlay.push(say, q.x - 1.3, 1.9, q.z + 0.3, 0, 0.35, 0.7 * say.aspect * k, 0.7 * k, null, a);   // over the cab, beside the cheese
    }
    const src = own(V.sources, id); if (q.here !== true || !src) return;
    // every piece that is left, in two rows on the open bed, the front one first
    const n = Math.max(0, Math.round(src.n) || 0), goods = w.batches[s.item], x = q.x + 0.6;
    for (let i = 0; i < Math.min(n, 12); i++) {
      const back = i >= 6, col = back ? i - 6 : i;
      goods.push(x + (col - 2.5) * 0.39, (back ? 1.02 : 0.9) + y + honk, q.z + (back ? -0.42 : 0.36), Math.sin(i * 4.3) * 0.2, 0, 0, 0.9, 0.98, back ? 1.2 : 1.55);
    }
    if (w.near > 0.3) return;
    const o = w.overlay, at = w.atlas.at, bz = q.z + 1.2;
    o.push(at.badge, x, 0.55, bz, 0, 0, 0.86, 0.86); o.number(Math.min(99, n), x, 0.55, bz, 0, 0, 0.6);
  }
  // Where the cheese is taken from.
  hatch(V, id, s, out) { const q = own(V.movers, id); out[0] = (q && Number.isFinite(q.x) ? q.x : s.x) + 0.6; out[1] = 1.15; out[2] = s.z - 0.3; return out; }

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
  // Geometry is replaced only when the saved count changes, never during an ordinary frame.
  castleGeometry(batch, geo) {
    const old = batch.mesh.geometry;
    geo.setAttribute('iAnim', old.getAttribute('iAnim')); geo.setAttribute('iMisc', old.getAttribute('iMisc'));
    const mesh = batch.mesh; mesh.geometry = geo; old.dispose();
    mesh.onBeforeShadow = () => { const g = mesh.geometry; if (g.userData.casting) g.drawRange.count = g.userData.casting; };
    mesh.onAfterShadow = () => { mesh.geometry.drawRange.count = Infinity; };
  }
  castleUpdate(V, dt) {
    const w = this.world, q = this.castleView, value = own(V.pads, 'castle');
    q.pads.castle = Number.isFinite(value) ? Math.max(0, value) : 0; q.unlocked = V.unlocked || EMPTY;
    const now = own(q.unlocked, 'castle') ? 16 : padPieces(q, 'castle'), old = this.castleStep;
    // What is still rising gets to its place first; the next pieces follow.
    const n = !w.fresh && old >= 0 && this.castleAge < (old === 16 ? 1.5 : 0.8) ? old : now;
    if (old !== n || w.fresh) {
      const animate = old >= 0 && n > old && !w.fresh;
      this.castleFrom = animate ? old : n; this.castleAge = animate ? 0 : 2;
      this.castleGeometry(w.batches.castle, castle(0, this.castleFrom, n < 9));
      if (animate) {
        this.castleGeometry(w.batches.castlePiece, castle(old, n, false, false));
        const s = w.cfg.stations.castle;
        if (w.sees(s.x, s.z, 2.6)) {
          w.particles.burst('sand', s.x, 0.45, s.z, n === 16 ? 14 : 5);
          w.particles.burst('spark', s.x, 0.75, s.z, n === 16 ? 9 : 3);
          if (n === 16) w.particles.burst('confetti', s.x, 1.2, s.z, 12);
        }
      }
      this.castleStep = n;
    }
    const length = n === 16 ? 1.5 : 0.8, before = this.castleAge;
    this.castleAge = Math.min(length, this.castleAge + dt);
    if (before < length && this.castleAge >= length) this.castleGeometry(w.batches.castle, castle(0, n, n < 9));
  }
  castle(s, dt) {
    const B = this.world.batches, length = this.castleStep === 16 ? 1.5 : 0.8;
    B.castle.push(s.x, 0, s.z);
    if (this.castleAge < length) {
      const t = this.castleAge / length, y = -1.1 * Math.pow(1 - t, 3) + Math.sin(t * Math.PI * 3) * Math.exp(-t * 5) * 0.11;
      B.castlePiece.push(s.x, y, s.z);
    } else if (this.castleStep === 16 && Math.random() < dt * 1.6) this.world.particles.burst('glint', s.x + (Math.random() - 0.5) * 1.6, 0.7 + Math.random() * 1.4, s.z + 0.5);
  }

  // ---- ending -------------------------------------------------------------------------------------------------------
  celebrate() { this.evening = DUSK; this.next = 1.2; this.shot = 0; this.watching = 0; this.gone = false; }
  // How far the camera looks up to the sea, 0 to 1: a few seconds of the ending, and not for whoever walks on.
  gaze(dt) {
    if (this.evening > 0) { this.watching += dt; if (this.world.focus?.moving && this.watching > 0.3) this.gone = true; }
    const want = this.evening > 0 && !this.gone && this.watching > 2.2 && this.watching < 10.5 ? 1 : 0;
    this.look = clamp(this.look + (want ? dt / 2 : -dt / (this.gone ? 0.7 : 2)), 0, 1);
    return this.look * this.look * (3 - 2 * this.look);
  }
  honk() {
    const w = this.world, s = this.truckId && w.cfg.stations[this.truckId]; if (!s) return;
    this.honking = 2.2; const q = this.truckX === null ? s.x : this.truckX; if (Math.abs(q - s.x) < 1) w.particles.burst('note', q - 1.3, 1.9, s.z + 0.5, 4);
  }
  sunset(V, dt, here) {
    const w = this.world, on = this.evening > 0 && here;
    if (this.evening > 0) this.evening -= dt;
    const was = this.level; this.level = clamp(this.level + (on ? dt / 2.5 : -dt / 4), 0, 1);
    if (this.level !== was) this.light(this.level);
    if (on && this.evening < DUSK - 1) {
      this.next -= dt; if (this.next > 0) return; this.next = 0.34 + Math.random() * 0.38; this.volley(this.shot++);
    } else if (here && V.done && this.level === 0) {
      this.later -= dt; if (this.later > 0) return; this.later = 16 + Math.random() * 20; this.volley(this.shot++, 0.62);
    }
  }
  // Out over the sea while it is in view; else by turns above the player and over the sea.
  volley(i, size = 1) {
    const w = this.world, at = w.at, r = Math.random, side = ((i * 5) % 7) / 6 - 0.5;
    if (at.z < -5) this.fireworks.launch(at.x + side * w.viewW * 0.66, 2.2 + r() * 2.2, -16.6 - r() * 3.2, size * (1.3 + r() * 0.35));
    else if (i % 3 !== 2) this.fireworks.launch(at.x + side * w.viewW * 0.78 + (r() - 0.5), 4.2 + r() * 2.2, at.z - 2 - r() * 5.5, size * (0.85 + r() * 0.3));
    else this.fireworks.launch((r() - 0.5) * 13 + 2, 3.5 + r() * 2.5, -20 - r() * 4, size * 1.15);
  }
  // 0: the day, 1: sunset. Sky, fog, both lights and the water.
  light(t) {
    const w = this.world, spec = w.spec, e = t * t * (3 - 2 * t); w.look.dusk.value = e;
    w.scene.background.set(spec.sky).lerp(EVE.air, e); w.scene.fog.color.copy(w.scene.background);
    w.sun.color.copy(DAY.sun).lerp(EVE.sun, e); w.sun.intensity = 2.45 + 3.4 * e; w.sunLow(e);   // lower: long, soft shadows
    w.skyLight.color.copy(DAY.sky).lerp(EVE.sky, e); w.skyLight.groundColor.set(spec.grounds).lerp(EVE.ground, e); w.skyLight.intensity = 2.05 - 0.15 * e;
  }
}
