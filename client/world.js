// Draws a view V of the state (docs/SPEC.md): one World per page, no game rules in here.
// Models live in world/*.js. Each kind of thing is an instanced batch that is refilled every frame, so what comes and
// goes in V costs neither draw calls nor GPU objects.
import * as THREE from 'three';
import { STATIONS, UNLOCKS, ITEMS, GUEST_KINDS, EMOTES, WORLD, isOpen } from '/shared/config.js';
import { Batch, clearKit } from './world/kit.js';
import { makeLook, waterMaterial, steamMaterial } from './world/shading.js';
import { capybara, guest, helper, towel, tray, COLOR_HEX, GUEST_TOP, HELPER_TOP, ROLE_KIND } from './world/animals.js';
import { CLOTHES } from '/shared/wardrobe.js';
import { clothesGeometry, HAT_TOP, BARE_TOP, DUCKS } from './world/clothes.js';
import { ITEM_MODELS, itemGeometry, coinGeometry, PILE, pileCount } from './world/items.js';
import { STATION_MODELS, SLOTS, modelOf, inSlot, outSlot, waterGeometry, WATER_Y } from './world/stations.js';
import { Garden } from './world/garden.js';
import { Atlas, Sprites, PAD_ICON, UPRIGHT } from './world/sprites.js';
import { Particles, Flights } from './world/effects.js';

const PITCH = (52 * Math.PI) / 180, FOV = 36, WET = -0.37, STACK = 0.3, CLOSE_PITCH = 0.42;
const SUN = new THREE.Vector3(-0.42, 0.82, 0.4).normalize();
const STATION_IDS = Object.keys(STATIONS), PAD_IDS = Object.keys(UNLOCKS);
const PAD_ICONS = Object.fromEntries(PAD_IDS.map((id) => [id, PAD_ICON(id)])), NOTHING = [];
const MODELS = Object.fromEntries(STATION_IDS.map((id) => [id, modelOf(id)]));
const TOWELS = [0xf2657a, 0x4aa3d8, 0x6bbf59, 0xffb52e, 0x9a7ad0].map((h) => new THREE.Color(h));
const TINT = Object.fromEntries(Object.entries(COLOR_HEX).map(([k, h]) => [k, new THREE.Color(h)]));
const NEXT = new THREE.Color(0.8, 1, 0.75);
const RING = [[1, 0.52, 0.5], [1, 0.76, 0.25], [0.45, 0.78, 0.36]];           // mood 0, .5, 1
const PAD_ON = [1, 0.8, 0.22], PAD_OFF = [1, 1, 1], PAD_BASE = [0.29, 0.2, 0.14], PAD_FILL = [1, 0.72, 0.16];
const CREAM = [1, 0.97, 0.9], SHADE = [0.25, 0.2, 0.05];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const soft = (v, lo, hi, k) => (v < lo ? lo - k * (1 - Math.exp((v - lo) / k)) : v > hi ? hi + k * (1 - Math.exp((hi - v) / k)) : v);
const turn = (from, to, k) => { let d = (to - from) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return from + d * k; };
const seedOf = (id) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h % 1000) / 1000; };
const padShown = (V, id) => { if (V.unlocked[id]) return false; const a = UNLOCKS[id].after; for (let i = 0; i < a.length; i++) if (!V.unlocked[a[i]]) return false; return true; };
const emoteOf = (V, q) => (q.emote && !(q.emote.until < V.time) && EMOTES.includes(q.emote.k) ? q.emote.k : '');
// Ids in V and in events come from outside: only a table's own entries count, never inherited names like "constructor".
const own = (table, id) => (typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : undefined);
const find = (list, id) => { for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i]; return undefined; };
// What a player wears in `slot`; views without a wardrobe wear the orange.
const worn = (q, slot) => { const look = q.look; if (!look) return slot === 'hat' ? 'orange' : ''; const c = own(CLOTHES, look[slot]); return c && c.slot === slot ? look[slot] : ''; };
const capyTop = (q) => HAT_TOP[worn(q, 'hat')] || BARE_TOP;
const num = (v, or) => (Number.isFinite(v) ? v : or), whole = (v) => Math.max(0, Math.round(num(v, 0)));
const slot = [0, 0, 0], mood = [0, 0, 0];

export class World {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    const scene = (this.scene = new THREE.Scene()); scene.background = new THREE.Color(0xd4eabf); scene.fog = new THREE.Fog(0xd4eabf, 40, 90);
    this.camera = new THREE.PerspectiveCamera(FOV, 0.5, 4, 120);
    scene.add(new THREE.HemisphereLight(0xfdf6ee, 0xa3ae8c, 2.05));
    const sun = (this.sun = new THREE.DirectionalLight(0xffe9cb, 2.45)); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.2;
    scene.add(sun, sun.target);
    this.right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(); this.up = SUN.clone().cross(this.right);

    const look = (this.look = makeLook());
    this.garden = new Garden(scene, look);
    this.batches = {}; const add = (key, geo, max, o) => (this.batches[key] = new Batch(scene, geo, look, max, o));
    add('capy', capybara({ bare: true }), 20, { rig: true });
    // clothes: the body's own shadow is enough for shirts and shoes
    this.clothes = {}; for (const id in CLOTHES) this.clothes[id] = add('wear ' + id, clothesGeometry(id), id === 'ducks' ? 24 : 8, { rig: true, cast: CLOTHES[id].slot === 'hat' && id !== 'ducks' });
    for (const k of GUEST_KINDS) add(k, guest(k), 32, { rig: true }).casters = 0;
    for (const k of Object.values(ROLE_KIND)) add(k, helper(k), 8, { rig: true });
    for (const id of ITEM_MODELS) add(id, itemGeometry(id), 200, { cast: false });
    add('coin', coinGeometry(), 420, { cast: false }); add('towel', towel(), 40, { cast: false }); add('tray', tray(), 16);
    for (const id in STATION_MODELS) { const [make, rig] = STATION_MODELS[id]; add(id, make(), 4, { rig }); }
    add('gold', capybara({ gold: true }), 1, { rig: true });
    this.batchList = Object.values(this.batches);
    clearKit();

    this.water = this.instanced(waterGeometry(), waterMaterial(look.time), 4, 2);
    // steam: eight puffs per pool and three over the steamer, in the order of `steamers`
    const puff = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); puff.index = q.index; puff.setAttribute('position', q.attributes.position);
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(40 * 4), 4); puff.setAttribute('iSeed', this.seeds); puff.instanceCount = 0;
    this.steam = new THREE.Mesh(puff, steamMaterial(look.time)); this.steam.frustumCulled = false; this.steam.renderOrder = 3; scene.add(this.steam);

    const atlas = (this.atlas = new Atlas()); this.onGround = new Sprites(scene, atlas, 260, true); this.overlay = new Sprites(scene, atlas, 700, false);
    this.particles = new Particles(320); this.flights = new Flights(110); this.flights.landed = (f) => this.landed(f);
    this.players = new Map(); this.helpers = new Map(); this.guests = new Map(); this.places = {}; this.pads = {}; this.piles = {};
    for (const id of STATION_IDS) this.places[id] = { open: false, age: 9, hit: 9, phase: seedOf(id) * 6, work: 0 };
    for (const id of PAD_IDS) this.pads[id] = { age: 0, fill: 0, on: false, hit: 9, aside: 0 };
    for (const id of STATION_IDS) if (STATIONS[id].type === 'pool') this.piles[id] = { n: 0, hit: 9 };
    this.time = 0; this.frame = 0; this.fresh = true; this.openMask = 0; this.pools = 0; this.warned = false; this.pid = null; this.at = new THREE.Vector3(0, 0, -4); this.party = 0; this.closeUp = null; this.near = 0; this.spot = { x: 0, z: 0, px: 0, py: 0, d: 10 };
    this.last = { calls: 0, triangles: 0, geometries: 0, textures: 0 };
    this.crowds = [this.players, this.helpers, this.guests];
    this.leave = (a, id, crowd) => { if (a.seen === this.frame) return; if (this.sees(a.x, a.z, 1)) this.particles.burst('pop', a.x, 0.6, a.z, 4, 3); crowd.delete(id); };
    this.vp = new THREE.Matrix4(); this.tmp = new THREE.Vector3(); this.m4 = new THREE.Matrix4();
    this.resize(canvas.clientWidth || 390, canvas.clientHeight || 844, globalThis.devicePixelRatio || 1);
  }
  instanced(geo, mat, max, order) { const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; }

  setLocal(pid) { if (pid !== this.pid) { this.pid = pid; this.fresh = true; } }

  // Forget everything in motion (effects, smoothing, celebration): the next render shows its view exactly as it is.
  reset() {
    this.flights.clear(); this.particles.clear(); for (const c of this.crowds) c.clear(); this.party = 0; this.fresh = true;
    for (const id of STATION_IDS) { const p = this.places[id]; p.open = false; p.age = p.hit = 9; } for (const id of PAD_IDS) { const p = this.pads[id]; p.on = false; p.hit = 9; } for (const id in this.piles) this.piles[id].hit = 9;
  }
  // One broken entity or event is skipped; the frame goes on.
  trouble(e) { if (!this.warned) { this.warned = true; console.warn('World skipped something it could not draw:', e); } }

  resize(w, h, dpr = 1) {
    this.w = w = Math.max(1, w); this.h = h = Math.max(1, h);
    this.renderer.setPixelRatio(Math.min(dpr || 1, 2)); this.renderer.setSize(w, h, false);
    const cam = this.camera; cam.aspect = w / h;
    const tall = (this.viewH = Math.max(9.6 / cam.aspect, 12.5)); this.viewW = tall * cam.aspect;
    this.dist = tall / 2 / Math.tan((FOV * Math.PI) / 360); cam.near = this.dist * 0.3; cam.far = this.dist + 70; cam.updateProjectionMatrix();
    this.scene.fog.near = this.dist + 9; this.scene.fog.far = this.dist + 52;
    this.reach = tall / 2 / Math.sin(PITCH);                                   // ground seen above and below the centre
    const c = this.sun.shadow.camera; this.shadowW = Math.min(this.viewW * 0.62 + 2, 17); this.shadowH = Math.min(this.reach * 1.12 + 1, 19);
    c.left = -this.shadowW; c.right = this.shadowW; c.top = this.shadowH; c.bottom = -this.shadowH; c.near = 1; c.far = 70; c.updateProjectionMatrix();
  }

  screenOf(x, y, z) {
    const v = this.tmp.set(x, y, z).applyMatrix4(this.vp);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  }
  // Is a thing of about `r` metres around (x, z) worth drawing?
  sees(x, z, r) {
    const e = this.vp.elements, y = 0.6, w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) return false;
    const px = Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) / w, py = Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    return px < 1 + (2 * r) / this.viewW && py < 1 + (2.4 * r) / this.viewH;
  }
  stats() { return { ...this.last }; }
  dispose() {
    this.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); (o.material.map || { dispose() {} }).dispose(); o.material.dispose(); if (o.isInstancedMesh) o.dispose(); } });
    this.atlas.texture.dispose(); this.look.riggedDepth.dispose(); this.sun.shadow.dispose(); this.renderer.dispose();
  }

  // ---- actors: whatever walks -------------------------------------------------------------------------------------
  // The drawn state of an entity; null if it has no usable position.
  actor(crowd, key, q, top, dt) {
    if (!Number.isFinite(q.x) || !Number.isFinite(q.z)) return null;
    let a = crowd.get(key);
    if (!a) {
      a = { x: q.x, y: 0, z: q.z, rx: q.x, rz: q.z, ox: 0, oz: 0, slide: 0, ry: num(q.ry, 0), vx: 0, vz: 0, phase: seedOf(key) * 6, seed: seedOf(key), walk: this.fresh && q.moving ? 1 : 0, arms: this.fresh && q.carry && q.carry.length ? 1 : 0, joy: 0, swayX: 0, swayZ: 0,
        hide: 0, hit: 9, age: this.fresh ? 9 : 0, wet: -1, splash: false, love: 0, trail: 0, top, hand: top, seen: 0 };
      crowd.set(key, a);
    }
    a.seen = this.frame; a.top = top; a.age += dt; a.hit += dt;
    const dx = q.x - a.rx, dz = q.z - a.rz, jump = Math.hypot(dx, dz); a.rx = q.x; a.rz = q.z;
    // a sudden step (hopping into the water, a correction) becomes a quick slide
    if (jump > 0.9 && jump < 7) { a.ox -= dx; a.oz -= dz; a.slide = 1; } else if (jump >= 7) a.ox = a.oz = 0;
    if (a.slide > 0) { const n = Math.max(0, a.slide - dt / 0.35), k = a.slide > 0 ? n / a.slide : 0; a.ox *= k; a.oz *= k; a.slide = n; }
    const nx = q.x + a.ox, nz = q.z + a.oz, idt = dt > 0 ? 1 / dt : 0, vx = (nx - a.x) * idt, vz = (nz - a.z) * idt, e = 1 - Math.exp(-dt * 12);
    a.vx += (clamp(vx, -9, 9) - a.vx) * e; a.vz += (clamp(vz, -9, 9) - a.vz) * e; a.x = nx; a.z = nz;
    a.walk += ((q.moving ? 1 : 0) - a.walk) * e; a.ry = turn(a.ry, num(q.ry, 0), 1 - Math.exp(-dt * 16));
    a.phase += dt * (1.2 + a.walk * (5 + Math.min(8, Math.hypot(a.vx, a.vz)) * 1.5));
    const s = 1 - Math.exp(-dt * 7); a.swayX += (-a.vx * 0.012 - a.swayX) * s; a.swayZ += (-a.vz * 0.012 - a.swayZ) * s;
    return a;
  }
  // Squash and stretch: appearing, being served, getting something.
  spring(a) { return (a.age < 0.7 ? 1 - Math.exp(-a.age * 9) * Math.cos(a.age * 15) : 1) ; }
  drawWalker(a, batch, scale, color, nod, joy = 0) {
    const w = a.walk, s = Math.sin(a.phase), breath = Math.sin(this.time * 2.1 + a.seed * 9) * 0.012 * (1 - w), hit = a.hit < 0.5 ? Math.sin(a.hit * 22) * Math.exp(-a.hit * 9) * 0.16 : 0;
    const g = scale * this.spring(a); a.y = Math.abs(s) * 0.07 * w;
    batch.push(a.x, a.y, a.z, a.ry, w * 0.05, s * 0.085 * w, g * (1 - hit * 0.6 - breath * 0.5), g * (1 + hit + breath), g * (1 - hit * 0.6 - breath * 0.5));
    if (color) batch.color(color);
    const blink = Math.max(0, Math.sin(this.time * 1.3 + a.seed * 40) * 30 - 29.2) * 0.62;
    batch.anim(a.phase, w, a.arms, nod - 0.05 * Math.sin(this.time * 1.1 + a.seed * 7) * (1 - w), joy || Math.min(0.5, blink), Math.sin(this.time * 0.5 + a.seed * 20) * 0.18 * (1 - w));
  }
  drawCarry(a, carry, dt) {
    const have = carry ? carry.length : 0, n = Math.max(0, have - a.hide), e = 1 - Math.exp(-dt * 14);
    a.arms += ((have ? 1 : 0) - a.arms) * e;
    const wide = have > 8 ? 3 : have > 1 ? 2 : 1, base = a.y + a.top + 0.03, c = Math.cos(a.ry), s = Math.sin(a.ry); a.hand = a.top + 0.1 + Math.ceil(n / wide) * STACK;
    if (a.arms < 0.3) return;
    this.batches.tray.push(a.x, base, a.z, a.ry, 0, Math.sin(a.phase) * 0.03 * a.walk);
    for (let i = 0; i < n; i++) {
      if (!own(ITEMS, carry[i])) continue; const batch = this.batches[carry[i]];
      const row = Math.floor(i / wide), inRow = Math.min(wide, have - row * wide), ox = ((i % wide) - (inRow - 1) / 2) * (wide > 2 ? 0.33 : 0.4), lag = (row + 1) * (row + 1);
      const wob = Math.sin(this.time * 6 + row * 0.7 + a.seed * 9) * 0.006 * row * a.walk;
      batch.push(a.x + ox * c + a.swayX * lag * 0.5 + wob, base + 0.04 + row * STACK, a.z - ox * s + a.swayZ * lag * 0.5, a.ry + (i % 3) * 0.2, a.swayZ * (row + 1), -a.swayX * (row + 1), 0.84);
    }
  }

  // Close to the local player, whatever stands between them and the camera is left out.
  inTheWay(x, z) { const s = this.spot; return this.near > 0.3 && z > s.z + 0.3 && z < s.z + 10 && Math.abs(x - s.x) < 4.5; }

  // ---- frame ------------------------------------------------------------------------------------------------------
  render(V, dt) {
    dt = clamp(dt || 0, 0, 0.1); this.time += dt; this.frame++; this.look.time.value = this.time % 3600;
    this.moveCamera(V, dt);
    for (const b of this.batchList) b.begin(); this.onGround.begin(); this.overlay.begin();
    this.drawStations(V, dt); this.drawPads(V, dt); this.drawPiles(V, dt); this.drawPeople(V, dt); this.drawGuests(V, dt);
    for (let i = 0; i < 3; i++) this.crowds[i].forEach(this.leave);
    if (this.party > 0) { this.party -= dt; if (Math.random() < dt * 9) this.particles.burst('confetti', this.at.x + (Math.random() - 0.5) * 7, 1 + Math.random() * 3, this.at.z + (Math.random() - 0.5) * 9, 14); }
    this.flights.update(dt, this.batches); this.particles.update(dt, this.overlay); this.drawEmotes(V);
    for (const b of this.batchList) b.end(); this.onGround.end(); this.overlay.end();
    this.steam.visible = this.steam.geometry.instanceCount > 0 && this.near < 0.3;
    this.fresh = false;
    const info = this.renderer.info; info.autoReset = false; info.reset();     // counted by hand, so the shadow pass is included
    this.renderer.render(this.scene, this.camera);
    const l = this.last; l.calls = info.render.calls; l.triangles = info.render.triangles; l.geometries = info.memory.geometries; l.textures = info.memory.textures;
  }

  moveCamera(V, dt) {
    let me = own(V.players, this.pid); if (!me) for (const id in V.players) { me = V.players[id]; break; }
    if (me && !(Number.isFinite(me.x) && Number.isFinite(me.z))) me = null;
    const lx = Math.max(0, WORLD.maxX + 0.9 - this.viewW / 2), k = this.fresh ? 1 : 1 - Math.exp(-dt * 6);
    const lo = Math.min(-3, WORLD.minZ + this.reach * 0.66), hi = Math.max(-3, WORLD.maxZ - this.reach * 0.55);
    this.at.x += (soft(me ? me.x : 0, -lx, lx, 0.7) - this.at.x) * k; this.at.z += (soft(me ? me.z : -2, lo, hi, 1.4) - this.at.z) * k;
    const cam = this.camera, c0 = this.near, c1 = (this.near = this.closeUp && me ? (this.fresh ? 1 : Math.min(1, c0 + dt / 0.45)) : this.fresh ? 0 : Math.max(0, c0 - dt / 0.35)), n = c1 * c1 * (3 - 2 * c1);
    let pitch = PITCH, dist = this.dist, x = this.at.x, y = 0.5, z = this.at.z;
    if (c1 > 0 && me) { // close to the local player, in the middle of the free part of the screen
      const f = this.closeUp, s = this.spot; s.x = me.x; s.z = me.z; if (f) { s.px = this.w / 2 - f.x; s.py = this.h / 2 - f.y; s.d = (Math.max(2.5 / Math.max(80, f.h), 1.9 / Math.max(80, f.w)) * this.h) / 2 / Math.tan((FOV * Math.PI) / 360); }
      pitch += (CLOSE_PITCH - pitch) * n; dist += (Math.min(dist, s.d) - dist) * n; x += (me.x - x) * n; y += (0.95 - y) * n; z += (me.z - z) * n;
      cam.near = dist * 0.3; cam.setViewOffset(this.w, this.h, s.px * n, s.py * n, this.w, this.h);
    } else if (cam.view && cam.view.enabled) { cam.near = this.dist * 0.3; cam.clearViewOffset(); }
    cam.position.set(x, y + Math.sin(pitch) * dist, z + Math.cos(pitch) * dist); cam.rotation.set(-pitch, 0, 0);
    cam.updateMatrixWorld(); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.garden.update(this.at); this.garden.openFront(c1 > 0.3 && me ? me.z : null);
    // the shadow follows in whole texels, so its edges do not crawl
    const c = this.tmp.set(this.at.x, 0, this.at.z - this.reach * 0.06), tx = (this.shadowW * 2) / 1024, ty = (this.shadowH * 2) / 1024, a = c.dot(this.right), b = c.dot(this.up);
    c.addScaledVector(this.right, Math.round(a / tx) * tx - a).addScaledVector(this.up, Math.round(b / ty) * ty - b);
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(SUN, 32);
  }

  drawStations(V, dt) {
    let mask = 0; this.pools = 0;
    for (let i = 0; i < STATION_IDS.length; i++) { if (isOpen(V, STATION_IDS[i])) mask |= 1 << i; try { this.drawStation(V, STATION_IDS[i], dt); } catch (e) { this.trouble(e); } }
    const pools = this.pools; this.water.count = pools; this.water.visible = pools > 0; if (pools) this.water.instanceMatrix.needsUpdate = true;
    if (mask !== this.openMask) { this.openMask = mask; this.placeSteam(V); }
  }
  drawStation(V, id, dt) {
    const B = this.batches, s = STATIONS[id], p = this.places[id], open = isOpen(V, id);
    if (open && !p.open) p.age = this.fresh ? 9 : 0; p.open = open; p.age += dt; p.hit += dt; if (!open) return;
    const see = this.sees(s.x, s.z, 2.6) && !this.inTheWay(s.x, s.z), model = MODELS[id], grow = p.age < 1 ? 1 - Math.exp(-p.age * 6) * Math.cos(p.age * 13) : 1, hit = p.hit > 0 && p.hit < 0.5 ? Math.sin(p.hit * 20) * Math.exp(-p.hit * 8) * 0.1 : 0;
    const sx = grow * (1 - hit * 0.6), sy = grow * (1 + hit), batch = B[model];
    if (s.type === 'pool' && this.inTheWay(s.x, s.z)) return;
    if (s.type === 'pool') { this.water.setMatrixAt(this.pools++, this.m4.makeScale(sx, 1, sx).setPosition(s.x, WATER_Y * Math.min(1, grow), s.z)); if (see) batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); return; }
    if (!see) return;
    if (s.type === 'decor') { batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); B.gold.push(s.x, 0.62 * sy, s.z, 0, 0, 0, sx * 1.12, sy * 1.12, sx * 1.12).anim(0, 0, 0, -0.12); if (Math.random() < dt * 3) this.particles.burst('glint', s.x, 1.2 + Math.random(), s.z + 0.4); return; }
    batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); if (s.type === 'compost') return;
    if (s.type === 'source') {
      const src = V.sources[id], slots = SLOTS[model]; p.phase += dt * 3.2; batch.anim(p.phase, 1, 0, 0); if (!src) return;
      for (let i = 0; i < slots.length && i <= src.n; i++) {
        const ripe = i < src.n, k = ripe ? 1 : clamp(src.p || 0, 0, 1) * 0.75; if (k < 0.2) continue; const at = slots[i], x = at[0], y = at[1], z = at[2], tree = model === 'tree';
        B[s.item].push(s.x + x * sx, y * sy + (tree ? 0.19 * (1 - k) + Math.sin(this.time * 1.6 + i * 2) * 0.012 : 0), s.z + z * sx, i * 1.3, 0, tree ? 0 : Math.sin(i * 5) * 0.25, k * sx * (tree ? 0.98 : 1)); if (!ripe) B[s.item].color(NEXT);
      }
    } else {
      const m = V.machines[id], busy = m && m.in >= s.need && m.out < s.maxOut ? 1 : 0; p.work += (busy - p.work) * (this.fresh ? 1 : Math.min(1, dt * 5)); p.phase += dt * 7 * p.work; batch.anim(p.phase, p.work, 0, 0);
      if (!m) return; const shake = Math.sin(this.time * 30) * 0.006 * p.work, n = Math.min(m.in, 12), k = Math.min(m.out, 8);
      for (let i = 0; i < n; i++) { inSlot(i, slot); B[s.from].push(s.x + slot[0] * sx + shake, slot[1] * sy, s.z + slot[2] * sx, i * 1.7, 0, 0, 0.74 * sx); }
      for (let i = 0; i < k; i++) { outSlot(i, slot); B[s.to].push(s.x + slot[0] * sx, slot[1] * sy, s.z + slot[2] * sx, 0, 0, 0, 0.78 * sx); }
      const y = 0.24, z = s.z + 0.78;
      this.count(m.in, s.x - 0.55, y, z, p.work > 0.4 ? m.p : 0); if (m.out) this.count(m.out, s.x + 0.55, y, z, 0);
    }
  }
  // Small round count on the front of a machine; the input one shows the progress around it.
  count(n, x, y, z, p) {
    const g = this.onGround, at = this.atlas.at; g.push(at.badge, x, y, z, 0, 0, 0.5, 0.5, null, 1, 0, UPRIGHT);
    if (p > 0) g.push(at.ring, x, y, z, 0, 0, 0.56, 0.56, RING[1], 1, 1 + clamp(p, 0, 1), UPRIGHT); g.number(Math.min(99, whole(n)), x, y, z, 0, 0, 0.36, 1, UPRIGHT);
  }
  placeSteam(V) {
    const d = this.seeds.array; let n = 0;
    for (const id of STATION_IDS) {
      const s = STATIONS[id]; if (!isOpen(V, id)) continue;
      if (s.type === 'pool') for (let i = 0; i < 8; i++) { d[n++] = s.x + Math.sin(i * 2.4 + s.z) * 1.6; d[n++] = 0.35; d[n++] = s.z + Math.cos(i * 1.9 + s.x) * 1.0; d[n++] = (i * 0.137 + Math.abs(s.x * 0.31 + s.z * 0.17)) % 1; }
      else if (id === 'steamer') for (let i = 0; i < 4; i++) { d[n++] = s.x + (i - 1.5) * 0.12; d[n++] = 1.2; d[n++] = s.z - 0.34; d[n++] = (i * 0.27) % 1; }
    }
    this.steam.geometry.instanceCount = n / 4; this.seeds.needsUpdate = true; this.steam.visible = n > 0;
  }

  drawPads(V, dt) { if (this.near > 0.3) return; for (let i = 0; i < PAD_IDS.length; i++) try { this.drawPad(V, PAD_IDS[i], dt); } catch (e) { this.trouble(e); } }
  // The frame lies on the ground; icon, price and name go first into the top layer, so no scenery or passer-by hides them
  // and the guests' bubbles still come out above. While somebody is on the pad, the icon makes room in its corner.
  drawPad(V, id, dt) {
    const p = this.pads[id], u = UNLOCKS[id], on = padShown(V, id), x = u.pad.x, z = u.pad.z, busy = on && this.crowded(V, x, z) ? 1 : 0; p.hit += dt;
    if (!on) { p.on = false; return; } const paid = num(V.pads[id], 0); if (!p.on) { p.on = true; p.age = this.fresh ? 9 : 0; p.fill = paid / u.cost; p.aside = busy; } p.age += dt;
    p.fill += (paid / u.cost - p.fill) * Math.min(1, dt * 10); p.aside += (busy - p.aside) * (1 - Math.exp(-dt * 11)); if (!this.sees(x, z, 1.9)) return;
    const g = this.onGround, o = this.overlay, at = this.atlas.at, left = whole(u.cost - paid), rich = V.wallet >= left, k = p.age < 1 ? 1 - Math.exp(-p.age * 7) * Math.cos(p.age * 12) : 1;
    const beat = rich ? 1 + Math.sin(this.time * 4) * 0.025 : 1, s = 2.05 * k * beat * (p.hit < 0.15 ? 1.03 : 1), y = 0.065;
    g.push(at.padFill, x, y, z, 0, 0, s, s, PAD_BASE, 0.5); if (p.fill > 0.005) g.push(at.padFill, x, y, z, 0, 0, s, s, PAD_FILL, 0.95, 3 + p.fill); g.push(at.padEdge, x, y, z, 0, 0, s, s, rich ? PAD_ON : PAD_OFF, 1);
    const e = p.aside, size = (1 - e * 0.32) * k; if (e > 0.02) o.push(at.padFill, x - e * 1.02, y, z - (0.36 + e * 0.42) * k, 0, 0, size * 1.22, size * 1.22, CREAM, e);
    o.push(at[PAD_ICONS[id]], x - e * 1.02, y, z - (0.36 + e * 0.42) * k, 0, 0, size, size);
    const h = 0.52 * k, w = o.numberWidth(left, h), c = 0.42 * k; o.push(at.coin, x, y, z + 0.62 * k, -w / 2 - 0.05, 0, c, c); o.number(left, x, y, z + 0.62 * k, c / 2 + 0.03, 0, h);
    const name = this.atlas.names[u.name], nh = 0.46 * k; o.push(name, x, y, z + 1.32 * k, 0, 0, nh * name.aspect, nh);
  }
  // Does anybody's body reach into the picture above (x, z)?
  crowded(V, x, z) {
    for (const id in V.players) { const q = V.players[id]; if (q && Math.abs(q.x - x) < 0.95 && q.z - z > -0.9 && q.z - z < 1.7) return true; }
    for (let i = 0; i < V.helpers.length; i++) { const q = V.helpers[i]; if (q && Math.abs(q.x - x) < 0.95 && q.z - z > -0.9 && q.z - z < 1.7) return true; }
    return false;
  }
  // Standing on a pad: the name at the feet would cover the price.
  onPad(V, a) { for (const id of PAD_IDS) { const p = UNLOCKS[id].pad; if (this.pads[id].on && Math.abs(a.x - p.x) < 1.4 && a.z - p.z < 1.3 && a.z - p.z > -0.8) return true; } return false; }
  drawPiles(V, dt) {
    const B = this.batches.coin;
    for (const id in this.piles) {
      const p = this.piles[id], x = STATIONS[id].pile.x, z = STATIONS[id].pile.z; p.hit += dt; const n = isOpen(V, id) ? pileCount(num(V.piles[id], 0)) : 0; if (!n || !this.sees(x, z, 0.8)) continue;
      this.onGround.push(this.atlas.at.puff, x + 0.08, 0.06, z - 0.05, 0, 0, 0.9 + n * 0.012, 0.8 + n * 0.012, SHADE, 0.4);
      const hop = p.hit < 0.4 ? Math.sin(p.hit * 8) * 0.12 * (1 - p.hit / 0.4) : 0;
      for (let i = 0; i < n; i++) { const c = PILE[i]; B.push(x + c[0], 0.03 + c[1] * (1 + hop * 2), z + c[2], i * 0.7); }
      if (Math.random() < dt * 0.9) this.particles.burst('glint', x, 0.4, z, 1, 0.6);
    }
  }
  drawPeople(V, dt) {
    for (const id in V.players) try { this.drawPlayer(V, id, V.players[id], dt); } catch (e) { this.trouble(e); }
    for (let i = 0; i < V.helpers.length; i++) try { this.drawHelper(V.helpers[i], dt); } catch (e) { this.trouble(e); }
  }
  drawPlayer(V, id, q, dt) {
    const a = this.actor(this.players, id, q, capyTop(q), dt); if (!a || !this.sees(a.x, a.z, 1.2) || (id !== this.pid && this.inTheWay(a.x, a.z))) return;
    const carry = q.carry || NOTHING, emote = emoteOf(V, q), hop = emote === 'laugh' ? Math.abs(Math.sin(this.time * 11)) * 0.09 : 0;
    const joy = emote === 'laugh' || emote === 'heart' ? 1 : 0; this.drawWalker(a, this.batches.capy, 1, own(TINT, q.color) || TINT.caramel, -0.1, joy); this.drawClothes(a, q, joy, dt); a.y += hop;
    if (id === this.pid) { const s = 1.5 + Math.sin(this.time * 3) * 0.05; this.onGround.push(this.atlas.at.marker, a.x, 0.075, a.z, 0, 0, s, s, null, 0.85); }
    if (q.name && !this.onPad(V, a) && !(this.near > 0)) { const t = this.atlas.nameSlot(q.name).rect, h = 0.5; this.overlay.push(t, a.x, 0, a.z, 0, -0.5, h * t.aspect, h, null, id === this.pid ? 0.8 : 1); }
    if (emote === 'wave' && !carry.length) a.arms = Math.max(a.arms, 0.72 + Math.sin(this.time * 13) * 0.16); else this.drawCarry(a, carry, dt);
  }
  drawClothes(a, q, joy, dt) {
    const hat = worn(q, 'hat'), shirt = worn(q, 'shirt'), shoes = worn(q, 'shoes');
    if (shirt) this.drawWalker(a, this.clothes[shirt], 1, null, -0.1, joy); if (shoes) this.drawWalker(a, this.clothes[shoes], 1, null, -0.1, joy);
    if (hat === 'ducks') { // each a little later than the one below
      const g = this.spring(a) * DUCKS.size, rock = Math.sin(a.phase) * a.walk;
      for (let i = 0; i < DUCKS.n; i++) {
        const lag = (i + 1) * (i + 1), wob = Math.sin(this.time * 2.3 - i * 0.8 + a.seed * 9) * 0.012 * i + rock * -0.03 * (i + 1);
        this.clothes.ducks.push(a.x + a.swayX * lag * 0.5 + Math.cos(a.ry) * wob, a.y + DUCKS.y + i * DUCKS.step, a.z + a.swayZ * lag * 0.5 - Math.sin(a.ry) * wob, a.ry + Math.sin(this.time * 0.9 + i * 2) * 0.12 * i, a.swayZ * (i + 1), -a.swayX * (i + 1) - rock * 0.05, g * (1 - i * 0.1));
      }
    } else if (hat) this.drawWalker(a, this.clothes[hat], 1, null, -0.1, joy);
    if (hat === 'crown' && Math.random() < dt * (2 + a.walk * 5)) this.particles.burst('glint', a.x, a.y + 1.5, a.z, 1, 0.7);
    const trail = shoes && CLOTHES[shoes].trail; if (!trail || a.walk < 0.4) return;
    a.trail -= dt; if (a.trail > 0) return; a.trail = 0.2; this.particles.burst(trail, a.x - Math.sin(a.ry) * 0.25, 0.1, a.z - Math.cos(a.ry) * 0.25);
  }
  drawHelper(q, dt) {
    const kind = own(ROLE_KIND, q.role); if (!kind) return; const a = this.actor(this.helpers, q.id, q, HELPER_TOP[kind], dt); if (!a || !this.sees(a.x, a.z, 1.2) || this.inTheWay(a.x, a.z)) return;
    this.drawWalker(a, this.batches[kind], 0.94, null, -0.08); this.drawCarry(a, q.carry || NOTHING, dt);
  }
  drawGuests(V, dt) {
    for (let i = 0; i < V.guests.length; i++) try { const q = V.guests[i], a = this.moveGuest(q, dt); if (a && a.wet < 1) this.drawGuest(q, a, dt); } catch (e) { this.trouble(e); }
    // soaking guests come second: only those pushed so far cast a shadow
    for (const k of GUEST_KINDS) this.batches[k].casters = this.batches[k].n;
    for (let i = 0; i < V.guests.length; i++) try { const q = V.guests[i], a = this.guests.get(q.id); if (a && a.seen === this.frame && a.wet >= 1) this.drawGuest(q, a, dt); } catch (e) { this.trouble(e); }
  }
  moveGuest(q, dt) {
    const top = own(GUEST_TOP, q.kind); if (!top) return null; const pool = own(STATIONS, q.pool), a = this.actor(this.guests, q.id, q, top, dt); if (!a) return null;
    const inside = pool && pool.type === 'pool' && Math.abs(q.x - pool.x) < pool.solid.w / 2 - 0.25 && Math.abs(q.z - pool.z) < pool.solid.d / 2 - 0.25;
    if (a.wet < 0) a.wet = inside && a.age > 8 ? 1 : 0; const was = a.wet; a.wet = clamp(a.wet + (inside ? dt : -dt) / 0.34, 0, 1);
    if (was < 0.8 && a.wet >= 0.8 && inside) { this.particles.burst('splash', a.x, 0.35, a.z); a.hit = 0; }
    const walking = (q.st === 'walk' || q.st === 'leave') && a.wet < 0.5; a.walk += ((walking && Math.hypot(a.vx, a.vz) > 0.25 ? 1 : 0) - a.walk) * (1 - Math.exp(-dt * 10));
    return a;
  }
  drawGuest(q, a, dt) {
    if (!this.sees(a.x, a.z, 1.2) || this.inTheWay(a.x, a.z)) return;
    const batch = this.batches[q.kind], top = a.top, w = a.wet, hop = w > 0 && w < 1 ? Math.sin(w * Math.PI) * 0.75 : 0, joy = q.st === 'happy' ? 1 : 0;
    const s = this.spring(a), hit = a.hit < 0.6 ? Math.sin(a.hit * 20) * Math.exp(-a.hit * 7) * 0.14 : 0, step = Math.sin(a.phase), bob = Math.sin(this.time * 1.5 + a.seed * 12) * 0.022 * w;
    const y = (a.y = WET * w * w + hop + bob + Math.abs(step) * 0.07 * a.walk);
    batch.push(a.x, y, a.z, a.ry, 0.05 * a.walk, step * 0.09 * a.walk + (joy ? Math.sin(this.time * 5 + a.seed * 9) * 0.07 : 0), s * (1 - hit * 0.5), s * (1 + hit), s * (1 - hit * 0.5));
    const blink = Math.max(0, Math.sin(this.time * 1.2 + a.seed * 40) * 30 - 29.2) * 0.62;
    batch.anim(a.phase, a.walk, hop > 0 ? 0.8 : 0, -0.3 * w - 0.06, joy || Math.min(0.5, blink), Math.sin(this.time * 0.6 + a.seed * 20) * 0.22 * (1 - a.walk));
    a.hand = top + 0.1;
    if (w > 0.5) { const back = 0.27 * w + 0.02; this.batches.towel.push(a.x - Math.sin(a.ry) * back, y + top - 0.02, a.z - Math.cos(a.ry) * back, a.ry + (a.seed - 0.5) * 0.3, -0.3, 0, s * 0.95).color(TOWELS[Math.floor(a.seed * 5)]); }
    if (joy) { a.love -= dt; if (a.love <= 0) { a.love = 0.8 + Math.random() * 0.5; this.particles.burst('heart', a.x, y + top + 0.2, a.z, 1); } }
    if (q.st === 'wait' && q.want && w > 0.9 && this.near < 0.3) this.bubble(a, q.want, clamp(num(q.mood, 1), 0, 1), top, y - bob);
  }
  // What a guest is waiting for: the item, how many are left, and the mood as a ring that slowly empties.
  bubble(a, want, m, top, y) {
    if (!own(ITEMS, want.item)) return; const icon = this.atlas.at[want.item], left = whole(want.qty - (want.got || 0)); if (!left) return;
    const o = this.overlay, at = this.atlas.at, by = y + top + 0.3, k = m < 0.5 ? m * 2 : m * 2 - 1, c0 = RING[m < 0.5 ? 0 : 1], c1 = RING[m < 0.5 ? 1 : 2]; for (let i = 0; i < 3; i++) mood[i] = c0[i] + (c1[i] - c0[i]) * k;
    const s = 1.24 * (a.hit < 0.4 ? 1 + Math.sin(a.hit * 8) * 0.16 : 1), up = 0.72 * s;
    o.push(at.bubble, a.x, by, a.z, 0, 0.5 * s * (152 / 132), s, s * (152 / 132)); o.push(at.ring, a.x, by, a.z, 0, up * 0.905, s * 0.822, s * 0.822, mood, 1, 1.04 + m * 0.96);
    o.push(icon, a.x, by, a.z, 0, up * 0.905, s * 0.56, s * 0.56);
    o.push(at.badge, a.x, by, a.z, 0.4 * s, 0.33 * s, 0.44 * s, 0.44 * s); o.number(left, a.x, by, a.z, 0.4 * s, 0.33 * s, 0.38 * s);
  }
  drawEmotes(V) {
    if (this.near > 0.3) return;
    const o = this.overlay, at = this.atlas.at;
    for (const id in V.players) {
      const a = this.players.get(id), k = a && a.seen === this.frame ? emoteOf(V, V.players[id]) : ''; if (!k || !this.sees(a.x, a.z, 0.8)) continue; const icon = at[k];
      const s = 1.5 + Math.sin(this.time * 7) * 0.05, y = a.y + a.hand + 0.15; o.push(at.say, a.x, y, a.z, 0, s * 0.575, s, s * 1.15); o.push(icon, a.x, y, a.z, 0, s * 0.65, s * 0.66, s * 0.66);
    }
    // a helper having a break
    for (let i = 0; i < V.helpers.length; i++) {
      const q = V.helpers[i], a = q && q.rest === true ? this.helpers.get(q.id) : null; if (!a || a.seen !== this.frame || !this.sees(a.x, a.z, 0.8)) continue;
      const s = 0.95, y = a.y + a.top + 0.1 + Math.sin(this.time * 1.8 + a.seed * 9) * 0.05; o.push(at.say, a.x, y, a.z, 0, s * 0.575, s, s * 1.15); o.push(at.sleep, a.x, y, a.z, 0, s * 0.65, s * 0.62, s * 0.62);
    }
  }

  // ---- effects ----------------------------------------------------------------------------------------------------
  landed(f) {
    const a = f.to;
    if (a) { a.hide = Math.max(0, a.hide - (f.kind === 'pick' ? 1 : 0)); a.hit = 0; }
    if (f.kind === 'serve' && a) this.particles.burst('heart', a.x, a.y + a.top + 0.2, a.z);
    else if (f.kind === 'coin') this.particles.burst('coin', a ? a.x : f.x, a ? a.y + 1 : f.y, a ? a.z : f.z, 2);
    else if (f.kind === 'put') this.particles.burst('pop', f.x, f.y, f.z, 2);
  }
  // Called just before render(V) of the same V, so everybody in V counts, also those not drawn yet.
  events(list, V) {
    if (!list || this.fresh) return;                       // a first view is shown as it is, without its history
    for (let i = 0; i < list.length; i++) if (list[i]) try { this.effect(list[i], V); } catch (e) { this.trouble(e); }
  }
  // The player or helper who did it, or null.
  doer(ev, V) {
    let q = own(V.players, ev.pid); if (q) return this.actor(this.players, ev.pid, q, capyTop(q), 0);
    q = ev.hid === undefined ? undefined : find(V.helpers, ev.hid); const kind = q && own(ROLE_KIND, q.role); return kind ? this.actor(this.helpers, q.id, q, HELPER_TOP[kind], 0) : null;
  }
  effect(ev, V) {
    const P = this.particles, F = this.flights, who = this.doer(ev, V), x = num(ev.x, who ? who.x : this.at.x), z = num(ev.z, who ? who.z : this.at.z);
    switch (ev.e) {
      case 'pick': {
        const s = own(STATIONS, ev.src); if (!who || !own(ITEMS, ev.item)) break; let fx = x, fy = 1, fz = z;
        if (s && s.type === 'machine') { outSlot(Math.max(0, (V.machines[ev.src]?.out || 0) % 8), slot); fx = s.x + slot[0]; fy = slot[1]; fz = s.z + slot[2]; }
        else if (s && s.type === 'source') { const l = SLOTS[MODELS[ev.src]], q = l[clamp(V.sources[ev.src]?.n || 0, 0, l.length - 1)]; fx = s.x + q[0]; fy = q[1]; fz = s.z + q[2]; }
        who.hide++; F.add(ev.item, fx, fy, fz, who, 0, 0, 0, { dur: 0.3, arc: 0.7, kind: 'pick' }); break;
      }
      case 'put': {
        const s = own(STATIONS, ev.to); if (!who || !own(ITEMS, ev.item)) break; let tx = x, ty = 0.7, tz = z;
        if (s && s.type === 'machine') { inSlot(Math.max(0, ((V.machines[ev.to]?.in || 1) - 1) % 12), slot); tx = s.x + slot[0]; ty = slot[1]; tz = s.z + slot[2]; }
        F.add(ev.item, who.x, who.y + who.hand, who.z, null, tx, ty, tz, { dur: 0.32, arc: 0.7, kind: 'put' }); break;
      }
      case 'toss': {
        const s = STATIONS.compost; if (!who || !Array.isArray(ev.items)) break; const n = Math.min(ev.items.length, 14); this.places.compost.hit = -0.4;
        for (let i = 0; i < n; i++) if (own(ITEMS, ev.items[i])) F.add(ev.items[i], who.x, who.y + who.hand, who.z, null, s.x + Math.sin(i * 2.4) * 0.25, 0.8, s.z + Math.cos(i * 2.4) * 0.25, { dur: 0.4, arc: 0.9, delay: i * 0.04, kind: 'put' }); break;
      }
      case 'serve': { if (!own(ITEMS, ev.item)) break; const q = find(V.guests, ev.guest), top = q && own(GUEST_TOP, q.kind), g = top ? this.actor(this.guests, q.id, q, top, 0) : null; F.add(ev.item, who ? who.x : x, who ? who.y + who.hand : 1.4, who ? who.z : z, g || null, x, 1, z, { dur: 0.4, arc: 1, kind: 'serve' }); break; }
      case 'pay': {
        const s = own(STATIONS, ev.pool); if (!s || !s.pile) break; const n = clamp(Math.ceil(num(ev.amount, 1) / 6), 2, 6);
        for (let i = 0; i < n; i++) F.add('coin', x, 0.8, z, null, s.pile.x, 0.3, s.pile.z, { dur: 0.5, arc: 1.5, delay: i * 0.06, kind: i ? '' : 'coin' }); if (ev.tip > 0) P.burst('spark', x, 1.1, z, 4); this.piles[ev.pool].hit = -0.45; break;
      }
      case 'collect': {
        const pile = own(STATIONS, ev.pool)?.pile || { x, z }; if (!who) break; const n = clamp(Math.ceil(num(ev.amount, 1) / 4), 3, 12);
        for (let i = 0; i < n; i++) F.add('coin', pile.x + Math.sin(i * 2.4) * 0.3, 0.2 + i * 0.03, pile.z + Math.cos(i * 2.4) * 0.3, who, 0, 0, 0, { dur: 0.34, arc: 1.1, delay: i * 0.035, kind: i % 3 ? '' : 'coin' }); break;
      }
      case 'pour': { const p = own(UNLOCKS, ev.id)?.pad; if (!p) break; this.pads[ev.id].hit = 0; for (let i = 0; i < 2; i++) F.add('coin', who ? who.x : x, 1.5, who ? who.z : z, null, p.x + (Math.random() - 0.5) * 1.1, 0.1, p.z + 0.2 + Math.random() * 0.6, { dur: 0.36, arc: 0.7, delay: i * 0.06, kind: i ? '' : 'coin' }); break; }
      case 'made': { const s = own(STATIONS, ev.at); if (!s) break; this.places[ev.at].hit = 0; P.burst('pop', s.x + 0.55, 1.1, s.z + 0.2, 3); break; }
      case 'unlock': {
        const p = own(UNLOCKS, ev.id)?.pad; if (!p) break; P.burst('puff', p.x, 0.2, p.z, 12, 3); P.burst('spark', p.x, 0.8, p.z, 18, 2.4, 0.08); P.burst('confetti', p.x, 0.9, p.z, 18, 1.5, 0.1);
        for (const id of STATION_IDS) if (STATIONS[id].unlock === ev.id) { this.places[id].age = 0; if (STATIONS[id].x !== p.x || STATIONS[id].z !== p.z) P.burst('spark', STATIONS[id].x, 0.8, STATIONS[id].z, 14, 2.4, 0.15); } break;
      }
      case 'upgrade': for (const id in V.players) { const a = this.players.get(id); if (a) { P.burst('spark', a.x, 0.6, a.z, 10, 1.2); a.hit = 0; } } break;
      case 'emote': if (who) { who.hit = 0; if (ev.k === 'heart') P.burst('heart', who.x, 1.7, who.z, 4); } break;
      case 'done': this.party = 6; for (let i = 0; i < 5; i++) P.burst('confetti', this.at.x + (i - 2) * 1.8, 0.5, this.at.z + (i % 2) * 3 - 1, 30, 1.5, i * 0.12); break;
      case 'join': case 'leave': P.burst('puff', x, 0.4, z, 8, 1.5); if (ev.e === 'join') P.burst('spark', x, 0.9, z, 8, 1.4); break;
    }
  }
}
