// Single source of truth for layout and balance. Pure data, imported by the server and the browser.
// Units: metres and seconds. x grows right, z grows towards the camera (bottom of the screen).
import { AUTUMN, AUTUMN_ITEMS } from './autumn.js';
import { AUTUMN_LAYOUTS } from './autumn-layouts.js';
import { SHADE, SUMMER, SUMMER_ITEMS } from './summer.js';
import { SUMMER_LAYOUTS } from './summer-layouts.js';

export { SHADE };

export const PROTOCOL = 10;                   // raise it when pages opened before an update must reload
export const PACE = 0.85;                     // how fast everything goes: walking, guests, helpers, growing, machines, handing over
export const MAX_PLAYERS = 4;                 // in one room
export const MAX_ROOMS = 5;
export const FIRST_ROOM_NAME = 'Spring Principal';
export const ROOM_NAME_MAX = 24;
export const WORLD = { minX: -8, maxX: 8, minZ: -17, maxZ: 11.5 };
export const GATE = { x: 0, z: 14 };          // guests appear and leave here, outside the walkable area
export const SPAWN = { x: 0, z: -4 };         // players start here
export const PLAYER_RADIUS = 0.45;

export const COLORS = ['caramel', 'cocoa', 'cream', 'rose', 'mint', 'sky'];
export const EMOTES = ['heart', 'wave', 'laugh'];
export const GUEST_KINDS = ['rabbit', 'fox', 'panda', 'frog', 'bear', 'cat', 'duck'];

// `price`: coins for one served item. raw items without price are never requested by guests.
export const ITEMS = {
  orange:    { name: 'Laranja',     price: 3 },
  juice:     { name: 'Suco',      price: 9 },
  egg:       { name: 'Ovo',        price: 0 },
  onsenEgg:  { name: 'Ovo cozido',  price: 16 },
  melon:     { name: 'Melão',      price: 0 },
  melonIce:  { name: 'Sorvete de melão',  price: 30 },
  ...SUMMER_ITEMS,
  ...AUTUMN_ITEMS,
};

// Everything that stands in the world. `unlock` names the UNLOCKS entry that brings it (absent: from the start).
// `solid`: collision box (w along x, d along z), only while unlocked. `reach`: a player whose centre is at most this
// far from the solid box's edge interacts with it.
export const STATIONS = {
  // sources grow `item` up to `max`, one every `every` seconds
  tree1:   { type: 'source', item: 'orange', x: -5.5, z: -9.6,  solid: { w: 1.4, d: 1.4 }, reach: 1.2, every: 2.4, max: 5 },
  tree2:   { type: 'source', item: 'orange', x: -5.5, z: -12.4, solid: { w: 1.4, d: 1.4 }, reach: 1.2, every: 2.4, max: 5, unlock: 'tree2' },
  tree3:   { type: 'source', item: 'orange', x: -5.5, z: -15.2, solid: { w: 1.4, d: 1.4 }, reach: 1.2, every: 2.4, max: 5, unlock: 'tree3' },
  coop1:   { type: 'source', item: 'egg',    x: 0,    z: -10.6, solid: { w: 2.0, d: 1.6 }, reach: 1.2, every: 3.0, max: 6, unlock: 'eggs' },
  coop2:   { type: 'source', item: 'egg',    x: 0,    z: -14.6, solid: { w: 2.0, d: 1.6 }, reach: 1.2, every: 3.0, max: 6, unlock: 'coop2' },
  melon1:  { type: 'source', item: 'melon',  x: 5.5,  z: -10.4, solid: { w: 2.2, d: 1.8 }, reach: 1.2, every: 2.4, max: 6, unlock: 'melons' },
  melon2:  { type: 'source', item: 'melon',  x: 5.5,  z: -14.4, solid: { w: 2.2, d: 1.8 }, reach: 1.2, every: 2.4, max: 6, unlock: 'melon2' },
  // machines turn `need` of `from` into one `to` in `time` seconds; hold at most maxIn / maxOut
  juicer:  { type: 'machine', from: 'orange', need: 2, to: 'juice',    time: 2.2, maxIn: 12, maxOut: 8, x: -5.2, z: -6, solid: { w: 1.8, d: 1.4 }, reach: 1.2, unlock: 'juicer' },
  steamer: { type: 'machine', from: 'egg',    need: 1, to: 'onsenEgg', time: 2.6, maxIn: 10, maxOut: 8, x: 0,    z: -7, solid: { w: 1.8, d: 1.4 }, reach: 1.2, unlock: 'eggs' },
  icebar:  { type: 'machine', from: 'melon',  need: 1, to: 'melonIce', time: 3.0, maxIn: 10, maxOut: 8, x: 5.2,  z: -6, solid: { w: 1.8, d: 1.4 }, reach: 1.2, unlock: 'melons' },
  // pools: guests soak at `seats` (offsets from the centre); `pile`: where their coins land (absolute, on the ground)
  poolA:   { type: 'pool', x: -4.4, z: -1.4, solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats: [[-1.5, 0], [0, -0.5], [1.5, 0]], pile: { x: -1.3, z: -0.2 } },
  poolB:   { type: 'pool', x: 4.4,  z: -1.4, solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats: [[-1.5, 0], [0, -0.5], [1.5, 0]], pile: { x: 1.3,  z: -0.2 }, unlock: 'poolB' },
  poolC:   { type: 'pool', x: -4.4, z: 4.4,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats: [[-1.5, 0], [0, -0.5], [1.5, 0]], pile: { x: -1.3, z: 5.6 }, unlock: 'poolC' },
  poolD:   { type: 'pool', x: 4.4,  z: 4.4,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats: [[-1.5, 0], [0, -0.5], [1.5, 0]], pile: { x: 1.3,  z: 5.6 }, unlock: 'poolD' },
  // fills the corner up to the walls, so nobody gets caught behind it; far from everything else on purpose
  compost: { type: 'compost', x: -7.35, z: 10.85, solid: { w: 1.3, d: 1.3 }, reach: 1.2 },
  statue:  { type: 'decor', x: 0, z: 1.8, solid: { w: 1.4, d: 1.4 }, reach: 0, unlock: 'statue' },
};
export const PILE_REACH = 0.9;
export const COMPOST_SLACK = 1;               // the server may see a walking player a little behind the player's own screen

// Pads on the ground: stand on one and the shared wallet pours into it until `cost` is paid.
// Visible once every `after` is unlocked. A save that paid more than today's cost gets the rest back.
// `fills` makes a pad a savings box that never holds anything up: each unlock lets it take so much more, the whole cost only once all others are there.
export const PAD_RADIUS = 0.9;
export const UNLOCKS = {
  tree2:    { name: 'Laranjeira',    cost: 55,    pad: { x: -5.5, z: -12.4 }, after: [] },
  poolB:    { name: 'Segunda piscina',    cost: 75,    pad: { x: 4.4,  z: -1.4 },  after: ['tree2'] },
  juicer:   { name: 'Máquina de suco',    cost: 100,   pad: { x: -5.2, z: -6 },    after: ['poolB'] },
  tree3:    { name: 'Laranjeira',    cost: 190,   pad: { x: -5.5, z: -15.2 }, after: ['juicer'] },
  otter:    { name: 'Lontra caixa',  cost: 225,   pad: { x: 2.6,  z: 8.6 },   after: ['juicer'], helper: 'cashier' },
  poolC:    { name: 'Terceira piscina',     cost: 320,   pad: { x: -4.4, z: 4.4 },   after: ['juicer'] },
  eggs:     { name: 'Galinhas e ovos', cost: 440,   pad: { x: 0,    z: -7 },    after: ['poolC'] },
  monkey1:  { name: 'Macaco ajudante',  cost: 600,  pad: { x: -2.6, z: 8.6 },   after: ['eggs'], helper: 'picker' },
  poolD:    { name: 'Quarta piscina',    cost: 665,  pad: { x: 4.4,  z: 4.4 },   after: ['eggs'] },
  tanuki1:  { name: 'Guaxinim garçom',  cost: 860,  pad: { x: 5.4,  z: 8.6 },   after: ['poolD'], helper: 'waiter' },
  coop2:    { name: 'Mais galinhas',      cost: 1040,  pad: { x: 0,    z: -14.6 }, after: ['poolD'] },
  melons:   { name: 'Melão e sorvete', cost: 1420, pad: { x: 5.2, z: -6 },    after: ['tanuki1'] },
  monkey2:  { name: 'Macaco ajudante',  cost: 1915,  pad: { x: -2.6, z: 8.6 },   after: ['melons', 'monkey1'], helper: 'picker' },
  tanuki2:  { name: 'Guaxinim garçom',  cost: 2410,  pad: { x: 5.4,  z: 8.6 },   after: ['melons'], helper: 'waiter' },
  melon2:   { name: 'Mais melões',    cost: 3030,  pad: { x: 5.5,  z: -14.4 }, after: ['melons'] },
  statue:   { name: 'Capivara de ouro', cost: 4000, pad: { x: 0,   z: 1.8 },   after: ['monkey2', 'tanuki2', 'melon2', 'coop2', 'tree3', 'otter'] },
};

// Bought from the upgrades panel, shared by everyone. costs[i] buys level i+1.
export const UPGRADES = {
  shoes:    { name: 'Chinelo confortável',  about: 'Todos andam mais rápido',        costs: [40, 135, 205, 600, 1560] },
  basket:   { name: 'Cesta maior',  about: 'Carregue mais 2 itens',           costs: [48, 165, 250, 750, 1860] },
  soil:     { name: 'Terra boa',      about: 'Tudo cresce mais rápido',      costs: [72, 185, 370, 1170] },
  machines: { name: 'Máquinas turbinadas', about: 'As máquinas trabalham mais rápido',         costs: [100, 270, 405, 1105] },
  service:  { name: 'Atendimento nota 10',   about: 'Gorjetas maiores',                  costs: [85, 230, 330, 870] },
  helpers:  { name: 'Lanchinho da equipe',  about: 'Ajudantes mais rápidos e mais fortes', costs: [170, 480, 660, 1440] },
};
export const walkSpeed = (lvl) => PACE * (4.1 + 0.8 * lvl);
export const capacity = (lvl) => 4 + 2 * lvl;

// The places a room can be in, one after the other; each is a game of its own with its own coins. What stands above is spring's.
// Station and unlock ids differ between the places, except `compost` and the six upgrades.
export const PLACES = {
  spring: {
    name: 'Primavera', number: 1, level: 'Fácil', about: 'Uma fonte termal com suco, ovos e sorvete', after: null,
    world: WORLD, gate: GATE, spawn: SPAWN, stations: STATIONS, unlocks: UNLOCKS, upgrades: UPGRADES,
    menu: ['orange', 'juice', 'onsenEgg', 'melonIce'], first: 'orange', many: { 3: 'eggs', 4: 'melons' }, ending: 'statue', prize: 'beach', fetches: ['orange', 'egg', 'melon'],
    guests: GUEST_KINDS, helpers: { cashier: 'otter', picker: 'monkey', waiter: 'tanuki' },
  },
  summer: SUMMER,
  autumn: AUTUMN,
};
// Where things stand can differ from room to room. A place with LAYOUTS has lists of parts (on the farm: back garden and front); a room has one of
// each, named by their numbers: '3.7'. A part says for each station of its own [x, z] and for pools [x, z, pile x, pile z]; `pads`: those that don't lie on their station.
// Everything a part doesn't name stays where the place itself has it. Lists only ever get longer, and what is in them never changes: rooms were made with it.
export const LAYOUTS = { summer: SUMMER_LAYOUTS, autumn: AUTUMN_LAYOUTS };
// Places whose lists are as old as the place itself: a room made before them draws when it first gets there. Not the beach: rooms knew it before it had lists.
export const LATE_LAYOUTS = ['autumn'];
export const newLayout = (id, rng = Math.random) => LAYOUTS[id].map((list) => Math.floor(rng() * list.length)).join('.');
// One by chance for each place that has some: what a new room gets, for good.
export const newLayouts = (rng = Math.random) => Object.fromEntries(Object.keys(LAYOUTS).map((id) => [id, newLayout(id, rng)]));
function arrange(place, parts, layout) {
  const picks = /^\d+(\.\d+)*$/.test(layout) ? layout.split('.') : [];
  if (picks.length !== parts.length || picks.some((n, i) => !parts[i][n])) return place;
  const stations = { ...place.stations }, unlocks = { ...place.unlocks };
  for (const { pads, ...moved } of picks.map((n, i) => parts[i][n])) {
    for (const [id, [x, z, px, pz]] of Object.entries(moved)) {
      const s = stations[id], u = unlocks[s.unlock];
      stations[id] = { ...s, x, z, ...(s.pile && { pile: { x: px, z: pz } }) };
      if (u && u.pad.x === s.x && u.pad.z === s.z) unlocks[s.unlock] = { ...u, pad: { x, z } };
    }
    for (const [id, [x, z]] of Object.entries(pads ?? {})) unlocks[id] = { ...unlocks[id], pad: { x, z } };
  }
  return { ...place, stations, unlocks };
}
const arranged = Object.fromEntries(Object.keys(LAYOUTS).map((id) => [id, new Map()]));
// The place a state is in, as it stands in that room: always the same object for the same layout. A state without a place is spring's; without a layout, or with one
// that this version doesn't know, everything stands as above: so it is in rooms from before there were any.
export const placeOf = (S) => {
  const id = typeof S?.place === 'string' && Object.hasOwn(PLACES, S.place) ? S.place : 'spring', layout = S?.layouts?.[id], known = arranged[id];
  if (typeof layout !== 'string' || !known) return PLACES[id];
  let place = known.get(layout);
  if (!place) { place = arrange(PLACES[id], LAYOUTS[id], layout); if (place !== PLACES[id]) known.set(layout, place); }
  return place;
};
export const TRIP_SECONDS = 8;                // from choosing another place to leaving; anybody may say no meanwhile

const up = (S, id) => S.upgrades[id] || 0;
export const isOpen = (S, stationId) => { const u = placeOf(S).stations[stationId].unlock; return !u || !!S.unlocked[u]; };
export const padVisible = (S, id) => !S.unlocked[id] && placeOf(S).unlocks[id].after.every((a) => S.unlocked[a]);
// How much a pad takes in all, as things are: for nearly all of them what they cost.
export const padLimit = (S, id) => {
  const { unlocks } = placeOf(S), { cost, fills } = unlocks[id];
  if (!fills) return cost;
  let sum = 0, all = true;
  for (const other in unlocks) if (other !== id) { if (S.unlocked[other]) sum += fills[other] ?? 0; else all = false; }
  return all ? cost : sum;
};
// How many shares a savings box holds, the smallest first: one more every time somebody fills it, whatever came in which order; all of them and one when it is finished.
export const padPieces = (S, id) => {
  const { unlocks } = placeOf(S), { fills } = unlocks[id];
  let left = S.pads[id] || 0, n = 0;
  for (const other in fills) if (S.unlocked[other] && (left -= fills[other]) >= 0) n++;
  return S.unlocked[id] ? Object.keys(fills).length + 1 : n;
};
export const playerSpeed = (S) => walkSpeed(up(S, 'shoes'));
export const playerCapacity = (S) => capacity(up(S, 'basket'));
export const partLimit = (S) => Math.max(1, Math.floor(playerCapacity(S) / 4));

const kitchens = new WeakMap();
export function pizzaKitchen(S) {
  const place = placeOf(S);
  if (!place.recipes) return;
  let kitchen = kitchens.get(place);
  if (!kitchen) {
    const dishes = place.menu.filter(item => Object.hasOwn(place.recipes, item)), recipes = place.recipes;
    const raw = Object.fromEntries(dishes.map(item => [recipes[item].raw, item]));
    const shared = dishes.length ? recipes[dishes[0]].parts.filter(part => dishes.every(item => recipes[item].parts.includes(part))) : [];
    kitchen = { dishes, recipes, raw, shared };
    kitchens.set(place, kitchen);
  }
  return kitchen;
}

const NO_PARTS = Object.freeze([]);
// Read-only list of the parts this bench would accept now.
export function benchNeeds(S, id) {
  const b = S.benches?.[id];
  if (!b || b.out) return NO_PARTS;
  const { recipes, shared } = pizzaKitchen(S);
  const parts = b.for ? recipes[b.for].parts : shared;
  return b.has.length ? parts.filter(part => !b.has.includes(part)) : parts;
}

// Read-only list of the parts this cart still takes, with their missing counts.
export function feastNeeds(S, id) {
  const f = S.feasts?.[id];
  if (f?.st !== 'order') return NO_PARTS;
  const missing = [];
  for (const part in f.need) {
    const n = f.need[part] - (f.has[part] || 0);
    if (n > 0) missing.push([part, n]);
  }
  return missing;
}

// Hands full, and neither a guest nor a kitchen station takes any of it right now.
export const handsStuck = (S, p) => p.carry.length >= playerCapacity(S)
  && !S.guests.some((g) => g.st === 'wait' && g.want && p.carry.includes(g.want.item))
  && !Object.keys(S.machines).some((id) => S.machines[id].in < placeOf(S).stations[id].maxIn && p.carry.includes(placeOf(S).stations[id].from))
  && !(S.benches && Object.keys(S.benches).some(id => benchNeeds(S, id).some(part => p.carry.includes(part))))
  && !(S.feasts && Object.keys(S.feasts).some(id => feastNeeds(S, id).some(([part]) => p.carry.includes(part))))
  && !(S.ovens && Object.keys(S.ovens).some(id => S.ovens[id].in.length < placeOf(S).stations[id].maxIn && p.carry.some(item => Object.hasOwn(pizzaKitchen(S).raw, item))));

// Per-level production and service effects (+ means additive to the base multiplier).
export const SOIL_RATE_PER_LEVEL = 0.55;
export const MACHINE_RATE_PER_LEVEL = 0.60;
export const TIP_BASE = 0.6;
export const TIP_MOOD_EXPONENT = 1.7;
export const TIP_PER_LEVEL = 0.29;
export const HELPER_BASE_SPEED = PACE * 2.10;
export const HELPER_SPEED_PER_LEVEL = PACE * 0.30;
export const HELPER_BASE_CAPACITY = 3;
export const HELPER_CAPACITY_PER_LEVEL = 1;
// Pickers and waiters rest after each delivery, longer the more people play: seconds for 1, 2, 3 and 4 of them.
export const HELPER_REST = [8, 14.5, 20, 25.5];
export const PLAYING = 30;                    // seconds after the last sign of life in which somebody counts as playing
