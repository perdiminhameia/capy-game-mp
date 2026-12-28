// Places: what is saved of them, the trip between them, and what is new at the beach (docs/SPEC.md, Places).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS, ITEMS, PAD_RADIUS, PILE_REACH, PLACES, PLAYER_RADIUS, PLAYING, SHADE, TRIP_SECONDS, UNLOCKS, UPGRADES, isOpen, padVisible, placeOf, playerCapacity, playerSpeed,
} from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import {
  addPlayer, awayCoins, buyUpgrade, createState, dropCarry, emote, gotShells, movePlayer, removePlayer, serialize, startTrip, step, stopTrip, view,
} from '../shared/sim.js';

const dt = 1 / 24;
const { spring, summer } = PLACES;
const allOf = (place, but) => Object.fromEntries(Object.keys(place.unlocks).filter((id) => id !== but).map((id) => [id, true]));
const paidOf = (place, but) => Object.fromEntries(Object.entries(place.unlocks).filter(([id]) => id !== but).map(([id, u]) => [id, u.cost]));
const json = (x) => JSON.parse(JSON.stringify(x));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const sum = (numbers) => Object.values(numbers).reduce((a, b) => a + b, 0);
function rngOf(seed) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}
// As version 5 of the game wrote them, before there were places.
const MIDDLE = {
  wallet: 137, earned: 2791, unlocked: { tree2: true, poolB: true, juicer: true, tree3: true, otter: true, poolC: true },
  pads: { tree2: 55, poolB: 75, juicer: 100, tree3: 190, otter: 225, poolC: 320, eggs: 118 }, upgrades: { shoes: 2, basket: 1, soil: 1 },
  machines: { juicer: { in: 5, out: 3, p: 0.4127 } }, piles: { poolA: 21, poolB: 0, poolC: 9 }, time: 512.0833333333, done: false,
};
const FINISHED = {
  wallet: 2345, earned: 31873, unlocked: allOf(spring), pads: paidOf(spring), upgrades: { shoes: 4, basket: 3, soil: 2, machines: 3, service: 2, helpers: 2 },
  machines: { juicer: { in: 12, out: 8, p: 0 }, steamer: { in: 3, out: 1, p: 0.25 }, icebar: { in: 0, out: 2, p: 0 } },
  piles: { poolA: 40, poolB: 0, poolC: 66, poolD: 12 }, time: 2210.5, done: true,
};
const BEACH = {
  wallet: 77, earned: 1200, unlocked: { palm2: true, tideB: true, vendor: true }, pads: { palm2: summer.unlocks.palm2.cost, tideB: summer.unlocks.tideB.cost, vendor: summer.unlocks.vendor.cost, freezer: 41 },
  upgrades: { shoes: 1 }, machines: { opener: { in: 4, out: 2, p: 0.5 } }, piles: { tideA: 13, tideB: 8 }, time: 300.25, done: false,
};
const atBeach = (beach = BEACH) => ({ ...FINISHED, place: 'summer', places: { summer: beach } });
const add = (S, id = 'p1', at = placeOf(S).spawn) => { addPlayer(S, { id, name: id, color: COLORS[0] }); return Object.assign(S.players[id], { x: at.x, z: at.z }); };
function travel(S, to, rng = Math.random) {
  assert.equal(startTrip(S, Object.keys(S.players)[0], to), true);
  const ev = [];
  for (let i = 0; i < (TRIP_SECONDS + 1) * 24 && S.place !== to; i++) ev.push(...step(S, dt, rng));
  assert.equal(S.place, to);
  return ev;
}
// Every coin of a place's progress: in the wallet, beside the pools, in what was opened and bought.
const coins = (part, { upgrades } = spring) => part.wallet + sum(part.piles) + sum(part.pads)
  + Object.entries(part.upgrades).reduce((n, [id, level]) => n + sum(upgrades[id].costs.slice(0, level)), 0);

// ---- Saves -----------------------------------------------------------------
test('saves from before there were places load as they are, unfinished and finished, and are written as before', () => {
  for (const [old, doneIn] of [[MIDDLE, []], [FINISHED, ['spring']]]) {
    const S = createState(json(old));
    assert.equal(S.place, 'spring'); assert.equal(S.trip, null); assert.deepEqual(S.doneIn, doneIn);
    assert.deepEqual(serialize(S), old, 'the very same fields, none more');
    assert.deepEqual(step(S, 0), [], 'nothing to celebrate twice');
  }
});

test('while a room is at the beach the top of its save stays the spring it left', () => {
  const S = createState(json(FINISHED)); add(S);
  const before = json(serialize(S));
  travel(S, 'summer');
  for (let i = 0; i < 60 * 24; i++) step(S, dt);
  S.wallet += 500; S.earned += 500; buyUpgrade(S, 'shoes');
  const { place, places, ...top } = json(serialize(S));
  assert.equal(place, 'summer'); assert.deepEqual(Object.keys(places), ['summer']);
  assert.deepEqual(Object.keys(places.summer).sort(), Object.keys(FINISHED).sort(), 'the same fields');
  assert.deepEqual(places.summer.upgrades, { shoes: 1 });
  assert.deepEqual(top.unlocked, FINISHED.unlocked); assert.deepEqual(top.upgrades, FINISHED.upgrades); assert.deepEqual(top.pads, FINISHED.pads);
  assert.equal(coins(top), coins(before)); assert.equal(top.earned, before.earned); assert.equal(top.done, true);
  assert.ok(top.time - before.time < TRIP_SECONDS + 1, 'it stands still');
});

test('a room comes back to exactly what it left, in both directions, and in the same object', () => {
  const S = createState(json(FINISHED)), left = S._left, p = add(S);
  Object.assign(p, { x: 7, z: -8, carry: ['orange'], jobs: 2, look: { hat: 'frog', shirt: null, shoes: null } });
  const ev = travel(S, 'summer');
  assert.equal(S._left, left, 'the server holds on to it');
  assert.equal(S.players.p1, p);
  assert.deepEqual([p.id, p.name, p.color, p.look.hat, p.jobs, p.carry, p.emote, p.moving], ['p1', 'p1', 'caramel', 'frog', 2, [], null, false]);
  assert.deepEqual({ x: p.x, z: p.z }, resolve(S, summer.spawn.x, summer.spawn.z));
  assert.deepEqual(ev.filter((e) => ['trip', 'arrive'].includes(e.e)), [{ e: 'trip', x: 7, z: -8, pid: 'p1', to: 'summer' }, { e: 'arrive', ...summer.spawn, place: 'summer' }]);
  assert.deepEqual([S.wallet, S.earned, S.done, S.trip], [0, 0, false, null]);
  assert.deepEqual(Object.keys(S.piles), ['tideA']); assert.deepEqual(Object.keys(S.machines), ['opener']); assert.deepEqual(S.upgrades, {});
  assert.deepEqual(S.guests.filter((g) => !summer.guests.includes(g.kind)), []);
  const home = json(serialize(S));
  S.wallet = 33; S.earned = 40; S.piles.tideA = 7; S.pads.palm2 = 11; S.machines.opener = { in: 3, out: 1, p: 0.5 };
  p.x = 7; travel(S, 'spring');
  const { place, places, ...top } = home;
  assert.deepEqual([S.wallet, S.done, S.helpers.length, 'movers' in S], [top.wallet, true, 5, false]);
  const { places: kept, ...now } = json(serialize(S));
  assert.equal('place' in now, false);
  assert.equal(coins(now), coins(top));
  assert.equal(kept.summer.wallet + kept.summer.piles.tideA, 40); assert.equal(kept.summer.pads.palm2, 11);
  p.x = 7; p.z = -8; travel(S, 'summer');
  assert.equal(S.wallet + S.piles.tideA + S.pads.palm2, 51);
  assert.equal(S.time > kept.summer.time, true);
});

test('a crash at any moment of a trip costs and gives no coin, in either place', () => {
  for (const [from, to, saved] of [['spring', 'summer', { ...FINISHED, places: { summer: BEACH } }], ['summer', 'spring', atBeach()]]) {
    const S = createState(json(saved)); add(S, 'p1', { x: 7, z: 9 });
    const total = [coins(FINISHED), coins(BEACH, summer)];
    startTrip(S, 'p1', to);
    const seen = new Set();
    for (let i = 0; i < (TRIP_SECONDS + 1) * 24; i++) {
      step(S, dt);
      const again = createState(json(serialize(S))), { place = 'spring', places, ...top } = serialize(again);
      seen.add(place);
      assert.equal(again.place, S.place); assert.equal(again.trip, null, 'a trip is not taken up again');
      assert.deepEqual([coins(top), coins(places.summer, summer)], total, `${from}, step ${i}`);
      assert.deepEqual([top.earned, places.summer.earned], [FINISHED.earned, BEACH.earned]);
    }
    assert.deepEqual([...seen], [from, to]);
  }
});

test('whatever is broken in places costs only the beach, never spring', () => {
  const broken = [null, 7, 'x', [], [BEACH], {}, { summer: null }, { summer: 'x' }, { summer: [1] }, { summer: { wallet: -5, unlocked: 'yes', pads: { palm2: NaN }, machines: 3, piles: [] } },
    { winter: BEACH }, JSON.parse('{"__proto__": {"summer": {"wallet": 9}}}')];
  for (const places of broken) for (const place of ['summer', 'spring', undefined, 'winter', '__proto__', 7, null, ['summer']]) {
    const what = JSON.stringify([place, places]), S = createState({ ...json(FINISHED), place, places });
    assert.equal(S.place, place === 'summer' ? 'summer' : 'spring', what);
    const { place: _, places: rest, ...top } = json(serialize(S));
    assert.deepEqual(top, FINISHED, what);
    if (S.place === 'spring') { add(S); travel(S, 'summer'); }
    assert.deepEqual([S.wallet, S.earned, S.unlocked], [0, 0, {}], what);
    step(S, 5); view(S);
    assert.deepEqual({}.summer, undefined);
  }
  const { places } = serialize(createState({ ...json(FINISHED), places: { winter: BEACH, summer: BEACH } }));
  assert.deepEqual(places, { winter: BEACH, summer: BEACH });
});

test('places of a later version stay in the save, and nothing private is in the view', () => {
  const autumn = { wallet: 9, later: [1] }, S = createState(json({ ...atBeach(), place: 'autumn', places: { summer: BEACH, autumn, winter: 5 } })); add(S);
  assert.equal(S.place, 'spring');
  assert.deepEqual(serialize(S).places, { summer: BEACH, autumn });
  travel(S, 'summer'); assert.deepEqual(serialize(S).places.autumn, autumn);
  assert.deepEqual(Object.keys(view(S)).filter((key) => key.startsWith('_')), []); assert.ok(!JSON.stringify(view(S)).includes('"later"'));
});

test('a save that says beach without a finished spring opens in spring and loses nothing', () => {
  const S = createState({ ...json(MIDDLE), place: 'summer', places: { summer: json(BEACH) } });
  assert.equal(S.place, 'spring');
  assert.deepEqual(serialize(S), { ...MIDDLE, places: { summer: BEACH } });
});

test('coins earned while nobody played are those of the place the room is in', () => {
  const home = createState(json(FINISHED)), S = createState(json(atBeach()));
  assert.ok(awayCoins(home, 3600) > 0); assert.equal(awayCoins(S, 3600), 0, 'no helpers at the beach yet');
  assert.ok(awayCoins(createState(json(atBeach({ ...BEACH, unlocked: allOf(summer) }))), 3600) > 0);
});

// ---- The trip ----------------------------------------------------------------
test('nobody gets to a place that is not open, and nonsense does nothing', () => {
  const S = createState(json(MIDDLE)), before = json(serialize(S)); add(S);
  for (const to of ['summer', 'spring', 'winter', '__proto__', 'constructor', '', null, undefined, 7, {}, ['summer']]) assert.equal(startTrip(S, 'p1', to), false, String(to));
  assert.equal(S.trip, null);
  const F = createState(json(FINISHED)); add(F);
  for (const pid of ['nobody', undefined, null, '__proto__', ['p1']]) assert.equal(startTrip(F, pid, 'summer'), false);
  for (const to of ['spring', 'winter', ['summer']]) assert.equal(startTrip(F, 'p1', to), false);
  assert.equal(F.trip, null);
  assert.equal(stopTrip(F, 'p1'), false); assert.equal(stopTrip(F, 'nobody'), false);
  assert.deepEqual(step(S, 0).map((e) => e.e), ['join']); assert.deepEqual(serialize(S), before);
});

test('finishing spring opens the beach at once', () => {
  const S = createState({ unlocked: allOf(spring, 'statue'), wallet: UNLOCKS.statue.cost }); add(S, 'p1', UNLOCKS.statue.pad);
  assert.deepEqual(S.doneIn, []); assert.equal(startTrip(S, 'p1', 'summer'), false);
  assert.ok(step(S, 3).some((e) => e.e === 'done'));
  assert.deepEqual(view(S).doneIn, ['spring']);
  travel(S, 'summer');
  assert.deepEqual(view(S).doneIn, ['spring']);
});

test('everybody sees the trip coming; anybody may say no, and then there is some peace', () => {
  const S = createState(json(FINISHED)); add(S, 'ana'); add(S, 'leo'); step(S, 0);
  startTrip(S, 'ana', 'summer');
  step(S, 2.5);
  assert.deepEqual(view(S).trip, { to: 'summer', by: 'ana', left: TRIP_SECONDS - 2.5 });
  assert.equal(startTrip(S, 'leo', 'summer'), false, 'one is enough');
  assert.equal(stopTrip(S, 'leo'), true); assert.equal(S.trip, null);
  assert.deepEqual(step(S, 0), [{ e: 'stay', x: S.players.leo.x, z: S.players.leo.z, pid: 'leo' }]);
  step(S, 4.9); assert.equal(startTrip(S, 'ana', 'summer'), false, 'not yet');
  step(S, 0.2); assert.equal(startTrip(S, 'ana', 'summer'), true);
  step(S, TRIP_SECONDS); assert.equal(S.place, 'spring'); assert.equal(S.trip.left, 0);
  step(S, dt); assert.equal(S.place, 'summer');
});

test('who asked may leave, who is idle holds nobody up, and with nobody left the trip is off', () => {
  const S = createState(json(FINISHED)); add(S, 'ana'); add(S, 'leo');
  step(S, PLAYING + 5); // leo put the phone down
  startTrip(S, 'ana', 'summer'); removePlayer(S, 'ana');
  step(S, TRIP_SECONDS + dt); assert.equal(S.place, 'summer');
  const S2 = createState(json(FINISHED)); add(S2, 'ana'); startTrip(S2, 'ana', 'summer'); step(S2, 1); removePlayer(S2, 'ana');
  assert.equal(S2.trip, null); step(S2, TRIP_SECONDS + 1); assert.equal(S2.place, 'spring');
});

test('a trip does not make an idle phone count as playing, nor a player idle', () => {
  const S = createState({ ...json(FINISHED), time: 90000 }); add(S, 'ana'); add(S, 'leo');
  step(S, PLAYING + 5); travel(S, 'summer');
  const { pile } = summer.stations.tideA;
  for (const id of ['ana', 'leo']) { Object.assign(S.players[id], pile); S.piles.tideA = 1; step(S, dt); Object.assign(S.players[id], summer.spawn); }
  assert.deepEqual([S.players.ana.jobs, S.players.leo.jobs], [1, 0]);
  travel(S, 'spring'); travel(S, 'summer'); step(S, 0.5);
  movePlayer(S, 'ana', { x: 5, z: S.players.ana.z, ry: 1, moving: true });
  assert.ok(S.players.ana.x - summer.spawn.x > 0.45 * playerSpeed(S), 'walks at once with the clock of the new place');
});

test('payments survive a trip, say where they come from and never share a name', () => {
  const S = createState(), p = add(S), names = new Set();
  const open = (id) => { p.jobs = 3; Object.assign(p, { x: placeOf(S).unlocks[id].pad.x, z: placeOf(S).unlocks[id].pad.z }); S.pads[id] = placeOf(S).unlocks[id].cost - 1; S.wallet = 1; step(S, 1); };
  for (const id of Object.keys(UNLOCKS)) open(id);
  Object.assign(p, { x: 7, z: -8 });
  const first = [...p.pay]; assert.deepEqual(first.map(({ open, place }) => [open, place]), Object.keys(UNLOCKS).map((_, i) => [i + 1, 'spring']));
  travel(S, 'summer');
  assert.deepEqual(p.pay, first, 'still offered at the beach');
  for (const id of Object.keys(summer.unlocks)) open(id);
  assert.deepEqual(p.pay.slice(16).map(({ amount, open, place }) => [amount, open, place]), Object.keys(summer.unlocks).map((_, i) => [50 + 10 * i, i + 1, 'summer']));
  assert.deepEqual(p.pay.map(({ n }) => n).filter((n) => names.has(n) || !names.add(n)), []);
  assert.equal(S.done, true); assert.deepEqual(S.doneIn, ['spring', 'summer']);
  gotShells(S, 'p1', [...names]); assert.deepEqual(p.pay, []);
  Object.assign(p, summer.spawn);
  p.jobs = 3; travel(S, 'spring'); step(S, 10); assert.deepEqual(p.pay, [], 'arriving is no reason to be paid');
});

// ---- Orders --------------------------------------------------------------------
test('guests of spring order as ever: the same draws, the same weights', () => {
  // How it was written down before there were menus.
  const before = (S, rng) => {
    const choices = [['orange', 1], ...['juicer', 'steamer', 'icebar'].filter((id) => S.machines[id]).map((id, i) => [spring.stations[id].to, i + 2])];
    for (const g of S.guests) if (g.st === 'wait') { const c = choices.find(([item]) => item === g.want.item); if (c) c[2] = (c[2] || 0) + g.want.qty - g.want.got; }
    for (const c of choices) c[1] /= 1 + (c[2] || 0) / 5;
    let pick = rng() * choices.reduce((n, [, w]) => n + w, 0), item = choices.at(-1)[0];
    for (const [id, w] of choices) { if (pick < w) { item = id; break; } pick -= w; }
    const q = rng();
    return { item, qty: S.unlocked.melons ? 1 + Math.floor(q * 4) : S.unlocked.eggs ? 1 + Math.floor(q * 3) : q < 0.56 ? 1 : q < 0.91 ? 2 : 3, got: 0 };
  };
  const order = Object.keys(UNLOCKS);
  for (const n of [0, 2, 3, 6, 7, 11, 12, 16]) for (let seed = 1; seed <= 12; seed++) {
    const S = createState({ unlocked: Object.fromEntries(order.slice(0, n).map((id) => [id, true])) }), rng = rngOf(seed * 77);
    S._first = false; S._arrival = 1e9;
    step(S, 0.1, rng);
    S.guests = [{ id: 'w', kind: 'fox', pool: 'poolA', seat: 0, st: 'wait', want: { item: 'orange', qty: 3, got: 1 }, mood: 1, x: 0, z: 0, ry: 0 },
      { id: 'n', kind: 'fox', pool: 'poolA', seat: 1, st: 'walk', want: null, mood: 1, x: -4.4, z: 1.3, ry: 0, _first: false }];
    const draws = [rng(), rng()]; let i = 0;
    const expected = before(S, () => draws[i++]); i = 0;
    for (let k = 0; k < 24 && S.guests[1].st === 'walk'; k++) step(S, dt, () => draws[i++]);
    assert.deepEqual(S.guests[1].want, expected); assert.equal(i, 2);
  }
});

test('at the beach the first guest wants coconut water, and nobody orders what is not there yet', () => {
  const S = createState(json(atBeach({})));
  step(S, 8, rngOf(3));
  const first = S.guests.find((g) => g.id === 'g1');
  assert.deepEqual(first.want, { item: 'aguaCoco', qty: 1, got: 0 });
  const menu = ['aguaCoco'], brings = { vendor: 'biscoito', freezer: 'picole', acai: 'acai', truck: 'queijoCoalho', net: 'camarao' };
  const unlocked = {};
  for (const id of ['', ...Object.keys(summer.unlocks)]) {
    if (id) unlocked[id] = true;
    if (brings[id]) menu.push(brings[id]);
    const T = createState(json(atBeach({ unlocked }))), rng = rngOf(9), seen = new Set(); let most = 0;
    for (let i = 0; i < 400; i++) {
      step(T, 1, rng);
      for (const g of T.guests) if (g.want) { seen.add(g.want.item); most = Math.max(most, g.want.qty); if (g.st === 'wait' && i % 3 === 0) Object.assign(g, { st: 'leave', want: null, _path: null }); }
    }
    assert.deepEqual([...seen].sort(), [...menu].sort(), id);
    assert.equal(most, unlocked[summer.many[4]] ? 4 : 3, id);
  }
});

// ---- The vendor, the macaw and the helpers -------------------------------------------
const vendor = summer.stations.vendor;
const withVendor = () => { const S = createState(json(atBeach({ unlocked: { palm2: true, tideB: true, vendor: true } }))); return S; };

test('the vendor walks up and down his path and never leaves it', () => {
  const S = withVendor(), m = S.movers.vendor, xs = [], [[from, z], [to]] = vendor.path;
  assert.deepEqual([m.x, m.z], [from, z]);
  let fastest = 0;
  for (let i = 0; i < 24 * 26; i++) { const x = m.x; step(S, dt); fastest = Math.max(fastest, Math.abs(m.x - x) / dt); xs.push(m.x); assert.equal(m.z, z); assert.equal(m.moving, true); }
  assert.ok(Math.min(...xs) >= from && Math.max(...xs) <= to);
  assert.ok(Math.max(...xs) > to - 0.1 && xs.at(-1) < to - 5, 'there and back');
  assert.ok(fastest <= vendor.speed && fastest > 0.5, `${fastest}`);
  assert.deepEqual(view(S).movers.vendor, { x: +m.x.toFixed(2), z, ry: +m.ry.toFixed(2), moving: true });
  assert.equal(createState(json(atBeach({ unlocked: { palm2: true, tideB: true } }))).movers.vendor, undefined);
});

test('the vendor waits for a player who comes close, not for a phone put down', () => {
  const S = withVendor(), m = S.movers.vendor; step(S, 5);
  const p = add(S, 'p1', { x: m.x + 2, z: m.z + 1 }), x = m.x;
  step(S, PLAYING - 1); assert.equal(m.x, x); assert.equal(m.moving, false);
  step(S, 2); assert.equal(m.moving, true); assert.ok(m.x > x);
  p._played = S.time; Object.assign(p, { x: m.x, z: m.z + vendor.stop + 0.1 }); step(S, dt); assert.equal(m.moving, true, 'far enough away');
});

test('the vendor hands biscuits to whoever stops beside him, not to whoever passes, and gets new ones', () => {
  const S = withVendor(), m = S.movers.vendor; step(S, 5);
  const p = add(S, 'p1', { x: m.x + 0.9, z: m.z + 0.9 });
  // Past him within reach, there and back; then the thumb is lifted.
  for (let i = 0; i < 48; i++) {
    movePlayer(S, 'p1', { x: p.x + (i % 24 < 12 ? -1 : 1) * 0.14, z: p.z, ry: 1, moving: true });
    assert.equal(step(S, dt).some((e) => e.e === 'pick'), false);
  }
  assert.deepEqual(p.carry, []);
  movePlayer(S, 'p1', { x: p.x, z: p.z, ry: 1, moving: false });
  const ev = step(S, 2);
  assert.deepEqual(p.carry, Array(playerCapacity(S)).fill('biscoito'));
  assert.equal(S.sources.vendor.n, vendor.max - 4);
  assert.deepEqual(ev.find((e) => e.e === 'pick'), { e: 'pick', x: p.x, z: p.z, pid: 'p1', item: 'biscoito', src: 'vendor' });
  step(S, 30); assert.equal(S.sources.vendor.n, vendor.max);
  p.carry = []; Object.assign(p, { x: m.x + vendor.reach + 0.1, z: m.z, _played: S.time }); step(S, 1); assert.deepEqual(p.carry, [], 'too far away');
});

test('helpers of the beach fetch what grows and what machines make, never from the vendor; two machines share the coconuts', () => {
  const S = createState(json(atBeach({ unlocked: allOf(summer) }))), rng = rngOf(5), ev = [];
  for (let i = 0; i < 600; i++) {
    ev.push(...step(S, 1, rng));
    for (const g of S.guests) if (g.want && !['aguaCoco', 'picole'].includes(g.want.item) && i % 20 === 0) Object.assign(g, { st: 'leave', want: null, _path: null }); // nobody else brings them any
  }
  const from = (hid) => [...new Set(ev.filter((e) => e.hid === hid && e.e === 'pick').map((e) => e.src))].sort();
  assert.ok(from('h-mico').length > 1 && from('h-mico').every((id) => summer.stations[id].model === 'palm'), `${from('h-mico')}`); assert.deepEqual(from('h-caramelo'), ['freezer', 'opener']);
  assert.deepEqual([...new Set(ev.filter((e) => e.e === 'put').map((e) => e.to))].sort(), ['freezer', 'opener']);
  assert.ok(ev.some((e) => e.hid === 'h-arara' && e.e === 'collect')); assert.ok(ev.some((e) => e.hid === 'h-caramelo' && e.e === 'serve'));
});

test('the macaw flies straight to the coins, over pools and kitchen', () => {
  const S = createState(json(atBeach({ unlocked: allOf(summer) }))), h = S.helpers.find((x) => x.role === 'cashier');
  const from = { x: -4.5, z: 9.4 }, to = summer.stations.tideC.pile; let over = 0;
  Object.assign(h, from); S.piles.tideC = 50;
  for (let i = 0; i < 60 * 24 && S.piles.tideC; i++) {
    step(S, dt);
    const off = Math.abs((h.x - from.x) * (to.z - from.z) - (h.z - from.z) * (to.x - from.x)) / distance(from, to);
    assert.ok(off < 1e-6, `${off} m off the straight line`);
    for (const [id, s] of Object.entries(summer.stations)) if (s.solid && distanceTo(id, h.x, h.z, summer.stations) === 0) over++;
  }
  assert.equal(S.wallet, 50); assert.ok(over > 24);
});

// ---- The beach itself --------------------------------------------------------------
test('everything at the beach can be reached, and nothing else is in the way of the compost basket', () => {
  const S = createState({ ...json(FINISHED), place: 'summer', places: { summer: { unlocked: allOf(summer) } } }), { stations, unlocks, world } = summer, c = stations.compost;
  // Every free spot of a fine grid that a player can walk to from the spawn.
  const size = 0.3, key = (x, z) => `${Math.round(x / size)},${Math.round(z / size)}`, seen = new Map(), open = [resolve(S, summer.spawn.x, summer.spawn.z)];
  seen.set(key(open[0].x, open[0].z), open[0]);
  for (const p of open) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const q = walk(S, p, { x: dx, z: dz }, size, 1);
    assert.ok(distance(q, resolve(S, q.x, q.z)) < 1e-6, `pushed about at ${q.x}, ${q.z}`);
    if (!seen.has(key(q.x, q.z))) { seen.set(key(q.x, q.z), q); open.push(q); }
  }
  const near = (test, what) => assert.ok(open.some(test), what);
  for (const [id, s] of Object.entries(stations)) {
    if (s.reach && s.solid) near((p) => distanceTo(id, p.x, p.z, stations) <= s.reach, id);
    if (s.pile) near((p) => distance(p, s.pile) <= PILE_REACH, `${id} pile`);
    if (s.shade) for (const x of [-1, 0, 1]) near((p) => p.z < s.z - s.solid.d / 2 && Math.hypot(p.x - s.x - x * SHADE.swing, p.z - s.z + s.solid.d / 2) <= SHADE.reach, `${id} parasol`);
    for (const [x, z] of s.path ?? []) near((p) => distance(p, { x, z }) <= s.reach, `${id} path`);
  }
  for (const [id, u] of Object.entries(unlocks)) {
    const T = createState(json(atBeach({ unlocked: Object.fromEntries(u.after.map((a) => [a, true])) })));
    assert.ok(distance(u.pad, resolve(T, u.pad.x, u.pad.z)) < PAD_RADIUS, `${id} pad`);
    assert.ok(Math.hypot(u.pad.x - c.x, u.pad.z - c.z) > c.reach + PAD_RADIUS + 1, `${id} pad`);
  }
  for (const [id, s] of Object.entries(stations)) if (s.reach && id !== 'compost') {
    const gap = Math.hypot(Math.max(0, Math.abs(s.x - c.x) - (c.solid.w + (s.solid?.w ?? 0)) / 2), Math.max(0, Math.abs(s.z - c.z) - (c.solid.d + (s.solid?.d ?? 0)) / 2));
    assert.ok(gap > c.reach + s.reach, id);
  }
  assert.ok(open.every((p) => p.x >= world.minX + PLAYER_RADIUS - 1e-9 && p.x <= world.maxX && p.z >= world.minZ && p.z <= world.maxZ - PLAYER_RADIUS + 1e-9));
  const p = add(S, 'p1', { x: c.x + c.solid.w / 2 + PLAYER_RADIUS, z: c.z }); p.carry = ['coco', 'biscoito'];
  dropCarry(S, 'p1'); assert.deepEqual(p.carry, []);
});

function checkWalker(S, a) {
  const { stations, world, gate } = placeOf(S);
  assert.ok([a.x, a.z, a.ry].every(Number.isFinite));
  assert.ok(a.x > world.minX && a.x < world.maxX && a.z > world.minZ && a.z <= gate.z);
  for (const id in stations) if (stations[id].solid && isOpen(S, id)) assert.ok(distanceTo(id, a.x, a.z, stations) > 0, `${a.id} in ${id} at ${a.x}, ${a.z}`);
}
test('guests find their pool in every layout of the beach', () => {
  const layouts = [{}], seen = new Set(['']);
  for (const unlocked of layouts) for (const id of Object.keys(summer.unlocks)) if (padVisible({ place: 'summer', unlocked }, id)) {
    const next = { ...unlocked, [id]: true }, name = Object.keys(next).sort().join();
    if (!seen.has(name)) { seen.add(name); layouts.push(next); }
  }
  assert.ok(layouts.length > 10);
  for (const unlocked of layouts) {
    const S = createState(json(atBeach({ unlocked })));
    for (let i = 0; i < 20 * 24; i++) {
      step(S, dt);
      for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') checkWalker(S, g);
      for (const h of S.helpers) if (h.role !== 'cashier') checkWalker(S, h);
    }
    for (const id of Object.keys(S.piles)) assert.ok(S.guests.some((g) => g.pool === id && g.st === 'wait'), id);
  }
});

test('an hour of play with trips back and forth: every coin accounted for in both places at every step', (t) => {
  const S = createState({ ...json(FINISHED), earned: coins(FINISHED), places: { summer: { wallet: 9000 } } }), turn = rngOf(445), crowd = rngOf(347);
  const ids = ['p1', 'p2', 'p3', 'p4'], angle = {}, seen = new Set(), arrivals = {};
  for (const id of ids) add(S, id);
  for (let i = 0; i < 3600 * 24; i++) {
    for (const [j, id] of ids.entries()) {
      const p = S.players[id];
      if (!p) { if (turn() < 0.02) add(S, id); continue; }
      if (i % 24 === j) {
        const change = turn();
        if (change < 0.01) { removePlayer(S, id); continue; }
        if (change < 0.05) dropCarry(S, id);
        if (change < 0.07) emote(S, id, 'wave');
        if (change > 0.95) buyUpgrade(S, Object.keys(UPGRADES)[Math.floor(turn() * 6)]);
        if (change > 0.3 && change < 0.32) startTrip(S, id, S.place === 'spring' ? 'summer' : 'spring');
        if (change > 0.32 && change < 0.33) stopTrip(S, id);
        const pads = Object.entries(placeOf(S).unlocks).filter(([id]) => padVisible(S, id));
        angle[id] = turn() < 0.3 ? null : turn() * 2 * Math.PI; // null: stands
        if (change > 0.1 && change < 0.12 && pads.length) { Object.assign(p, resolve(S, pads[0][1].pad.x, pads[0][1].pad.z)); angle[id] = null; }
      }
      const a = angle[id] ?? null;
      movePlayer(S, id, a === null ? { x: p.x, z: p.z, ry: p.ry, moving: false } : { ...walk(S, p, { x: Math.sin(a), z: Math.cos(a) }, playerSpeed(S), dt), ry: a, moving: true });
    }
    for (const e of step(S, dt, crowd)) { seen.add(`${S.place}:${e.e}`); if (e.e === 'arrive') arrivals[e.place] = (arrivals[e.place] ?? 0) + 1; assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z)); }
    assert.equal(S.earned, coins(S, placeOf(S)));
    for (const p of Object.values(S.players)) { checkWalker(S, p); assert.ok(p.carry.length <= playerCapacity(S) && p.carry.every((item) => Object.hasOwn(ITEMS, item))); }
    for (const h of S.helpers) if (S.place === 'spring' || h.role !== 'cashier') checkWalker(S, h);
    if (i % 240 === 0) {
      const { place, places, ...top } = serialize(S);
      assert.equal(top.earned, coins(top)); assert.equal(places.summer.earned ?? 9000, places.summer.pads ? coins(places.summer, summer) : 9000);
      assert.deepEqual(json(serialize(createState(json(serialize(S))))), json(serialize(S)));
    }
  }
  assert.ok(arrivals.spring > 5 && arrivals.summer > 5, JSON.stringify(arrivals));
  for (const name of ['summer:unlock', 'summer:serve', 'summer:collect', 'summer:made', 'summer:upgrade', 'summer:trip', 'summer:stay', 'spring:pay', 'summer:toss']) assert.ok(seen.has(name), name);
  t.diagnostic(`${arrivals.summer} times at the beach`);
});
