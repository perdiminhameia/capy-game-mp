// The second half of the beach: truck, net, shade, the jaguar, the ending, and saves of people who played the first half (docs/SPEC.md, Places).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLORS, HELPER_REST, ITEMS, PACE, PLACES, PLAYER_RADIUS, PLAYING, SHADE, TRIP_SECONDS, UNLOCKS, padLimit, padPieces, padVisible, playerCapacity, playerSpeed } from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import { addPlayer, createState, dropCarry, emote, movePlayer, serialize, startTrip, step, view } from '../shared/sim.js';
import { AFTER, JOBS } from '../shared/wardrobe.js';

const dt = 1 / 24, { summer } = PLACES, { stations, unlocks } = summer, { truck, net } = stations;
const json = (x) => JSON.parse(JSON.stringify(x)), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const allBut = (...but) => Object.fromEntries(Object.keys(unlocks).filter((id) => !but.includes(id)).map((id) => [id, true]));
const SPRING = Object.fromEntries(Object.keys(UNLOCKS).map((id) => [id, true]));
const room = (beach = {}) => createState(json({ unlocked: SPRING, place: 'summer', places: { summer: beach } }));
const quiet = (beach) => Object.assign(room(beach), { _arrival: 1e9 }); // no guests
const add = (S, id, at) => { addPlayer(S, { id, name: id, color: COLORS[0] }); return Object.assign(S.players[id], { x: at.x, z: at.z }); };
const coins = (S) => S.wallet + sum(S.piles) + sum(S.pads) + Object.entries(S.upgrades).reduce((n, [id, level]) => n + sum(summer.upgrades[id].costs.slice(0, level)), 0);
function rngOf(seed) { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const FENCE = { x: truck.x, z: summer.world.maxZ - PLAYER_RADIUS }, PIER = { x: net.x, z: summer.world.minZ + PLAYER_RADIUS };

// ---- The truck ---------------------------------------------------------------------
test('the truck honks and comes, honks again, waits until everything is taken, reverses out the way it came and comes again', () => {
  const S = quiet({ unlocked: allBut('castle') }), m = S.movers.truck, p = add(S, 'p1', FENCE), seen = [], ev = [];
  assert.deepEqual(json(view(S)).movers.truck, { x: truck.from, z: truck.z, ry: -1.57, moving: true, here: false });
  const drive = (until, most = 60) => { for (let i = 0; i < most * 24 && !until(); i++) { const x = m.x; ev.push(...step(S, dt)); seen.push(m.x); assert.ok(Math.abs(m.x - x) <= PACE * truck.speed * dt + 1e-9, 'never jumps'); assert.equal(m.ry, -Math.PI / 2); } assert.ok(until()); };
  p.carry = Array(playerCapacity(S)).fill('biscoito');
  drive(() => m.here); assert.equal(m.x, truck.x); assert.equal(m.moving, false);
  assert.deepEqual(ev.filter((e) => e.e === 'honk'), [truck.from, truck.x].map((x) => ({ e: 'honk', x, z: truck.z, id: 'truck' })));
  step(S, 120); assert.deepEqual([m.here, S.sources.truck.n], [true, truck.load], 'it has time');
  for (let left = truck.load; left; left--) { assert.equal(m.here, true); p.carry = p.carry.slice(1); const n = S.sources.truck.n; drive(() => S.sources.truck.n === n - 1, 2); }
  assert.ok(p.carry.includes('queijo')); p.carry = [];
  drive(() => m.moving, 1); assert.equal(m.here, false); drive(() => !m.moving); assert.deepEqual([m.x, m.here, S.sources.truck.n], [truck.from, false, 0]); assert.deepEqual(p.carry, [], 'nothing to take while it is away');
  const away = S.time; drive(() => m.moving); assert.ok(Math.abs(S.time - away - truck.pause / PACE) < 0.1); assert.equal(S.sources.truck.n, truck.load);
  drive(() => S.sources.truck.n < truck.load); assert.equal(m.here, true, 'only once it stands');
  assert.deepEqual(ev.filter((e) => e.e === 'honk').map((e) => e.x), [truck.from, truck.x, truck.from, truck.x], 'coming and there, every time');
  assert.ok(Math.min(...seen) >= truck.x && Math.max(...seen) <= truck.from, 'never past the gate');
});

test('the truck never pushes anybody, wherever it is', () => {
  const S = quiet({ unlocked: allBut('castle') }), at = {};
  for (let x = -8; x <= 8.5; x += 0.5) at[x] = resolve(S, x, 99);
  for (let i = 0; i < 40 * 24; i++) { step(S, dt); if (S.movers.truck.here) S.sources.truck.n = 0; for (const x in at) assert.deepEqual(resolve(S, at[x].x, at[x].z), at[x]); }
});

test('guests order cheese only while some is about: never more than there is on the truck, in machines and in hands', () => {
  const parts = ['queijo', 'espetinho', 'queijoCoalho'];
  const about = (S) => S.sources.truck.n + ['skewer', 'grill'].reduce((n, id) => n + S.machines[id].in + S.machines[id].out, 0) + [...Object.values(S.players), ...S.helpers].reduce((n, a) => n + a.carry.filter((i) => parts.includes(i)).length, 0);
  const ordered = (S) => S.guests.reduce((n, g) => n + (g.st === 'wait' && g.want.item === 'queijoCoalho' ? g.want.qty - g.want.got : 0), 0);
  const S = room({ unlocked: allBut('castle') }), rng = rngOf(12), p = add(S, 'p1', { x: 0, z: 9 }), known = new Set(); let orders = 0;
  for (let i = 0; i < 900 * 24; i++) {
    step(S, dt, rng);
    const fresh = S.guests.filter((g) => g.want && !known.has(g.id)); for (const g of fresh) known.add(g.id);
    if (fresh.some((g) => g.want.item === 'queijoCoalho')) { orders++; assert.ok(ordered(S) <= about(S), `${ordered(S)} ordered, ${about(S)} there`); }
    // Everybody is served by magic, now and then a piece disappears, for a while everything.
    if (i % 12 === 0) for (const g of S.guests) if (g.st === 'wait' && rng() < 0.05) Object.assign(g, { st: 'leave', want: null, _path: null });
    if (i % 100 === 0 && S.movers.truck.here) { S.sources.truck.n--; p.carry = rng() < 0.5 ? [parts[i % 3]] : []; }
  }
  assert.ok(orders > 20, `${orders}`);
  S.sources.truck.n = 0; p.carry = []; Object.assign(S.movers.truck, { here: false, _pause: 1e9 });
  for (const id of ['skewer', 'grill']) S.machines[id] = { in: 0, out: 0, p: 0 };
  S.guests = [];
  for (let i = 0; i < 300; i++) { step(S, 1, rng); for (const g of S.guests) if (g.st === 'wait') { assert.notEqual(g.want.item, 'queijoCoalho'); Object.assign(g, { st: 'leave', want: null, _path: null }); } }
});

// ---- The net --------------------------------------------------------------------------
test('cheese in somebody’s hands can still be ordered, with the truck gone and the kitchen empty', () => {
  const wants = (carry) => { const S = room({ unlocked: allBut('castle') }), rng = rngOf(5), p = add(S, 'p1', { x: 0, z: 9 }); let n = 0;
    for (let i = 0; i < 120 * 24; i++) { S.sources.truck.n = 0; p.carry = [...carry]; step(S, dt, rng); n = Math.max(n, S.guests.filter((g) => g.want?.item === 'queijoCoalho').length); } return n; };
  assert.equal(wants([]), 0); assert.ok(wants(['espetinho', 'queijo']) > 0);
});

test('the net fills by itself, and much faster while somebody stands beside it', () => {
  const fill = (prepare) => { const S = quiet({ unlocked: allBut('castle') }), p = add(S, 'p1', PIER); p.carry = Array(playerCapacity(S)).fill('coco'); S.sources.net = { n: 0, p: 0 }; step(S, 1); prepare(S, p); Object.assign(S.sources.net, { n: 0, p: 0 }); step(S, net.every * 0.2 / PACE); return S.sources.net.p; };
  assert.ok(Math.abs(fill(() => {}) - 0.2 * net.boost) < 0.01);
  for (const alone of [(S, p) => { p.z += 2; }, (S, p) => { step(S, PLAYING); }, (S, p) => { movePlayer(S, 'p1', { x: p.x, z: p.z, ry: 0, moving: true }); }]) assert.ok(Math.abs(fill(alone) - 0.2) < 0.01, String(alone));
  const S = quiet({ unlocked: allBut('castle') }), p = add(S, 'p1', PIER); step(S, 3);
  assert.deepEqual(p.carry, Array(4).fill('camaraoCru')); step(S, 60); assert.equal(S.sources.net.n, net.max);
});

// ---- Shade ----------------------------------------------------------------------------
const onMark = (S, id, dx = 0) => ({ x: stations[id].x + S.shades[id].mark + dx, z: stations[id].z - stations[id].solid.d / 2 - SHADE.back });
const noJaguar = allBut('onca', 'castle', 'caramela', 'net');

test('the mark wanders slowly; whoever stands still on it brings the parasol there from anywhere, two twice as fast', () => {
  const S = quiet({ unlocked: noJaguar }), s = S.shades.chairsA, marks = []; let fastest = 0;
  assert.deepEqual([s.x === s.mark, s.ok], [true, true], 'it begins in the shade');
  const x = s.x; for (let i = 0; i < SHADE.period * 24; i++) { const before = s.mark; step(S, dt); fastest = Math.max(fastest, Math.abs(s.mark - before) / dt); marks.push(s.mark); assert.equal(s.ok, Math.abs(s.x - s.mark) <= SHADE.near); }
  assert.equal(s.x, x, 'nobody pushed'); assert.ok(Math.max(...marks) > SHADE.swing - 0.01 && Math.min(...marks) < 0.01 - SHADE.swing); assert.ok(fastest < 0.05);
  assert.notEqual(S.shades.chairsB.mark.toFixed(1), s.mark.toFixed(1), 'each its own way');
  const pushed = (...who) => {
    s.x = s.mark - 1.2; for (const id in S.players) delete S.players[id];
    who.forEach((at, i) => { add(S, `p${i}`, at(S)); });
    const from = s.x; step(S, 0.5); return s.x - from;
  };
  const one = pushed((S) => onMark(S, 'chairsA')); assert.ok(Math.abs(one - SHADE.push / 2) < 0.05, `${one}`);
  assert.ok(Math.abs(pushed((S) => onMark(S, 'chairsA', 0.5), (S) => onMark(S, 'chairsA', -0.5)) - 2 * one) < 0.1);
  assert.equal(pushed((S) => onMark(S, 'chairsA', SHADE.reach + 0.1)), 0, 'beside the mark');
  assert.equal(pushed((S) => ({ x: stations.chairsA.x + S.shades.chairsA.x - 0.3, z: onMark(S, 'chairsA').z })), 0, 'behind the parasol is not on the mark');
  const { x: cx, z, solid } = stations.chairsA;
  assert.equal(pushed(() => ({ x: cx, z: z + solid.d / 2 + PLAYER_RADIUS })), 0, 'in front of the chairs');
  s.x = s.mark - 1; for (const id in S.players) delete S.players[id];
  const p = add(S, 'p1', onMark(S, 'chairsA')); for (let i = 0; i < 24; i++) { movePlayer(S, 'p1', { x: p.x + (i % 8 < 4 ? 0.14 : -0.14), z: p.z, ry: 0, moving: true }); step(S, dt); } assert.ok(s.x < s.mark - 0.9, 'walking past is not pushing');
  movePlayer(S, 'p1', { x: p.x, z: p.z, ry: 0, moving: false }); step(S, 3); assert.equal(s.x, s.mark); assert.equal(s.ok, true);
});

test('as far off as it can be, the parasol is there within four seconds; from the front nobody moves it', () => {
  const S = quiet({ unlocked: allBut('castle', 'onca') }), c = stations.chairsA, shade = S.shades.chairsA, p = add(S, 'p1', { x: 0, z: 9 });
  for (const side of [-1, 1]) { shade.x = side * SHADE.swing; Object.assign(p, { x: c.x + shade.mark, z: c.z + c.solid.d / 2 + PLAYER_RADIUS }); const from = shade.x; step(S, 1); assert.equal(shade.x, from); Object.assign(p, onMark(S, 'chairsA')); step(S, 4); assert.equal(shade.x, shade.mark); }
});

test('guests in the shade give something extra, however long they waited; in the sun they are like guests in a pool', () => {
  const S = room({ unlocked: noJaguar, upgrades: { service: 1 } }), rng = rngOf(4); step(S, 25, rng); S._arrival = 1e9; S.helpers = []; const p = add(S, 'p1', { x: 0, z: 9 });
  const at = (pool) => S.guests.find((g) => g.pool === pool && g.st === 'wait'), [A, T] = [at('chairsA'), at('tideA')];
  for (const off of [0, 2]) { S.shades.chairsA.x = S.shades.chairsA.mark - off; for (const g of [A, T]) g.mood = 1; step(S, 5, rng); assert.ok(Math.abs(A.mood - T.mood) < 1e-9, 'patience is the same everywhere'); }
  const tip = (pool, shade, mood) => {
    const g = { ...A, id: 'x', pool, seat: 0, st: 'wait', mood, want: { item: 'acai', qty: 2, got: 0 } }, s = S.shades[pool]; S.guests = [g];
    if (s) s.x = s.mark - (shade ? 0 : 2);
    Object.assign(p, resolve(S, stations[pool].x, stations[pool].z + stations[pool].solid.d / 2 + 0.6)); p.carry = ['acai', 'acai'];
    const pay = step(S, 1, rng).find((e) => e.e === 'pay'); assert.equal(pay.amount - pay.tip, 2 * ITEMS.acai.price); assert.equal(S.earned, coins(S)); return pay.tip;
  };
  S.earned = coins(S);
  for (const pool of ['chairsA', 'chairsB']) {
    assert.equal(tip(pool, false, 0), 0, 'only smaller tips, no punishment'); assert.equal(tip(pool, true, 0), Math.floor(2 * ITEMS.acai.price * stations[pool].tip + 1e-8));
    assert.equal(tip(pool, false, 1), tip('tideA', false, 1)); assert.ok(Math.abs(tip(pool, true, 1) - tip(pool, false, 1) - tip(pool, true, 0)) <= 1);
  }
  assert.ok(stations.chairsB.tip > stations.chairsA.tip, 'nearer to the sea');
});

test('the jaguar goes where the shade is needed most, pushes until it is right, rests like the others and is in nobody’s way', () => {
  const S = quiet({ unlocked: allBut('castle') }), h = S.helpers.find((x) => x.role === 'shader'); let rests = 0, shaded = 0, worked = 0;
  S.shades.chairsA.x = S.shades.chairsA.mark - 0.9; S.shades.chairsB.x = S.shades.chairsB.mark - 2; step(S, dt); assert.equal(h._job.id, 'chairsB');
  for (let i = 0; i < 900 * 24; i++) {
    const rested = h.rest, before = { x: h.x, z: h.z }; step(S, dt);
    assert.ok(Math.hypot(h.x - before.x, h.z - before.z) < 0.2, 'walks'); assert.deepEqual(h.carry, []);
    for (const id in stations) if (stations[id].solid) assert.ok(distanceTo(id, h.x, h.z, stations) > 0, id);
    if (h.rest && !rested) { rests++; const { x, mark } = S.shades[h._target]; assert.ok(Math.abs(x - mark) < 0.05); h._since = S.time; }
    if (rested && !h.rest) assert.ok(Math.abs(S.time - h._since - HELPER_REST[0]) < 0.1);
    if (h._pushes) { worked++; assert.ok(h.z < stations[h._pushes].z - stations[h._pushes].solid.d / 2); assert.equal(h.moving, true); }
    shaded += Object.values(S.shades).filter((s) => s.ok).length / 2;
  }
  assert.ok(rests >= 6 && worked, `${rests} times`); assert.ok(shaded > 0.8 * 900 * 24, `${shaded / 900 / 24}`);
  // Somebody else is quicker.
  while (h.rest || h._job) step(S, dt);
  S.shades.chairsA.x = S.shades.chairsA.mark - 2; step(S, 0.2); assert.equal(h._job?.id, 'chairsA'); S.shades.chairsA.x = S.shades.chairsA.mark; step(S, 0.2); assert.equal(h._job, null); assert.equal(h.rest, false);
});

// ---- Saves and trips ------------------------------------------------------------------
test('truck, net and parasols begin anew after a load and an arrival; a save knows nothing of them', () => {
  const S = room({ unlocked: allBut('castle'), wallet: 500, earned: 90000 }); add(S, 'p1', { x: 0, z: 9 }); step(S, 90);
  Object.assign(S.movers.truck, { x: 9, here: false }); S.sources.truck.n = 0; S.sources.net.n = 1; S.shades.chairsA.x = -1.4;
  const save = json(serialize(S)); assert.deepEqual(Object.keys(save.places.summer).sort(), ['done', 'earned', 'machines', 'pads', 'piles', 'time', 'unlocked', 'upgrades', 'wallet']);
  const isFresh = (T) => { assert.deepEqual([T.movers.truck.x, T.movers.truck.here, T.sources.truck.n, T.sources.net.n], [truck.from, false, truck.load, net.max]); for (const s of Object.values(T.shades)) assert.deepEqual([s.x, s.ok], [s.mark, true]); };
  isFresh(createState(save));
  const go = (to) => { assert.ok(startTrip(S, 'p1', to)); while (S.place !== to) step(S, dt); };
  go('spring'); assert.equal('shades' in S || 'movers' in S, false); step(S, 6); go('summer');
  assert.ok(S.movers.truck.x > truck.from - 1); assert.equal(S.shades.chairsB.ok, true); assert.ok(Object.keys(S.shades).length === 2);
  // As small as it can be in the view.
  assert.deepEqual(Object.keys(view(S).movers).sort(), ['truck', 'vendor']);
});

// The first half as its players know it: what it cost, and what came after what.
const OLD = { palm2: [60], tideB: [100, 'palm2'], vendor: [180, 'tideB'], freezer: [300, 'vendor'], palm3: [480, 'freezer'], arara: [560, 'freezer'], tideC: [850, 'freezer'], mico: [1250, 'tideC'], caramelo: [1900, 'mico'] };
test('everybody who played the first half finds everything again, whatever they had opened', () => {
  const layouts = [[]], seen = new Set(['']);
  for (const list of layouts) for (const [id, [, after]] of Object.entries(OLD)) if (!list.includes(id) && (!after || list.includes(after))) {
    const next = [...list, id], name = [...next].sort().join(); if (!seen.has(name)) { seen.add(name); layouts.push(next); }
  }
  assert.ok(layouts.length >= 20, `${layouts.length}`);
  for (const list of layouts) {
    const started = Object.keys(OLD).find((id) => !list.includes(id) && (!OLD[id][1] || list.includes(OLD[id][1])));
    const old = { wallet: 321, earned: 20000, unlocked: Object.fromEntries(list.map((id) => [id, true])), pads: Object.fromEntries(list.map((id) => [id, OLD[id][0]])), upgrades: { shoes: 5, basket: 3, soil: 4, service: 1 },
      machines: { opener: { in: 4, out: 2, p: 0.5 }, ...(list.includes('freezer') && { freezer: { in: 3, out: 8, p: 0 } }) }, piles: { tideA: 13, ...(list.includes('tideC') && { tideC: 7 }) }, time: 1300.25, done: false };
    if (started) old.pads[started] = 33;
    const S = room(old), now = json(serialize(S)).places.summer, what = list.join();
    assert.deepEqual(S.unlocked, old.unlocked, what); assert.deepEqual([S.wallet, S.upgrades, S.done, S.time], [321, old.upgrades, false, old.time], what);
    for (const field of ['machines', 'piles']) for (const id in old[field]) assert.deepEqual(now[field][id], old[field][id], what);
    if (started) assert.equal(S.pads[started], 33, what);
    assert.deepEqual(S.helpers.map((h) => h.id).sort(), list.filter((id) => unlocks[id].helper).map((id) => `h-${id}`).sort(), what);
    assert.deepEqual(json(serialize(createState(json(serialize(S))))), json(serialize(S)), what);
    assert.ok(Object.keys(unlocks).some((id) => padVisible(S, id)), `${what}: there is something to go on with`);
    step(S, 5); view(S);
  }
  // Somebody who had nearly paid the old price keeps what was paid.
  assert.equal(room({ unlocked: Object.fromEntries(Object.keys(OLD).filter((id) => id !== 'caramelo').map((id) => [id, true])), pads: { caramelo: 1899 } }).pads.caramelo, 1899);
});

// ---- The savings box ---------------------------------------------------------------------
const CAPS = { palm2: 100, tideB: 200, vendor: 300, freezer: 450, palm3: 600, arara: 800, tideC: 1100, mico: 1500, acai: 2000, chairsA: 2600, caramelo: 3400, truck: 5400, chairsB: 8100, onca: 11500, net: 15500, caramela: 31500 };
const pours = (S, seconds = 3) => { const before = S.pads.castle ?? 0; step(S, seconds); return (S.pads.castle ?? 0) - before; };

test('the sandcastle takes a share with every unlock, whatever their order, and all of it only at the end', () => {
  const S = quiet({ wallet: 0 }); assert.equal(padVisible(S, 'castle'), false);
  for (const [id, cap] of Object.entries(CAPS)) { S.unlocked[id] = true; assert.equal(padLimit(S, 'castle'), cap, id); assert.equal(padVisible(S, 'castle'), true); }
  for (const id in unlocks) if (id !== 'castle') assert.equal(padLimit(S, id), unlocks[id].cost);
  assert.equal(padLimit({ place: 'summer', unlocked: { palm2: true, net: true } }, 'castle'), 4100, 'tied to what is there, not to how many');
  const { fills } = unlocks.castle, late = sum(fills); for (const id in fills) assert.equal(padLimit({ place: 'summer', unlocked: allBut('castle', id) }, 'castle'), late - fills[id], `${id} is missing`);
  assert.equal(padLimit({ place: 'spring', unlocked: {} }, 'statue'), UNLOCKS.statue.cost);
});

test('every time the castle is filled it has one piece more, whatever was opened first; the last coins make the last one', () => {
  const { fills } = unlocks.castle, shares = Object.values(fills), turn = rngOf(3); assert.deepEqual([...shares].sort((a, b) => a - b), shares, 'the smallest first, else a piece could be missing');
  for (let game = 0; game < 200; game++) {
    const S = { place: 'summer', unlocked: {}, pads: {} }, left = Object.keys(fills); let n = 0;
    while (left.length) {
      S.unlocked[left.splice(Math.floor(turn() * left.length), 1)[0]] = true; assert.ok(padPieces(S, 'castle') >= n, 'something new opened takes nothing away'); n = padPieces(S, 'castle');
      if (turn() < 0.3) continue; // nobody fills it every time
      S.pads.castle = padLimit(S, 'castle'); const now = padPieces(S, 'castle'); assert.equal(now, Object.keys(S.unlocked).length); assert.ok(now > n); n = now;
    }
  }
  assert.equal(padPieces({ place: 'summer', unlocked: allBut('castle'), pads: { castle: 31499 } }, 'castle'), 15); assert.equal(padPieces({ place: 'summer', unlocked: allBut(), pads: {} }, 'castle'), 16); assert.equal(padPieces({ place: 'summer', unlocked: {}, pads: {} }, 'castle'), 0);
  const S = quiet({ unlocked: { palm2: true, tideB: true }, wallet: 150 }), p = add(S, 'p1', unlocks.castle.pad), told = (seconds) => step(S, seconds).filter((e) => e.e === 'piece');
  assert.deepEqual(told(3), [], 'not full'); assert.equal(padPieces(S, 'castle'), 1); S.wallet = 500; assert.deepEqual(told(3), [{ e: 'piece', ...unlocks.castle.pad, id: 'castle', n: 2 }]); assert.deepEqual(told(5), [], 'once'); assert.ok(p);
});

test('coins go into the castle up to that share and no further, come not out again, and it never finishes early', () => {
  const S = quiet({ unlocked: { palm2: true }, wallet: 1000, earned: 5000 }), p = add(S, 'p1', unlocks.castle.pad);
  assert.equal(pours(S), 100); assert.equal(S.wallet, 900); assert.equal(pours(S, 20), 0); assert.deepEqual([S.wallet, S.unlocked.castle], [900, undefined]);
  S.unlocked.tideB = true; assert.equal(pours(S), 100);
  p.x += 3; S.unlocked.vendor = true; assert.equal(pours(S), 0, 'only on the pad');
  const again = createState(json(serialize(S))); assert.deepEqual([again.pads.castle, again.wallet, again.done], [200, 800, false]);
  assert.ok(distanceTo('castle', unlocks.castle.pad.x, unlocks.castle.pad.z, stations) > PLAYER_RADIUS, 'one stands in front of it, not in it');
  for (const [id, { pad }] of Object.entries(unlocks)) if (id !== 'castle') assert.ok(Math.hypot(pad.x - unlocks.castle.pad.x, pad.z - unlocks.castle.pad.z) > 2, id);
});

test('what was in the castle before stays: above the share it waits, and one that is finished is finished', () => {
  const S = quiet({ unlocked: { palm2: true, tideB: true }, pads: { castle: 9000 }, wallet: 500 }); add(S, 'p1', unlocks.castle.pad);
  assert.equal(S.pads.castle, 9000); assert.equal(pours(S), 0); assert.equal(S.wallet, 500);
  const paid = Object.fromEntries(Object.entries(unlocks).map(([id, u]) => [id, u.cost])), old = { unlocked: allBut(), pads: { ...paid, castle: 10500 }, wallet: 25, earned: sum(paid) - 21000 + 25 };
  const O = room(old); assert.deepEqual([O.done, O.wallet, O.earned, coins(O), O.pads.castle], [true, 25, old.earned, old.earned, 10500], 'paid at the old price, and not a coin more');
  assert.deepEqual(step(O, 1).filter((e) => e.e === 'done'), []);
  // Somebody paid everything although something is missing: it is finished with the last thing.
  const T = quiet({ unlocked: allBut('castle', 'net'), pads: { castle: 31500 }, wallet: 10 }); assert.equal(T.done, false); add(T, 'p1', unlocks.castle.pad);
  assert.equal(pours(T), 0); assert.equal(T.done, false); T.unlocked.net = T.unlocked.caramela = true; const ev = step(T, 2); assert.equal(T.done, true); assert.equal(T.wallet, 10); assert.equal(ev.filter((e) => e.e === 'done').length, 1);
  assert.equal(room({ unlocked: allBut('castle'), pads: { castle: 31500 } }).done, true);
});

// ---- Guests -----------------------------------------------------------------------------
test('guests go to any free seat of any pool that is open, in both places', () => {
  for (const place of ['spring', 'summer']) {
    const all = Object.fromEntries(Object.keys(PLACES[place].unlocks).map((id) => [id, true])), saved = place === 'spring' ? { unlocked: all } : { unlocked: SPRING, place, places: { summer: { unlocked: all } } };
    const seats = {}, rng = rngOf(3); let same = 0; const S = createState(json(saved)); S.helpers = []; const pools = Object.keys(S.piles);
    for (let i = 0; i < 1200; i++) { S.guests = []; S._arrival = 0; step(S, dt, rng); const [g] = S.guests, seat = `${g.pool}:${g.seat}`; seats[seat] = (seats[seat] ?? 0) + 1; same += g.pool === pools[0]; }
    assert.equal(Object.keys(seats).length, pools.length * 3, place); assert.ok(Math.min(...Object.values(seats)) > 1200 / pools.length / 3 / 2, JSON.stringify(seats));
    S.guests = []; S._arrival = 0; step(S, 60, rng); const taken = S.guests.map((g) => `${g.pool}:${g.seat}`); assert.equal(new Set(taken).size, taken.length); assert.equal(taken.length, pools.length * 3, 'every seat, nobody twice');
  }
});

// ---- The ending -------------------------------------------------------------------------
test('the sandcastle finishes the beach: once, for whoever is there, and afterwards there are shells for happy guests', () => {
  const S = room({ unlocked: allBut('castle'), wallet: unlocks.castle.cost }), p = add(S, 'p1', unlocks.castle.pad); p.jobs = JOBS;
  assert.equal(S.done, false); const ev = step(S, 2.5);
  assert.deepEqual(ev.filter((e) => ['unlock', 'done'].includes(e.e)).map(({ e, id }) => [e, id]), [['unlock', 'castle'], ['done', undefined]]);
  const { castle } = unlocks; assert.deepEqual(ev.find((e) => e.e === 'done'), { e: 'done', x: castle.pad.x, z: castle.pad.z });
  assert.equal(S.done, true); assert.deepEqual(view(S).doneIn, ['spring', 'summer']); assert.equal(S.wallet, 0);
  assert.deepEqual(p.pay.map(({ open, place }) => [open, place]), [[17, 'summer']]);
  assert.ok(distanceTo('castle', p.x, p.z, stations) >= PLAYER_RADIUS - 1e-9, 'nobody is stuck in the sand');
  const again = createState(json(serialize(S))); assert.deepEqual([again.done, again.doneIn], [true, ['spring', 'summer']]); assert.deepEqual(step(again, 1).filter((e) => e.e === 'done'), []);
  p.pay = []; p.jobs = JOBS; S._happy = AFTER.guests; step(S, AFTER.every); assert.deepEqual(p.pay.map(({ amount, open }) => [amount, open]), [[AFTER.shells, 0]]);
});

// ---- Everything together ------------------------------------------------------------------
test('half an hour at the full beach with four people who go everywhere: coins, counts and walkers stay right, also over crashes and trips', (t) => {
  let S = room({ unlocked: allBut('castle', 'caramela'), wallet: 50000, earned: 90000 }); const turn = rngOf(99), crowd = rngOf(7), ids = ['p1', 'p2', 'p3', 'p4'], seen = new Set(), goal = {};
  S.earned = coins(S); for (const id of ids) add(S, id, { x: 0, z: 9 });
  const spots = () => [...Object.entries(stations).filter(([, s]) => s.reach && s.solid).map(([id, s]) => resolve(S, s.x + (turn() - 0.5) * 2, s.z + (s.solid.d / 2 + 0.6) * (turn() < 0.5 ? -1 : 1))),
    ...Object.keys(S.shades ?? {}).map((id) => onMark(S, id)), ...Object.entries(unlocks).filter(([id]) => padVisible(S, id)).map(([, u]) => u.pad)];
  for (let i = 0; i < 1800 * 24; i++) {
    for (const [j, id] of ids.entries()) {
      const p = S.players[id];
      if (i % 48 === j * 12 && S.place === 'summer') {
        if (turn() < 0.4) { const next = Object.values(stations).find((s) => p.carry.includes(s.from)), all = next && turn() < 0.4 ? [{ x: next.x, z: next.z - next.solid.d / 2 - 0.6 }] : spots(); goal[id] = all[Math.floor(turn() * all.length)]; if (turn() < 0.4) Object.assign(p, resolve(S, goal[id].x, goal[id].z)); } // not everything lies on a straight way
        if (turn() < 0.05) { Object.assign(p, resolve(S, stations.compost.x + 1, stations.compost.z)); dropCarry(S, id); assert.deepEqual(p.carry, []); } if (turn() < 0.05) emote(S, id, 'wave');
      }
      const g = goal[id] ?? p, d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d < 0.1) movePlayer(S, id, { x: p.x, z: p.z, ry: 0, moving: false });
      else movePlayer(S, id, { ...walk(S, p, { x: (g.x - p.x) / d, z: (g.z - p.z) / d }, Math.min(playerSpeed(S), d / dt), dt), ry: 0, moving: true });
    }
    // To spring and back, once; and a server that dies now and then.
    if (i === 700 * 24 || i === 720 * 24) startTrip(S, 'p1', S.place === 'summer' ? 'spring' : 'summer');
    if (i % (97 * 24) === 0 && S.place === 'summer') { const before = coins(S); S = createState(json(serialize(S))); assert.equal(coins(S), before); assert.equal(S.place, 'summer'); for (const id of ids) add(S, id, { x: 0, z: 9 }); }
    for (const e of step(S, dt, crowd)) { if (S.place === 'summer') seen.add(`${e.e}${e.hid ? ':helper' : ''}:${e.src ?? e.to ?? e.id ?? ''}`); assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z)); }
    if (S.place !== 'summer') continue;
    assert.equal(S.earned, coins(S));
    for (const id in S.sources) { const { n, p } = S.sources[id]; assert.ok(Number.isInteger(n) && n >= 0 && n <= (stations[id].max ?? truck.load) && p >= 0 && p <= 1, id); }
    for (const id in S.machines) { const m = S.machines[id]; assert.ok(m.in >= 0 && m.in <= stations[id].maxIn && m.out >= 0 && m.out <= stations[id].maxOut && m.p >= 0 && m.p <= 1, id); }
    for (const s of Object.values(S.shades)) assert.ok(Math.abs(s.x) <= SHADE.swing + 1e-9 && Math.abs(s.mark) <= SHADE.swing);
    for (const p of Object.values(S.players)) { assert.ok(p.carry.length <= playerCapacity(S) && p.carry.every((item) => Object.hasOwn(ITEMS, item))); assert.ok(Math.hypot(p.x - resolve(S, p.x, p.z).x, p.z - resolve(S, p.x, p.z).z) < 1e-6); }
    for (const h of S.helpers) if (h.role !== 'cashier') for (const id in stations) if (stations[id].solid && (!stations[id].unlock || S.unlocked[stations[id].unlock])) assert.ok(distanceTo(id, h.x, h.z, stations) > 0, `${h.id} in ${id}`);
  }
  for (const what of ['honk:truck', 'pick:truck', 'put:skewer', 'pick:skewer', 'put:grill', 'pick:grill', 'pick:net', 'put:breading', 'pick:breading', 'put:fryer', 'pick:acaiBar', 'put:toppings', 'unlock:caramela', 'unlock:castle', 'arrive:']) assert.ok(seen.has(what), what);
  const helped = [...seen].filter((x) => /^(pick|put):helper/.test(x)).sort();
  assert.deepEqual(helped.filter((x) => x.startsWith('put')), ['put:helper:freezer', 'put:helper:opener'], 'helpers bring coconuts only');
  assert.deepEqual(helped.filter((x) => /:(truck|net|vendor|acaiBar|skewer|breading)$/.test(x)), [], 'and leave the rest to the players');
  t.diagnostic(helped.join(' '));
});
