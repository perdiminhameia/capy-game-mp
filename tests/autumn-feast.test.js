import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HELPER_REST, ITEMS, MACHINE_RATE_PER_LEVEL, PACE, PLAYING, PLACES, TIP_BASE, TIP_MOOD_EXPONENT, TIP_PER_LEVEL, TRIP_SECONDS, benchNeeds, feastNeeds, handsStuck, partLimit, playerCapacity } from '../shared/config.js';
import { resolve } from '../shared/move.js';
import { addPlayer, createState, dropCarry, emote, movePlayer, startTrip, step, view } from '../shared/sim.js';
import { play } from '../scripts/balance.mjs';
import { autumnFeast } from './fixtures.js';

const place = 'autumn', { stations, unlocks, upgrades, recipes } = PLACES[place], { festa } = stations, { cart } = festa;
const dt = 1 / 24, speed = cart.speed * PACE, rng = () => 0.5, id = 'festa', giant = 'pizzaGigante';
const parts = ['massa', 'mussarela', 'tomate', 'banana', 'calabresa', 'cebola'];
const all = Object.keys(unlocks), through = last => all.slice(0, all.indexOf(last) + 1);
const unlocked = last => Object.fromEntries(through(last).map(id => [id, true]));
const levels3 = Object.fromEntries(Object.keys(upgrades).map(id => [id, 3]));
const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`);

function farm({ last = id, count = 1, arrivals = false, helper = [], progress = {} } = {}) {
  const S = createState({ place, open: [place], places: { [place]: { unlocked: unlocked(last), ...progress } } });
  for (let i = 1; i <= count; i++) addPlayer(S, { id: `p${i}` });
  if (!arrivals) S._arrival = Infinity;
  S.helpers = S.helpers.filter(h => helper.includes(h.role));
  step(S, 0);
  return S;
}
const feast = S => S.feasts[id];
const party = S => S.guests.filter(g => g.pool === id);
const tick = (S, seconds = dt) => step(S, seconds, rng);
const beside = (S, p = S.players.p1) => Object.assign(p, { x: feast(S).x, z: cart.z, moving: false, _calmAt: 0 });
function rim(p, id) {
  const s = stations[id];
  Object.assign(p, { x: s.x + s.solid.w / 2 + 0.6, z: s.z, moving: false, _calmAt: 0 });
}
function buy(S, id, p = S.players.p1) {
  const { pad, cost } = unlocks[id];
  S.wallet += cost;
  Object.assign(p, pad, { _calmAt: 0 });
  until(S, () => S.unlocked[id], 3);
}
function until(S, done, seconds, after) {
  const events = [];
  for (let i = 0; i < seconds * 24 && !done(); i++) {
    events.push(...tick(S));
    after?.();
  }
  assert.ok(done(), `not after ${seconds}s: ${JSON.stringify(S.feasts?.festa)}`);
  return events;
}
function bell(S) {
  const events = tick(S, 5);
  assert.deepEqual(events.filter(e => e.e === 'bell').map(e => e.id), [id]);
  return feast(S);
}
function fill(S) {
  const p = beside(S);
  for (const [part, n] of feastNeeds(S, id)) {
    p.carry.push(...Array(n).fill(part));
    until(S, () => feast(S).has[part] === feast(S).need[part], 1);
  }
  assert.equal(feast(S).st, 'toOven');
}
function follow(S, state, count = 1) {
  const players = Object.values(S.players).slice(0, count);
  for (const p of players) { beside(S, p); emote(S, p.id, 'wave'); }
  return until(S, () => feast(S).st !== state, 32, () => { for (const p of players) beside(S, p); });
}

test('only autumn has feast state; the first bell is five seconds after buying the feast', () => {
  for (const other of ['spring', 'summer']) assert.ok(!Object.hasOwn(view(createState(undefined, other)), 'feasts'));
  const S = farm({ last: 'cutia' });
  assert.deepEqual(view(S).feasts, {});
  assert.ok(!Object.hasOwn(S.piles, id));
  assert.ok(!tick(S, 10).some(e => e.e === 'bell'));
  buy(S, id);
  assert.deepEqual(view(S).feasts[id], { st: 'away', need: {}, has: {}, x: cart.start, p: 0, left: 5 });
  assert.equal(S.piles[id], 0);
  assert.ok(!tick(S, 5 - dt).some(e => e.e === 'bell'));
  assert.deepEqual(tick(S).filter(e => e.e === 'bell').map(e => e.id), [id]);
  assert.equal(feast(S).left, 0);
});

for (const [last, kinds, each] of [[id, 3, 3], ['banana', 4, 2], ['luzes', 6, 2]]) test(`the bell fixes ${each} pieces of each of ${kinds} open parts in source order`, () => {
  const S = farm({ last }), f = bell(S), expected = parts.slice(0, kinds).map(part => [part, each]);
  assert.deepEqual(Object.entries(f.need), expected);
  assert.deepEqual(feastNeeds(view(S), id), expected);
  if (kinds === 3) {
    for (const upgrade of ['gamba', 'benchB', 'banana']) buy(S, upgrade);
    assert.ok(S.sources.bananas);
    assert.deepEqual(Object.entries(f.need), expected);
  }
  assert.deepEqual(feastNeeds(S, 'no-cart'), []);
});

test('one player puts one useful part per touch from the bell on, not while walking or beyond the order or reach', () => {
  const S = farm({ progress: { upgrades: { basket: 2 } } }), f = bell(S), p = beside(S);
  p.carry.push('tomate', 'mussarela', 'tomate', 'mussarela', 'uva');
  Object.assign(p, { x: f.x + cart.reach + 0.01 });
  assert.equal(tick(S).filter(e => e.to === id).length, 0);
  beside(S, p);
  movePlayer(S, p.id, { x: p.x + 0.08, z: p.z, ry: 1, moving: true });
  assert.equal(tick(S, 0.3).filter(e => e.to === id).length, 0);
  movePlayer(S, p.id, { x: p.x, z: p.z, ry: 1, moving: false });
  assert.ok(!tick(S, 2 * dt).some(e => e.to === id));
  assert.deepEqual(tick(S).filter(e => e.to === id).map(e => [e.pid, e.item]), [[p.id, 'mussarela']]);
  assert.equal(p.jobs, 1);
  const puts = tick(S, 1).filter(e => e.to === id);
  assert.deepEqual(puts.map(e => e.item), ['mussarela', 'tomate', 'tomate']);
  assert.equal(p.jobs, 3);
  p.carry.push('tomate', 'tomate');
  assert.deepEqual(tick(S, 0.5).filter(e => e.to === id).map(e => e.item), ['tomate']);
  assert.deepEqual(p.carry, ['uva', 'tomate']);
  assert.deepEqual(feastNeeds(S, id), [['massa', 3], ['mussarela', 1]]);
  rim(p, 'dough');
  tick(S, 1);
  assert.equal(p.carry.filter(part => part === 'massa').length, partLimit(S));
  beside(S, p);
  assert.deepEqual(tick(S, 0.75).filter(e => e.to === id).map(e => e.item), ['massa', 'massa']);
  rim(p, 'dough'); tick(S, 1); beside(S, p);
  p.carry.push('mussarela');
  tick(S, 0.5);
  assert.deepEqual(p.carry.sort(), ['massa', 'tomate', 'uva']);
  assert.deepEqual(f.has, f.need);
  assert.equal(f.st, 'toOven');
});

test('four people share a delivery without duplicate credit or taking unwanted parts', () => {
  const S = farm({ count: 4 }), f = bell(S), players = Object.values(S.players);
  for (const p of players) beside(S, p).carry.push('tomate', 'massa', 'mussarela');
  const events = tick(S);
  assert.deepEqual(events.filter(e => e.to === id).map(e => [e.pid, e.item]), [['p1', 'massa'], ['p2', 'massa'], ['p3', 'massa'], ['p4', 'mussarela']]);
  assert.deepEqual(players.map(p => p.jobs), [1, 1, 1, 1]);
  const more = tick(S, 0.75).filter(e => e.to === id);
  assert.equal(more.length, 5);
  assert.deepEqual(f.has, f.need);
  assert.deepEqual(players.map(p => p.jobs), [3, 2, 2, 2]);
  assert.deepEqual(players.map(p => p.carry), [[], ['tomate'], ['mussarela'], ['massa']]);
});

for (const count of [1, 2]) test(`the cart covers both trips at ${count}× speed with ${count} active players and credits the arrivals`, () => {
  const S = farm({ count }), f = bell(S);
  fill(S); assert.equal(f.x, cart.start);
  const players = Object.values(S.players);
  for (const p of players) { p.jobs = 0; p.carry.push('pinhao'); }
  const left = S.time;
  follow(S, 'toOven', count);
  near(S.time - left, (cart.start - cart.oven) / (count * speed), dt + 1e-7);
  assert.equal(f.x, cart.oven);
  assert.deepEqual(players.map(p => p.jobs), Array(count).fill(1));
  tick(S, cart.bake / PACE + dt);
  assert.equal(f.st, 'toTable');
  const right = S.time;
  follow(S, 'toTable', count);
  near(S.time - right, (cart.table - cart.oven) / (count * speed), dt + 1e-7);
  assert.equal(f.x, cart.table);
  assert.deepEqual(players.map(p => p.jobs), Array(count).fill(2));
  assert.ok(players.every(p => p.carry.length === 1));
});

test('a cart waits for an hour, even beside an idle phone, and can still be moved afterwards', () => {
  const S = farm(), f = bell(S), p = S.players.p1;
  fill(S);
  Object.assign(p, { x: cart.start + cart.walk + 0.1, z: cart.z });
  tick(S, PLAYING + 1); assert.equal(f.x, cart.start);
  beside(S, p);
  assert.ok(!tick(S, 3600).some(e => ['made', 'feast', 'bell'].includes(e.e)));
  assert.equal(f.x, cart.start); assert.equal(f.st, 'toOven');
  assert.deepEqual(f.has, f.need);
  assert.equal(p.x, cart.start, 'the cart is not solid');
  emote(S, p.id, 'wave');
  movePlayer(S, p.id, { x: p.x, z: p.z, ry: 0, moving: true });
  tick(S, 1);
  near(f.x, cart.start - speed);
  assert.equal(p.x, cart.start);
});

for (const level of [0, 3]) test(`the independent cart oven bakes on time with machine upgrade ${level}`, () => {
  const S = farm({ progress: { upgrades: { machines: level } } }), f = bell(S);
  fill(S); follow(S, 'toOven');
  const time = cart.bake / PACE / (1 + MACHINE_RATE_PER_LEVEL * level);
  assert.equal(f.p, 0);
  assert.ok(!tick(S, time - dt).some(e => e.item === giant));
  assert.equal(f.st, 'bake'); assert.ok(f.p > 0.9 && f.p < 1);
  assert.deepEqual(tick(S, dt).filter(e => e.e === 'made').map(e => [e.at, e.item]), [[id, giant]]);
  assert.deepEqual(S.ovens.oven, { in: [], out: [], p: 0 });
  assert.equal(f.st, 'toTable'); assert.equal(f.p, 1);
  Object.assign(S.players.p1, { x: 0, z: 0 });
  assert.ok(!tick(S, 30).some(e => e.item === giant));
  assert.equal(f.x, cart.oven);
});

test('six different seats, no order before the last sits, and one whole payment with tip; the group celebrates and leaves together', () => {
  const S = farm({ last: 'luzes', progress: { upgrades: levels3 } }), f = bell(S);
  const group = party(S), [leader, ...rest] = group;
  assert.deepEqual(group.map(g => g.seat), [0, 1, 2, 3, 4, 5]);
  assert.equal(new Set(group.map(g => g.x)).size, 6);
  assert.ok(group.every(g => g.group === leader.id && g.st === 'walk' && !g.want));
  let partlySeated = false;
  until(S, () => leader.st === 'wait', 12, () => {
    if (!group.some(g => g.st === 'walk')) return;
    partlySeated ||= group.some(g => g.st === 'sit');
    assert.ok(group.every(g => !g.want));
  });
  assert.ok(partlySeated);
  assert.deepEqual(leader.want, { item: giant, qty: 1, got: 0 });
  assert.ok(rest.every(g => g.st === 'sit' && g.want === null));
  // Same-day paying is shared with normal tables, using one guest's mood, service and the lights.
  const before = S.earned;
  fill(S); follow(S, 'toOven'); until(S, () => f.st === 'toTable', 8); follow(S, 'toTable');
  const paid = tick(S);
  const base = Math.round(festa.pays * Object.keys(recipes).reduce((n, item) => n + ITEMS[item].price, 0)); // one quarter of each
  assert.ok(leader.mood > 0 && leader.mood < 1);
  const tip = Math.floor(base * (leader.mood ** TIP_MOOD_EXPONENT * (TIP_BASE + TIP_PER_LEVEL * 3) + unlocks.luzes.tips) + 1e-8);
  const amount = base + tip;
  assert.deepEqual(paid.filter(e => e.pool === id).map(e => [e.e, e.amount, e.tip]), [['pay', amount, tip]]);
  assert.deepEqual(paid.filter(e => e.e === 'feast').map(e => [e.id, e.amount]), [[id, amount]]);
  assert.equal(S.earned - before, amount); assert.equal(S.piles[id], amount);
  assert.ok(group.every(g => g.st === 'happy' && g.want === null && g._happyUntil === leader._happyUntil));
  assert.equal(leader.ate, giant); assert.ok(rest.every(g => !g.ate));
  assert.ok(!tick(S, 2).some(e => e.e === 'feast' || e.e === 'pay'));
  assert.ok(group.every(g => g.st === 'happy'));
  until(S, () => leader.st === 'leave', 5);
  assert.ok(group.every(g => g.st === 'leave'));
  assert.ok(party(S).length > 0);
  const wallet = S.wallet;
  Object.assign(S.players.p1, festa.pile);
  assert.ok(tick(S).some(e => e.e === 'collect' && e.pool === id && e.amount === amount));
  assert.equal(S.wallet - wallet, amount); assert.equal(S.piles[id], 0);
});

function reachEat(S) {
  const f = bell(S);
  fill(S); follow(S, 'toOven'); until(S, () => f.st === 'toTable', 8); follow(S, 'toTable');
  return f;
}

test('the next pause starts only after the last guest goes, with the cart rolling home instead of jumping', () => {
  const S = farm(), f = reachEat(S);
  until(S, () => {
    if (party(S).length) {
      assert.equal(f.st, 'eat'); assert.equal(f.x, cart.table);
    }
    return party(S).length === 0;
  }, 20);
  assert.equal(f.st, 'away'); near(f.left, festa.pause / PACE); assert.equal(f.x, cart.table);
  tick(S, 1);
  near(f.x, cart.table - 2 * speed);
  tick(S, festa.pause / PACE - 1 - dt);
  assert.equal(f.st, 'away'); assert.equal(f.x, cart.start);
  assert.deepEqual(tick(S).filter(e => e.e === 'bell').map(e => e.id), [id]);
  assert.equal(party(S).length, 6);
});

test('even a finished pause cannot ring until the returning cart is home', () => {
  const S = farm(), f = reachEat(S);
  until(S, () => f.st === 'away', 20);
  f.left = 0;
  assert.ok(!tick(S, 1).some(e => e.e === 'bell')); assert.equal(f.st, 'away');
  const events = until(S, () => f.st === 'order', 5);
  assert.equal(events.filter(e => e.e === 'bell').length, 1); assert.equal(f.x, cart.start);
});

test('ordinary arrivals, bench, oven, drinks and helpers keep working for a feast that waits forever', () => {
  const S = farm({ last: 'gamba', arrivals: true, helper: ['picker', 'waiter', 'cashier'] }), f = bell(S), p = S.players.p1;
  const raw = recipes.pizzaMucarela.raw;
  const events = tick(S, 80);
  const leader = party(S)[0];
  assert.equal(f.st, 'order'); assert.equal(leader.mood, 0); assert.equal(leader.st, 'wait');
  assert.ok(S.guests.some(g => g.pool.startsWith('tub') && g.st === 'wait'));
  assert.ok(S.guests.some(g => g.pool.startsWith('table') && g.st === 'wait'));
  assert.ok(events.some(e => e.e === 'put' && e.hid === 'h-cutia'));
  assert.ok(events.some(e => e.e === 'serve' && e.hid === 'h-gamba'));
  assert.ok(events.some(e => e.e === 'collect' && e.hid === 'h-gralha'));
  assert.ok(events.every(e => e.guest !== leader.id));
  assert.notEqual(S.benches.benchA.for, giant);
  rim(p, 'benchA'); p.carry.push('massa', 'mussarela', 'tomate');
  assert.ok(tick(S, 1).some(e => e.e === 'made' && e.at === 'benchA'));
  S.ovens.oven.in.push(raw);
  assert.ok(tick(S, 8).some(e => e.e === 'made' && e.at === 'oven'));
  assert.deepEqual(f.has, {});
});

test('the cashier collects the whole feast pile into the wallet as at other tables', () => {
  const S = farm({ helper: ['cashier'] });
  reachEat(S);
  const [payment] = tick(S).filter(e => e.e === 'pay'), before = S.wallet;
  Object.assign(S.players.p1, { x: 0, z: 0 });
  assert.deepEqual(tick(S, 20).filter(e => e.e === 'collect').map(e => [e.hid, e.pool, e.amount]), [['h-gralha', id, payment.amount]]);
  assert.equal(S.wallet, before + payment.amount); assert.equal(S.piles[id], 0);
});

test('the puller walks safely to the cart, brings it alone, then rests even when the next trip is ready', () => {
  const S = farm({ last: 'luzes', helper: ['puller'], progress: { upgrades: levels3 } }), h = S.helpers[0], f = bell(S);
  assert.deepEqual([h.x, h.z, h.rest], [unlocks.burrinho.pad.x, unlocks.burrinho.pad.z, true]);
  fill(S);
  Object.assign(S.players.p1, { x: 0, z: 8 });
  const safe = () => {
    const free = resolve(S, h.x, h.z, 0.32);
    near(h.x, free.x); near(h.z, free.z);
  };
  until(S, () => f.x !== cart.start, 12, safe);
  assert.ok(h.moving && !h.rest);
  const start = S.time, x = f.x;
  until(S, () => f.st === 'bake', 10, () => {
    safe();
    assert.ok(Math.hypot(h.x - f.x, h.z - cart.z) <= cart.walk);
    if (f.st === 'toOven') assert.ok(!h.rest);
  });
  near(S.time - start, (x - cart.oven) / speed, dt + 1e-7);
  assert.ok(h.rest && !h.moving);
  const arrival = S.time;
  until(S, () => f.st === 'toTable', 8, safe);
  assert.ok(h.rest);
  until(S, () => f.x !== cart.oven, HELPER_REST[0], safe);
  near(S.time - arrival, HELPER_REST[0], dt + 1e-7);
  assert.ok(h.moving && !h.rest);
  until(S, () => f.st === 'eat', 20, safe);
  assert.ok(h.rest && !h.moving);
  until(S, () => h.rest && h.x === unlocks.burrinho.pad.x && h.z === unlocks.burrinho.pad.z, 30, safe);
});

test('a player beside the puller doubles the pace and gets arrival credit', () => {
  const S = farm({ last: 'burrinho', helper: ['puller'] }), p = S.players.p1, f = bell(S);
  fill(S); p.jobs = 0;
  Object.assign(p, { x: 0, z: 8 });
  until(S, () => f.x !== cart.start, 12);
  const x = f.x, start = S.time;
  follow(S, 'toOven');
  near(S.time - start, (x - cart.oven) / (2 * speed), dt + 1e-7);
  assert.equal(p.jobs, 1);
});

test('full hands are not stuck if the cart still needs a part, until it has enough', () => {
  const S = farm(), f = bell(S), p = S.players.p1;
  p.carry.push('tomate', 'x', 'x', 'x');
  assert.equal(handsStuck(S, p), false);
  f.has.tomate = 3;
  assert.equal(handsStuck(S, p), true);
  f.has.tomate--;
  assert.equal(handsStuck(S, p), false);
  f.st = 'toOven';
  assert.equal(handsStuck(S, p), true);
});

test('travel removes the feast outside autumn and brings the order back as it was on return', () => {
  const S = farm(); bell(S);
  const p = beside(S); p.carry.push('tomate'); tick(S);
  assert.deepEqual(feast(S).has, { tomate: 1 });
  assert.ok(startTrip(S, p.id, 'spring'));
  tick(S, TRIP_SECONDS + dt);
  assert.equal(S.place, 'spring'); assert.ok(!('feasts' in S)); assert.equal(party(S).length, 0);
  assert.ok(startTrip(S, p.id, place));
  tick(S, TRIP_SECONDS + dt);
  assert.equal(S.place, place);
  assert.equal(feast(S).st, 'order'); assert.equal(feast(S).x, cart.start); assert.deepEqual(feast(S).has, { tomate: 1 });
  assert.equal(party(S).length, 6);
  const events = until(S, () => party(S)[0].st === 'wait', 15);
  assert.equal(events.filter(e => e.e === 'bell').length, 0);
});

test('fixture views cover every cart state', () => {
  for (const st of ['away', 'order', 'toOven', 'bake', 'toTable', 'eat']) {
    const S = autumnFeast(st);
    assert.equal(feast(S).st, st);
    assert.equal(party(S).length, st === 'away' ? 0 : 6);
    assert.deepEqual(feastNeeds(S, id), st === 'order' ? parts.map(p => [p, 1]) : []);
  }
});

function random(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32);
}

for (const count of [1, 4]) test(`30 minutes of mixed work with ${count} players account for every part and coin`, t => {
  const S = farm({ last: 'luzes', count, arrivals: true, helper: ['cashier', 'picker', 'waiter', 'puller'], progress: { upgrades: levels3 } });
  const players = Object.values(S.players), open = Object.keys(stations).filter(id => ['source', 'machine', 'oven', 'bench', 'pool'].includes(stations[id].type));
  const f = feast(S), rnd = random(53 + count), arbitrary = list => list[Math.floor(rnd() * list.length)];
  const map = Object.fromEntries(Object.entries(recipes).flatMap(([item, { raw, parts }]) => [[item, parts], [raw, parts]]));
  const zero = () => Object.fromEntries(parts.map(part => [part, 0])), onHand = zero(), spent = S.earned;
  const note = (to, item, n) => { for (const part of map[item] ?? (parts.includes(item) ? [item] : [])) to[part] += n; };
  let served = 0, payments = 0, feasts = 0, paidCurrent = false;
  for (let i = 0; i < 30 * 60; i++) {
    for (const p of players) {
      emote(S, p.id, 'wave');
      const missing = feastNeeds(S, id), baking = Object.keys(S.benches).find(id => benchNeeds(S, id).some(item => p.carry.includes(item)));
      const guest = S.guests.find(g => g.st === 'wait' && g.pool !== id && p.carry.includes(g.want?.item));
      if ((f.st === 'toOven' || f.st === 'toTable') && rnd() < 0.6) beside(S, p);
      else if (missing.some(([part]) => p.carry.includes(part)) && rnd() < 0.7) beside(S, p);
      else if (handsStuck(S, p) && rnd() < 0.4) { rim(p, 'compost'); dropCarry(S, p.id); }
      else if (guest && rnd() < 0.6) rim(p, guest.pool);
      else if ((p.carry.some(item => map[item] && !recipes[item]) || S.ovens.oven.out.length && !p.carry.length) && rnd() < 0.7) rim(p, 'oven');
      else if (baking && rnd() < 0.33) rim(p, baking);
      else if (missing.length && p.carry.length < playerCapacity(S) && rnd() < 0.6) {
        const canPick = missing.filter(([item]) => p.carry.filter(x => x === item).length < partLimit(S));
        if (canPick.length) {
          const [item] = arbitrary(canPick);
          rim(p, open.find(s => stations[s].item === item));
        }
      } else rim(p, arbitrary(open));
    }
    for (const e of step(S, 1, rnd)) {
      if (e.e === 'bell') paidCurrent = false;
      if (e.e === 'pay') { assert.ok(Number.isSafeInteger(e.amount)); payments += e.amount; }
      if (e.e === 'pick' && stations[e.src].part) note(onHand, e.item, 1);
      if (e.e === 'serve' && map[e.item]) { note(onHand, e.item, -1); served++; }
      if (e.e === 'toss') for (const item of e.items) note(onHand, item, -1);
      if (e.e === 'feast') {
        assert.equal(paidCurrent, false);
        paidCurrent = true; feasts++;
        for (const part in f.need) note(onHand, part, -f.need[part]);
      }
    }
    const actual = zero();
    for (const item of [...Object.values(S.benches).flatMap(b => [b.out, ...b.has]), ...S.ovens.oven.in, ...S.ovens.oven.out,
      ...players.flatMap(p => p.carry), ...S.helpers.flatMap(h => h.carry)]) note(actual, item, 1);
    if (!paidCurrent) for (const part in f.has) {
      assert.ok(f.has[part] <= f.need[part]);
      note(actual, part, f.has[part]);
    }
    assert.deepEqual(actual, onHand);
    assert.ok(Number.isSafeInteger(S.wallet) && Object.values(S.piles).every(Number.isSafeInteger));
    assert.equal(S.earned, S.wallet + Object.values(S.piles).reduce((a, b) => a + b, 0) + spent);
    assert.equal(S.earned, spent + payments);
    assert.equal(party(S).length, new Set(party(S).map(g => g.seat)).size);
    for (const p of players) assert.ok(p.carry.length <= playerCapacity(S));
  }
  assert.ok(feasts >= 4 && served >= 4, `${feasts} feasts and ${served} ordinary pizzas`);
  t.diagnostic(`${feasts} feasts, ${served} pizzas and ${payments} coins`);
});


const seeds = [1, 2, 3, 4];
function measure({ last, seed, count = 1, enabled = true, limit = 15 * 60 }) {
  return play({ place, seed, count, limit, saved: { unlocked: unlocked(last), upgrades: levels3 }, padsToo: false, upgrades: false, feast: enabled });
}

test('a single practice player makes eight giant pizzas in 25 minutes with everything open', t => {
  for (const seed of seeds) {
    const run = measure({ last: 'forno', seed, limit: 25 * 60 });
    assert.ok(run.dishes[giant] >= 8, `seed ${seed}: ${run.dishes[giant]} pizzas`);
    t.diagnostic(`${seed}: ${run.dishes[giant]} pizzas`);
  }
});

test('the feast raises solo income by 10–20%, brings two players more coins, and is worth at least 5% after unlock', t => {
  const more = {}, gain = (last, count) => {
    let ordinary = 0, withFeast = 0;
    for (const seed of seeds) {
      const before = measure({ last, seed, count, enabled: false }), after = measure({ last, seed, count });
      assert.equal(before.dishes[giant], undefined);
      const coins = run => run.S.wallet + Object.values(run.S.piles).reduce((a, b) => a + b, 0);
      const off = coins(before), on = coins(after);
      ordinary += off; withFeast += on;
      t.diagnostic(`${last} / ${count} / ${seed}: ${off} → ${on}; ${after.feastTimes.map(t => t.toFixed(0)).join(', ')} s from bell to pay`);
    }
    const ratio = withFeast / ordinary - 1; if (last === 'luzes') more[count === 1 ? 'solo' : 'duo'] = withFeast - ordinary;
    t.diagnostic(`${last} / ${count}: ${(100 * ratio).toFixed(1)}%`);
    return ratio;
  };
  const solo = gain('luzes', 1), duo = gain('luzes', 2);
  assert.ok(solo >= 0.10 && solo <= 0.20);
  assert.ok(more.duo > more.solo, 'two bring more of it home than one');
  assert.ok(gain(id, 1) >= 0.05);
  assert.ok(gain(id, 2) >= 0.05);
});
