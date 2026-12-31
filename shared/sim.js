import {
  COLORS, COMPOST_SLACK, EMOTES, ITEMS, PAD_RADIUS, PILE_REACH, PLACES, TRIP_SECONDS, HELPER_BASE_CAPACITY, HELPER_BASE_SPEED, HELPER_CAPACITY_PER_LEVEL,
  HELPER_REST, HELPER_SPEED_PER_LEVEL, LATE_LAYOUTS, MACHINE_RATE_PER_LEVEL, PACE, PLAYING, SHADE, SOIL_RATE_PER_LEVEL, TIP_BASE, TIP_MOOD_EXPONENT, TIP_PER_LEVEL,
  benchNeeds, feastNeeds, isOpen, newLayout, padLimit, padPieces, padVisible, partLimit, pizzaKitchen, placeOf, playerCapacity, playerSpeed,
} from './config.js';
import { distanceTo, resolve, walk } from './move.js';
import { AFTER, JOBS, cleanLook, shellsFor } from './wardrobe.js';

const TICK = 1 / 24;
const MAX_STEP = 2 * 60 * 60;
const MAX_SAVED_TIME = 1e9;
const TOUCH = 0.18 / PACE;
const PAD_HOLD = 0.35;
const MOVE_CREDIT = 1;         // seconds of walking a player may catch up after a network stall
const SETTLE = 0.1;            // seconds from the phone's word that nobody walks until the hands do something: a turning thumb passes the middle
const CRAWL = 0.25 * 2 / 15;   // who gets less than a quarter of the usual way in two packets (15 a second) stands, whatever the thumb does
const MOOD_TIME = 45 / PACE;
const GUEST_SPEED = PACE * 6.4;
const ARRIVAL_SPACING = 0.80 / PACE;
const NPC_RADIUS = 0.32;
const EPS = 1e-8;
const MAX_LEFT = 20;           // people who left and are remembered
const MAX_PAY = 50;            // payments waiting for a phone to say it has them
const MAX_COINS = Number.MAX_SAFE_INTEGER;
const HOME = 'spring';         // where every room begins, and whose progress stands at the top of a save
const CALM = 5;                // seconds after somebody said no in which nobody can ask for a trip again
const FIRST_BELL = 5;          // seconds from the unlock of a feast to its first order
const MOST_PARTS = 3;          // of one kind that a feast ever needs
// What a save keeps of a place, and of one with a kitchen also `benches`, `ovens` and `feasts` (`keeps` in its rules).
const PROGRESS = ['wallet', 'earned', 'unlocked', 'pads', 'upgrades', 'machines', 'piles', 'time', 'done'];
// The places with their stations sorted, once for each layout. `goods`: whatever hands out what nobody made; helpers only know the `sources` among them.
const RULES = new Map();
function sorted(place) {
  const all = Object.entries(place.stations), of = (...types) => all.filter(([, s]) => types.includes(s.type));
  // A dish and everything it is made of, one thing after the other.
  const madeOf = item => [item, ...of('machine').filter(([, m]) => m.to === item).flatMap(([, m]) => madeOf(m.from))];
  return { ...place, all, keeps: [...PROGRESS, ...(of('bench').length ? ['benches'] : []), ...(of('oven').length ? ['ovens'] : []), ...(of('feast').length ? ['feasts'] : [])], goods: of('source', 'vendor', 'net', 'truck'), vendors: of('vendor'), trucks: of('truck'), machines: of('machine'), pools: of('pool'),
    benches: of('bench'), ovens: of('oven'), feasts: of('feast'), paySpots: of('pool', 'feast'),
    shades: of('pool').filter(([, s]) => s.shade), pads: Object.entries(place.unlocks), tips: Object.entries(place.unlocks).filter(([, u]) => u.tips),
    // `scarce`: what a dish that begins on a truck is made of; there is only so much of it.
    dishes: place.menu.map(item => {
      const parts = madeOf(item);
      return { item, from: all.filter(([, s]) => (s.item || s.to) === item).map(([id]) => id), scarce: of('truck').some(([, s]) => parts.includes(s.item)) ? parts : null };
    }) };
}
function rules(S) {
  const place = placeOf(S);
  let found = RULES.get(place);
  if (!found) RULES.set(place, found = sorted(place));
  return found;
}
const own = (obj, key) => obj && typeof obj === 'object' && Object.hasOwn(obj, key) ? obj[key] : undefined;
const number = (n, max = MAX_COINS) => Number.isFinite(n) ? Math.max(0, Math.min(n, max)) : 0;
const count = (n, max) => Math.floor(number(n, max));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const point = (x, z) => ({ x, z });
const toward = (from, to, most) => Math.abs(to - from) <= most ? to : from + Math.sign(to - from) * most;
const within = (S, actor, id) => {
  const { stations } = rules(S), s = stations[id];
  if (s.type === 'truck' && !S.movers[id].here) return false;
  return (s.type === 'vendor' ? dist(actor, S.movers[id]) : distanceTo(id, actor.x, actor.z, stations)) <= s.reach + EPS;
};
const stands = (S, p) => S.time + EPS >= p._calmAt;
const plays = (S, p) => S.time - p._played <= PLAYING;
const nItem = (actor, item) => actor.carry.reduce((n, i) => n + (item === i), 0);
const addCoins = (a, b) => Math.min(MAX_COINS, a + b);

function readyStations(S) {
  const { goods, vendors, trucks, machines, paySpots, shades, benches, ovens, feasts } = rules(S);
  if (benches.length) S.benches ??= {};
  if (ovens.length) S.ovens ??= {};
  if (feasts.length) S.feasts ??= {};
  for (const [id, s] of goods) if (isOpen(S, id) && !S.sources[id]) S.sources[id] = { n: s.load ?? s.max, p: 0 };
  for (const [id, s] of trucks) if (isOpen(S, id) && !S.movers[id]) S.movers[id] = { x: s.from, z: s.z, ry: Math.sign(s.x - s.from) * Math.PI / 2, moving: true, here: false, _pause: 0 };
  for (const [id] of shades) if (isOpen(S, id) && !S.shades[id]) S.shades[id] = { x: markAt(S, id), mark: markAt(S, id), ok: true };
  for (const [id, s] of vendors) if (isOpen(S, id) && !S.movers[id]) S.movers[id] = { x: s.x, z: s.z, ry: 0, moving: false, _path: { points: s.path.map(([x, z]) => point(x, z)), goal: true, i: 0 } };
  for (const [id] of machines) if (isOpen(S, id) && !S.machines[id]) S.machines[id] = { in: 0, out: 0, p: 0 };
  for (const [id] of benches) if (isOpen(S, id)) S.benches[id] ??= { for: null, has: [], out: null };
  for (const [id] of ovens) if (isOpen(S, id)) S.ovens[id] ??= { in: [], out: [], p: 0 };
  for (const [id, s] of feasts) if (isOpen(S, id)) S.feasts[id] ??= { st: 'away', need: {}, has: {}, x: s.cart.start, p: 0, left: FIRST_BELL };
  for (const [id] of paySpots) if (isOpen(S, id)) S.piles[id] ??= 0;
}

// Where the mark is that the parasol of these chairs should stand on; each chairs' own way, as the clock of the place tells.
const markAt = (S, id) => SHADE.swing * Math.sin(2 * Math.PI * (S.time / SHADE.period + rules(S).shades.findIndex(([other]) => other === id) * 0.3));

// What a saved list holds of what belongs there, in its order: at most `max`, everything else is left out.
function listed(saved, fits, max = Infinity) {
  const list = [];
  if (Array.isArray(saved)) for (const item of saved) if (list.length < max && typeof item === 'string' && fits(item, list)) list.push(item);
  return list;
}

function loadBench({ recipes, raw, shared }, entry) {
  const wanted = own(entry, 'for'), made = own(entry, 'out');
  const b = { for: typeof wanted === 'string' && Object.hasOwn(recipes, wanted) ? wanted : null, has: [], out: typeof made === 'string' && Object.hasOwn(raw, made) ? made : null };
  const parts = b.for ? recipes[b.for].parts : shared;
  b.has = listed(own(entry, 'has'), (item, list) => parts.includes(item) && !list.includes(item));
  // No bench of ours is left like this, with every part and no pizza made of them: nobody could ever go on there.
  if (b.for && b.has.length === parts.length) {
    if (b.out) b.has.pop();
    else return { for: null, has: [], out: recipes[b.for].raw };
  }
  return b;
}

function loadOven({ raw }, { maxIn, maxOut }, entry) {
  const pizzas = Object.values(raw), input = listed(own(entry, 'in'), item => Object.hasOwn(raw, item), maxIn);
  return { in: input, out: listed(own(entry, 'out'), item => pizzas.includes(item), maxOut), p: input.length ? number(own(entry, 'p'), 1) : 0 };
}

// An order in progress comes back where it was; its guests come again with the first step (feasts()). Whatever is wrong is put right for that state alone,
// so that somebody can always go on: nothing is needed that no open source has, and where all parts were given they still are.
function loadFeast(S, { cart, pause }, entry) {
  const saved = own(entry, 'st'), x = own(entry, 'x'), left = own(entry, 'left'), longest = pause / PACE;
  const between = (a, b, or) => Number.isFinite(x) && x >= a && x <= b ? x : or;
  const away = left => ({ st: 'away', need: {}, has: {}, x: between(cart.oven, cart.table, cart.start), p: 0, left });
  if (saved === 'eat') return away(longest); // paid: progress() never writes it before
  const need = {}, has = {}, ordered = feastOrder(S), known = ['order', 'toOven', 'bake', 'toTable'].includes(saved);
  for (const part in ordered) {
    const n = count(own(own(entry, 'need'), part), MOST_PARTS);
    if (n) need[part] = n;
  }
  // A state nobody knows, but parts are needed: what was given counts, and everybody goes on from there.
  if (saved === 'away' || !known && !Object.keys(need).length) return away(Number.isFinite(left) ? number(left, longest) : FIRST_BELL);
  if (!Object.keys(need).length) Object.assign(need, ordered);
  const st = known ? saved : 'order';
  for (const part in need) {
    const n = st === 'order' ? count(own(own(entry, 'has'), part), need[part]) : need[part];
    if (n) has[part] = n;
  }
  return { st, need, has, x: { order: cart.start, toOven: between(cart.oven, cart.start, cart.start), bake: cart.oven, toTable: between(cart.oven, cart.table, cart.oven) }[st],
    p: st === 'bake' ? number(own(entry, 'p'), 1) : st === 'toTable' ? 1 : 0, left: 0 };
}

function addHelper(S, id, role) {
  const { pad } = rules(S).unlocks[id], { x, z } = resolve(S, pad.x, pad.z, NPC_RADIUS);
  S.helpers.push({ id: `h-${id}`, role, x, z, ry: 0, moving: false, carry: [], rest: role === 'puller', _cool: 0, _job: null });
}

// One place as its progress tells it: every field of a state that belongs to the place and not to the room.
function load(place, saved, layouts) {
  const { vendors, trucks, shades, machines, benches, ovens, feasts, paySpots, pads: unlocks, upgrades, ending } = rules({ place, layouts });
  const S = {
    place, layouts, time: number(own(saved, 'time'), MAX_SAVED_TIME), wallet: count(own(saved, 'wallet')), earned: count(own(saved, 'earned')),
    unlocked: {}, pads: {}, upgrades: {}, helpers: [], guests: [], sources: {}, machines: {}, piles: {}, ...(vendors.length + trucks.length && { movers: {} }), ...(shades.length && { shades: {} }), done: false,
    _happy: 0, _paidAt: 0, _events: [], _arrival: 0.1, _first: true, _nav: null,
  };
  const unlocked = own(saved, 'unlocked'), pads = own(saved, 'pads');
  // Topological order in config. A complete visible payment also recovers an interrupted unlock.
  for (const [id, u] of unlocks) {
    if (!padVisible(S, id)) continue;
    const saved = count(own(pads, id)), paid = Math.min(saved, u.cost);
    // Cheaper now than when they started to pay: what is too much comes back.
    if (own(unlocked, id) !== true) S.wallet = addCoins(S.wallet, saved - paid);
    if (paid) S.pads[id] = paid;
    if (paid === u.cost && padLimit(S, id) === u.cost || own(unlocked, id) === true) {
      S.unlocked[id] = true;
      S.pads[id] = paid || u.cost; // what it cost then: a price that went up since was never earned
    }
  }
  let accounted = S.wallet;
  for (const paid of Object.values(S.pads)) accounted = addCoins(accounted, paid);
  for (const [id, u] of Object.entries(upgrades)) {
    const level = count(own(own(saved, 'upgrades'), id), u.costs.length);
    if (level) S.upgrades[id] = level;
    for (let i = 0; i < level; i++) accounted = addCoins(accounted, u.costs[i]);
  }
  readyStations(S);
  for (const [id, m] of machines) if (S.machines[id]) {
    const entry = own(own(saved, 'machines'), id);
    const input = count(own(entry, 'in'), m.maxIn), out = count(own(entry, 'out'), m.maxOut);
    S.machines[id] = { in: input, out, p: input >= m.need ? number(own(entry, 'p'), 1) : 0 };
  }
  for (const [id] of benches) if (S.benches[id]) S.benches[id] = loadBench(pizzaKitchen(S), own(own(saved, 'benches'), id));
  for (const [id, oven] of ovens) if (S.ovens[id]) S.ovens[id] = loadOven(pizzaKitchen(S), oven, own(own(saved, 'ovens'), id));
  for (const [id, feast] of feasts) if (S.feasts[id]) S.feasts[id] = loadFeast(S, feast, own(own(saved, 'feasts'), id));
  for (const [id] of paySpots) if (id in S.piles) {
    S.piles[id] = count(own(own(saved, 'piles'), id), MAX_COINS - accounted);
    accounted += S.piles[id];
  }
  S.earned = Math.max(accounted, S.earned);
  for (const [id, u] of unlocks) if (S.unlocked[id] && u.helper) addHelper(S, id, u.helper);
  S.done = !!S.unlocked[ending];
  S._paidAt = S.time;
  // Loading finished what was paid for: the players still get their ending.
  if (S.done && own(unlocked, ending) !== true) event(S, 'done', rules(S).unlocks[ending].pad);
  return S;
}

// begins: the place this room was made to begin in; it is open there from the start. Without anything saved the room is there.
// layouts: how the places stand in this room, as it was made with them; without that what the save says; otherwise everything stands as it always did.
export function createState(saved, begins = HOME, layouts = {}) {
  const known = saved && typeof saved === 'object', open = [begins, ...(Array.isArray(own(saved, 'open')) ? saved.open : [])];
  // Where a place is open without being earned, so are all those before it.
  for (const id of open) if (isPlace(id) && PLACES[id].after && !open.includes(PLACES[id].after)) open.push(PLACES[id].after);
  // What belongs to the room, wherever it is. `open`: places that need not be earned. `_kept`: the progress of the places it is not in, untouched as it was saved.
  const S = {
    // Also those this version doesn't know. What the room was made with counts, but only where it says something: a layout drawn later is only in the save.
    layouts: Object.fromEntries([known && own(saved, 'layouts'), layouts].flatMap((from) => Object.entries(from || {}).filter(([id, name]) => /^[a-z]+$/.test(id) && /^[\w.]{1,20}$/.test(typeof name === 'string' ? name : '')))),
    players: Object.create(null), doneIn: [], open: Object.keys(PLACES).filter(id => PLACES[id].after && open.includes(id)), trip: null,
    _left: Object.create(null), _run: Math.random().toString(36).slice(2, 10), _events: [], _guestId: 0, _padRotation: 0, _calm: 0, _kept: {},
    // Places of a later version, after going back to this one: kept as they are.
    _unknown: Object.fromEntries(Object.entries(own(saved, 'places') ?? {}).filter(([id, part]) => isLater(id) && part && typeof part === 'object')),
    _openLater: open.filter((id, i) => typeof id === 'string' && isLater(id) && open.indexOf(id) === i),
  };
  for (const id in PLACES) {
    const part = id === HOME ? saved : own(own(saved, 'places'), id);
    if (!part || typeof part !== 'object') continue;
    S._kept[id] = Object.fromEntries(rules({ place: id, layouts: S.layouts }).keeps.filter(key => Object.hasOwn(part, key)).map(key => [key, part[key]]));
    if (load(id, S._kept[id], S.layouts).done) S.doneIn.push(id);
  }
  // The top of a save is always a whole spring, also when nobody has been there.
  if (!known) S._kept[HOME] = progress(load(HOME, undefined, S.layouts));
  const place = known ? own(saved, 'place') : begins;
  enter(S, mayEnter(S, place) ? place : HOME);
  return S;
}

const isPlace = id => typeof id === 'string' && Object.hasOwn(PLACES, id);
const mayEnter = (S, id) => isPlace(id) && (!PLACES[id].after || S.open.includes(id) || S.doneIn.includes(PLACES[id].after));
const isLater = id => /^[a-z]+$/.test(id) && !Object.hasOwn(PLACES, id);

// Makes S the state of another place. The object stays the same: the server holds on to it and to `_left`.
function enter(S, id) {
  const { _events, ...place } = load(id, S._kept[id], S.layouts);
  delete S._kept[id];
  delete S.movers; delete S.shades; delete S.benches; delete S.ovens; delete S.feasts; // not every place has them
  Object.assign(S, place);
  S._events.push(..._events);
}

function arrive(S, rng) {
  const { to } = S.trip, before = S.time;
  S.trip = null;
  S._kept[S.place] = progress(S);
  // The room was made before this place was there, and has never been in it: now it gets a layout like all new rooms, for good.
  if (LATE_LAYOUTS.includes(to) && !Object.hasOwn(S.layouts, to) && !S._kept[to]) S.layouts = { ...S.layouts, [to]: newLayout(to, rng) };
  event(S, 'arrive', PLACES[to].spawn, { place: to });
  enter(S, to);
  for (const p of Object.values(S.players)) Object.assign(p, resolve(S, rules(S).spawn.x, rules(S).spawn.z), {
    ry: 0, moving: false, carry: [], emote: null,
    // Every place has a clock of its own. Whoever was idle still is.
    _credit: 0, _calmAt: S.time, _trail: [], _played: S.time - (before - p._played), _moveTime: S.time, _lastMotion: S.time, _cool: 0, _pad: null, _lastPour: -Infinity,
  });
}

// Everybody sees that the room leaves for another place soon. Returns whether it does.
export function startTrip(S, pid, to) {
  const p = typeof pid === 'string' ? S.players[pid] : null;
  if (!p || S.trip || S._calm > EPS || to === S.place || !mayEnter(S, to)) return false;
  p._played = S.time;
  S.trip = { to, by: pid, left: TRIP_SECONDS };
  event(S, 'trip', p, { pid, to });
  return true;
}

export function stopTrip(S, pid) {
  const p = typeof pid === 'string' ? S.players[pid] : null;
  if (!p || !S.trip) return false;
  p._played = S.time;
  S.trip = null;
  S._calm = CALM;
  event(S, 'stay', p, { pid });
  return true;
}

function event(S, e, pos, fields = {}) { S._events.push({ e, x: pos.x, z: pos.z, ...fields }); }

export function addPlayer(S, player) {
  const id = player?.id;
  if (typeof id !== 'string' || !id || S.players[id]) return;
  const name = typeof player.name === 'string' ? player.name : 'Player';
  const color = COLORS.includes(player.color) ? player.color : COLORS[0];
  const { spawn } = rules(S), { x, z } = resolve(S, spawn.x, spawn.z);
  const p = { id, name, color, x, z, ry: 0, moving: false, carry: [], emote: null,
    look: cleanLook(player.look), jobs: S._left[id]?.jobs ?? 0, pay: S._left[id]?.pay ?? [],   // whoever comes back goes on where they were
    _credit: 0, _calmAt: S.time, _trail: [], _played: S.time, _moveTime: S.time, _lastMotion: S.time, _cool: 0, _pad: null, _lastPour: -Infinity };
  S.players[id] = p;
  event(S, 'join', p, { pid: id, name });
}

export function removePlayer(S, id) {
  const p = typeof id === 'string' ? S.players[id] : null;
  if (!p) return;
  delete S.players[id];
  delete S._left[id];
  if (p.jobs || p.pay.length) {
    const names = Object.keys(S._left);
    if (names.length >= MAX_LEFT) delete S._left[names[0]];
    S._left[id] = { jobs: p.jobs, pay: p.pay };
  }
  if (!Object.keys(S.players).length) S.trip = null; // nobody is left who wants to go
  event(S, 'leave', p, { pid: id, name: p.name });
}

export function movePlayer(S, id, input) {
  const p = typeof id === 'string' ? S.players[id] : null;
  if (!p || !Number.isFinite(input?.x) || !Number.isFinite(input?.z) || !Number.isFinite(input?.ry)) return;
  const { world } = rules(S);
  const x = Math.max(world.minX, Math.min(world.maxX, input.x));
  const z = Math.max(world.minZ, Math.min(world.maxZ, input.z));
  const dx = x - p.x, dz = z - p.z;
  const len = Math.hypot(dx, dz), speed = playerSpeed(S);
  const credit = number(p._credit + (S.time - p._moveTime), MOVE_CREDIT);
  const travel = Math.min(credit, len / speed);
  const from = point(p.x, p.z);
  p._moveTime = p._lastMotion = S.time;
  // Unused time stays available: packets arrive late and in bursts.
  p._credit = credit - travel;
  if (travel > 0 && len > EPS) Object.assign(p, walk(S, p, point(dx / len, dz / len), speed, travel));
  p.ry = input.ry % (2 * Math.PI);
  p.moving = input.moving === true;
  if (p.moving) p._played = S.time;
  settle(S, p, point(x, z), dist(p, from), CRAWL * speed);
}

// `_calmAt`: from when on the hands take and put down; never while walking. The packets of somebody who walks are the clock, not the time between them:
// on a weak network they come late and all at once, and a gap says nothing. `at`: where the phone is; `moved`: how far that brought the player here.
function settle(S, p, at, moved, little) {
  if (!p.moving) {
    if (p._calmAt === Infinity || moved > 0.02) p._calmAt = S.time + SETTLE;
    p._trail = [];
    return;
  }
  if (p._trail.length < 2 || moved > little || p._trail.some(q => dist(q, at) > little)) p._calmAt = Infinity;
  else if (p._calmAt === Infinity) p._calmAt = S.time;
  p._trail = [...p._trail.slice(-1), at];
}

export function buyUpgrade(S, id) {
  const u = typeof id === 'string' ? own(rules(S).upgrades, id) : null;
  if (!u) return false;
  const level = S.upgrades[id] || 0, cost = u.costs[level];
  if (cost === undefined || cost > S.wallet) return false;
  S.wallet -= cost;
  S.upgrades[id] = level + 1;
  event(S, 'upgrade', rules(S).spawn, { id, level: level + 1 });
  return true;
}

export function dropCarry(S, id) {
  const p = typeof id === 'string' ? S.players[id] : null;
  const { stations } = rules(S);
  if (!p?.carry.length || distanceTo('compost', p.x, p.z, stations) > stations.compost.reach + COMPOST_SLACK) return;
  p._played = S.time;
  event(S, 'toss', p, { pid: id, items: p.carry.splice(0) });
}

export function emote(S, id, k) {
  const p = typeof id === 'string' ? S.players[id] : null;
  if (!p || !EMOTES.includes(k)) return;
  p._played = S.time;
  p.emote = { k, until: S.time + 2.5 };
  event(S, 'emote', p, { pid: id, k });
}

export function wear(S, id, look) {
  const p = typeof id === 'string' ? S.players[id] : null;
  if (p) p.look = cleanLook(look);
}

// A useful job done by a player who is really playing: a phone left beside the coins collects them too. Helpers don't count.
function job(S, a) { if (!a.role && a.jobs < JOBS && plays(S, a)) a.jobs++; }
// Everybody who helped gets the same; who did not keeps counting. Returns whether anybody was paid.
// A payment stays in `pay` until the phone says it has it (gotShells): connections break. `n` tells payments apart, for ever.
function payShells(S, amount, open) {
  const ready = Object.values(S.players).filter(p => p.jobs >= JOBS);
  for (const p of ready) {
    p.jobs = 0;
    p.pay = [...p.pay, { n: `${S._run}-${S.place}-${open || `t${Math.round(S.time)}`}`, amount, open, place: S.place }].slice(-MAX_PAY);
  }
  return ready.length > 0;
}
export function gotShells(S, id, list) {
  const p = typeof id === 'string' ? S.players[id] : null;
  if (p && Array.isArray(list)) p.pay = p.pay.filter(({ n }) => !list.includes(n));
}

// Cached visibility graph. NPCs walk along a polyline outside conservative, inflated
// obstacle boxes. Every segment is checked; no repeated collision nudges or grid dead ends.
function cuts(a, b, box) {
  let lo = 0, hi = 1;
  for (const [start, end, low, high] of [[a.x, b.x, box.x0, box.x1], [a.z, b.z, box.z0, box.z1]]) {
    const d = end - start;
    if (Math.abs(d) < EPS) {
      if (start <= low + EPS || start >= high - EPS) return false;
    } else {
      const t0 = (low + EPS - start) / d, t1 = (high - EPS - start) / d;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
      if (lo >= hi) return false;
    }
  }
  return true;
}
const clear = (a, b, boxes) => !boxes.some(box => cuts(a, b, box));
const inBox = (a, b) => a.x > b.x0 + EPS && a.x < b.x1 - EPS && a.z > b.z0 + EPS && a.z < b.z1 - EPS;
const inBounds = ({ world, gate }, p) => p.x >= world.minX + NPC_RADIUS && p.x <= world.maxX - NPC_RADIUS && p.z >= world.minZ + NPC_RADIUS && p.z <= gate.z;

function navigation(S) {
  if (S._nav) return S._nav;
  const boxes = rules(S).all.filter(([id, s]) => s.solid && isOpen(S, id)).map(([id, s]) => ({ id,
    x0: s.x - s.solid.w / 2 - NPC_RADIUS, x1: s.x + s.solid.w / 2 + NPC_RADIUS,
    z0: s.z - s.solid.d / 2 - NPC_RADIUS, z1: s.z + s.solid.d / 2 + NPC_RADIUS,
  }));
  const nodes = boxes.flatMap(b => [point(b.x0, b.z0), point(b.x0, b.z1), point(b.x1, b.z0), point(b.x1, b.z1)])
    .filter(p => inBounds(rules(S), p) && !boxes.some(b => inBox(p, b)));
  const d = nodes.map((a, i) => nodes.map((b, j) => i === j || clear(a, b, boxes) ? dist(a, b) : Infinity));
  const next = d.map(row => row.map((v, i) => Number.isFinite(v) ? i : -1));
  for (let k = 0; k < nodes.length; k++) for (let i = 0; i < nodes.length; i++) {
    if (d[i][k] === Infinity) continue;
    for (let j = 0; j < nodes.length; j++) {
      const len = d[i][k] + d[k][j];
      if (len + EPS < d[i][j]) { d[i][j] = len; next[i][j] = next[i][k]; }
    }
  }
  return (S._nav = { boxes, nodes, d, next });
}

function route(S, start, goals) {
  const { boxes, nodes, d, next } = navigation(S);
  let len = Infinity, goal, from = -1, to = -1;
  let starts;
  for (const dest of goals) {
    if (!inBounds(rules(S), dest) || boxes.some(b => inBox(dest, b))) continue;
    const direct = dist(start, dest);
    if (direct >= len) continue;
    if (clear(start, dest, boxes)) { len = direct; goal = dest; from = to = -1; continue; }
    starts ??= nodes.map(p => clear(start, p, boxes) ? dist(start, p) : Infinity);
    for (let j = 0; j < nodes.length; j++) {
      const end = dist(nodes[j], dest);
      if (end >= len || !clear(nodes[j], dest, boxes)) continue;
      for (let i = 0; i < nodes.length; i++) {
        const candidate = starts[i] + d[i][j] + end;
        if (candidate < len) { len = candidate; goal = dest; from = i; to = j; }
      }
    }
  }
  const points = [];
  if (from !== -1) {
    points.push(nodes[from]);
    while (from !== to) { from = next[from][to]; points.push(nodes[from]); }
  }
  if (goal) points.push(goal);
  return { points, len, goal, i: 0 };
}

function rims(S, id, center = rules(S).stations[id], inset = 0) {
  const box = navigation(S).boxes.find(b => b.id === id);
  return [point(box.x0 - inset, center.z), point(box.x1 + inset, center.z),
    point(center.x, box.z0 - inset), point(center.x, box.z1 + inset)];
}

function travel(actor, path, distance) {
  if (actor.role) actor.moving = false;
  if (!path || !path.goal) return false;
  while (path.i < path.points.length) {
    const dest = path.points[path.i];
    const len = dist(actor, dest);
    if (len > EPS) {
      if (distance <= EPS) return false;
      actor.ry = Math.atan2(dest.x - actor.x, dest.z - actor.z);
      if (actor.role) actor.moving = true;
      if (len > distance) {
        actor.x += (dest.x - actor.x) * distance / len;
        actor.z += (dest.z - actor.z) * distance / len;
        return false;
      }
    }
    actor.x = dest.x; actor.z = dest.z; path.i++; distance -= len;
  }
  if (actor.role) actor.moving = false;
  return true;
}

function evictNpc(S, a) {
  for (const b of navigation(S).boxes) if (inBox(a, b)) {
    const shifts = [[a.x - b.x0, 'x', b.x0], [b.x1 - a.x, 'x', b.x1], [a.z - b.z0, 'z', b.z0], [b.z1 - a.z, 'z', b.z1]];
    shifts.sort((u, v) => u[0] - v[0]);
    const [, axis, edge] = shifts[0];
    a[axis] = edge;
  }
}

function unlock(S, id) {
  const { unlocks, all, ending } = rules(S), u = unlocks[id];
  S.unlocked[id] = true;
  readyStations(S);
  if (u.helper) addHelper(S, id, u.helper);
  event(S, 'unlock', u.pad, { id });
  const opened = Object.keys(S.unlocked).length;
  payShells(S, shellsFor(opened), opened);
  if (id === ending) {
    S.done = true; S._happy = 0; S._paidAt = S.time;
    S.doneIn = Object.keys(PLACES).filter(place => place === S.place || S.doneIn.includes(place));
    event(S, 'done', u.pad);
  }
  if (!all.some(([, s]) => s.solid && s.unlock === id)) return;
  S._nav = null;
  for (const p of Object.values(S.players)) Object.assign(p, resolve(S, p.x, p.z));
  for (const h of S.helpers) if (!flies(S, h)) { evictNpc(S, h); h._path = null; }
  for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') { evictNpc(S, g); g._path = null; }
}

function payPad(S, p, dt) {
  const found = rules(S).pads.find(([id, u]) => padVisible(S, id) && dist(p, u.pad) <= PAD_RADIUS + EPS);
  if (!found) { p._pad = null; return; }
  const [id, u] = found;
  const pad = p._pad?.id === id ? p._pad : (p._pad = { id, held: 0, credit: 0 });
  const before = pad.held;
  pad.held = Math.min(PAD_HOLD, before + dt);
  const pouring = dt - (pad.held - before);
  if (pouring <= EPS) return;
  const limit = padLimit(S, id), room = Math.max(0, limit - (S.pads[id] || 0));
  const credit = pad.credit + Math.max(25, limit / 1.6) * pouring;
  const paid = Math.min(S.wallet, room, Math.floor(credit + EPS));
  pad.credit = Math.max(0, credit - Math.floor(credit + EPS));
  if (!paid && (room || limit < u.cost)) return;
  S.wallet -= paid;
  S.pads[id] = (S.pads[id] || 0) + paid;
  if (S.time - p._lastPour >= 1 / 8 - EPS) { // per player: everyone sees their own coins fly
    event(S, 'pour', u.pad, { id, pid: p.id });
    p._lastPour = S.time;
  }
  if (paid === room && limit === u.cost) unlock(S, id);
  else if (paid === room) event(S, 'piece', u.pad, { id, n: padPieces(S, id) });
}

function produce(S, dt) {
  const { goods, machines, ovens } = rules(S);
  const growth = PACE * (1 + SOIL_RATE_PER_LEVEL * (S.upgrades.soil || 0));
  const speed = PACE * (1 + MACHINE_RATE_PER_LEVEL * (S.upgrades.machines || 0));
  for (const [id, s] of goods) {
    const slot = S.sources[id];
    if (!slot || s.type === 'truck' || slot.n === s.max) continue;
    const helped = s.type === 'net' && Object.values(S.players).some(p => plays(S, p) && stands(S, p) && within(S, p, id));
    slot.p += dt * growth / s.every * (helped ? s.boost : 1);
    while (slot.p >= 1 - EPS && slot.n < s.max) { slot.n++; slot.p = Math.max(0, slot.p - 1); }
    if (slot.n === s.max) slot.p = 0;
  }
  for (const [id, m] of machines) {
    const slot = S.machines[id];
    if (!slot || slot.in < m.need || slot.out >= m.maxOut) continue;
    slot.p += dt * speed / m.time;
    while (slot.p >= 1 - EPS && slot.in >= m.need && slot.out < m.maxOut) {
      slot.in -= m.need; slot.out++; slot.p = Math.max(0, slot.p - 1);
      event(S, 'made', m, { at: id, item: m.to });
    }
    if (slot.in < m.need || slot.out >= m.maxOut) slot.p = 0;
  }
  if (!ovens.length) return;
  const { raw } = pizzaKitchen(S);
  for (const [id, oven] of ovens) {
    const slot = S.ovens[id];
    if (!slot?.in.length || slot.out.length >= oven.maxOut) continue;
    slot.p += dt * speed / oven.time;
    while (slot.p >= 1 - EPS && slot.in.length && slot.out.length < oven.maxOut) {
      const item = raw[slot.in.shift()];
      slot.out.push(item); slot.p = Math.max(0, slot.p - 1);
      event(S, 'made', oven, { at: id, item });
    }
    if (!slot.in.length || slot.out.length >= oven.maxOut) slot.p = 0;
  }
}

// Vendors walk up and down and wait for whoever comes close, but not for a phone somebody put down.
function vendors(S, dt) {
  for (const [id, s] of rules(S).vendors) {
    const m = S.movers[id];
    if (!m) continue;
    m.moving = !Object.values(S.players).some(p => plays(S, p) && dist(p, m) <= s.stop);
    if (m.moving && travel(m, m._path, PACE * s.speed * dt)) m._path = { ...m._path, points: [...m._path.points].reverse(), i: 0 };
  }
}

// Trucks honk and come, honk again, stay until everything is taken, reverse out the way they came (never past the gate) and come again. Nobody can get in their way.
function trucks(S, dt) {
  for (const [id, s] of rules(S).trucks) {
    const m = S.movers[id], slot = S.sources[id];
    if (!m || m.here && slot.n) continue;
    m.here = false;
    if (m._pause) {
      m._pause = toward(m._pause, 0, PACE * dt);
      if (m._pause) continue;
      slot.n = s.load;
    }
    if (slot.n && m.x === s.from) event(S, 'honk', m, { id });
    const end = slot.n ? s.x : s.from;
    m.x = toward(m.x, end, PACE * s.speed * dt);
    m.moving = m.x !== end;
    if (m.moving) continue;
    if (!slot.n) m._pause = s.pause;
    else { m.here = true; event(S, 'honk', m, { id }); }
  }
}

const beside = (p, x, z, reach) => (p.x - x) ** 2 + (p.z - z) ** 2 <= (reach + EPS) ** 2;

// What a feast needs that is ordered now.
function feastOrder(S) {
  const need = {};
  for (const [id, s] of rules(S).goods) if (s.part && isOpen(S, id)) need[s.item] = 2;
  if (Object.keys(need).length < 4) for (const part in need) need[part] = MOST_PARTS;
  return need;
}

function inviteParty(S, id, s, rng) {
  const { gate, guests: kinds } = rules(S);
  const size = s.seats.length, group = `g${S._guestId + 1}`;
  for (let seat = 0; seat < size; seat++) S.guests.push({ id: `g${++S._guestId}`, kind: kinds[Math.floor(rng() * kinds.length)] || kinds[0],
    pool: id, seat, group, x: gate.x + (seat - (size - 1) / 2) * 0.7, z: gate.z, ry: Math.PI, st: 'walk', want: null, mood: 1 });
}

function ringBell(S, id, s, f, rng) {
  f.need = feastOrder(S); f.st = 'order'; f.left = 0;
  inviteParty(S, id, s, rng);
  event(S, 'bell', s, { id });
}

function rollCart(S, id, f, cart, players, dt) {
  const puller = S.helpers.find(h => h.role === 'puller');
  const pulling = puller && pullerAt(S, puller, id, f.x, cart, dt);
  let n = pulling ? 1 : 0;
  for (const p of players) if (plays(S, p) && beside(p, f.x, cart.z, cart.walk)) n++;
  if (!n) return;
  const toOven = f.st === 'toOven', stop = toOven ? cart.oven : cart.table;
  const x = toward(f.x, stop, Math.min(n, 2) * cart.speed * PACE * dt);
  if (pulling) {
    puller.ry = Math.sign(stop - f.x) * Math.PI / 2;
    puller.x += x - f.x; puller.moving = x !== stop;
  }
  if (x === stop) {
    for (const p of players) if (plays(S, p) && beside(p, f.x, cart.z, cart.walk)) job(S, p);
    if (puller?._target === id) {
      puller._target = puller._path = null; puller.moving = false;
      takeBreak(S, puller);
    }
    f.st = toOven ? 'bake' : 'eat';
  }
  f.x = x;
}

function feasts(S, players, dt, rng) {
  const { stations, dishes, recipes } = rules(S);
  for (const id in S.feasts) {
    const f = S.feasts[id], s = stations[id], { cart } = s;
    // Guests are not in saves: those of a loaded order come again.
    if (f.st !== 'away' && f.st !== 'eat' && !S.guests.some(g => g.pool === id)) inviteParty(S, id, s, rng);
    if (f.st === 'away') {
      f.x = toward(f.x, cart.start, cart.speed * PACE * 2 * dt);
      f.left = f.left > dt + EPS ? f.left - dt : 0;
      if (!f.left && f.x === cart.start) ringBell(S, id, s, f, rng);
    } else if (f.st === 'order') {
      // Everybody had a chance to add a part this tick; only now can the cart set out.
      if (!feastNeeds(S, id).length) f.st = 'toOven';
    } else if (f.st === 'toOven' || f.st === 'toTable') {
      rollCart(S, id, f, cart, players, dt);
    } else if (f.st === 'bake') {
      f.p += dt * PACE * (1 + MACHINE_RATE_PER_LEVEL * (S.upgrades.machines || 0)) / cart.bake;
      if (f.p < 1 - EPS) continue;
      f.p = 1; f.st = 'toTable';
      event(S, 'made', { x: f.x, z: cart.z }, { at: id, item: 'pizzaGigante' });
    } else if (f.st === 'eat') {
      const leader = S.guests.find(g => g.pool === id && g.group === g.id);
      if (leader?.st === 'wait') {
        // Worth its four quarters: the pizzas there are, over again while there are fewer.
        const kinds = dishes.filter(dish => Object.hasOwn(recipes, dish.item) && dishOpen(S, dish));
        let value = 0;
        for (let i = 0; i < 4; i++) value += ITEMS[kinds[i % kinds.length].item].price;
        reward(S, leader, 'pizzaGigante', Math.round(s.pays * value), rng, true);
      } else if (!leader && !S.guests.some(g => g.pool === id)) {
        f.st = 'away'; f.need = {}; f.has = {}; f.p = 0; f.left = s.pause / PACE;
      }
    }
  }
}

const foot = (S, id) => { const s = rules(S).stations[id]; return point(s.x + S.shades[id].x, s.z - s.solid.d / 2); };
// The marks wander; whoever stands still on one brings the parasol there, and so does the helper who goes to the parasol and pushes it.
function shades(S, dt) {
  for (const [id] of rules(S).shades) {
    const shade = S.shades[id];
    if (!shade) continue;
    shade.mark = markAt(S, id);
    if (shade.x !== shade.mark) {
      const s = rules(S).stations[id], at = point(s.x + shade.mark, s.z - s.solid.d / 2 - SHADE.back);
      const n = Object.values(S.players).filter(p => stands(S, p) && dist(p, at) <= SHADE.reach + EPS).length + S.helpers.filter(h => h._pushes === id).length;
      shade.x = toward(shade.x, shade.mark, n * SHADE.push * dt);
    }
    shade.ok = Math.abs(shade.x - shade.mark) <= SHADE.near;
  }
}

const seatPos = (S, g) => {
  const pool = rules(S).stations[g.pool], [x, z] = pool.seats[g.seat];
  return point(pool.x + x, pool.z + z);
};

// How much there is of a dish and of what becomes it: on trucks, in machines, in hands.
function supply(S, parts) {
  const { goods, machines } = rules(S);
  let n = 0;
  for (const [id, s] of goods) if (parts.includes(s.item)) n += S.sources[id]?.n ?? 0;
  for (const [id, m] of machines) if (S.machines[id] && parts.includes(m.to)) n += S.machines[id].out + Math.floor(S.machines[id].in / m.need);
  for (const a of [...Object.values(S.players), ...S.helpers]) n += a.carry.filter(item => parts.includes(item)).length;
  return n;
}

// A pizza can be ordered as soon as all of its part sources are open.
function dishOpen(S, dish) {
  const { goods, recipes } = rules(S), recipe = recipes?.[dish.item];
  return recipe ? recipe.parts.every(part => goods.some(([id, s]) => s.part && s.item === part && isOpen(S, id)))
    : dish.from.some(id => isOpen(S, id));
}

function order(S, g, rng) {
  const { first: starter, dishes, many, stations } = rules(S), { menu, group } = stations[g.pool];
  if (g._first) return { item: starter, qty: 1, got: 0 };
  const open = dishes.filter(dish => (!menu || menu.includes(dish.item)) && dishOpen(S, dish)), left = Object.create(null);
  for (const { item, scarce } of open) if (scarce) left[item] = supply(S, scarce) - S.guests.reduce((n, g) => n + (g.st === 'wait' && g.want?.item === item ? g.want.qty - g.want.got : 0), 0);
  const choices = open.map(({ item }, i) => [item, i + 1]).filter(([item]) => !(left[item] <= 0));
  // Keep the newest dishes featured without letting a queue for a temporarily
  // scarce dish crowd most other orders out of the place.
  for (const g of S.guests) if (g.st === 'wait' && g.want) {
    const choice = choices.find(([item]) => item === g.want.item);
    if (choice) choice[2] = (choice[2] || 0) + g.want.qty - g.want.got;
  }
  for (const choice of choices) choice[1] /= 1 + (choice[2] || 0) / 5;
  let pick = rng() * choices.reduce((sum, [, w]) => sum + w, 0);
  let item = choices.at(-1)[0];
  for (const [id, w] of choices) { if (pick < w) { item = id; break; } pick -= w; }
  if (group) return { item, qty: 1, got: 0 };
  const q = rng();
  const qty = S.unlocked[many[4]] ? 1 + Math.floor(q * 4) : S.unlocked[many[3]] ? 1 + Math.floor(q * 3)
    : q < 0.56 ? 1 : q < 0.91 ? 2 : 3;
  return { item, qty: Math.min(qty, left[item] ?? qty), got: 0 };
}

function guests(S, dt, rng) {
  const { pools, gate, guests: kinds, dishes } = rules(S);
  S._arrival -= dt;
  if (S._arrival <= EPS) {
    // Every open seat is a ticket, but a table has just one (and must be wholly free).
    let free;
    for (const [id, pool] of pools) {
      if (!(id in S.piles)) continue;
      let taken = 0;
      for (const g of S.guests) if (g.pool === id && g.st !== 'leave') taken |= 1 << g.seat;
      if (pool.group ? S._first || taken : taken === (1 << pool.seats.length) - 1) continue;
      if (pool.menu && !dishes.some(d => pool.menu.includes(d.item) && dishOpen(S, d))) continue;
      if (pool.group) (free ??= []).push({ id, seat: 0, group: pool.seats.length });
      else for (let seat = 0; seat < pool.seats.length; seat++) {
        if (!(taken & (1 << seat))) (free ??= []).push({ id, seat });
      }
    }
    if (free) {
      const found = free[Math.min(free.length - 1, Math.floor(rng() * free.length))];
      const size = found.group ? Math.min(found.group, rng() < 0.5 ? 2 : 3) : 1;
      const group = found.group ? `g${S._guestId + 1}` : null;
      for (let j = 0; j < size; j++) {
        const g = { id: `g${++S._guestId}`, kind: kinds[Math.floor(rng() * kinds.length)] || kinds[0],
          pool: found.id, seat: found.seat + j, ...gate, ry: Math.PI, st: 'walk', want: null, mood: 1, _first: S._first };
        if (group) { g.group = group; g.x += (j - (size - 1) / 2) * 0.7; }
        S.guests.push(g);
      }
      S._first = false;
      S._arrival = ARRIVAL_SPACING;
    }
  }
  for (let i = S.guests.length - 1; i >= 0; i--) {
    const g = S.guests[i];
    if (g.st === 'walk') {
      g._path ??= route(S, g, rims(S, g.pool, seatPos(S, g)));
      if (travel(g, g._path, GUEST_SPEED * dt)) {
        g._path = null;
        g.st = g.group ? 'sit' : 'wait';
        Object.assign(g, seatPos(S, g)); g.ry = 0;
        if (!g.group) g.want = order(S, g, rng);
      }
    } else if (g.st === 'wait') {
      g.mood = Math.max(0, g.mood - dt / MOOD_TIME);
    } else if (g.st === 'happy') {
      if (S.time + EPS < g._happyUntil) continue;
      g.st = 'leave';
      // Choose a shore reachable from the gate, then hop out before walking.
      const arrival = route(S, gate, rims(S, g.pool, seatPos(S, g)));
      if (arrival.goal) Object.assign(g, arrival.goal);
      const back = arrival.points.slice(0, -1).reverse();
      back.push(gate);
      g._path = { points: back, goal: gate, i: 0 };
    } else if (g.st === 'leave') {
      g._path ??= route(S, g, [gate]);
      if (travel(g, g._path, GUEST_SPEED * dt)) S.guests.splice(i, 1);
    }
    if (g.st === 'sit' && g.group === g.id && !S.guests.some(o => o.group === g.id && o.st === 'walk')) {
      g.want = S.feasts?.[g.pool] ? { item: 'pizzaGigante', qty: 1, got: 0 } : order(S, g, rng); g.st = 'wait';
    }
  }
}

const actorField = a => a.role ? { hid: a.id } : { pid: a.id };
const pick = (S, a, id, item) => {
  a.carry.push(item);
  if (S.sources[id]) S.sources[id].n--;
  else if (S.benches?.[id]) S.benches[id].out = null;
  else if (S.ovens?.[id]) S.ovens[id].out.splice(S.ovens[id].out.indexOf(item), 1);
  else S.machines[id].out--;
  event(S, 'pick', a, { ...actorField(a), item, src: id });
};
const put = (S, a, id) => {
  const item = rules(S).stations[id].from;
  a.carry.splice(a.carry.indexOf(item), 1);
  S.machines[id].in++;
  job(S, a);
  event(S, 'put', a, { ...actorField(a), item, to: id });
};
function serve(S, a, g, rng) {
  const { item, qty } = g.want;
  a.carry.splice(a.carry.indexOf(item), 1);
  g.want.got++;
  job(S, a);
  event(S, 'serve', g, { ...actorField(a), item, guest: g.id });
  if (g.want.got < qty) return;
  reward(S, g, item, ITEMS[item].price * qty, rng);
}

function reward(S, g, item, base, rng, feast = false) {
  // In the shade guests are so happy that they give something extra, however long they waited.
  const { stations, tips } = rules(S);
  let extra = S.shades?.[g.pool]?.ok ? stations[g.pool].tip : 0;
  for (const [id, u] of tips) if (S.unlocked[id]) extra += u.tips;
  const tip = Math.floor(base * (g.mood ** TIP_MOOD_EXPONENT * (TIP_BASE + TIP_PER_LEVEL * (S.upgrades.service || 0)) + extra) + EPS);
  const amount = Math.min(MAX_COINS - S.wallet - Object.values(S.piles).reduce((a, b) => a + b, 0), base + tip);
  S.earned = addCoins(S.earned, amount);
  S.piles[g.pool] += amount;
  if (feast) event(S, 'feast', stations[g.pool], { id: g.pool, amount });
  event(S, 'pay', stations[g.pool].pile, { pool: g.pool, amount, tip: Math.max(0, amount - base) });
  S._happy++;
  g.st = 'happy'; g.want = null; g._happyUntil = S.time + (3 + rng()) / PACE;
  if (g.group) g.ate = item; // whoever joins now sees it on the table too
  if (g.group) for (const other of S.guests) if (other !== g && other.group === g.group) {
    other.st = 'happy'; other._happyUntil = g._happyUntil;
  }
}
function collect(S, a, id) {
  const amount = S.piles[id];
  if (!amount) return false;
  S.piles[id] = 0;
  S.wallet += amount;
  job(S, a);
  event(S, 'collect', rules(S).stations[id].pile, { ...actorField(a), pool: id, amount });
  return true;
}

function pizzaStock(S, players, id, item, raw) {
  let count = 0;
  for (const p of players) count += nItem(p, item) + nItem(p, raw);
  for (const h of S.helpers) count += nItem(h, item) + nItem(h, raw);
  for (const oven in S.ovens) {
    for (const i of S.ovens[oven].in) if (i === raw) count++;
    for (const i of S.ovens[oven].out) if (i === item) count++;
  }
  for (const other in S.benches) if (other !== id) {
    const b = S.benches[other];
    if (b.for === item || b.out === raw) count++;
  }
  return count;
}

function finishPizza(S, id, b) {
  if (!b.for) return false;
  const { raw, parts } = pizzaKitchen(S).recipes[b.for];
  if (b.has.length !== parts.length) return false;
  b.has.length = 0; b.for = null; b.out = raw;
  event(S, 'made', rules(S).stations[id], { at: id, item: raw });
  return true;
}

function aimBenches(S, players) {
  const { recipes, shared } = pizzaKitchen(S), { stations } = rules(S);
  for (const id in S.benches) {
    const b = S.benches[id];
    // Keep a chosen recipe while it is wanted, or when switching would waste a unique part.
    if (b.out || b.for && (b.has.some(part => !shared.includes(part)) || S.guests.some(g => g.st === 'wait' && g.want?.item === b.for))) continue;
    b.for = null;
    for (let i = 0; i < S.guests.length; i++) {
      const g = S.guests[i], item = g.st === 'wait' && g.want?.item;
      if (!item || !Object.hasOwn(recipes, item) || !stations[g.pool].group) continue;
      let orders = 1;
      for (let j = 0; j < i; j++) {
        const older = S.guests[j];
        if (older.st === 'wait' && older.want?.item === item && stations[older.pool].group) orders++;
      }
      if (pizzaStock(S, players, id, item, recipes[item].raw) >= orders) continue;
      b.for = item;
      finishPizza(S, id, b); // shared parts may already be all that this recipe needs
      break;
    }
  }
}

function putPizza(S, a, id, item, into) {
  a.carry.splice(a.carry.indexOf(item), 1);
  into.push(item);
  job(S, a);
  event(S, 'put', a, { ...actorField(a), item, to: id });
}

function playerActions(S, p, rng) {
  const { goods, machines, paySpots, benches, ovens } = rules(S);
  for (const [id, s] of paySpots) if (S.piles[id] && dist(p, s.pile) <= PILE_REACH + EPS) collect(S, p, id);
  if (p._cool > EPS) return false;
  const guest = S.guests.find(g => g.st === 'wait' && g.want && !S.feasts?.[g.pool] && p.carry.includes(g.want.item) && within(S, p, g.pool));
  if (guest) { serve(S, p, guest, rng); return true; }
  // Taking and putting down is for who stops: whoever walks past keeps what they carry, and nothing else.
  if (!stands(S, p)) return false;
  for (const id in S.feasts) {
    const f = S.feasts[id];
    if (f.st !== 'order' || !p.carry.length) continue;
    const { cart } = rules(S).stations[id];
    if (!beside(p, f.x, cart.z, cart.reach)) continue;
    for (const [part] of feastNeeds(S, id)) {
      const i = p.carry.indexOf(part);
      if (i < 0) continue;
      p.carry.splice(i, 1);
      f.has[part] = (f.has[part] || 0) + 1;
      job(S, p);
      event(S, 'put', p, { pid: p.id, item: part, to: id });
      return true;
    }
  }
  for (const [id, m] of machines) if (S.machines[id] && within(S, p, id) && S.machines[id].in < m.maxIn && p.carry.includes(m.from)) {
    put(S, p, id); return true;
  }
  for (const [id] of benches) {
    const b = S.benches[id];
    if (!b || b.out || !within(S, p, id)) continue;
    const part = benchNeeds(S, id).find(item => p.carry.includes(item));
    if (part) {
      putPizza(S, p, id, part, b.has);
      // The cook has just freed a hand: give them this pizza before anyone else can take it.
      if (finishPizza(S, id, b)) pick(S, p, id, b.out);
      return true;
    }
  }
  for (const [id, oven] of ovens) {
    const slot = S.ovens[id];
    if (!slot || slot.in.length >= oven.maxIn || !within(S, p, id)) continue;
    const { raw } = pizzaKitchen(S), item = p.carry.find(i => Object.hasOwn(raw, i));
    if (item) { putPizza(S, p, id, item, slot.in); return true; }
  }
  if (p.carry.length >= playerCapacity(S)) return false;
  for (const [id] of benches) if (S.benches[id]?.out && within(S, p, id)) { pick(S, p, id, S.benches[id].out); return true; }
  for (const [id] of ovens) if (S.ovens[id]?.out.length && within(S, p, id)) { pick(S, p, id, S.ovens[id].out[0]); return true; }
  for (const [id, m] of machines) if (S.machines[id]?.out && within(S, p, id)) { pick(S, p, id, m.to); return true; }
  for (const [id, s] of goods) if (S.sources[id]?.n && within(S, p, id) && (!s.part || nItem(p, s.item) < partLimit(S))) { pick(S, p, id, s.item); return true; }
  return false;
}

function helperCapacity(S) { return HELPER_BASE_CAPACITY + HELPER_CAPACITY_PER_LEVEL * (S.upgrades.helpers || 0); }
const waiterStock = (S, id, item) => S.sources[id]?.n || S.machines[id]?.out || S.ovens?.[id]?.out.includes(item);
const helperTarget = (S, role, h, id) => S.helpers.some(o => o !== h && o.role === role && o._job?.id === id);

function nearestStock(S, h, item, waiter) {
  let chosen, best = Infinity;
  for (const [id, s] of rules(S).all) {
    const n = s.type === 'source' && s.item === item ? S.sources[id]?.n
      : waiter && s.type === 'machine' && s.to === item ? S.machines[id]?.out
      : waiter && s.type === 'oven' ? S.ovens[id]?.out.reduce((n, i) => n + (i === item), 0) : 0;
    if (!n || waiter && S.helpers.some(o => o !== h && o.role === 'waiter' && o._job?.pickup === id)) continue;
    const score = dist(h, s) - Math.min(4, n) * 0.55;
    if (score < best) { best = score; chosen = id; }
  }
  return chosen;
}

function waiterJob(S, h) {
  const { stations } = rules(S);
  let best = Infinity, chosen;
  for (const g of S.guests) {
    if (g.st !== 'wait' || !g.want || S.feasts?.[g.pool] || helperTarget(S, 'waiter', h, g.id)) continue;
    const have = nItem(h, g.want.item);
    const pickup = have ? undefined : nearestStock(S, h, g.want.item, true);
    if (!have && (!pickup || S.ovens && h.carry.length >= helperCapacity(S))) continue;
    const score = pickup ? dist(h, stations[pickup]) + dist(stations[pickup], g) : dist(h, g) - 10;
    if (score < best) { best = score; chosen = { id: g.id, pickup }; }
  }
  if (chosen?.pickup && h.carry.length >= helperCapacity(S)) h.carry.length = 0;
  return chosen;
}

function pickerJob(S, h) {
  const { stations, machines, fetches } = rules(S);
  let best = -Infinity, chosen;
  for (const [id, m] of machines) {
    const slot = S.machines[id];
    if (!slot || !fetches.includes(m.from) || slot.in >= m.maxIn || helperTarget(S, 'picker', h, id)) continue;
    const have = nItem(h, m.from);
    // If production is already backed up, try a machine that can run instead.
    if (!have && slot.out === m.maxOut) continue;
    const pickup = have ? undefined : nearestStock(S, h, m.from, false);
    if (!have && !pickup) continue;
    const demand = S.guests.reduce((n, g) => n + (g.st === 'wait' && g.want?.item === m.to ? g.want.qty - g.want.got : 0), 0);
    const supplied = slot.out + Math.floor(slot.in / m.need);
    const distance = pickup ? dist(h, stations[pickup]) + dist(stations[pickup], m) : dist(h, m);
    const score = (have ? 100 : 0) + Math.max(0, demand - supplied) * 3 - supplied * 2 - distance * 0.25;
    if (score > best) { best = score; chosen = { id, pickup }; }
  }
  if (chosen?.pickup && h.carry.length >= helperCapacity(S)) h.carry.length = 0;
  return chosen;
}

function cashierJob(S, h) {
  let best = Infinity, chosen;
  for (const [id, pool] of rules(S).paySpots) if (S.piles[id]) {
    const d = dist(h, pool.pile);
    if (d < best) { best = d; chosen = { id }; }
  }
  return chosen;
}

const flies = (S, h) => rules(S).flies?.includes(h.role);

function helperDestination(S, h, id, speed, dt, pile = false) {
  const { stations } = rules(S);
  if (pile ? dist(h, stations[id].pile) <= PILE_REACH + EPS : within(S, h, id)) {
    h.moving = false;
    return true;
  }
  if (!h._path || h._target !== id) {
    h._target = id;
    const goals = pile ? [stations[id].pile] : rims(S, id, stations[id], 0.12);
    h._path = flies(S, h) ? { points: [goals[0]], goal: goals[0], i: 0 } : route(S, h, goals);
  }
  return travel(h, h._path, speed * dt);
}

// How long a helper rests now: whoever put the phone down doesn't count, and an empty spring is like one player.
function restTime(S) {
  const n = Object.values(S.players).filter(p => plays(S, p)).length;
  return HELPER_REST[Math.max(1, Math.min(n, HELPER_REST.length)) - 1];
}

const takeBreak = (S, h) => { h._job = null; h.rest = true; h._restUntil = S.time + restTime(S); };

// Goes behind the chairs that sit farthest out of the shade, pushes until they have it again, and rests.
function shaderAction(S, h, speed, dt) {
  h._pushes = null;
  if (!h._job) {
    const off = ([, { x, mark }]) => Math.abs(x - mark), [worst] = Object.entries(S.shades).filter(([, shade]) => !shade.ok).sort((a, b) => off(b) - off(a));
    if (!worst) return;
    h._job = { id: worst[0] };
  }
  const { id } = h._job, shade = S.shades[id], at = foot(S, id), way = shade.mark - shade.x;
  if (Math.abs(way) < 0.03) { h._path = null; return h._pushing ? (h._pushing = false, takeBreak(S, h)) : (h._job = null); }
  at.z -= NPC_RADIUS + 0.12;
  if (h._pushing || dist(h, at) < 0.05) { // along the chairs, as far as the parasol goes
    h._pushing = true; h._path = null; h._pushes = id;
    h.x = toward(h.x, at.x, speed * dt); h.z = at.z;
    h.ry = Math.sign(way) * Math.PI / 2; h.moving = true;
    return;
  }
  // Somebody else may be pushing it meanwhile.
  if (!h._path || h._target !== id || dist(h._path.goal ?? h, at) > 0.05) { h._target = id; h._path = route(S, h, [at]); }
  travel(h, h._path, speed * dt);
}

const helperSpeed = S => HELPER_BASE_SPEED + HELPER_SPEED_PER_LEVEL * (S.upgrades.helpers || 0);

function pullerAt(S, h, id, x, cart, dt) {
  if (h.rest && S.time + EPS < (h._restUntil ?? 0)) return false;
  h.rest = false; h._restUntil = undefined;
  // The unobstructed lane has room on this side, including at the long table.
  const z = cart.z - 0.85;
  if (h.z === z && beside(h, x, z, 0.5)) {
    h._target = id; h._path = null;
    return true;
  }
  if (h._target !== id || !h._path || Math.abs((h._path.goal?.x ?? Infinity) - x) > 0.45) {
    h._target = id;
    h._path = route(S, h, [point(x, z)]);
  }
  travel(h, h._path, helperSpeed(S) * dt);
  return false;
}

function pullerHome(S, h, dt) {
  if (h._target || h.rest && !(S.time + EPS >= h._restUntil)) return;
  const { pad } = rules(S).unlocks[h.id.slice(2)];
  h.rest = false;
  h._path ??= route(S, h, [pad]);
  if (travel(h, h._path, helperSpeed(S) * dt)) {
    h._path = null; h.rest = true; h._restUntil = undefined;
  }
}

function helperAction(S, h, dt, rng) {
  const speed = helperSpeed(S);
  const cap = helperCapacity(S);
  if (h.role === 'cashier') {
    if (!h._job || !S.piles[h._job.id]) h._job = cashierJob(S, h);
    if (h._job && helperDestination(S, h, h._job.id, speed, dt, true)) {
      collect(S, h, h._job.id); h._job = null;
    }
    return false;
  }
  if (h.rest) {
    if (S.time < h._restUntil) return false;
    h.rest = false;
  }
  if (h.role === 'shader') { shaderAction(S, h, speed, dt); return false; }
  const waiter = h.role === 'waiter';
  for (let attempts = 0; attempts < 2; attempts++) {
    h._job ??= waiter ? waiterJob(S, h) : pickerJob(S, h);
    const job = h._job;
    if (!job) return false;
    const g = waiter ? S.guests.find(g => g.id === job.id && g.st === 'wait' && g.want) : null;
    const target = waiter ? g?.pool : job.id;
    const m = waiter ? null : rules(S).stations[target];
    const item = waiter ? g?.want.item : m.from;
    const room = waiter ? (g ? g.want.qty - g.want.got : 0) : m.maxIn - S.machines[target].in;
    if (!room) { h._job = null; continue; }
    const have = nItem(h, item);
    const pickup = job.pickup;
    if (pickup && have < Math.min(cap, room) && h.carry.length < cap && waiterStock(S, pickup, item)) {
      if (!helperDestination(S, h, pickup, speed, dt) || h._cool > EPS) return false;
      pick(S, h, pickup, item);
      return true;
    }
    job.pickup = undefined;
    if (!have) { h._job = null; continue; }
    if (!helperDestination(S, h, target, speed, dt) || h._cool > EPS) return false;
    if (waiter) serve(S, h, g, rng);
    else put(S, h, target);
    if (have === 1 || room === 1) takeBreak(S, h);
    return true;
  }
  return false;
}

function advance(S, dt, rng) {
  // A trip that is due begins a step: what happened before belongs to the place that was left, and the server can still tell it.
  if (S.trip?.left === 0) arrive(S, rng);
  else if (S.trip) S.trip.left = S.trip.left > dt + EPS ? S.trip.left - dt : 0;
  S._calm -= Math.min(S._calm, dt);
  S.time += dt;
  produce(S, dt);
  vendors(S, dt);
  trucks(S, dt);
  shades(S, dt);
  guests(S, dt, rng);
  const players = Object.values(S.players);
  if (S.benches) aimBenches(S, players);
  for (const p of players) {
    if (p.emote?.until <= S.time + EPS) p.emote = null;
    if (p.moving && S.time - p._lastMotion > 0.25) p.moving = false;
    p._cool -= dt;
    if (playerActions(S, p, rng)) p._cool += TOUCH;
    else if (p._cool < 0) p._cool = 0;
  }
  if (S.feasts) feasts(S, players, dt, rng);
  for (let i = 0; i < players.length; i++) payPad(S, players[(i + S._padRotation) % players.length], dt);
  if (players.length) S._padRotation = (S._padRotation + 1) % players.length;
  for (const h of S.helpers) {
    if (h.role === 'puller') { pullerHome(S, h, dt); continue; }
    h.moving = false;
    h._cool -= dt;
    if (helperAction(S, h, dt, rng)) h._cool += TOUCH;
    else if (h._cool < 0) h._cool = 0;
  }
}

export function step(S, dt, rng = Math.random) {
  // Substeps also make the simulation safe to drive with larger, non-realtime test ticks.
  let left = Number.isFinite(dt) && dt <= MAX_STEP ? dt : 0;
  while (left > EPS) {
    const part = Math.min(TICK, left);
    advance(S, part, rng);
    left -= part;
  }
  if (S.done && S._happy >= AFTER.guests && S.time - S._paidAt >= AFTER.every && payShells(S, AFTER.shells, 0)) {
    S._happy = 0;
    S._paidAt = S.time;
  }
  const events = S._events;
  S._events = [];
  return events;
}

// At the table, but not paid yet (the last guests may still be on their way): a save has the cart arrive once more, as `eat` in it means paid.
const unpaid = (S, id) => S.feasts[id].st === 'eat' && S.guests.some(g => g.pool === id && g.id === g.group && ['walk', 'sit', 'wait'].includes(g.st));

const progress = S => ({
  wallet: S.wallet, earned: S.earned, unlocked: { ...S.unlocked }, pads: { ...S.pads }, upgrades: { ...S.upgrades },
  machines: Object.fromEntries(Object.entries(S.machines).map(([id, m]) => [id, { ...m }])),
  piles: { ...S.piles }, time: S.time, done: S.done,
  ...(S.benches && { benches: Object.fromEntries(Object.entries(S.benches).map(([id, b]) => [id, { ...b, has: [...b.has] }])) }),
  ...(S.ovens && { ovens: Object.fromEntries(Object.entries(S.ovens).map(([id, o]) => [id, { ...o, in: [...o.in], out: [...o.out] }])) }),
  ...(S.feasts && { feasts: Object.fromEntries(Object.entries(S.feasts).map(([id, f]) => [id, { ...f, st: unpaid(S, id) ? 'toTable' : f.st, need: { ...f.need }, has: { ...f.has } }])) }),
});

// Spring's progress stays at the top, wherever the room is: saves without places are read, and read this, as ever.
export function serialize(S) {
  const { [HOME]: home, ...places } = { ...S._unknown, ...S._kept, [S.place]: progress(S) };
  const open = [...S.open, ...S._openLater];
  return { ...home, ...(open.length && { open }), ...(Object.keys(S.layouts).length && { layouts: { ...S.layouts } }), ...(S.place !== HOME && { place: S.place }), ...(Object.keys(places).length && { places }) };
}

export function view(S) {
  function project(value, ids = false) { // 12 times a second for every room; numbers to the nearest hundredth, halves either way
    if (typeof value === 'number') return Number.isInteger(value) ? value : Math.round(value * 100) / 100;
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(v => project(v));
    const out = {};
    for (const k of Object.keys(value)) if (ids || k[0] !== '_') out[k] = project(value[k], k === 'players' && value === S);
    return out;
  }
  return project(S);
}

export function awayCoins(S, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  let working = 0;
  for (const h of S.helpers) if (h.role !== 'puller') working++;
  if (!working) return 0;
  const rate = 0.04 + working * 0.027;
  return Math.floor(Math.min(7200, seconds) * rate);
}
