// Draws a view V of the state (docs/SPEC.md): one World per page, no game rules in here.
// Models live in world/*.js. Each kind of thing is an instanced batch that is refilled every frame, so what comes and
// goes in V costs neither draw calls nor GPU objects.
import * as THREE from 'three';
import { PLACES, EMOTES, padLimit, placeOf } from '/shared/config.js';
import { Batch, clearKit } from './world/kit.js';
import { makeLook, waterMaterial, steamMaterial } from './world/shading.js';
import { capybara, guest, helper, towel, tray, COLOR_HEX, GUEST_TOP, HELPER_TOP } from './world/animals.js';
import { CLOTHES } from '/shared/wardrobe.js';
import { clothesGeometry, HAT_TOP, BARE_TOP, DUCKS } from './world/clothes.js';
import { ITEM_MODELS, itemGeometry, coinGeometry, PILE, pileCount } from './world/items.js';
import { STATION_MODELS, SLOTS, modelOf, inSlot, outSlot, waterGeometry, WATER_Y } from './world/stations.js';
import { Garden } from './world/garden.js';
import { Beach, tideMaterial } from './world/beach.js';
import { BEACH_MODELS, BOWLS, COCONUTS, PACKETS, tideGeometry } from './world/beach-stations.js';
import { THING_MODELS, castle, SEAT_Y } from './world/beach-things.js';
import { BeachLife } from './world/beach-life.js';
import { BEACH_CREATURES, BEACH_TOP } from './world/beach-creatures.js';
import { BEACH_GOODS } from './world/beach-goods.js';
import { Autumn, AUTUMN_LIGHT } from './world/autumn.js';
import { AutumnLife, autumnInSlot, autumnOutSlot, autumnWater, autumnSteam } from './world/autumn-life.js';
import { AUTUMN_CREATURES, AUTUMN_TOP } from './world/autumn-creatures.js';
import { AUTUMN_GOODS } from './world/autumn-goods.js';
import { AUTUMN_COUNTERS, COUNTER_SLOTS, onionBed } from './world/autumn-counters.js';
import { AUTUMN_MODELS, AUTUMN_SLOTS, tubGeometry, WATER_Y as TUB_Y, TABLE_SEAT_Y, FEAST_SEAT_Y, FEAST_SEATS, forno } from './world/autumn-stations.js';
import { Atlas, Sprites, PAD_ICON, UPRIGHT } from './world/sprites.js';
import { Particles, Flights } from './world/effects.js';

const PITCH = (52 * Math.PI) / 180, FOV = 36, WET = -0.37, STACK = 0.3, CLOSE_PITCH = 0.42;
const SUN = new THREE.Vector3(-0.42, 0.82, 0.4).normalize(), LOW_SUN = new THREE.Vector3(-0.8, 0.43, 0.32).normalize();
const NOTHING = [];
const DAY = { sunColor: 0xffe9cb, sunIntensity: 2.45, skyColor: 0xfdf6ee, skyIntensity: 2.05, low: 0 };
const SPRING_WET = { y: WET, hop: 0.75 }, TUB_WET = { y: 0.32, hop: 0.81, bubble: 1.06 };
const SIT = { chairs: { y: SEAT_Y, hop: 0.45, low: true } };
const SOURCE = {
  tree: { liftY: 0.19, bob: true, upright: true, scale: 0.98 },
  palm: { liftY: 0.4, leaves: [1.85, 1.53, 1.51, 0.84, 1] },
  acaiBar: { count: 0.84, y: 0.2, upright: true, scale: 0.82 },
  vine: { leaves: [1.65, 1.22, 1.46, 0.75, 1.35], canopy: 2.16, scale: 1.17, upright: true },
  araucaria: { leaves: [1.95, 1.85, 2.5, 0.65, 1.32], canopy: 4.03, scale: 1.18, upright: true },
  dough: { count: 0.75, y: 0.34, scale: 1.14, upright: true },
  dairy: { count: 0.92, y: 0.39, scale: 1.16, upright: true },
  bed: { count: 0.75, y: 0.25, scale: 1.21, upright: true },
  onionBed: { count: 0.75, y: 0.25, scale: 1.21, upright: true },
  bananaTree: { leaves: [1.8, 1.5, 1.7, 0.75, 1.25], canopy: 2.75, scale: 1.25, upright: true },
  smokehouse: { count: 0.91, y: 0.3, scale: 1.36, upright: true },
};
const AUTUMN_ICONS = { vine2: 'vine', pinhao: 'pot', pizza: 'pizzaMucarela', araucaria2: 'araucaria', tomate: 'pizzaMarguerita', festa: 'longTable', banana: 'bananaTree', calabresa: 'smokehouse', luzes: 'lights' };
const SCENES = {
  spring: { Scenery: Garden, sky: 0xd4eabf, grounds: 0xa3ae8c, hot: true, waterGeometry, waterMaterial, waterY: WATER_Y,
    creatures: null, tops: GUEST_TOP, helperTops: HELPER_TOP, goods: null, models: STATION_MODELS, slots: SLOTS, padIcon: PAD_ICON },
  summer: { Scenery: Beach, sky: 0xbce7f4, grounds: 0xd3b995, waterGeometry: tideGeometry, waterMaterial: tideMaterial, waterY: 0.24,
    creatures: BEACH_CREATURES, tops: BEACH_TOP, helperTops: BEACH_TOP, goods: BEACH_GOODS, models: { compost: STATION_MODELS.compost, ...BEACH_MODELS, ...THING_MODELS }, slots: { palm: COCONUTS, acaiBar: BOWLS },
    padIcon: (id, u, stations, cfg) => u.helper ? cfg.helpers[u.helper] : id === 'freezer' ? 'picole' : id === 'acai' ? 'acaiBar' : stations[id]?.model || 'spark',
    // the camera goes a little further on the side of the truck, which stands beyond the fence; show: most goods drawn on a machine
    Life: BeachLife, paint: 'beach', seating: SIT, drawSeat: (life, V, id, see, grow, dt) => life.chairs(V, id, see, grow, dt), piece: ['castlePiece', () => castle(0, 0, true)], building: 'castle',
    south: (V, me) => (V.unlocked?.truck && me ? 1.2 * clamp((me.x - 0.5) / 3, 0, 1) : 0), show: [6, 4] },
  autumn: { Scenery: Autumn, ...AUTUMN_LIGHT, hot: true, movingSteam: true, steamMaterial: autumnSteam, waterGeometry: tubGeometry, waterMaterial: autumnWater, waterY: TUB_Y, wet: TUB_WET,
    creatures: AUTUMN_CREATURES, tops: AUTUMN_TOP, helperTops: AUTUMN_TOP, goods: AUTUMN_GOODS,
    models: { compost: STATION_MODELS.compost, ...AUTUMN_COUNTERS, ...AUTUMN_MODELS, onionBed: [onionBed, false] }, slots: { ...AUTUMN_SLOTS, ...COUNTER_SLOTS, onionBed: COUNTER_SLOTS.bed },
    padIcon: (id, u, stations, cfg) => u.helper ? cfg.helpers[u.helper] : AUTUMN_ICONS[id] || stations[id]?.model || 'spark',
    Life: AutumnLife, paint: 'autumn', drawSeat: (life, V, id, see, grow) => life.table(V, id, see, grow), seating: { table: { y: TABLE_SEAT_Y, hop: 0.62, table: true }, longTable: { y: FEAST_SEAT_Y, seats: FEAST_SEATS, hop: 0.62, table: true } }, piece: ['fornoPiece', () => forno(0, 0, false, false)], building: 'forno',
    show: [6, 4], machineIn: autumnInSlot, machineOut: autumnOutSlot, machineSize: [0.91, 1.03], countStyle: [0.33, 0.78], carrySize: 1.1, pileSize: 1.13 },
};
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
const padShown = (V, id, a) => { if (V.unlocked?.[id]) return false; for (let i = 0; i < a.length; i++) if (!V.unlocked?.[a[i]]) return false; return true; };
const opened = (V, s) => !s.unlock || !!V.unlocked?.[s.unlock];
const emoteOf = (V, q) => (q.emote && !(q.emote.until < V.time) && EMOTES.includes(q.emote.k) ? q.emote.k : '');
// Ids in V and in events come from outside: only a table's own entries count, never inherited names like "constructor".
const own = (table, id) => (table && typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : undefined);
const find = (list, id) => { for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i]; return undefined; };
// What a player wears in `slot`; views without a wardrobe wear the orange.
const worn = (q, slot) => { const look = q.look; if (!look) return slot === 'hat' ? 'orange' : ''; const c = own(CLOTHES, look[slot]); return c && c.slot === slot ? look[slot] : ''; };
const capyTop = (q) => HAT_TOP[worn(q, 'hat')] || BARE_TOP;
const num = (v, or) => (Number.isFinite(v) ? v : or), whole = (v) => Math.max(0, Math.round(num(v, 0)));
const slot = [0, 0, 0], mood = [0, 0, 0];

export class World {
  constructor(canvas, place = 'spring', layouts = undefined) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    this.shadowEvery = 1; /* drawn anew every n-th frame */ r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    const scene = (this.scene = new THREE.Scene()); scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0xd4eabf, 40, 90);
    this.camera = new THREE.PerspectiveCamera(FOV, 0.5, 4, 120);
    this.skyLight = new THREE.HemisphereLight(0xfdf6ee, 0xa3ae8c, 2.05); scene.add(this.skyLight);
    const sun = (this.sun = new THREE.DirectionalLight(0xffe9cb, 2.45)); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.2;
    scene.add(sun, sun.target);
    this.sunDir = new THREE.Vector3(); this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.sunLow(0);

    this.look = makeLook(); this.common = Object.create(null);
    const add = (key, geo, max, o) => (this.common[key] = new Batch(scene, geo, this.look, max, o));
    add('capy', capybara({ bare: true }), 20, { rig: true });
    // Clothes, the players and their trays travel along.
    this.clothes = {}; for (const id in CLOTHES) this.clothes[id] = add('wear ' + id, clothesGeometry(id), id === 'ducks' ? 24 : 8, { rig: true, cast: CLOTHES[id].slot === 'hat' && id !== 'ducks' });
    add('coin', coinGeometry(), 420, { cast: false }); add('towel', towel(), 40, { cast: false }); add('tray', tray(), 16);
    this.particles = new Particles(320); this.flights = new Flights(110); this.flights.landed = (f) => this.landed(f);
    this.players = new Map(); this.helpers = new Map(); this.guests = new Map(); this.movers = new Map();
    this.time = 0; this.frame = 0; this.warned = false; this.pid = null; this.at = new THREE.Vector3(0, 0, -4); this.closeUp = null; this.near = 0; this.focus = null; this.spot = { x: 0, z: 0, px: 0, py: 0, d: 10 };
    this.last = { calls: 0, triangles: 0, geometries: 0, textures: 0 };
    this.crowds = [this.players, this.helpers, this.guests, this.movers];
    this.leave = (a, id, crowd) => { if (a.seen === this.frame) return; if (this.sees(a.x, a.z, 1)) this.particles.burst('pop', a.x, 0.6, a.z, 4, 3); crowd.delete(id); };
    this.vp = new THREE.Matrix4(); this.tmp = new THREE.Vector3(); this.m4 = new THREE.Matrix4();
    this.setPlace(own(SCENES, place) ? place : 'spring', layouts);
    this.resize(canvas.clientWidth || 390, canvas.clientHeight || 844, globalThis.devicePixelRatio || 1);
  }
  // layouts: S.layouts; another layout of the same place is another place to draw.
  setPlace(place, layouts) {
    const spec = own(SCENES, place), cfg = own(PLACES, place) && placeOf({ place, layouts }); if (!cfg || !spec || cfg === this.cfg) return;
    if (this.land) { this.release(this.land); this.scene.remove(this.land); this.atlas.texture.dispose(); }
    this.place = place; this.cfg = cfg; this.spec = spec; this.life = null;
    // the day's light, whatever hour the last place was left at
    this.daylight();
    const land = (this.land = new THREE.Group()), look = this.look; this.scene.add(land);
    this.garden = new spec.Scenery(land, look, cfg);
    const B = (this.batches = Object.assign(Object.create(null), this.common));
    const add = (key, geo, max, o) => (B[key] = new Batch(land, geo, look, max, o));
    const creatures = spec.creatures;
    for (const k of cfg.guests) add(k, creatures ? creatures[k]() : guest(k), 32, { rig: true }).casters = 0;
    for (const k of Object.values(cfg.helpers)) add(k, creatures ? creatures[k]() : helper(k), 8, { rig: true });
    if (creatures?.vendor) { add('vendor', creatures.vendor(), 4, { rig: true }); add('bag', spec.models.bag[0](), 4); }
    this.goods = spec.goods || Object.fromEntries(ITEM_MODELS.map((id) => [id, null]));
    for (const id in this.goods) add(id, spec.goods ? spec.goods[id]() : itemGeometry(id), 200, { cast: false });
    this.places = Object.create(null); this.models = Object.create(null); this.pads = Object.create(null); this.piles = Object.create(null);
    this.stationIds = Object.keys(cfg.stations).filter((id) => cfg.stations[id].type !== 'sea'); this.padIds = Object.keys(cfg.unlocks);
    this.padIcons = Object.fromEntries(this.padIds.map((id) => [id, spec.padIcon(id, cfg.unlocks[id], cfg.stations, cfg)]));
    const counts = Object.create(null); let pools = 0;
    for (const id of this.stationIds) {
      const s = cfg.stations[id], model = (this.models[id] = s.model === 'bed' && s.item === 'cebola' ? 'onionBed' : s.model || modelOf(id));
      if (spec.models[model]) counts[model] = (counts[model] || 0) + 1;
      this.places[id] = { open: false, age: 9, hit: 9, phase: seedOf(id) * 6, work: 0, clearance: 1 };
      if (s.pile) this.piles[id] = { hit: 9 };
      if (s.type === 'pool' && !spec.seating?.[model]) pools++;
    }
    for (const id in spec.models) { const [make, rig] = spec.models[id]; if (counts[id]) add(id, make(), counts[id], { rig }); }
    if (spec.piece) add(spec.piece[0], spec.piece[1](), 1, { rig: true });
    if (!spec.building && cfg.stations[cfg.ending]?.type === 'decor') add('gold', capybara({ gold: true }), 1, { rig: true });
    for (const id of this.padIds) this.pads[id] = { age: 0, fill: 0, on: false, hit: 9, aside: 0 };
    this.water = new THREE.InstancedMesh(spec.waterGeometry(), spec.waterMaterial(look.time, look.dusk), pools);
    this.water.count = 0; this.water.frustumCulled = false; this.water.renderOrder = 2; land.add(this.water);
    this.steam = null;
    if (spec.hot) {
      // Room for eight puffs per bath and four over a working machine.
      const puff = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); puff.index = q.index; puff.setAttribute('position', q.attributes.position);
      this.seeds = new THREE.InstancedBufferAttribute(new Float32Array((pools * 8 + 4) * 4), 4); puff.setAttribute('iSeed', this.seeds); puff.instanceCount = 0;
      this.steam = new THREE.Mesh(puff, (spec.steamMaterial || steamMaterial)(look.time, look.dusk)); this.steam.frustumCulled = false; this.steam.renderOrder = 3; land.add(this.steam);
    } else this.seeds = null;
    const atlas = (this.atlas = new Atlas(cfg.unlocks, spec.paint)); this.onGround = new Sprites(land, atlas, 260, true); this.overlay = new Sprites(land, atlas, 700, false);
    if (spec.Life) this.life = new spec.Life(this, add);
    this.batchList = Object.values(B); clearKit();
    this.reset();
  }
  // Each place owns a subtree. Only the two lit materials, the rig depth material and travelling models are shared.
  release(group) {
    const materials = new Set(); group.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose(); if (o.isInstancedMesh) o.dispose();
      const m = o.material; if (m !== this.look.plain && m !== this.look.rigged) materials.add(m);
    });
    for (const m of materials) { if (m.map) m.map.dispose(); m.dispose(); }
  }

  daylight() {
    const s = this.spec;
    this.scene.background.set(s.sky); this.scene.fog.color.set(s.sky); this.skyLight.groundColor.set(s.grounds);
    this.look.dusk.value = 0; this.sunLow(s.low ?? DAY.low); this.sun.color.set(s.sunColor ?? DAY.sunColor); this.sun.intensity = s.sunIntensity ?? DAY.sunIntensity;
    this.skyLight.color.set(s.skyColor ?? DAY.skyColor); this.skyLight.intensity = s.skyIntensity ?? DAY.skyIntensity;
  }

  // Where the sun stands: 0 by day, 1 low in the west. Its shadows get long and soft.
  sunLow(k) {
    const d = this.sunDir.copy(SUN).lerp(LOW_SUN, k).normalize(); this.right.set(0, 1, 0).cross(d).normalize(); this.up.copy(d).cross(this.right); this.sun.shadow.radius = 2.2 + 2.6 * k;
  }

  setLocal(pid) { if (pid !== this.pid) { this.pid = pid; this.fresh = true; } }

  // Forget everything in motion (effects, smoothing, celebration): the next render shows its view exactly as it is.
  reset() {
    this.flights.clear(); this.particles.clear(); for (const c of this.crowds) c.clear(); this.party = 0; this.life?.reset(); this.fresh = true; this.openMask = -1; this.pools = 0;
    for (const id of this.stationIds) { const p = this.places[id]; p.open = false; p.age = p.hit = 9; p.finished = p.baking = null; p.clearance = 1; } for (const id of this.padIds) { const p = this.pads[id]; p.on = false; p.hit = 9; } for (const id in this.piles) this.piles[id].hit = 9;
  }
  // One broken entity or event is skipped; the frame goes on.
  trouble(e) { if (!this.warned) { this.warned = true; console.warn('World skipped something it could not draw:', e); } }

  resize(w, h, dpr = 1) {
    this.w = w = Math.max(1, w); this.h = h = Math.max(1, h);
    this.renderer.setPixelRatio(Math.min(dpr || 1, 2)); this.renderer.setSize(w, h, false); this.renderer.shadowMap.needsUpdate = true;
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
  sees(x, z, r, y = 0.6) {
    const e = this.vp.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) return false;
    const px = Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) / w, py = Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    return px < 1 + (2 * r) / this.viewW && py < 1 + (2.4 * r) / this.viewH;
  }
  stats() { return { ...this.last }; }
  dispose() {
    this.release(this.scene); this.look.plain.dispose(); this.look.rigged.dispose();
    this.atlas.texture.dispose(); this.look.riggedDepth.dispose(); this.sun.shadow.dispose(); this.renderer.dispose();
  }

  // ---- actors: whatever walks -------------------------------------------------------------------------------------
  // The drawn state of an entity; null if it has no usable position.
  actor(crowd, key, q, top, dt) {
    if (typeof key !== 'string' || !Number.isFinite(q?.x) || !Number.isFinite(q.z)) return null;
    let a = crowd.get(key);
    if (!a) {
      a = { x: q.x, y: 0, z: q.z, rx: q.x, rz: q.z, ox: 0, oz: 0, slide: 0, ry: num(q.ry, 0), vx: 0, vz: 0, phase: seedOf(key) * 6, seed: seedOf(key), walk: this.fresh && q.moving ? 1 : 0, arms: this.fresh && q.carry && q.carry.length ? 1 : 0, joy: 0, swayX: 0, swayZ: 0,
        hide: 0, hit: 9, age: this.fresh ? 9 : 0, wet: -1, chair: false, push: 0, splash: false, love: 0, trail: 0, top, hand: top, seen: 0 };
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
    batch.anim(a.phase, w, Math.max(a.arms, a.push * 0.64), nod - 0.05 * Math.sin(this.time * 1.1 + a.seed * 7) * (1 - w), joy || Math.min(0.5, blink), Math.sin(this.time * 0.5 + a.seed * 20) * 0.18 * (1 - w));
  }
  drawCarry(a, carry, dt) {
    const have = carry ? carry.length : 0, n = Math.max(0, have - a.hide), e = 1 - Math.exp(-dt * 14);
    a.arms += ((have ? 1 : 0) - a.arms) * e;
    const wide = have > 8 ? 3 : have > 1 ? 2 : 1, base = a.y + a.top + 0.03, c = Math.cos(a.ry), s = Math.sin(a.ry); a.hand = a.top + 0.1 + Math.ceil(n / wide) * STACK;
    if (a.arms < 0.3) return;
    this.batches.tray.push(a.x, base, a.z, a.ry, 0, Math.sin(a.phase) * 0.03 * a.walk);
    for (let i = 0; i < n; i++) {
      if (!Object.hasOwn(this.goods, carry[i])) continue; const batch = this.batches[carry[i]];
      const row = Math.floor(i / wide), inRow = Math.min(wide, have - row * wide), ox = ((i % wide) - (inRow - 1) / 2) * (wide > 2 ? 0.33 : 0.4), lag = (row + 1) * (row + 1);
      const wob = Math.sin(this.time * 6 + row * 0.7 + a.seed * 9) * 0.006 * row * a.walk;
      batch.push(a.x + ox * c + a.swayX * lag * 0.5 + wob, base + 0.04 + row * STACK, a.z - ox * s + a.swayZ * lag * 0.5, a.ry + (i % 3) * 0.2, a.swayZ * (row + 1), -a.swayX * (row + 1), (this.spec.carrySize ?? 0.84));
    }
  }

  // Close to the local player, whatever stands between them and the camera is left out.
  inTheWay(x, z) { const s = this.spot; return this.near > 0.3 && z > s.z + 0.3 && z < s.z + 10 && Math.abs(x - s.x) < 4.5; }

  // ---- frame ------------------------------------------------------------------------------------------------------
  render(V, dt) {
    dt = clamp(dt || 0, 0, 0.1); this.time += dt; this.frame++; this.look.time.value = this.time % 3600;
    this.moveCamera(V, dt);
    for (const b of this.batchList) b.begin(); this.onGround.begin(); this.overlay.begin();
    const here = (V.place ?? 'spring') === this.place;
    if (this.life) this.life.update(V, dt, here);
    if (here) { this.drawStations(V, dt); this.drawPads(V, dt); this.drawPiles(V, dt); }
    else { this.water.visible = false; if (this.steam) this.steam.geometry.instanceCount = 0; this.openMask = -1; }
    this.drawPeople(V, dt, here); if (here) this.drawGuests(V, dt);
    if (here) for (let i = 0; i < this.crowds.length; i++) this.crowds[i].forEach(this.leave);
    if (this.party > 0) { this.party -= dt; if (Math.random() < dt * 9) this.particles.burst('confetti', this.at.x + (Math.random() - 0.5) * 7, 1 + Math.random() * 3, this.at.z + (Math.random() - 0.5) * 9, 14); }
    this.flights.update(dt, this.batches); this.particles.update(dt, this.overlay); this.drawEmotes(V, here); if (this.life) this.life.draw?.(dt);
    for (const b of this.batchList) b.end(); this.onGround.end(); this.overlay.end();
    if (this.steam) this.steam.visible = this.steam.geometry.instanceCount > 0 && this.near < 0.3;
    const shadows = this.renderer.shadowMap; shadows.autoUpdate = this.shadowEvery < 2 || this.fresh; shadows.needsUpdate ||= this.frame % this.shadowEvery === 0;
    this.fresh = false;
    const info = this.renderer.info; info.autoReset = false; info.reset();     // counted by hand, so the shadow pass is included
    this.renderer.render(this.scene, this.camera);
    const l = this.last; l.calls = info.render.calls; l.triangles = info.render.triangles; l.geometries = info.memory.geometries; l.textures = info.memory.textures;
  }

  moveCamera(V, dt) {
    let me = own(V.players, this.pid); if (!me) for (const id in V.players) { me = V.players[id]; break; }
    if (me && !(Number.isFinite(me.x) && Number.isFinite(me.z))) me = null;
    this.focus = me;
    const WORLD = this.cfg.world, lx = Math.max(0, WORLD.maxX + 0.9 - this.viewW / 2), k = this.fresh ? 1 : 1 - Math.exp(-dt * 6);
    const lo = Math.min(-3, WORLD.minZ + this.reach * 0.66), hi = Math.max(-3, WORLD.maxZ - this.reach * 0.55 + (this.spec.south?.(V, me) || 0));
    let gx = soft(me ? me.x : this.cfg.spawn.x, Math.min(0, WORLD.minX - 0.9 + this.viewW / 2), lx, 0.7), gz = soft(me ? me.z : -2, lo, hi, 1.4);
    const gaze = this.life && !this.closeUp ? this.life.gaze?.(dt, V) : 0;
    if (gaze) { const target = this.life.gazeTarget; gx += ((target?.x ?? clamp(gx, -lx, Math.min(lx, 1.5))) - gx) * gaze; gz += ((target?.z ?? lo) - gz) * gaze; }
    this.at.x += (gx - this.at.x) * k; this.at.z += (gz - this.at.z) * k;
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
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(this.sunDir, 32);
  }

  drawStations(V, dt) {
    let mask = 0; this.pools = 0;
    for (let i = 0; i < this.stationIds.length; i++) { const id = this.stationIds[i], s = this.cfg.stations[id], open = opened(V, s); if (open) mask |= 1 << i; try { this.drawStation(V, id, s, open, dt); } catch (e) { this.trouble(e); } }
    const pools = this.pools; this.water.count = pools; this.water.visible = pools > 0; if (pools) this.water.instanceMatrix.needsUpdate = true;
    if (this.spec.movingSteam) this.life.steams(V);
    else if (this.steam && mask !== this.openMask) { this.openMask = mask; this.placeSteam(V); }
  }
  drawStation(V, id, s, open, dt) {
    const B = this.batches, p = this.places[id];
    if (open && !p.open) p.age = this.fresh ? 9 : 0; p.open = open; p.age += dt; p.hit += dt; if (!open) return;
    if (s.type === 'vendor') { this.drawVendor(V, id, s, dt); return; }
    if (s.type === 'feast') { this.life.feast.table(s, p, dt); return; }
    if (s.type === 'truck') { this.life?.truck(V, id, s, p.age < 1 ? 1 - Math.exp(-p.age * 6) * Math.cos(p.age * 13) : 1, dt); return; }
    const see = this.sees(s.x, s.z, 2.6) && !this.inTheWay(s.x, s.z), model = this.models[id], grow = p.age < 1 ? 1 - Math.exp(-p.age * 6) * Math.cos(p.age * 13) : 1, hit = p.hit > 0 && p.hit < 0.5 ? Math.sin(p.hit * 20) * Math.exp(-p.hit * 8) * 0.1 : 0;
    const sx = grow * (1 - hit * 0.6), batch = B[model], canopy = SOURCE[model]?.canopy;
    const sy = grow * (1 + hit) * (canopy ? this.clearCanopy(s, p, canopy, dt) : 1);
    if (s.type === 'pool' && this.inTheWay(s.x, s.z)) return;
    if (s.type === 'pool' && this.spec.seating?.[model]) { if (see) batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); this.spec.drawSeat(this.life, V, id, see, grow, dt); return; }
    if (s.type === 'pool') { this.water.setMatrixAt(this.pools++, this.m4.makeScale(sx, 1, sx).setPosition(s.x, this.spec.waterY * Math.min(1, grow), s.z)); if (see) batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); return; }
    if (!see) return;
    if (s.type === 'decor' && model === this.spec.building) { this.life[model](s, dt); return; }
    if (s.type === 'decor') { batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); B.gold.push(s.x, 0.62 * sy, s.z, 0, 0, 0, sx * 1.12, sy * 1.12, sx * 1.12).anim(0, 0, 0, -0.12); if (Math.random() < dt * 3) this.particles.burst('glint', s.x, 1.2 + Math.random(), s.z + 0.4); return; }
    if (s.type === 'bench' || s.type === 'oven') { batch.push(s.x, 0, s.z, 0, 0, 0, grow); this.life?.[s.type]?.(V, id, s, p, grow, dt); return; }
    batch.push(s.x, 0, s.z, 0, 0, 0, sx, sy, sx); if (s.type === 'compost') return;
    if (s.type === 'net') { this.life?.net(V, id, s, p, batch, dt); return; }
    if (s.type === 'source') {
      const src = own(V.sources, id), slots = this.spec.slots[model], q = this.focus, style = SOURCE[model], leaves = style?.leaves;
      // Lift foliage where it would cover the local capybara; the trunks and goods stay put.
      const lift = leaves && q ? leaves[4] * clamp(leaves[0] - Math.abs(q.x - s.x), 0, 1) * clamp(leaves[1] - Math.abs(s.z - q.z - leaves[2]) * leaves[3], 0, 1) : 0;
      p.phase += dt * 3.2; if (batch.a) batch.anim(p.phase, 1, 0, 0, 0, lift); this.life?.source?.(model, s, grow); if (!src || !slots) return;
      for (let i = 0; i < slots.length && i <= src.n; i++) {
        const ripe = i < src.n, k = ripe ? 1 : clamp(src.p || 0, 0, 1) * 0.75; if (k < 0.2) continue; const at = slots[i], x = at[0], y = at[1], z = at[2];
        const liftY = (style?.liftY || 0) * (1 - k) + (style?.bob ? Math.sin(this.time * 1.6 + i * 2) * 0.012 : 0);
        B[s.item].push(s.x + x * sx, y * sy + liftY, s.z + z * sx, i * 1.3, 0, style?.upright ? 0 : Math.sin(i * 5) * 0.25, k * sx * (style?.scale ?? 1)); if (!ripe) B[s.item].color(NEXT);
      }
      if (style?.count) this.count(src.n, s.x, style.y, s.z + style.count, src.n < s.max ? src.p : 0);
    } else {
      const m = own(V.machines, id), busy = m && m.in >= s.need && m.out < s.maxOut ? 1 : 0; p.work += (busy - p.work) * (this.fresh ? 1 : Math.min(1, dt * 5)); p.phase += dt * 7 * p.work; if (batch.a) batch.anim(p.phase, p.work, 0, 0);
      if (!m) return; const shake = Math.sin(this.time * 30) * 0.006 * p.work, show = this.spec.show, n = Math.min(m.in, show ? show[0] : 12), k = Math.min(m.out, show ? show[1] : 8);
      const inAt = this.spec.machineIn || inSlot, outAt = this.spec.machineOut || outSlot, size = this.spec.machineSize;
      for (let i = 0; i < n; i++) { inAt(i, slot, model); B[s.from].push(s.x + slot[0] * sx + shake, slot[1] * sy, s.z + slot[2] * sx, i * 1.7, 0, 0, (size?.[0] ?? 0.74) * sx); }
      for (let i = 0; i < k; i++) { outAt(i, slot, model); B[s.to].push(s.x + slot[0] * sx, slot[1] * sy, s.z + slot[2] * sx, 0, 0, 0, (size?.[1] ?? 0.78) * sx); }
      if (p.work > 0.5) { this.working(model, s, dt); this.life?.working?.(model, s); }
      const y = this.spec.countStyle?.[0] ?? (model === 'freezer' ? 0.45 : 0.24), z = s.z + (this.spec.countStyle?.[1] ?? 0.78);
      this.count(m.in, s.x - 0.55, y, z, p.work > 0.4 ? m.p : 0); if (m.out) this.count(m.out, s.x + 0.55, y, z, 0);
    }
  }
  // The fronds lift first. Where the upper branches would still cross the player's face, the crown
  // folds down below that sight line. Keeping the factor on the station lets its stock fold with it.
  clearCanopy(s, p, height, dt) {
    const q = this.focus, cam = this.camera.position;
    let target = 1;
    if (q && cam.z > s.z && s.z > q.z + 0.38) {
      const f = (s.z - q.z) / (cam.z - q.z), dx = Math.abs(q.x + (cam.x - q.x) * f - s.x), line = 0.93 + (cam.y - 0.93) * f;
      const across = clamp((0.88 - dx) / 0.62, 0, 1);
      target -= across * (1 - clamp((line - height * 0.19) / height, 0.32, 1));
    }
    p.clearance += (target - p.clearance) * (this.fresh ? 1 : 1 - Math.exp(-dt * 18));
    return p.clearance;
  }
  // What rises from the beach's kitchen while it works.
  working(model, s, dt) {
    const P = this.particles, r = Math.random;
    if (model === 'grill') { if (r() < dt * 5) P.burst('smoke', s.x + (r() - 0.5) * 0.8, 1.15, s.z - 0.35, 1); if (r() < dt * 3) P.burst('ember', s.x, 1.05, s.z - 0.34, 1); }
    else if (model === 'fryer') { if (r() < dt * 14) P.burst('bubbles', s.x - 0.06, 1.05, s.z - 0.3, 1); if (r() < dt * 1.5) P.burst('smoke', s.x - 0.06, 1.15, s.z - 0.4, 1); }
    else if (model === 'breading' && r() < dt * 4) P.burst('flour', s.x - 0.48, 0.95, s.z - 0.36, 2);
  }
  drawVendor(V, id, s, dt) {
    const q = own(V.movers, id); if (!q) return;
    const a = this.actor(this.movers, id, q, this.spec.tops.vendor, dt);
    if (!a || !this.sees(a.x, a.z, 1.6) || this.inTheWay(a.x, a.z)) return;
    this.drawWalker(a, this.batches.vendor, 1, null, -0.05);
    const step = Math.sin(a.phase), scale = this.spring(a); this.batches.bag.push(a.x, a.y, a.z, a.ry, a.walk * 0.05, step * 0.085 * a.walk, scale);
    const src = V.sources[id], n = src ? whole(src.n) : 0, c = Math.cos(a.ry), d = Math.sin(a.ry), b = this.batches[s.item];
    for (let i = 0; i < n && i < PACKETS.length; i++) {
      const p = PACKETS[i]; b.push(a.x + p[0] * c + p[2] * d, a.y + p[1], a.z - p[0] * d + p[2] * c, a.ry + p[3], p[4], p[5], p[6]);
    }
    if (this.near > 0.3) return;
    const o = this.overlay, at = this.atlas.at, x = a.x + 0.45, y = a.y + 0.42, z = a.z + 0.39;
    o.push(at.badge, x, y, z, 0, 0, 0.47, 0.47); o.number(Math.min(99, n), x, y, z, 0, 0, 0.33);
    const t = (this.time + 1.2) % 12, say = at.vendorCall;
    if (n && t < 2.9) o.push(say, a.x, a.y + a.top + 0.08, a.z, 0, 0.36, 0.66 * say.aspect, 0.66, null, Math.min(1, t * 5, (2.9 - t) * 4));
  }
  // Small round count on the front of a machine; the input one shows the progress around it.
  count(n, x, y, z, p) {
    y += 0.45 * Math.sin(PITCH); z += 0.45 * Math.cos(PITCH);   // towards the camera: the circle leans back, its top would sink into the counter
    const g = this.onGround, at = this.atlas.at; g.push(at.badge, x, y, z, 0, 0, 0.5, 0.5, null, 1, 0, UPRIGHT);
    if (p > 0) g.push(at.ring, x, y, z, 0, 0, 0.56, 0.56, RING[1], 1, 1 + clamp(p, 0, 1), UPRIGHT); g.number(Math.min(99, whole(n)), x, y, z, 0, 0, 0.36, 1, UPRIGHT);
  }
  placeSteam(V) {
    const d = this.seeds.array; let n = 0;
    for (const id of this.stationIds) {
      const s = this.cfg.stations[id]; if (!opened(V, s)) continue;
      if (s.type === 'pool') for (let i = 0; i < 8; i++) { d[n++] = s.x + Math.sin(i * 2.4 + s.z) * 1.6; d[n++] = 0.35; d[n++] = s.z + Math.cos(i * 1.9 + s.x) * 1.0; d[n++] = (i * 0.137 + Math.abs(s.x * 0.31 + s.z * 0.17)) % 1; }
      else if (id === 'steamer') for (let i = 0; i < 4; i++) { d[n++] = s.x + (i - 1.5) * 0.12; d[n++] = 1.2; d[n++] = s.z - 0.34; d[n++] = (i * 0.27) % 1; }
    }
    this.steam.geometry.instanceCount = n / 4; this.seeds.needsUpdate = true; this.steam.visible = n > 0;
  }

  drawPads(V, dt) { if (!V.unlocked || this.near > 0.3) return; for (let i = 0; i < this.padIds.length; i++) try { this.drawPad(V, this.padIds[i], dt); } catch (e) { this.trouble(e); } }
  // A savings box (`fills`) shows what it still takes for now, and never calls. The frame lies on the ground; icon, price and name go first into the top layer, so no scenery or passer-by hides them
  // and the guests' bubbles still come out above. While somebody is on the pad, the icon makes room in its corner.
  drawPad(V, id, dt) {
    const p = this.pads[id], u = this.cfg.unlocks[id], on = padShown(V, id, u.after), x = u.pad.x, z = u.pad.z, busy = on && this.crowded(V, x, z) ? 1 : 0; p.hit += dt;
    if (!on) { p.on = false; return; } const limit = padLimit(V, id), paid = num(V.pads?.[id], 0), full = u.fills && paid >= limit, share = limit ? Math.min(1, paid / limit) : 1; if (!p.on) { p.on = true; p.age = this.fresh ? 9 : 0; p.fill = share; p.aside = busy; } p.age += dt;
    p.fill += (share - p.fill) * Math.min(1, dt * 10); p.aside += (busy - p.aside) * (1 - Math.exp(-dt * 11)); if (!this.sees(x, z, 1.9)) return;
    const g = this.onGround, o = this.overlay, at = this.atlas.at, left = whole(limit - paid), rich = !u.fills && V.wallet >= left, k = p.age < 1 ? 1 - Math.exp(-p.age * 7) * Math.cos(p.age * 12) : 1;
    const beat = rich ? 1 + Math.sin(this.time * 4) * 0.025 : 1, s = 2.05 * k * beat * (p.hit < 0.15 ? 1.03 : 1), y = 0.065;
    g.push(at.padFill, x, y, z, 0, 0, s, s, PAD_BASE, 0.5); if (p.fill > 0.005) g.push(at.padFill, x, y, z, 0, 0, s, s, PAD_FILL, 0.95, 3 + p.fill); g.push(at.padEdge, x, y, z, 0, 0, s, s, rich ? PAD_ON : PAD_OFF, 1);
    const e = p.aside, size = (1 - e * 0.32) * k; if (e > 0.02) o.push(at.padFill, x - e * 1.02, y, z - (0.36 + e * 0.42) * k, 0, 0, size * 1.22, size * 1.22, CREAM, e);
    o.push(at[this.padIcons[id]] || at.spark, x - e * 1.02, y, z - (0.36 + e * 0.42) * k, 0, 0, size, size);
    const h = 0.52 * k, w = o.numberWidth(left, h), c = 0.42 * k;
    if (full) o.push(at.full, x, y, z + 0.62 * k, 0, 0, 0.46 * k * at.full.aspect, 0.46 * k); else { o.push(at.coin, x, y, z + 0.62 * k, -w / 2 - 0.05, 0, c, c); o.number(left, x, y, z + 0.62 * k, c / 2 + 0.03, 0, h); }
    const name = this.atlas.names[u.name], nh = 0.46 * k; o.push(name, x, y, z + 1.32 * k, 0, 0, nh * name.aspect, nh);
  }
  // Does anybody's body reach into the picture above (x, z)?
  crowded(V, x, z) {
    for (const id in V.players) { const q = V.players[id]; if (q && Math.abs(q.x - x) < 0.95 && q.z - z > -0.9 && q.z - z < 1.7) return true; }
    for (let i = 0; i < (V.helpers?.length || 0); i++) { const q = V.helpers[i]; if (q && Math.abs(q.x - x) < 0.95 && q.z - z > -0.9 && q.z - z < 1.7) return true; }
    return false;
  }
  // Standing on a pad: the name at the feet would cover the price.
  onPad(V, a) { for (const id of this.padIds) { const p = this.cfg.unlocks[id].pad; if (this.pads[id].on && Math.abs(a.x - p.x) < 1.4 && a.z - p.z < 1.3 && a.z - p.z > -0.8) return true; } return false; }
  drawPiles(V, dt) {
    const B = this.batches.coin;
    for (const id in this.piles) {
      const p = this.piles[id], s = this.cfg.stations[id], { x, z } = s.pile; p.hit += dt; const n = opened(V, s) ? pileCount(num(V.piles?.[id], 0)) : 0; if (!n || !this.sees(x, z, 0.8)) continue;
      this.onGround.push(this.atlas.at.puff, x + 0.08, 0.06, z - 0.05, 0, 0, 0.9 + n * 0.012, 0.8 + n * 0.012, SHADE, 0.4);
      const hop = p.hit < 0.4 ? Math.sin(p.hit * 8) * 0.12 * (1 - p.hit / 0.4) : 0;
      for (let i = 0; i < n; i++) { const c = PILE[i]; B.push(x + c[0], 0.03 + c[1] * (1 + hop * 2), z + c[2], i * 0.7, 0, 0, this.spec.pileSize ?? 1); }
      if (Math.random() < dt * 0.9) this.particles.burst('glint', x, 0.4, z, 1, 0.6);
    }
  }
  drawPeople(V, dt, here) {
    for (const id in V.players) try { this.drawPlayer(V, id, V.players[id], dt); } catch (e) { this.trouble(e); }
    if (here) for (let i = 0; i < (V.helpers?.length || 0); i++) try { this.drawHelper(V.helpers[i], dt); } catch (e) { this.trouble(e); }
  }
  // Arms forward: for players on the mark who bring the parasol, and for the jaguar at the parasol's foot.
  pushing(a, at, dt) { a.push += ((at && this.life?.pushes?.(a.x, a.z, at === 'foot') ? 1 : 0) - a.push) * (this.fresh ? 1 : 1 - Math.exp(-dt * 10)); }
  drawPlayer(V, id, q, dt) {
    const a = this.actor(this.players, id, q, capyTop(q), dt); if (!a || !this.sees(a.x, a.z, 1.2) || (id !== this.pid && this.inTheWay(a.x, a.z))) return;
    this.pushing(a, (!q.moving || Math.hypot(a.vx, a.vz) < 0.15) && !(q.carry && q.carry.length), dt);   // a thumb against the chairs stands still too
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
  flightHeight(a) { return 1.2 + Math.sin(this.time * 5 + a.seed * 6) * 0.09; }
  drawHelper(q, dt) {
    const kind = own(this.cfg.helpers, q.role); if (!kind) return; const a = this.actor(this.helpers, q.id, q, this.spec.helperTops[kind], dt); if (!a || !this.sees(a.x, a.z, 1.2) || this.inTheWay(a.x, a.z)) return;
    const b = this.batches[kind];
    this.pushing(a, q.role === 'shader' && q.rest !== true && 'foot', dt);
    if (this.cfg.flies?.includes(q.role)) {
      a.y = this.flightHeight(a); b.push(a.x, a.y, a.z, a.ry, 0.07, Math.sin(a.phase) * 0.07 * a.walk, 0.94).anim(this.time * 14 + a.seed * 6, 1, 0, -0.07);
    } else this.drawWalker(a, b, 0.94, null, -0.08);
    this.drawCarry(a, q.carry || NOTHING, dt);
  }
  drawGuests(V, dt) {
    for (let i = 0; i < (V.guests?.length || 0); i++) try { const q = V.guests[i], a = this.moveGuest(q, dt); if (a && a.wet < 1) this.drawGuest(q, a, dt); } catch (e) { this.trouble(e); }
    // soaking guests come second: only those pushed so far cast a shadow
    for (const k of this.cfg.guests) this.batches[k].casters = this.batches[k].n;
    for (let i = 0; i < (V.guests?.length || 0); i++) try { const q = V.guests[i], a = this.guests.get(q.id); if (a && a.seen === this.frame && a.wet >= 1) this.drawGuest(q, a, dt); } catch (e) { this.trouble(e); }
  }
  moveGuest(q, dt) {
    const top = this.cfg.guests.includes(q.kind) && own(this.spec.tops, q.kind); if (!top) return null; const pool = own(this.cfg.stations, q.pool), a = this.actor(this.guests, q.id, q, top, dt); if (!a) return null;
    const seat = this.spec.seating?.[pool?.model];
    const inside = pool && (pool.type === 'pool' || seat?.seats?.[q.seat]) && Math.abs(q.x - pool.x) < pool.solid.w / 2 - 0.25 && Math.abs(q.z - pool.z) < pool.solid.d / 2 - 0.25;
    // `wet` is how far a guest has settled in: in the water, or on a chair or stool.
    if (inside) { a.seat = seat; a.chair = !!a.seat; }
    if (a.wet < 0) a.wet = inside && a.age > 8 ? 1 : 0; const was = a.wet; a.wet = clamp(a.wet + (inside ? dt : -dt) / 0.34, 0, 1);
    if (was < 0.8 && a.wet >= 0.8 && inside) { this.particles.burst(a.chair ? 'pop' : 'splash', a.x, 0.35, a.z); a.hit = 0; }
    const walking = (q.st === 'walk' || q.st === 'leave') && a.wet < 0.5; a.walk += ((walking && Math.hypot(a.vx, a.vz) > 0.25 ? 1 : 0) - a.walk) * (1 - Math.exp(-dt * 10));
    return a;
  }
  drawGuest(q, a, dt) {
    if (!this.sees(a.x, a.z, 1.2) || this.inTheWay(a.x, a.z)) return;
    const batch = this.batches[q.kind], top = a.top, w = a.wet, chair = a.chair, wet = this.spec.wet || SPRING_WET;
    const cheer = this.life?.feast?.guestHop(q, a) || 0, hop = w > 0 && w < 1 ? Math.sin(w * Math.PI) * (a.seat?.hop ?? wet.hop) : 0, joy = q.st === 'happy' || cheer > 0 ? 1 : 0;
    const s = this.spring(a), hit = a.hit < 0.6 ? Math.sin(a.hit * 20) * Math.exp(-a.hit * 7) * 0.14 : 0, step = Math.sin(a.phase), bob = chair ? 0 : Math.sin(this.time * 1.5 + a.seed * 12) * 0.022 * w;
    const y = (a.y = (chair ? a.seat.y * w : wet.y * w * w) + hop + bob + cheer + Math.abs(step) * 0.07 * a.walk), sit = chair && w > 0.5;
    batch.push(a.x, y, a.z, a.ry, sit ? -0.22 * w : 0.05 * a.walk, step * 0.09 * a.walk + (joy ? Math.sin(this.time * 5 + a.seed * 9) * 0.07 : 0), s * (1 - hit * 0.5), s * (1 + hit), s * (1 - hit * 0.5));
    const blink = Math.max(0, Math.sin(this.time * 1.2 + a.seed * 40) * 30 - 29.2) * 0.62;
    batch.anim(sit ? 0 : a.phase, sit ? -w : a.walk, hop > 0 ? 0.8 : sit ? 0.12 : 0, sit ? 0.12 : -0.3 * w - 0.06, joy || Math.min(0.5, blink), Math.sin(this.time * 0.6 + a.seed * 20) * 0.22 * (1 - a.walk));
    a.hand = top + 0.1;
    if (w > 0.5 && !chair) { const back = 0.27 * w + 0.02; this.batches.towel.push(a.x - Math.sin(a.ry) * back, y + top - 0.02, a.z - Math.cos(a.ry) * back, a.ry + (a.seed - 0.5) * 0.3, -0.3, 0, s * 0.95).color(TOWELS[Math.floor(a.seed * 5)]); }
    if (joy) { a.love -= dt; if (a.love <= 0) { a.love = 0.8 + Math.random() * 0.5; this.particles.burst('heart', a.x, y + top + 0.2, a.z, 1); } }
    if (q.st === 'wait' && q.want && w > 0.9 && this.near < 0.3) {
      const m = clamp(num(q.mood, 1), 0, 1);
      if (a.seat?.table) this.life?.tableOrder(q, a, m); else this.bubble(a, q.want, m, top, y - bob, a.seat?.low, a.x, a.z, wet.bubble);
    }
  }
  // What a guest is waiting for: the item, how many are left, and the mood as a ring that slowly empties.
  // Under a beach chair's guest it hangs the other way up: behind the chairs are the parasol, its mark and who pushes.
  bubble(a, want, m, top, y, low, x = a.x, atZ = a.z, size = low ? 1.14 : 1.24, single = false) {
    if (!Object.hasOwn(this.goods, want.item) && !(this.place === 'autumn' && want.item === 'pizzaGigante')) return; const icon = this.atlas.at[want.item], left = whole(num(want.qty, single ? 1 : 0) - (want.got || 0)); if (!left) return;
    if (!icon) return;
    const o = this.overlay, at = this.atlas.at, by = low ? y + 0.55 : y + top + 0.3, z = low ? atZ + 0.4 : atZ, k = m < 0.5 ? m * 2 : m * 2 - 1, c0 = RING[m < 0.5 ? 0 : 1], c1 = RING[m < 0.5 ? 1 : 2]; for (let i = 0; i < 3; i++) mood[i] = c0[i] + (c1[i] - c0[i]) * k;
    const s = size * (a.hit < 0.4 ? 1 + Math.sin(a.hit * 8) * 0.16 : 1), up = 0.72 * s * 0.905 * (low ? -1 : 1), tag = low ? up - 0.32 * s : 0.33 * s;
    o.push(at.bubble, x, by, z, 0, (low ? -0.5 : 0.5) * s * (152 / 132), s, s * (152 / 132), null, 1, 0, low ? Math.PI : 0); o.push(at.ring, x, by, z, 0, up, s * 0.822, s * 0.822, mood, 1, 1.04 + m * 0.96);
    o.push(icon, x, by, z, 0, up, s * 0.56, s * 0.56);
    if (single && left === 1) return;
    o.push(at.badge, x, by, z, 0.4 * s, tag, 0.44 * s, 0.44 * s); o.number(left, x, by, z, 0.4 * s, tag, 0.38 * s);
  }
  drawEmotes(V, here) {
    if (this.near > 0.3) return;
    const o = this.overlay, at = this.atlas.at;
    for (const id in V.players) {
      const a = this.players.get(id), k = a && a.seen === this.frame ? emoteOf(V, V.players[id]) : ''; if (!k || !this.sees(a.x, a.z, 0.8)) continue; const icon = at[k];
      const s = 1.5 + Math.sin(this.time * 7) * 0.05, y = a.y + a.hand + 0.15; o.push(at.say, a.x, y, a.z, 0, s * 0.575, s, s * 1.15); o.push(icon, a.x, y, a.z, 0, s * 0.65, s * 0.66, s * 0.66);
    }
    // a helper having a break
    if (!here) return;
    for (let i = 0; i < (V.helpers?.length || 0); i++) {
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
    else if (f.kind === 'festa') this.particles.burst('flour', a.x, a.y + a.hand, a.z, 2);
    else if (f.kind === 'put') this.particles.burst('pop', f.x, f.y, f.z, 2);
  }
  // Called just before render(V) of the same V, so everybody in V counts, also those not drawn yet.
  events(list, V) {
    if (!list || (V.place ?? 'spring') !== this.place) return;
    // A first view has no history to replay, but the journey has just ended.
    for (let i = 0; i < list.length; i++) if (list[i] && (!this.fresh || list[i].e === 'arrive')) try { this.effect(list[i], V); } catch (e) { this.trouble(e); }
  }
  // The player or helper who did it, or null.
  doer(ev, V) {
    let q = own(V.players, ev.pid); if (q) return this.actor(this.players, ev.pid, q, capyTop(q), 0);
    q = ev.hid === undefined ? undefined : find(V.helpers || NOTHING, ev.hid); const kind = q && own(this.cfg.helpers, q.role); if (!kind) return null;
    const a = this.actor(this.helpers, q.id, q, this.spec.helperTops[kind], 0); if (a && this.cfg.flies?.includes(q.role)) a.y = this.flightHeight(a); return a;
  }
  effect(ev, V) {
    const P = this.particles, F = this.flights, who = this.doer(ev, V), x = num(ev.x, who ? who.x : this.at.x), z = num(ev.z, who ? who.z : this.at.z);
    switch (ev.e) {
      case 'pick': {
        const s = own(this.cfg.stations, ev.src); if (!who || !Object.hasOwn(this.goods, ev.item)) break; let fx = x, fy = 1, fz = z;
        if (s && s.type === 'truck') { this.life?.hatch(V, ev.src, s, slot); fx = slot[0]; fy = slot[1]; fz = slot[2]; }
        else if (s && s.type === 'net') { fx = s.x; fy = 0.5; fz = s.z; this.particles.burst('splash', s.x, 0.2, s.z, 5); }
        else if (s && this.life?.kitchenSlot?.(V, ev.src, s, false, slot, ev.item)) { fx = slot[0]; fy = slot[1]; fz = slot[2]; }
        else if (s && s.type === 'machine') { (this.spec.machineOut || outSlot)(Math.max(0, (V.machines?.[ev.src]?.out || 0) % 8), slot, this.models[ev.src]); fx = s.x + slot[0]; fy = slot[1]; fz = s.z + slot[2]; }
        else if (s && s.type === 'vendor') { const q = own(V.movers, ev.src); if (q) { fx = q.x; fz = q.z; } }
        else if (s && s.type === 'source') { const l = this.spec.slots[this.models[ev.src]], q = l[clamp(V.sources?.[ev.src]?.n || 0, 0, l.length - 1)]; fx = s.x + q[0]; fy = q[1]; fz = s.z + q[2]; }
        who.hide++; F.add(ev.item, fx, fy, fz, who, 0, 0, 0, { dur: 0.3, arc: 0.7, kind: 'pick' }); break;
      }
      case 'put': {
        if (this.life?.feast?.put(ev, V, who)) break;
        const s = own(this.cfg.stations, ev.to); if (!who || !Object.hasOwn(this.goods, ev.item)) break; let tx = x, ty = 0.7, tz = z;
        if (s && this.life?.kitchenSlot?.(V, ev.to, s, true, slot, ev.item)) { tx = slot[0]; ty = slot[1]; tz = slot[2]; }
        else if (s && s.type === 'machine') { (this.spec.machineIn || inSlot)(Math.max(0, ((V.machines?.[ev.to]?.in || 1) - 1) % 12), slot, this.models[ev.to]); tx = s.x + slot[0]; ty = slot[1]; tz = s.z + slot[2]; }
        F.add(ev.item, who.x, who.y + who.hand, who.z, null, tx, ty, tz, { dur: 0.32, arc: 0.7, kind: 'put' }); break;
      }
      case 'toss': {
        const s = this.cfg.stations.compost; if (!who || !Array.isArray(ev.items)) break; const n = Math.min(ev.items.length, 14); this.places.compost.hit = -0.4;
        for (let i = 0; i < n; i++) if (Object.hasOwn(this.goods, ev.items[i])) F.add(ev.items[i], who.x, who.y + who.hand, who.z, null, s.x + Math.sin(i * 2.4) * 0.25, 0.8, s.z + Math.cos(i * 2.4) * 0.25, { dur: 0.4, arc: 0.9, delay: i * 0.04, kind: 'put' }); break;
      }
      case 'serve': { if (!Object.hasOwn(this.goods, ev.item)) break; const q = find(V.guests || NOTHING, ev.guest); if (this.life?.serve?.(ev.item, q, who, x, z)) break; const top = q && own(this.spec.tops, q.kind), g = top ? this.actor(this.guests, q.id, q, top, 0) : null; F.add(ev.item, who ? who.x : x, who ? who.y + who.hand : 1.4, who ? who.z : z, g || null, x, 1, z, { dur: 0.4, arc: 1, kind: 'serve' }); break; }
      case 'pay': {
        if (ev.pool === 'festa' && this.life?.feast) { this.life.feast.coins(V, ev.amount); break; }
        const s = own(this.cfg.stations, ev.pool); if (!s || !s.pile) break; const n = clamp(Math.ceil(num(ev.amount, 1) / 6), 2, 6);
        for (let i = 0; i < n; i++) F.add('coin', s.group ? s.x : x, s.group ? 1.05 : 0.8, s.group ? s.z + 0.38 : z, null, s.pile.x, 0.3, s.pile.z, { dur: 0.5, arc: 1.5, delay: i * 0.06, kind: i ? '' : 'coin' }); if (ev.tip > 0) P.burst('spark', x, 1.1, z, 4); this.piles[ev.pool].hit = -0.45; break;
      }
      case 'collect': {
        const pile = own(this.cfg.stations, ev.pool)?.pile || { x, z }; if (!who) break; const n = clamp(Math.ceil(num(ev.amount, 1) / 4), 3, 12);
        for (let i = 0; i < n; i++) F.add('coin', pile.x + Math.sin(i * 2.4) * 0.3, 0.2 + i * 0.03, pile.z + Math.cos(i * 2.4) * 0.3, who, 0, 0, 0, { dur: 0.34, arc: 1.1, delay: i * 0.035, kind: i % 3 ? '' : 'coin' }); break;
      }
      case 'pour': { const p = own(this.cfg.unlocks, ev.id)?.pad; if (!p) break; this.pads[ev.id].hit = 0; for (let i = 0; i < 2; i++) F.add('coin', who ? who.x : x, 1.5, who ? who.z : z, null, p.x + (Math.random() - 0.5) * 1.1, 0.1, p.z + 0.2 + Math.random() * 0.6, { dur: 0.36, arc: 0.7, delay: i * 0.06, kind: i ? '' : 'coin' }); break; }
      case 'made': { const s = own(this.cfg.stations, ev.at); if (!s) break; this.places[ev.at].hit = 0; if (this.life?.made?.(V, ev.at, s, ev.item)) break; P.burst('pop', s.x + 0.55, 1.1, s.z + 0.2, 3); break; }
      case 'unlock': {
        const p = own(this.cfg.unlocks, ev.id)?.pad; if (!p) break; P.burst('puff', p.x, 0.2, p.z, 12, 3); P.burst('spark', p.x, 0.8, p.z, 18, 2.4, 0.08); P.burst('confetti', p.x, 0.9, p.z, 18, 1.5, 0.1);
        for (const id of this.stationIds) if (this.cfg.stations[id].unlock === ev.id) { this.places[id].age = 0; if (this.cfg.stations[id].x !== p.x || this.cfg.stations[id].z !== p.z) P.burst('spark', this.cfg.stations[id].x, 0.8, this.cfg.stations[id].z, 14, 2.4, 0.15); } break;
      }
      case 'upgrade': for (const id in V.players) { const a = this.players.get(id); if (a) { P.burst('spark', a.x, 0.6, a.z, 10, 1.2); a.hit = 0; } } break;
      case 'emote': if (who) { who.hit = 0; if (ev.k === 'heart') P.burst('heart', who.x, 1.7, who.z, 4); } break;
      case 'bell': case 'feast': this.life?.feast?.event(ev, V); break;
      case 'honk': this.life?.honk?.(); break;
      // at the beach the fireworks are the show: only a little confetti there
      case 'done': if (this.life?.celebrate(V, ev)) break; this.party = this.life ? 1.2 : 6; for (let i = 0; i < 5; i++) P.burst('confetti', this.at.x + (i - 2) * 1.8, 0.5, this.at.z + (i % 2) * 3 - 1, this.life ? 9 : 30, 1.5, i * 0.12); break;
      case 'arrive': if (ev.place === this.place) P.burst('spark', x, 0.5, z, 12, 1.8); break;
      case 'trip': case 'stay': break; // the trip countdown and cancellation are HUD, not scenery
      case 'join': case 'leave': P.burst('puff', x, 0.4, z, 8, 1.5); if (ev.e === 'join') P.burst('spark', x, 0.9, z, 8, 1.4); break;
    }
  }
}
