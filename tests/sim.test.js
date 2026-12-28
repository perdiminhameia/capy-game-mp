import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS, GATE, HELPER_REST, ITEMS, PACE, PAD_RADIUS, PILE_REACH, PLAYER_RADIUS, PLAYING, SPAWN, STATIONS, UNLOCKS, UPGRADES, WORLD,
  SOIL_RATE_PER_LEVEL, MACHINE_RATE_PER_LEVEL, TIP_BASE, TIP_MOOD_EXPONENT, TIP_PER_LEVEL,
  handsStuck, isOpen, padVisible, playerCapacity, playerSpeed,
} from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import { addPlayer, awayCoins, buyUpgrade, createState, dropCarry, emote, movePlayer, removePlayer, serialize, step, view } from '../shared/sim.js';

const dt = 1 / 24;
const random = () => 0.5;
const pids = ['p1', 'p2', 'p3', 'p4'];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const run = (S, seconds, rng = random) => step(S, seconds, rng);
const pos = a => ({ x: a.x, z: a.z });
const stationEntries = Object.entries(STATIONS);
const allUnlocked = Object.fromEntries(Object.keys(UNLOCKS).map(id => [id, true]));
const checkEvents = ev => assert.ok(ev.every(e => typeof e.e === 'string' && Number.isFinite(e.x) && Number.isFinite(e.z)));

function player(S, id = 'p1', at = SPAWN) {
  addPlayer(S, { id, name: `Name ${id}`, color: COLORS[0] });
  // Fixture placement only; the separate movement tests drive positions via the public API.
  Object.assign(S.players[id], pos(at));
  return S.players[id];
}
function near(id, side = 'right') {
  const s = STATIONS[id];
  return { x: s.x + (s.solid.w / 2 + 0.62) * (side === 'right' ? 1 : -1), z: s.z };
}
function rngOf(seed) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}
function sumCoins(S) {
  return S.wallet + Object.values(S.piles).reduce((a, b) => a + b, 0) + Object.values(S.pads).reduce((a, b) => a + b, 0)
    + Object.entries(S.upgrades).reduce((a, [id, lv]) => a + UPGRADES[id].costs.slice(0, lv).reduce((x, y) => x + y, 0), 0);
}

test('server clamps invalid moves, accumulated speed, same-frame packets, world and solids', () => {
  const S = createState();
  const p = player(S);
  assert.deepEqual(pos(p), SPAWN);
  const bad = [{ x: NaN, z: 1, ry: 0 }, { x: 1, z: Infinity, ry: 0 }, null,
    { x: 1, z: 1, ry: NaN }, { x: '1', z: 1, ry: 0 }];
  for (const a of bad) movePlayer(S, p.id, a);
  assert.deepEqual(pos(p), SPAWN);
  const target = { x: Number.MAX_VALUE, z: -4, ry: 8, moving: true };
  movePlayer(S, p.id, target);
  assert.deepEqual(pos(p), SPAWN);
  run(S, dt);
  movePlayer(S, p.id, target);
  assert.ok(Math.abs(distance(p, SPAWN) - playerSpeed(S) * dt) < 1e-8);
  assert.equal(p.moving, true);
  assert.ok(p.ry >= -2 * Math.PI && p.ry <= 2 * Math.PI);
  const prev = pos(p);
  for (let i = 0; i < 500; i++) movePlayer(S, p.id, target);
  assert.deepEqual(pos(p), prev);
  run(S, 30);
  movePlayer(S, p.id, { ...target, x: 1000 });
  assert.ok(distance(p, prev) <= playerSpeed(S) + 1e-8, 'standing still does not save up unlimited steps');
  for (let i = 0; i < 100; i++) { run(S, dt); movePlayer(S, p.id, target); }
  assert.ok(p.x < WORLD.maxX && p.x > WORLD.maxX - 1);
  run(S, 0.26);
  assert.equal(p.moving, false);
  Object.assign(p, { x: STATIONS.poolA.x, z: 1 });
  for (let i = 0; i < 50; i++) { run(S, dt); movePlayer(S, p.id, { x: p.x, z: -17, ry: Math.PI, moving: true }); }
  assert.ok(p.z > STATIONS.poolA.z + STATIONS.poolA.solid.d / 2);
  assert.ok(distance(p, resolve(S, p.x, p.z)) < 1e-8);
});

test('joins, emotes, and leave queue events and never retain carried goods', () => {
  const S = createState(), p = player(S);
  player(S, '__proto__');
  assert.equal(S.players.__proto__.id, '__proto__');
  assert.strictEqual(Object.getPrototypeOf(S.players), null);
  addPlayer(S, { id: p.id, name: 'replace myself', color: COLORS[1] });
  assert.equal(S.players[p.id].name, 'Name p1');
  emote(S, p.id, 'not-an-emote');
  assert.equal(p.emote, null);
  emote(S, p.id, 'heart');
  const ev = run(S, 2.49);
  assert.deepEqual(p.emote, { k: 'heart', until: 2.5 });
  assert.deepEqual(ev.filter(e => e.e === 'join').map(e => e.pid), [p.id, '__proto__']);
  assert.ok(ev.some(e => e.e === 'emote' && e.pid === p.id && e.k === 'heart'));
  checkEvents(ev);
  assert.equal(run(S, 0.02).filter(e => e.e === 'emote').length, 0);
  assert.equal(p.emote, null);
  p.carry.push('orange', 'egg');
  removePlayer(S, p.id);
  removePlayer(S, p.id);
  assert.equal(S.players[p.id], undefined);
  assert.deepEqual(run(S, 0).filter(e => e.e === 'leave'), [{ e: 'leave', ...SPAWN, pid: 'p1', name: 'Name p1' }]);
  assert.deepEqual(player(S).carry, []);
});

test('things are thrown away only beside the compost basket, all at once, and cost nothing', () => {
  const S = createState({ wallet: 50 }), p = player(S), c = STATIONS.compost, items = ['orange', 'melon', 'juice', 'egg'];
  p.carry.push(...items);
  dropCarry(S, p.id);
  assert.deepEqual(p.carry, items, 'too far away');
  Object.assign(p, { x: c.x, z: c.z - c.solid.d / 2 - PLAYER_RADIUS });
  run(S, 5);
  assert.deepEqual(p.carry, items, 'being there is not enough');
  dropCarry(S, p.id);
  assert.deepEqual(p.carry, []);
  assert.deepEqual(run(S, 0), [{ e: 'toss', ...pos(p), pid: p.id, items }]);
  dropCarry(S, p.id);
  for (const id of ['nobody', undefined, '__proto__']) dropCarry(S, id);
  assert.deepEqual(run(S, 0), [], 'empty hands');
  assert.equal(S.wallet, 50);
});

test('the compost basket stands out of reach of everything else, with no pocket behind it', () => {
  const c = STATIONS.compost, S = createState({ unlocked: allUnlocked });
  const gap = (x, z, hw = 0, hd = 0) => Math.hypot(Math.max(0, Math.abs(x - c.x) - c.solid.w / 2 - hw), Math.max(0, Math.abs(z - c.z) - c.solid.d / 2 - hd));
  for (const [id, s] of stationEntries) if (id !== 'compost') {
    assert.ok(gap(s.x, s.z, s.solid.w / 2, s.solid.d / 2) > c.reach + s.reach, id);
    if (s.pile) assert.ok(gap(s.pile.x, s.pile.z) > c.reach + PILE_REACH, `${id} pile`);
  }
  for (const id in UNLOCKS) assert.ok(gap(UNLOCKS[id].pad.x, UNLOCKS[id].pad.z) > c.reach + PAD_RADIUS, `${id} pad`);
  // leaning on it from every side slides along it and never ends up inside or behind
  for (let a = 0; a < 2 * Math.PI; a += 0.1) for (const from of [{ x: c.x, z: c.z - 1.5 }, { x: c.x + 1.5, z: c.z }, { x: c.x + 1.5, z: WORLD.maxZ - PLAYER_RADIUS }]) {
    let p = from;
    for (let i = 0; i < 60; i++) p = walk(S, p, { x: Math.sin(a), z: Math.cos(a) }, 8, dt);
    assert.ok(distanceTo('compost', p.x, p.z) >= PLAYER_RADIUS - 1e-6, `${a}: ${p.x}, ${p.z}`);
  }
});

test('hands are stuck only when full and neither a guest nor a machine takes any of it', () => {
  const S = createState({ unlocked: { tree2: true, poolB: true, juicer: true } }), p = player(S);
  const guest = item => ({ st: 'wait', want: { item, qty: 1, got: 0 } });
  S.guests = [guest('juice'), { st: 'happy', want: null }];
  p.carry = ['orange', 'orange', 'orange'];
  assert.equal(handsStuck(S, p), false, 'room left');
  p.carry = ['orange', 'orange', 'orange', 'orange'];
  assert.equal(handsStuck(S, p), false, 'the press takes oranges');
  S.machines.juicer.in = STATIONS.juicer.maxIn;
  assert.equal(handsStuck(S, p), true, 'the press is full');
  p.carry[3] = 'juice';
  assert.equal(handsStuck(S, p), false, 'a guest wants juice');
  S.guests = [guest('orange')];
  p.carry = ['juice', 'juice', 'juice', 'juice'];
  assert.equal(handsStuck(S, p), true);
});

test('station pickup cadence, shared capacities, growth and machines consume exact input without loops', () => {
  const S = createState({ unlocked: { tree2: true, poolB: true, juicer: true } });
  const p = player(S, 'p1', near('tree1'));
  p.carry.push('juice');
  const first = run(S, dt).find(e => e.e === 'pick');
  assert.deepEqual(first, { e: 'pick', ...pos(p), pid: 'p1', item: 'orange', src: 'tree1' });
  assert.equal(run(S, 0.1).some(e => e.e === 'pick'), false);
  assert.equal(run(S, 0.13).filter(e => e.e === 'pick').length, 1);
  run(S, 1);
  assert.deepEqual(p.carry, ['juice', 'orange', 'orange', 'orange']);
  assert.equal(p.carry.length, playerCapacity(S));
  assert.equal(S.sources.tree1.n, STATIONS.tree1.max - 3);
  Object.assign(p, near('juicer'));
  assert.equal(run(S, 1).filter(e => e.e === 'put').length, 3);
  assert.equal(S.machines.juicer.in, 3);
  assert.deepEqual(p.carry, ['juice']);
  let ev = run(S, STATIONS.juicer.time);
  assert.equal(ev.filter(e => e.e === 'made' && e.at === 'juicer' && e.item === 'juice').length, 1);
  assert.equal(ev.filter(e => e.e === 'pick' && e.src === 'juicer').length, 1);
  assert.equal(S.machines.juicer.in, 1);
  assert.deepEqual(p.carry, ['juice', 'juice']);
  assert.equal(S.sources.tree1.n, STATIONS.tree1.max - 2);
  ev = run(S, 20);
  assert.equal(ev.some(e => ['pick', 'put', 'made'].includes(e.e)), false);
  assert.equal(S.sources.tree1.n, STATIONS.tree1.max);
  assert.equal(S.sources.tree1.p, 0);
  Object.assign(S.machines.juicer, { in: STATIONS.juicer.maxIn, out: STATIONS.juicer.maxOut, p: 0 });
  Object.assign(p, SPAWN);
  run(S, 25);
  assert.deepEqual(S.machines.juicer, { in: STATIONS.juicer.maxIn, out: STATIONS.juicer.maxOut, p: 0 });
  assert.equal('steamer' in S.machines, false);
});

test('first guest is seated under three seconds and stays indefinitely at zero mood', () => {
  const S = createState();
  run(S, 3);
  const g = S.guests.find(g => g.id === 'g1');
  assert.ok(g);
  assert.equal(g.st, 'wait');
  assert.deepEqual(g.want, { item: 'orange', qty: 1, got: 0 });
  assert.ok(g.mood > 0.97);
  const seat = STATIONS.poolA.seats[g.seat];
  assert.deepEqual(pos(g), { x: STATIONS.poolA.x + seat[0], z: STATIONS.poolA.z + seat[1] });
  run(S, 45 / PACE);
  assert.equal(g.mood, 0);
  run(S, 300);
  assert.equal(g.st, 'wait');
  assert.equal(g.mood, 0);
  assert.equal(S.guests.length, STATIONS.poolA.seats.length);
});

test('partial orders, happy timer, tips, piles and refilling seats', () => {
  const S = createState({ upgrades: { service: 2 } });
  const initialEarned = S.earned;
  run(S, 6);
  const first = S.guests.find(g => g.id === 'g1');
  const a = player(S, 'p1', near('poolA', 'left'));
  const g = S.guests.find(g => g.st === 'wait' && g !== first); // fixture quantity to exercise a shared partial order
  g.want.qty = 2;
  first.want.item = 'egg'; // this guest is not competing for the two test oranges
  const b = player(S, 'p2', near('poolA', 'left'));
  a.carry.push('orange');
  let ev = run(S, dt);
  assert.equal(g.want.got, 1);
  assert.equal(ev.some(e => e.e === 'pay'), false);
  b.carry.push('orange');
  ev = run(S, dt);
  const tip = Math.floor(2 * ITEMS.orange.price * g.mood ** TIP_MOOD_EXPONENT * (TIP_BASE + 2 * TIP_PER_LEVEL));
  const got = 2 * ITEMS.orange.price + tip;
  assert.ok(ev.some(e => e.e === 'serve' && e.pid === b.id && e.guest === g.id));
  assert.deepEqual(ev.find(e => e.e === 'pay'), { e: 'pay', ...STATIONS.poolA.pile, pool: 'poolA', amount: got, tip });
  assert.equal(g.st, 'happy');
  assert.equal(g.want, null);
  assert.equal(S.earned, initialEarned + got);
  assert.equal(S.wallet, 0);
  Object.assign(a, { x: STATIONS.poolA.pile.x + PILE_REACH + 0.001, z: STATIONS.poolA.pile.z });
  run(S, dt);
  assert.equal(S.wallet, 0);
  Object.assign(a, STATIONS.poolA.pile);
  assert.deepEqual(run(S, dt).find(e => e.e === 'collect'), { e: 'collect', ...STATIONS.poolA.pile, pid: a.id, pool: 'poolA', amount: got });
  assert.equal(S.wallet, got);
  assert.equal(S.piles.poolA, 0);
  run(S, 3.4 / PACE);
  assert.equal(g.st, 'happy');
  run(S, 0.2 / PACE);
  assert.equal(g.st, 'leave');
  run(S, 7);
  assert.ok(!S.guests.includes(g));
  assert.ok(S.guests.some(other => other.pool === g.pool && other.seat === g.seat && other !== g));
  const waiting = S.guests.find(g => g.st === 'wait');
  waiting.mood = 0; waiting.want = { item: 'orange', qty: 1, got: 0 };
  // Earlier orders of this item may be selected first.
  for (const other of S.guests) if (other !== waiting && other.want) other.want.item = 'egg';
  a.carry.push('orange');
  const noTip = run(S, 0.2).find(e => e.e === 'pay');
  assert.equal(noTip.tip, 0);
  assert.equal(noTip.amount, ITEMS.orange.price);
});

test('two different pads hold, pour whole coins, keep partial payments, and a new solid ejects occupants', () => {
  const S = createState({ wallet: 18, unlocked: { tree2: true, poolB: true, juicer: true } });
  const p = player(S, 'p1', UNLOCKS.tree3.pad), q = player(S, 'p2', UNLOCKS.otter.pad);
  assert.ok(padVisible(S, 'tree3') && padVisible(S, 'otter'));
  run(S, 0.34);
  assert.equal(S.wallet, 18);
  assert.equal(S.pads.tree3, undefined);
  assert.equal(S.pads.otter, undefined);
  run(S, 0.1);
  assert.ok(S.pads.tree3 > 0 && S.pads.otter > 0);
  run(S, 0.75);
  assert.equal(S.wallet, 0);
  assert.equal(S.pads.tree3 + S.pads.otter, 18);
  const save = serialize(S);
  Object.assign(p, SPAWN);
  removePlayer(S, q.id);
  run(S, 10);
  assert.equal(S.pads.tree3, save.pads.tree3);
  assert.equal(S.pads.otter, save.pads.otter);
  const T = createState({ ...save, wallet: UNLOCKS.tree3.cost + UNLOCKS.otter.cost });
  const padPlayer = player(T, 'p1', UNLOCKS.tree3.pad);
  player(T, 'p2', UNLOCKS.otter.pad);
  const ev = run(T, 2.1);
  assert.equal(ev.filter(e => e.e === 'unlock').length, 2);
  assert.equal(T.pads.tree3, UNLOCKS.tree3.cost);
  assert.equal(T.pads.otter, UNLOCKS.otter.cost);
  assert.equal(T.wallet, 18);
  assert.equal(T.helpers[0].role, 'cashier');
  assert.equal(T.sources.tree3.n, STATIONS.tree3.max);
  assert.ok(distance(padPlayer, UNLOCKS.tree3.pad) > PAD_RADIUS);
  assert.ok(distance(padPlayer, resolve(T, padPlayer.x, padPlayer.z)) < 1e-8);
  for (const id of pids) assert.ok(ev.filter(e => e.e === 'pour' && e.pid === id).length <= 14, id);
  assert.equal(sumCoins(T), T.earned);
  checkEvents(ev);
});

test('maxed purchases fail cleanly; production buffs progress faster; away earnings are modest and capped', () => {
  const S = createState({ wallet: 99999, unlocked: allUnlocked });
  assert.equal(buyUpgrade(S, '__proto__'), false);
  assert.equal(buyUpgrade(S, ['shoes']), false);
  const purse = S.wallet;
  for (const id of ['shoes', 'basket']) {
    for (const _ of UPGRADES[id].costs) assert.equal(buyUpgrade(S, id), true);
    assert.equal(buyUpgrade(S, id), false);
  }
  assert.equal(S.wallet, purse - [...UPGRADES.shoes.costs, ...UPGRADES.basket.costs].reduce((a, b) => a + b, 0));
  assert.ok(playerSpeed(S) > playerSpeed(createState()));
  assert.equal(playerCapacity(S), playerCapacity(createState()) + 2 * UPGRADES.basket.costs.length);
  assert.equal(buyUpgrade(createState(), 'soil'), false);
  const slow = createState({ unlocked: { tree2: true, poolB: true, juicer: true } });
  const fast = createState({ unlocked: slow.unlocked, upgrades: { soil: 1, machines: 1 } });
  for (const T of [slow, fast]) { T.sources.tree1.n = 0; T.machines.juicer.in = STATIONS.juicer.need; run(T, 0.5); }
  assert.ok(Math.abs(fast.sources.tree1.p / slow.sources.tree1.p - (1 + SOIL_RATE_PER_LEVEL)) < 1e-8);
  assert.ok(Math.abs(fast.machines.juicer.p / slow.machines.juicer.p - (1 + MACHINE_RATE_PER_LEVEL)) < 1e-8);
  const saved = serialize(S);
  assert.equal(awayCoins(slow, 10000), 0);
  assert.equal(awayCoins(S, -1), 0);
  assert.equal(awayCoins(S, NaN), 0);
  assert.ok(awayCoins(S, 60) > 0);
  assert.ok(awayCoins(S, 7200) < 2000);
  assert.equal(awayCoins(S, 7200), awayCoins(S, 100000));
  assert.deepEqual(serialize(S), saved);
});

test('statue requires all prior unlocks and only celebrates once, then play continues', () => {
  const eligible = { ...allUnlocked }; delete eligible.statue;
  for (const id of UNLOCKS.statue.after) {
    const invalid = { ...eligible }; delete invalid[id];
    assert.equal(padVisible(createState({ unlocked: invalid }), 'statue'), false);
  }
  const S = createState({ unlocked: eligible, wallet: UNLOCKS.statue.cost });
  const p = player(S, 'p1', UNLOCKS.statue.pad);
  assert.equal(padVisible(S, 'statue'), true);
  const ev = run(S, 2.05);
  assert.equal(S.done, true);
  assert.equal(S.unlocked.statue, true);
  assert.equal(padVisible(S, 'statue'), false);
  assert.equal(S.wallet, 0);
  assert.ok(distance(p, UNLOCKS.statue.pad) > PAD_RADIUS);
  assert.equal(ev.filter(e => e.e === 'done').length, 1);
  run(S, 1);
  Object.assign(p, near(S.guests.find(g => g.st === 'wait').pool, 'left'));
  p.carry.push('orange');
  const more = run(S, 0.3);
  assert.ok(more.some(e => e.e === 'serve' && e.pid === p.id));
  assert.equal(more.some(e => e.e === 'done'), false);
});

test('round-trip persists progress only, zeroes transient state, and view has no private fields', () => {
  const unlocked = { ...allUnlocked }; delete unlocked.statue;
  const S = createState({ time: 1.2345, wallet: 1000, unlocked, pads: { statue: 90 },
    upgrades: { soil: 2 }, piles: { poolA: 13 }, machines: { juicer: { in: 5, out: 4, p: 0.54321 } } });
  const p = player(S);
  p.carry.push('egg', 'orange');
  p.x += 0.12345;
  emote(S, p.id, 'wave');
  run(S, dt);
  const serialized = serialize(S);
  assert.deepEqual(Object.keys(serialized).sort(), ['wallet', 'earned', 'unlocked', 'pads', 'upgrades', 'machines', 'piles', 'time', 'done'].sort());
  const restored = createState(JSON.parse(JSON.stringify(serialized)));
  assert.deepEqual(serialize(restored), serialized);
  assert.deepEqual(Object.keys(restored.players), []);
  assert.deepEqual(restored.guests, []);
  assert.equal(restored.helpers.length, 5);
  const V = view(S);
  const check = o => {
    for (const [k, v] of Object.entries(o)) {
      assert.equal(k.startsWith('_'), false);
      if (v && typeof v === 'object') check(v);
      if (typeof v === 'number') assert.equal(v, Number(v.toFixed(2)));
    }
  };
  check(V);
  assert.equal(V.players[p.id].x, 0.12);
  V.players[p.id].carry.length = 0;
  assert.equal(p.carry.length, 2);
  serialized.machines.juicer.out++;
  assert.equal(S.machines.juicer.out, 4);
});

test('createState sanitizes malformed saved fields, dependencies and prototype keys', () => {
  assert.deepEqual(serialize(createState(null)), serialize(createState()));
  assert.deepEqual(serialize(createState('starter')), serialize(createState()));
  const poisoned = JSON.parse(`{
    "wallet": -99, "earned": "999", "time": null, "done": true,
    "unlocked": {"tree2":true,"poolB":true,"juicer":true,"eggs":"yes","statue":true,"fake":true,"__proto__":{"poolD":true}},
    "pads": {"otter":-80,"tree3":"10","poolC":3.8,"statue":10,"fake":10,"__proto__":150},
    "upgrades": {"shoes":9000,"soil":-1,"basket":"3","service":null,"__proto__":3},
    "machines": {"juicer":{"in":1000,"out":-4,"p":2.3},"steamer":null,"fake":{"in":500}},
    "piles": {"poolA":7.8,"poolB":null,"poolD":1000,"__proto__":500},
    "players":{"intruder":{"x":8}}, "_events":[{"e":"done"}], "__proto__":{"polluted":true}
  }`);
  poisoned.time = NaN;
  poisoned.pads.otter = Infinity;
  poisoned.machines.juicer.out = NaN;
  const S = createState(poisoned);
  assert.deepEqual(S.unlocked, { tree2: true, poolB: true, juicer: true });
  assert.equal(S.done, false);
  assert.equal(S.time, 0);
  assert.equal(S.wallet, 0);
  assert.equal(S.pads.poolC, 3);
  assert.equal(S.pads.otter, undefined);
  assert.equal(S.pads.tree3, undefined);
  assert.equal(S.pads.statue, undefined);
  assert.deepEqual(S.upgrades, { shoes: UPGRADES.shoes.costs.length });
  assert.deepEqual(S.machines, { juicer: { in: STATIONS.juicer.maxIn, out: 0, p: 1 } });
  assert.deepEqual(S.piles, { poolA: 7, poolB: 0 });
  assert.equal(S.earned, sumCoins(S));
  assert.equal({}.polluted, undefined);
  assert.ok(!Object.hasOwn(S.unlocked, '__proto__'));
  assert.deepEqual(Object.keys(S.players), []);
  assert.deepEqual(run(S, 0), []);
});

function checkWalking(S, a) {
  assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z) && Number.isFinite(a.ry));
  assert.ok(a.x > WORLD.minX && a.x < WORLD.maxX && a.z > WORLD.minZ && a.z <= GATE.z);
  for (const [id, s] of stationEntries) if (s.solid && isOpen(S, id)) {
    assert.ok(distanceTo(id, a.x, a.z) > 0, `${a.id} in solid ${id} from ${a.x}, ${a.z}`);
  }
}

test('two-hour seeded soak preserves money, capacity, seat uniqueness and unobstructed navigation every step', t => {
  const S = createState({ unlocked: { ...allUnlocked, statue: false }, wallet: UNLOCKS.statue.cost + 2000 });
  const turn = rngOf(445), crowd = rngOf(347);
  const spawned = new Map(), exits = new Map(), observed = new Set();
  for (const id of pids) player(S, id);
  // A player starts the statue while actors are already using the central path.
  const count = 24 * 7200, wall = performance.now();
  let engine = 0;
  for (let i = 0; i < count; i++) {
    for (const [j, id] of pids.entries()) {
      const p = S.players[id];
      if (!p) { if (turn() < 0.015) player(S, id); continue; }
      if (i >= 160 && i < 215 && id === pids[0]) {
        if (i === 160) Object.assign(p, UNLOCKS.statue.pad);
        continue;
      }
      if (i % 24 === j) {
        const change = turn();
        if (change < 0.02) { removePlayer(S, id); continue; }
        if (change < 0.08) dropCarry(S, id);
        if (change < 0.1) emote(S, id, 'wave');
        if (change > 0.9) buyUpgrade(S, Object.keys(UPGRADES)[Math.floor(turn() * 6)]);
        p._testAngle = turn() * 2 * Math.PI;
      }
      const angle = p._testAngle || 0;
      const target = walk(S, p, { x: Math.sin(angle), z: Math.cos(angle) }, playerSpeed(S), dt);
      movePlayer(S, id, { ...target, ry: angle, moving: true });
    }
    const start = performance.now();
    const ev = step(S, dt, crowd);
    engine += performance.now() - start;
    checkEvents(ev);
    for (const e of ev) observed.add(e.e + (e.hid ? ':helper' : ''));
    assert.equal(S.earned, sumCoins(S));
    assert.ok(S.wallet >= 0 && Number.isSafeInteger(S.wallet));
    for (const p of Object.values(S.players)) {
      assert.ok(p.carry.length <= playerCapacity(S));
      assert.ok(p.carry.every(item => Object.hasOwn(ITEMS, item)));
      checkWalking(S, p);
    }
    const jobs = new Set();
    for (const h of S.helpers) {
      checkWalking(S, h);
      if (h._job) {
        const key = `${h.role}:${h._job.id}`;
        assert.ok(!jobs.has(key));
        jobs.add(key);
      }
    }
    for (const [id, source] of Object.entries(S.sources)) {
      assert.ok(Number.isInteger(source.n) && source.n >= 0 && source.n <= STATIONS[id].max);
      assert.ok(source.p >= 0 && source.p <= 1);
    }
    for (const [id, machine] of Object.entries(S.machines)) {
      assert.ok(Number.isInteger(machine.in) && machine.in >= 0 && machine.in <= STATIONS[id].maxIn);
      assert.ok(Number.isInteger(machine.out) && machine.out >= 0 && machine.out <= STATIONS[id].maxOut);
      assert.ok(machine.p >= 0 && machine.p <= 1);
    }
    const seats = new Set();
    for (const g of S.guests) {
      if (g.st === 'walk' || g.st === 'leave') checkWalking(S, g);
      if (g.st === 'walk') {
        if (!spawned.has(g.id)) spawned.set(g.id, S.time);
        assert.ok(S.time - spawned.get(g.id) < 5, `${g.id}: stalled entering`);
      } else spawned.delete(g.id);
      if (g.st === 'leave') {
        if (!exits.has(g.id)) exits.set(g.id, S.time);
        assert.ok(S.time - exits.get(g.id) < 5, `${g.id}: stalled leaving`);
      } else {
        const key = `${g.pool}:${g.seat}`;
        assert.ok(!seats.has(key));
        seats.add(key);
      }
      if (g.st === 'wait') {
        const { item, qty, got } = g.want;
        assert.ok(Object.hasOwn(ITEMS, item) && ITEMS[item].price > 0);
        assert.ok(Number.isInteger(qty) && qty >= 1 && qty <= 4);
        assert.ok(Number.isInteger(got) && got >= 0 && got < qty);
      } else assert.equal(g.want, null);
      assert.ok(g.mood >= 0 && g.mood <= 1);
    }
    if (i % 24 === 0) for (const id of exits.keys()) if (!S.guests.some(g => g.id === id)) exits.delete(id);
  }
  assert.equal(S.done, true);
  for (const name of ['pick:helper', 'put:helper', 'serve:helper', 'collect:helper', 'made', 'pay', 'leave', 'join', 'done']) assert.ok(observed.has(name), name);
  assert.ok(S.earned > 10000);
  t.diagnostic(`${count} steps: ${(engine / count).toFixed(3)} ms/step engine time; ${(performance.now() - wall).toFixed(0)} ms total incl. movements and checks`);
  assert.ok(engine / count < 2, 'average engine tick budget');
});

test('guests find the shore in every reachable layout, including while a pool appears', t => {
  const layouts = [{}], seen = new Set(['']);
  for (const unlocks of layouts) for (const id of Object.keys(UNLOCKS)) if (padVisible({ unlocked: unlocks }, id)) {
    const next = { ...unlocks, [id]: true };
    const key = Object.keys(next).sort().join(',');
    if (!seen.has(key)) { seen.add(key); layouts.push(next); }
  }
  for (const unlocked of layouts) {
    const S = createState({ unlocked });
    for (let i = 0; i < 12 * 24; i++) {
      run(S, dt);
      for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') checkWalking(S, g);
      for (const h of S.helpers) checkWalking(S, h);
    }
    for (const id of Object.keys(S.piles)) assert.ok(S.guests.some(g => g.pool === id && g.st === 'wait'), id);
  }
  t.diagnostic(`checked ${layouts.length} dependency-valid unlock combinations`);
  const crossing = S => S.guests.find(g => g.st === 'walk' && distanceTo('poolC', g.x, g.z) === 0);
  let S;
  for (let seed = 1; seed <= 40 && !(S?.unlocked.poolC && crossing(S)); seed++) {
    S = createState({ unlocked: { tree2: true, poolB: true, juicer: true }, wallet: UNLOCKS.poolC.cost });
    player(S, 'p1', UNLOCKS.poolC.pad);
    const rng = rngOf(seed);
    // Up to the moment before the pool is there.
    for (let i = 0; i < 100 && (S.pads.poolC ?? 0) < UNLOCKS.poolC.cost - 20; i++) run(S, dt, rng);
    if (crossing(S)) break;
  }
  const walker = crossing(S);
  assert.ok(walker, 'a walker starts inside the future pool footprint');
  for (let i = 0; i < 120; i++) {
    run(S, dt);
    for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') checkWalking(S, g);
  }
  assert.equal(S.unlocked.poolC, true);
  assert.equal(walker.st, 'wait');
});

test('a player walking through a 0.4 s network stall is not left behind and keeps walking', () => {
  const S = createState(), p = player(S);
  let x = SPAWN.x;
  const late = [];
  for (let i = 0; i < 24; i++) {
    run(S, dt);
    x += playerSpeed(S) * dt * 0.98;
    late.push({ x, z: SPAWN.z, ry: 1.57, moving: true });
    if (i >= 6 && i < 16) continue; // stalled: everything arrives at once afterwards
    for (const m of late.splice(0)) movePlayer(S, p.id, m);
    assert.equal(p.moving, true);
  }
  assert.ok(Math.abs(p.x - x) < 0.02, `server ${p.x}, client ${x}`);
});

test('three players: everyone who pours gets pour events', () => {
  const S = createState({ wallet: 5000, unlocked: { tree2: true, poolB: true, juicer: true } });
  player(S, 'p1', UNLOCKS.tree3.pad); player(S, 'p2', UNLOCKS.otter.pad); player(S, 'p3', { x: 0, z: 9 });
  const ev = run(S, 1.2).filter(e => e.e === 'pour');
  for (const id of ['p1', 'p2']) assert.ok(ev.filter(e => e.pid === id).length >= 3, id);
});

// Seconds between a delivery and the end of the break, for every break a team begins within `seconds`.
function breaks(S, seconds, each = () => {}) {
  const since = {}, found = [];
  for (let i = 0; i < seconds * 24; i++) {
    each(i);
    const before = S.helpers.map(h => h.rest);
    run(S, dt);
    S.helpers.forEach((h, k) => {
      if (h.rest && !before[k]) since[h.id] = S.time;
      if (!h.rest && before[k] && since[h.id]) found.push({ role: h.role, seconds: S.time - since[h.id] });
      if (h.rest) assert.equal(h.moving, false);
    });
  }
  return found;
}
const lasts = (found, seconds) => {
  assert.ok(found.length >= 4, `${found.length} breaks`);
  for (const b of found) assert.ok(Math.abs(b.seconds - seconds) < 0.1, `${b.role} rested ${b.seconds}, not ${seconds}`);
};
const alive = (S, ids) => i => { if (i % 24 === 0) for (const id of ids) movePlayer(S, id, { ...pos(S.players[id]), ry: 0, moving: true }); };

test('pickers and waiters rest after each delivery, longer the more people play; the cashier never does', () => {
  const quiet = createState({ unlocked: allUnlocked });
  const found = breaks(quiet, 120);
  lasts(found, HELPER_REST[0]);
  assert.deepEqual([...new Set(found.map(b => b.role))].sort(), ['picker', 'waiter']);
  for (let n = 1; n <= 4; n++) {
    const S = createState({ unlocked: allUnlocked }), ids = pids.slice(0, n);
    for (const id of ids) player(S, id);
    lasts(breaks(S, 150, alive(S, ids)), HELPER_REST[n - 1]);
  }
  assert.ok(HELPER_REST.every((s, i) => !i || s > HELPER_REST[i - 1]));
});

test('whoever put the phone down does not make the helpers rest longer', () => {
  const S = createState({ unlocked: allUnlocked });
  for (const id of pids) player(S, id);
  const only = alive(S, ['p1']);
  for (let i = 0; i < (PLAYING + HELPER_REST[3] + 1) * 24; i++) { only(i); run(S, dt); }
  lasts(breaks(S, 90, only), HELPER_REST[0]);
  const back = i => { only(i); if (i % 240 === 0) emote(S, 'p2', 'wave'); };
  for (let i = 0; i < 20 * 24; i++) { back(i); run(S, dt); }
  lasts(breaks(S, 90, back), HELPER_REST[1]);
});

test('coins paid into a pad beyond a price that went down come back, once', () => {
  const old = { wallet: 10, earned: 9000, unlocked: { tree2: true }, pads: { tree2: 55 + 40, poolB: UNLOCKS.poolB.cost + 25 } };
  const S = createState(old);
  assert.equal(S.unlocked.poolB, true);
  assert.equal(S.pads.poolB, UNLOCKS.poolB.cost);
  assert.equal(S.wallet, 35, 'the pad still being paid gives back; what was already bought does not');
  assert.equal(S.earned, 9000);
  assert.equal(createState(JSON.parse(JSON.stringify(serialize(S)))).wallet, 35);
});

test('a statue that a lower price completes at loading is still celebrated, once', () => {
  const { statue, ...others } = allUnlocked;
  const S = createState({ unlocked: others, pads: { statue: UNLOCKS.statue.cost + 2000 } });
  player(S);
  assert.equal(S.done, true);
  assert.equal(S.wallet, 2000);
  assert.deepEqual(run(S, dt).filter(e => e.e === 'done'), [{ e: 'done', ...UNLOCKS.statue.pad }]);
  assert.equal(run(S, 1).some(e => e.e === 'done'), false);
  const again = createState(JSON.parse(JSON.stringify(serialize(S))));
  assert.equal(run(again, 1).some(e => e.e === 'done'), false);
});

test('the pace: everything takes 1 / 0.85 of the time it was designed with, controls answer as before', () => {
  const near1 = (a, b, what) => assert.ok(Math.abs(a - b) < 0.02 * b, `${what}: ${a}, expected ${b}`);
  const S = createState({ unlocked: { tree2: true, poolB: true, juicer: true } });
  near1(playerSpeed(S), 4.1 * 0.85, 'walking');
  S.sources.tree1.n = 0; S.machines.juicer.in = 2;
  run(S, 1);
  near1(S.sources.tree1.p, 0.85 / 2.4, 'growing');
  near1(S.machines.juicer.p, 0.85 / 2.2, 'machines');
  const g = S.guests[0], before = pos(g);
  run(S, 0.5);
  near1(distance(g, before), 6.4 * 0.85 * 0.5, 'guests');
  run(S, 5);
  const waiting = S.guests.find(g => g.st === 'wait'), mood = waiting.mood;
  run(S, 9);
  near1(mood - waiting.mood, 9 * 0.85 / 45, 'patience');
  const T = createState({ upgrades: { basket: 5 } }), p = player(T, 'p1', near('tree1'));
  T.sources.tree1.n = 5;
  const picks = []; let n = 0;
  while (picks.length < 5 && n++ < 100) if (run(T, dt).some(e => e.e === 'pick')) picks.push(T.time);
  assert.equal(p.carry.length, 5);
  assert.ok(Math.abs((picks[4] - picks[0]) / 4 - 0.18 / 0.85) < dt / 2, 'handing over');
  const team = createState({ unlocked: allUnlocked }), h = team.helpers.find(h => h.role === 'picker');
  let top = 0;
  for (let i = 0; i < 240; i++) { const at = pos(h); run(team, dt); top = Math.max(top, distance(h, at) / dt); }
  near1(top, 2.1 * 0.85, 'helpers');
  const Q = createState({ wallet: 10 }); player(Q, 'p1', UNLOCKS.tree2.pad);
  assert.equal(run(Q, 0.33).some(e => e.e === 'pour'), false);
  assert.equal(run(Q, 0.15).some(e => e.e === 'pour'), true);
});

test('every helper of a team works, and their events say where things went', () => {
  const S = createState({ wallet: 0, unlocked: allUnlocked });
  const ev = run(S, 240, rngOf(5));
  checkEvents(ev);
  for (const h of S.helpers) {
    const own = ev.filter(e => e.hid === h.id);
    assert.ok(own.some(e => e.e === { cashier: 'collect', picker: 'put', waiter: 'serve' }[h.role]), h.id);
  }
  assert.ok(ev.filter(e => e.e === 'put').every(e => STATIONS[e.to]?.type === 'machine'));
});

// ---- Hands act only when somebody stops ------------------------------------------------
// A phone as client/predict.js is one: 60 pictures a second, 15 packets a second while walking and one at every change; `late(t)`: when a packet sent at t
// arrives, never before an earlier one. thumb(t, at) → {x, z} or null.
function phone(S, p, seconds, thumb, late = t => t) {
  const ev = [], packets = [], from = S.time;
  let at = pos(p), was = false, sent = 0, last = 0, frame = 0;
  for (let i = 1; i <= Math.round(seconds * 24); i++) {
    for (; frame / 60 < i * dt - 1e-9; frame++) {
      const t = frame / 60, dir = thumb(t, at), moving = !!dir;
      if (dir) at = walk(S, at, dir, playerSpeed(S), 1 / 60);
      if (moving && t - sent >= 1 / 15 || moving !== was) { packets.push({ due: last = Math.max(last, late(t)), ...at, ry: 0, moving }); sent = t; }
      was = moving;
    }
    while (packets.length && packets[0].due <= i * dt) movePlayer(S, p.id, packets.shift());
    ev.push(...run(S, dt));
    assert.ok(Math.abs(S.time - from - i * dt) < 1e-6);
  }
  return ev;
}
const NETWORKS = {
  good: t => t + 0.01,
  slow: t => t + 0.3 + 0.08 * Math.sin(t * 40),
  bursts: t => Math.ceil(t / 0.4) * 0.4 + 0.05,
  stalls: t => Math.ceil(t / 0.95) * 0.95,
};
const handled = ev => ev.filter(e => ['pick', 'put'].includes(e.e)).map(e => `${e.e} ${e.src ?? e.to}`);
const press = shoes => { const S = createState({ unlocked: { tree2: true, poolB: true, juicer: true, tree3: true }, upgrades: { shoes }, machines: { juicer: { in: 0, out: 8 } } }); S._arrival = 1e9; return S; };

test('whoever walks past trees and machines takes and drops nothing, at any speed, on any network, also when turning around', () => {
  for (const [name, late] of Object.entries(NETWORKS)) for (let shoes = 0; shoes <= UPGRADES.shoes.costs.length; shoes++) {
    // There and back within reach of the machine and three trees; `turn`: to and fro in front of them; slowly: with half a thumb.
    for (const [way, thumb] of Object.entries({
      past: (t, at) => ({ x: 0, z: t < 11.4 / playerSpeed(press(shoes)) ? -1 : 1 }), turn: t => ({ x: 0, z: Math.floor(t / 0.7) % 2 ? 1 : -1 }), slowly: () => ({ x: 0, z: -0.5 }),
    })) {
      const S = press(shoes), p = player(S, 'p1', { x: -3.7, z: way === 'turn' ? -8 : -4 }); p.carry = ['orange', 'orange'];
      const ev = phone(S, p, way === 'turn' ? 5 : 20 / playerSpeed(S), thumb, late);
      assert.deepEqual(handled(ev), [], `${name}, shoes ${shoes}, ${way}`);
      assert.deepEqual(p.carry, ['orange', 'orange']);
      if (way === 'past') assert.ok(p.z > -14, 'was there and is on the way back');
    }
  }
});

test('stopping is felt at once: by lifting the thumb, and with the thumb still pressing against a counter', () => {
  for (let shoes = 0; shoes <= UPGRADES.shoes.costs.length; shoes++) {
    const near1 = STATIONS.tree1.z, stop = 3 / playerSpeed(press(shoes));
    let S = press(shoes), p = player(S, 'p1', { x: -3.9, z: near1 + 3 });
    phone(S, p, stop, () => ({ x: 0, z: -1 }));
    assert.deepEqual(p.carry, []);
    phone(S, p, 0.17, () => null); // the last packet still said that somebody walks
    movePlayer(S, p.id, { ...pos(p), ry: 0, moving: true }); movePlayer(S, p.id, { ...pos(p), ry: 0, moving: false });
    const took = run(S, 0.15).find(e => e.e === 'pick');
    assert.equal(took?.src, 'tree1', `shoes ${shoes}`);
    // Straight or a little askew against the press: what it needs goes in, what it made comes out.
    for (const x of [0, 0.2]) {
      S = press(shoes); p = player(S, 'p1', { x: STATIONS.juicer.x, z: STATIONS.juicer.z + STATIONS.juicer.solid.d / 2 + PLAYER_RADIUS + 1 }); p.carry = ['orange']; run(S, 0);
      const wall = 1 / playerSpeed(S) / Math.hypot(1, x); let first;
      for (const e of phone(S, p, wall + 0.24, () => ({ x: x / Math.hypot(1, x), z: -1 / Math.hypot(1, x) }))) first ??= e.e;
      assert.equal(first, 'put', `shoes ${shoes}, ${x}`);
    }
  }
});

test('a thumb that passes the middle, and a connection that says nothing for a while, are no stop', () => {
  const S = press(0), p = player(S, 'p1', { x: -3.9, z: STATIONS.tree1.z });
  movePlayer(S, 'p1', { ...pos(p), ry: 0, moving: true });
  assert.deepEqual(handled(run(S, 3)), [], 'the last word was: walking');
  for (let i = 0; i < 40; i++) { movePlayer(S, 'p1', { x: p.x, z: p.z + (i % 2 ? 0.2 : -0.2), ry: 0, moving: i % 4 !== 0 }); assert.deepEqual(handled(run(S, dt)), []); }
  movePlayer(S, 'p1', { ...pos(p), ry: 0, moving: false });
  assert.deepEqual(handled(run(S, 0.2)), ['pick tree1']);
  // Walking on ends it at once.
  movePlayer(S, 'p1', { x: p.x, z: p.z - 0.1, ry: 0, moving: true });
  assert.deepEqual(handled(run(S, 1)), []);
});

test('serving guests and collecting coins still happen in passing', () => {
  const S = createState(); run(S, 6);
  const g = S.guests.find(g => g.st === 'wait'); g.want = { item: 'orange', qty: 1, got: 0 };
  const p = player(S, 'p1', { x: -7.4, z: 0.9 }); p.carry = ['orange']; S.piles.poolA = 9;
  const ev = phone(S, p, 3, (t, at) => at.x < -1.3 ? { x: 1, z: 0 } : { x: 0, z: -1 }, NETWORKS.bursts);
  assert.deepEqual(ev.filter(e => ['serve', 'collect'].includes(e.e)).map(e => e.e), ['serve', 'collect']);
});
