// What a save keeps of autumn (docs/SPEC.md, Places): benches and ovens, rooms that begin there, and the way back to the version before it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as sim from '../shared/sim.js';
import { COLORS, PACE, PLACES, PROTOCOL, TRIP_SECONDS, feastNeeds } from '../shared/config.js';
import { createGameServer } from '../server/app.js';
import { connect, enter, find, post, readJson, start, tempDir, within } from './public-helpers.js';

const { addPlayer, createState, serialize, startTrip, step, view } = sim;
const dt = 1 / 24, json = (x) => JSON.parse(JSON.stringify(x)), { autumn } = PLACES, { benchA, oven } = autumn.stations;
const mu = 'pizzaMucarela', ma = 'pizzaMarguerita', rawMu = autumn.recipes[mu].raw, rawMa = autumn.recipes[ma].raw;
const allOf = (place, but) => Object.fromEntries(Object.keys(PLACES[place].unlocks).filter((id) => id !== but).map((id) => [id, true]));
function rngOf(x) { return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32; }

// The last version without autumn, as it is online: only in a folder that goes away again.
const root = fileURLToPath(new URL('..', import.meta.url));
await fs.mkdir(path.join(root, 'tests/out'), { recursive: true });
const oldDir = await fs.mkdtemp(path.join(root, 'tests/out/before-autumn-'));
after(() => fs.rm(oldDir, { recursive: true, force: true }));
execFileSync('tar', ['-x', '-C', oldDir], { input: execFileSync('git', ['archive', 'f819965', 'shared', 'server', 'client', 'vendor', 'package.json'], { cwd: root, maxBuffer: 2 ** 28, timeout: 30_000 }), timeout: 30_000 });
const load = (file) => import(pathToFileURL(path.join(oldDir, file)));
const old = await load('shared/sim.js'), { createGameServer: oldServer } = await load('server/app.js');
const { PROTOCOL: oldProtocol, PLACES: oldPlaces } = await load('shared/config.js');
assert.equal(oldPlaces.autumn, undefined, 'really the version before');

// Written by the code of f819965 after some play.
const WRITTEN = {
  middle: '{"wallet":373,"earned":11670,"unlocked":{"tree2":true,"poolB":true,"juicer":true,"tree3":true,"otter":true,"poolC":true,"eggs":true,"monkey1":true,"poolD":true},"pads":{"tree2":55,"poolB":75,"juicer":100,"tree3":190,"otter":225,"poolC":320,"eggs":440,"monkey1":600,"poolD":665},"upgrades":{"machines":1},"machines":{"juicer":{"in":1,"out":8,"p":0},"steamer":{"in":1,"out":8,"p":0}},"piles":{"poolA":0,"poolB":0,"poolC":0,"poolD":0},"time":40.49999999999988,"done":false}',
  atBeach: '{"wallet":373,"earned":26345,"unlocked":{"tree2":true,"poolB":true,"juicer":true,"tree3":true,"otter":true,"poolC":true,"eggs":true,"monkey1":true,"poolD":true,"tanuki1":true,"coop2":true,"melons":true,"monkey2":true,"tanuki2":true,"melon2":true,"statue":true},"pads":{"tree2":55,"poolB":75,"juicer":100,"tree3":190,"otter":225,"poolC":320,"eggs":440,"monkey1":600,"poolD":665,"tanuki1":860,"coop2":1040,"melons":1420,"monkey2":1915,"tanuki2":2410,"melon2":3030,"statue":4000},"upgrades":{"machines":1},"machines":{"juicer":{"in":1,"out":5,"p":0},"steamer":{"in":3,"out":6,"p":0.1846153846153864},"icebar":{"in":4,"out":5,"p":0.6266666666666637}},"piles":{"poolA":0,"poolB":0,"poolC":0,"poolD":0},"time":8.000000000000021,"done":true,"layouts":{"summer":"3.7"},"place":"summer","places":{"summer":{"wallet":1260,"earned":14260,"unlocked":{"palm2":true,"tideB":true,"vendor":true,"freezer":true,"palm3":true,"arara":true,"tideC":true,"mico":true},"pads":{"palm2":60,"tideB":100,"vendor":200,"freezer":340,"palm3":540,"arara":640,"tideC":1000,"mico":1480},"upgrades":{"machines":1},"machines":{"opener":{"in":1,"out":8,"p":0},"freezer":{"in":7,"out":8,"p":0}},"piles":{"tideA":0,"tideB":0,"tideC":0},"time":32.00000000000036,"done":false}}}',
  cameBack: '{"wallet":373,"earned":26345,"unlocked":{"tree2":true,"poolB":true,"juicer":true,"tree3":true,"otter":true,"poolC":true,"eggs":true,"monkey1":true,"poolD":true,"tanuki1":true,"coop2":true,"melons":true,"monkey2":true,"tanuki2":true,"melon2":true,"statue":true},"pads":{"tree2":55,"poolB":75,"juicer":100,"tree3":190,"otter":225,"poolC":320,"eggs":440,"monkey1":600,"poolD":665,"tanuki1":860,"coop2":1040,"melons":1420,"monkey2":1915,"tanuki2":2410,"melon2":3030,"statue":4000},"upgrades":{"machines":1},"machines":{"juicer":{"in":1,"out":5,"p":0},"steamer":{"in":1,"out":8,"p":0},"icebar":{"in":1,"out":8,"p":0}},"piles":{"poolA":0,"poolB":0,"poolC":0,"poolD":0},"time":13.999999999999936,"done":true,"layouts":{"summer":"3.7"},"places":{"summer":{"wallet":1260,"earned":14260,"unlocked":{"palm2":true,"tideB":true,"vendor":true,"freezer":true,"palm3":true,"arara":true,"tideC":true,"mico":true},"pads":{"palm2":60,"tideB":100,"vendor":200,"freezer":340,"palm3":540,"arara":640,"tideC":1000,"mico":1480},"upgrades":{"machines":1},"machines":{"opener":{"in":1,"out":8,"p":0},"freezer":{"in":7,"out":8,"p":0}},"piles":{"tideA":0,"tideB":0,"tideC":0},"time":39.99999999999991,"done":false}}}',
  begunAtBeach: '{"wallet":0,"earned":0,"unlocked":{},"pads":{},"upgrades":{},"machines":{},"piles":{"poolA":0},"time":0,"done":false,"open":["summer"],"layouts":{"summer":"2.11"},"place":"summer","places":{"summer":{"wallet":0,"earned":0,"unlocked":{},"pads":{},"upgrades":{},"machines":{"opener":{"in":0,"out":0,"p":0}},"piles":{"tideA":0},"time":20.00000000000002,"done":false}}}',
  fresh: '{"wallet":0,"earned":0,"unlocked":{},"pads":{},"upgrades":{},"machines":{},"piles":{"poolA":0},"time":0,"done":false}',
};

const add = (S, of = sim) => { of.addPlayer(S, { id: 'p1', name: 'Ana', color: COLORS[0] }); return S.players.p1; };
function go(S, to, of = sim, rng) { assert.equal(of.startTrip(S, 'p1', to), true, `to ${to}`); for (let i = 0; i < (TRIP_SECONDS + 1) * 24 && S.place !== to; i++) of.step(S, dt, rng); assert.equal(S.place, to); }
// A Taste-era kitchen: the later waiter and second bench are not open yet.
const KITCHEN = { benches: { benchA: { for: ma, has: ['tomate', 'massa'], out: null } }, ovens: { oven: { in: [rawMa, rawMu], out: [mu, ma, mu], p: 0.4375 } } };
const taste = Object.keys(autumn.unlocks).slice(0, Object.keys(autumn.unlocks).indexOf('cutia') + 1);
const tastePaid = Object.fromEntries(taste.map(id => [id, autumn.unlocks[id].cost]));
const FARM = {
  wallet: 77, earned: 9000, unlocked: Object.fromEntries(taste.map(id => [id, true])), pads: { ...tastePaid, forno: 120 }, upgrades: { basket: 1 },
  machines: { press: { in: 3, out: 2, p: 0.5 }, pot: { in: 1, out: 4, p: 0.25 } }, piles: { tubA: 5, tubB: 0, tableA: 88, tableB: 0 }, time: 700.5, done: false, ...KITCHEN, feasts: {},
};
const room = (farm = FARM, more = {}) => json({ ...serialize(createState()), open: ['summer', 'autumn'], place: 'autumn', places: { summer: JSON.parse(WRITTEN.atBeach).places.summer, autumn: farm }, ...more });
const kitchen = ({ benches, ovens }) => ({ benches, ovens });
const loaded = (benches, ovens) => json(kitchen(createState(room({ ...FARM, benches, ovens }))));
const bench = (entry) => loaded({ benchA: entry }).benches.benchA, baker = (entry) => loaded(undefined, { oven: entry }).ovens.oven;

// ---- Spring and the beach --------------------------------------------------------
test('saves of spring and the beach stay byte for byte what the version before wrote', () => {
  for (const [name, text] of Object.entries(WRITTEN)) {
    assert.equal(JSON.stringify(serialize(createState(JSON.parse(text)))), text, name);
    assert.equal(JSON.stringify(old.serialize(old.createState(JSON.parse(text)))), text, `${name}: the example is true`);
  }
  const odd = JSON.parse(WRITTEN.cameBack); odd.benches = odd.places.summer.benches = KITCHEN.benches; odd.places.summer.ovens = 7;
  assert.equal(JSON.stringify(serialize(createState(odd))), WRITTEN.cameBack, 'no kitchen where there is none');
});

test('and so do they after more play and journeys, step for step like the version before', () => {
  for (const [name, text] of Object.entries(WRITTEN)) {
    const [now, then] = [sim, old].map((of) => {
      const S = of.createState(JSON.parse(text)), rng = rngOf(5), seen = []; add(S, of);
      for (const to of [null, 'summer', 'spring', 'summer']) {
        if (to && to !== S.place && of.startTrip(S, 'p1', to)) for (let i = 0; i < 9 * 24; i++) of.step(S, dt, rng);
        for (let i = 0; i < 20 * 24; i++) of.step(S, dt, rng);
        seen.push(JSON.stringify(of.serialize(S)));
      }
      return seen;
    });
    assert.deepEqual(now, then, name);
  }
});

// ---- Benches and ovens ---------------------------------------------------------------
test('what is on benches and in ovens is in the save, loaded exactly and not shared with the state', () => {
  for (const benchNow of [KITCHEN.benches.benchA, { for: null, has: ['mussarela', 'massa'], out: null }, { for: null, has: [], out: rawMa }, { for: mu, has: ['massa'], out: null }, { for: null, has: [], out: null }]) {
    const save = room({ ...FARM, benches: { benchA: benchNow } }), S = createState(json(save));
    assert.equal(S.place, 'autumn'); assert.deepEqual(json(serialize(S)), save); assert.deepEqual(S.benches.benchA, benchNow);
  }
  const S = createState(room()), save = serialize(S), text = JSON.stringify(save);
  S.benches.benchA.has.push('mussarela'); S.ovens.oven.in.shift(); S.ovens.oven.out.pop();
  assert.equal(JSON.stringify(save), text, 'a save is a picture of one moment');
  const fresh = createState(room({})); assert.deepEqual(serialize(fresh).places.autumn.benches, {}); assert.deepEqual(serialize(fresh).places.autumn.ovens, {}, 'nothing there before it is opened');
  assert.deepEqual(loaded(), { benches: { benchA: { for: null, has: [], out: null } }, ovens: { oven: { in: [], out: [], p: 0 } } }, 'autumn saved before there was this');
});

test('a journey away and back, with a restart in the middle, brings everything back', () => {
  let S = createState(room()); const p = add(S); Object.assign(p, autumn.spawn);
  startTrip(S, 'p1', 'spring'); for (let i = 0; i < (TRIP_SECONDS + 1) * 24 && S.place === 'autumn'; i++) { var before = json(kitchen(S)); step(S, dt); }
  assert.deepEqual([S.place, S.benches, S.ovens], ['spring', undefined, undefined]);
  assert.deepEqual(before.benches, KITCHEN.benches, 'nobody stood there'); assert.deepEqual([before.ovens.oven.in.length + before.ovens.oven.out.length, before.ovens.oven.out.length], [5, 4], 'one more was baked meanwhile');
  assert.deepEqual(kitchen(json(serialize(S)).places.autumn), before);
  S = createState(json(serialize(S))); add(S); go(S, 'summer'); assert.equal('benches' in S || 'ovens' in S, false); go(S, 'autumn');
  // The arrival is the first moment of a step in which the oven goes on; it was full.
  assert.deepEqual(json(kitchen(S)), before);
});

test('a loaded kitchen goes on: the pizza is finished, the oven bakes on', () => {
  const S = createState(room()), p = add(S); S._arrival = Infinity;
  Object.assign(p, { x: benchA.x + benchA.solid.w / 2 + 0.6, z: benchA.z, _calmAt: 0, carry: ['mussarela'] });
  assert.ok(step(S, 0.1).some((e) => e.e === 'made' && e.item === rawMa)); assert.deepEqual(p.carry, [rawMa]);
  Object.assign(p, autumn.spawn); step(S, 2 * oven.time); assert.deepEqual(json(S.ovens.oven), { in: [rawMu], out: [mu, ma, mu, ma], p: 0 });
});

test('what makes no sense loses only itself', () => {
  const NAMES = ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', 'pizzaGigante', 'cruaGigante', 7, null, true, {}, [], ['massa'], [mu], [rawMu]];
  const empty = { for: null, has: [], out: null }, cold = { in: [], out: [], p: 0 };
  for (const odd of [...NAMES, undefined, 'x', NaN]) {
    const what = JSON.stringify(odd) ?? String(odd), noList = Array.isArray(odd) ? { 0: rawMu, 1: mu, length: 2 } : odd;
    assert.deepEqual(bench(odd), empty, what); assert.deepEqual(baker(odd), cold, what);
    assert.deepEqual(loaded(odd, KITCHEN.ovens), { benches: { benchA: empty }, ovens: KITCHEN.ovens }, what); assert.deepEqual(loaded(KITCHEN.benches, odd), { benches: KITCHEN.benches, ovens: { oven: cold } }, what);
    assert.deepEqual(bench({ for: odd, has: ['massa', 'mussarela'], out: null }), { for: null, has: ['massa', 'mussarela'], out: null }, what);
    assert.deepEqual(bench({ for: ma, has: ['tomate', odd, 'massa'], out: odd }), { for: ma, has: ['tomate', 'massa'], out: null }, what);
    assert.deepEqual(bench({ for: odd, has: noList, out: rawMu }), { ...empty, out: rawMu }, what);
    assert.deepEqual(baker({ in: [odd, rawMu, odd, rawMa], out: [ma, odd, mu], p: 0.5 }), { in: [rawMu, rawMa], out: [ma, mu], p: 0.5 }, what);
    assert.deepEqual(baker({ in: noList, out: [ma], p: 0.5 }), { in: [], out: [ma], p: 0 }, what); assert.deepEqual(baker({ in: [rawMa], out: noList, p: 0.5 }), { in: [rawMa], out: [], p: 0.5 }, what);
  }
  assert.deepEqual(bench({ for: mu, has: ['tomate', 'massa', 'massa', 'uva'], out: mu }), { for: mu, has: ['massa'], out: null }, 'not for this pizza, twice, no part, and baked already');
  assert.deepEqual(bench({ for: null, has: ['tomate', 'massa'], out: null }), { for: null, has: ['massa'], out: null }, 'only what all pizzas need');
  assert.deepEqual(baker({ in: [mu, rawMu], out: [rawMa, ma], p: 0 }), { in: [rawMu], out: [ma], p: 0 }, 'on the wrong side');
  for (const [p, is] of [[-1, 0], [7, 1], ['0.5', 0], [null, 0], [1e999, 0], [{}, 0], [undefined, 0]]) assert.equal(baker({ in: [rawMu], out: [], p }).p, is, String(p));
  const long = (...items) => Array.from({ length: 200_000 }, (_, i) => items[i % items.length]), at = Date.now();
  assert.deepEqual(baker({ in: long('x', rawMu, rawMa), out: long(ma, 7), p: 0.5 }), { in: [rawMu, rawMa, rawMu, rawMa], out: [ma, ma, ma, ma], p: 0.5 });
  assert.deepEqual(bench({ for: ma, has: long('uva', 'tomate', 'massa'), out: null }), { for: ma, has: ['tomate', 'massa'], out: null }); assert.ok(Date.now() - at < 5000);
  const evil = JSON.parse(`{"benches": {"__proto__": {"for": "${mu}"}, "constructor": {}, "oven": {}, "benchB": {"has": ["massa"]}, "benchA": {"__proto__": {"out": "${rawMu}"}, "has": ["massa"]}}, "ovens": {"__proto__": {"in": ["${rawMu}"]}, "benchA": {"in": ["${rawMu}"]}}}`);
  assert.deepEqual(loaded(evil.benches, evil.ovens), { benches: { benchA: { for: null, has: ['massa'], out: null } }, ovens: { oven: cold } });
  assert.deepEqual([{}.for, {}.in, {}.out], [undefined, undefined, undefined]);
});

test('no bench is loaded that nobody could go on with', () => {
  assert.deepEqual(bench({ for: mu, has: ['mussarela', 'massa'], out: null }), { for: null, has: [], out: rawMu });
  assert.deepEqual(bench({ for: ma, has: ['tomate', 'mussarela', 'massa'], out: null }), { for: null, has: [], out: rawMa });
  assert.deepEqual(bench({ for: ma, has: ['tomate', 'mussarela', 'massa'], out: rawMu }), { for: ma, has: ['tomate', 'mussarela'], out: rawMu }, 'nearly everything stays');
});

test('closed stations are left out; coins, unlocks and machines never depend on the kitchen', () => {
  const young = { ...FARM, unlocked: { vine2: true }, pads: { vine2: autumn.unlocks.vine2.cost }, piles: { tubA: 5 }, upgrades: {} };
  const S = createState(room(young)); assert.deepEqual([S.benches, S.ovens], [{}, {}]);
  const rest = ({ benches, ovens, ...more }) => more, good = rest(json(serialize(createState(room())).places.autumn));
  assert.deepEqual(good, rest(FARM));
  for (const [benches, ovens] of [[7, 'x'], [null, []], [{ benchA: 7 }, { oven: [rawMu] }], [{}, {}], [undefined, undefined]]) assert.deepEqual(rest(json(serialize(createState(room({ ...FARM, benches, ovens }))).places.autumn)), good);
});

// ---- The giant pizza ---------------------------------------------------------------
const { festa } = autumn.stations, { cart } = festa, pause = festa.pause / PACE, giant = 'pizzaGigante';
const upTo = (last) => { const ids = Object.keys(autumn.unlocks), list = ids.slice(0, ids.indexOf(last) + 1); return { unlocked: Object.fromEntries(list.map(id => [id, true])), pads: Object.fromEntries(list.map(id => [id, autumn.unlocks[id].cost])) }; };
const PARTY = { ...FARM, ...upTo('festa'), piles: { ...FARM.piles, festa: 0 } };
const three = { massa: 3, mussarela: 3, tomate: 3 }, some = { massa: 2, tomate: 3 }, fresh = { st: 'away', need: {}, has: {}, x: cart.start, p: 0, left: 5 };
const withFeast = (feast, more) => createState(room({ ...PARTY, ...more, feasts: { festa: feast } }));
const cartOf = (feast, more) => json(withFeast(feast, more).feasts.festa);
const party = (S) => S.guests.filter((g) => g.pool === 'festa'), coins = (S) => S.wallet + Object.values(S.piles).reduce((a, b) => a + b, 0);
// One player who does whatever the cart waits for; returns the events until done() holds.
function serveFeast(S, done, each = () => {}, rng = rngOf(9)) {
  const p = S.players.p1 ?? add(S), events = [];
  for (let i = 0; !done(events); i++) {
    assert.ok(i < 200 * 24, `nobody could go on: ${JSON.stringify(S.feasts.festa)}`);
    const f = S.feasts.festa; Object.assign(p, { x: f.x, z: cart.z, moving: false, _calmAt: 0, _played: S.time, carry: feastNeeds(S, 'festa').slice(0, 1).map(([part]) => part) });
    events.push(...step(S, dt, rng)); each(S);
  }
  return events;
}
const paidOnce = (events) => events.some((e) => e.e === 'feast');

test('an order in progress comes back exactly where it was, its guests come again and sit down, and it is paid once', () => {
  for (const feast of [
    { st: 'order', need: three, has: {}, x: cart.start, p: 0, left: 0 }, { st: 'order', need: three, has: some, x: cart.start, p: 0, left: 0 },
    { st: 'toOven', need: three, has: three, x: -3.123456789, p: 0, left: 0 }, { st: 'toOven', need: three, has: three, x: cart.start, p: 0, left: 0 },
    { st: 'bake', need: three, has: three, x: cart.oven, p: 0.4321, left: 0 }, { st: 'toTable', need: three, has: three, x: cart.oven, p: 1, left: 0 }, { st: 'toTable', need: three, has: three, x: 2.5, p: 1, left: 0 }]) {
    const save = room({ ...PARTY, feasts: { festa: feast } }), S = createState(json(save)), what = JSON.stringify(feast);
    assert.deepEqual(json(serialize(S)), save, what); assert.deepEqual(json(serialize(createState(json(serialize(S))))), save, 'and once more');
    const [party0, bells] = [party(S).length, step(S, dt, rngOf(1)).filter((e) => e.e === 'bell').length]; assert.deepEqual([party0, bells], [0, 0], 'no second bell');
    const guests = party(S); assert.equal(guests.length, 6); assert.deepEqual(guests.map((g) => g.seat), [0, 1, 2, 3, 4, 5]); assert.ok(guests.every((g) => g.st === 'walk' && g.group === guests[0].id && g.z > 13), what);
    assert.equal(new Set(S.guests.map((g) => g.id)).size, S.guests.length);
    step(S, 15, rngOf(2)); assert.equal(party(S).length, 6, 'only six'); assert.deepEqual(guests[0].want, { item: giant, qty: 1, got: 0 }); assert.ok(guests.slice(1).every((g) => g.st === 'sit' && !g.want));
    const T = createState(json(save)), before = coins(T), events = serveFeast(T, () => T.feasts.festa.st === 'away'); assert.equal(events.filter((e) => e.e === 'feast').length, 1, what); assert.ok(coins(T) + Object.values(T.pads).reduce((a, b) => a + b, 0) > before);
    assert.equal(events.filter((e) => e.e === 'put' && e.to === 'festa').length, feast.st === 'order' ? 9 - Object.values(feast.has).reduce((a, b) => a + b, 0) : 0, 'only what was missing');
  }
  const S = withFeast({ st: 'order', need: three, has: some, x: cart.start, p: 0, left: 0 }), save = serialize(S), text = JSON.stringify(save);
  S.feasts.festa.has.massa = 3; S.feasts.festa.need.massa = 1; S.feasts.festa.x = 0; assert.equal(JSON.stringify(save), text, 'a save is a picture of one moment');
  const last = withFeast({ st: 'away', need: {}, has: {}, x: 3.25, p: 0, left: 33.5 }); assert.deepEqual(json(last.feasts.festa), { st: 'away', need: {}, has: {}, x: 3.25, p: 0, left: 33.5 }); step(last, 5, rngOf(1)); assert.equal(party(last).length, 0);
});

test('whenever the server stops during a feast, the coins are paid exactly once: never twice, never lost', () => {
  const S = withFeast({ ...fresh, left: 0 }, { piles: { tubA: 0, tubB: 0, tableA: 0, tableB: 0, festa: 0 } }), saves = []; S.helpers = []; S._arrival = Infinity;
  const events = serveFeast(S, () => S.feasts.festa.st === 'away' && saves.length > 9, () => saves.push([S.feasts.festa.st, party(S)[0]?.st, S.earned, json(serialize(S))]));
  const { amount } = events.find((e) => e.e === 'feast'), start = saves[0][2], unpaid = new Set();
  for (const [st, leader, earned, save] of saves) {
    const T = createState(json(save)), f = T.feasts.festa, paid = earned > start; assert.equal(T.earned, earned); assert.equal(coins(T), coins(save.places.autumn));
    assert.equal(f.st === 'away', paid, `${st} with a leader who is ${leader}`); if (paid) { assert.equal(T.earned - start, amount); assert.ok(f.left > 0); assert.deepEqual([f.need, f.has], [{}, {}]); }
    if (st === 'eat' && !paid) { unpaid.add(leader); assert.deepEqual([f.st, f.x, f.has], ['toTable', cart.table, three]); }
  }
  assert.ok(unpaid.has('wait'), 'also the moment between the arrival and the coins');
  for (const [i, [, , earned, save]] of saves.entries()) if (i % 40 === 0 || save.places.autumn.feasts.festa.x === cart.table && i % 5 === 0) {
    const T = createState(json(save)); T.helpers = []; T._arrival = Infinity; const again = serveFeast(T, () => T.feasts.festa.st === 'away');
    assert.equal(again.filter((e) => e.e === 'feast').length, earned > start ? 0 : 1, `stopped after ${i} steps`);
  }
  // The cart is at the table before the last guests are: nobody paid yet.
  const early = withFeast({ st: 'toTable', need: three, has: three, x: cart.table - 0.01, p: 1, left: 0 }); early._arrival = Infinity; serveFeast(early, () => early.feasts.festa.st === 'eat');
  assert.equal(party(early)[0].st, 'walk'); assert.equal(createState(json(serialize(early))).feasts.festa.st, 'toTable'); assert.ok(paidOnce(serveFeast(early, paidOnce)));
});

test('an order survives journeys and a restart on the way', () => {
  let S = withFeast({ st: 'order', need: three, has: some, x: cart.start, p: 0, left: 0 }); add(S); go(S, 'spring', sim, rngOf(3)); assert.equal('feasts' in S, false);
  const kept = json(serialize(S)).places.autumn.feasts; assert.deepEqual(kept.festa.has, some);
  S = createState(json(serialize(S))); add(S); go(S, 'summer', sim, rngOf(3)); assert.equal('feasts' in S, false); assert.equal('feasts' in serialize(S).places.summer, false); go(S, 'autumn', sim, rngOf(3));
  assert.deepEqual(json(S.feasts), kept); assert.equal(party(S).length, 6); assert.ok(paidOnce(serveFeast(S, paidOnce)));
});

test('what makes no sense in a feast loses only itself, and somebody can always go on', () => {
  const NAMES = ['constructor', '__proto__', 'toString', '', 'sing', 'eat ', 7, null, true, {}, [], ['order'], NaN, undefined, 1e999, -1, 'x'], order = { st: 'order', need: three, has: some, x: cart.start, p: 0, left: 0 };
  const rest = ({ feasts, ...more }) => more, good = rest(json(serialize(createState(room(PARTY))).places.autumn)), rolling = { ...order, st: 'toOven', has: three, x: -3 };
  for (const odd of NAMES) {
    const what = JSON.stringify(odd) ?? String(odd), is = (feast, expected) => { const S = withFeast(feast); assert.deepEqual(json(S.feasts.festa), expected, `${what}: ${JSON.stringify(feast)}`); assert.deepEqual(rest(json(serialize(S)).places.autumn), good, what); S.helpers = []; assert.ok(paidOnce(serveFeast(S, paidOnce)), what); };
    const number = typeof odd === 'number' && Number.isFinite(odd);
    is(odd, fresh); assert.deepEqual(json(createState(room({ ...PARTY, feasts: odd })).feasts), { festa: fresh }, what);
    is({ ...order, st: odd }, order); is({ st: odd }, fresh);
    is({ ...order, need: odd }, order); is({ ...rolling, need: odd }, rolling);
    is({ ...order, has: odd }, { ...order, has: {} }); is({ ...rolling, has: odd }, rolling);
    is({ ...order, need: { ...three, massa: odd } }, odd === 7 ? order : { ...order, need: { mussarela: 3, tomate: 3 }, has: { tomate: 3 } });
    is({ ...order, has: { ...some, massa: odd } }, { ...order, has: odd === 7 ? { massa: 3, tomate: 3 } : { tomate: 3 } });
    is({ ...order, need: { ...three, [String(odd)]: 2 }, has: { ...some, [String(odd)]: 2 } }, order);
    is({ ...order, x: odd }, order); is({ ...rolling, x: odd }, { ...rolling, x: odd === -1 ? -1 : cart.start });
    is({ ...rolling, st: 'toTable', x: odd, p: odd }, { ...rolling, st: 'toTable', x: odd === -1 ? -1 : cart.oven, p: 1 });
    is({ ...rolling, st: 'bake', x: odd, p: odd }, { ...rolling, st: 'bake', x: cart.oven, p: odd === 7 ? 1 : 0 });
    is({ ...fresh, left: odd, x: odd }, { ...fresh, x: odd === -1 ? -1 : cart.start, left: number ? Math.max(0, odd) : 5 });
    is({ ...fresh, st: 'eat', need: odd, has: odd, x: odd, p: odd, left: odd }, { ...fresh, x: odd === -1 ? -1 : cart.start, left: pause });
  }
  assert.deepEqual(cartOf({ ...order, need: { massa: 1e9, tomate: 2.7, uva: 3, banana: 2 }, has: { massa: 1e9, tomate: 2.7, uva: 3, banana: 1 } }), { ...order, need: { massa: 3, tomate: 2 }, has: { massa: 3, tomate: 2 } }, 'no source of bananas is open, grapes are no part');
  for (const x of [cart.oven - 0.01, cart.table + 0.01, 1e9]) for (const [st, at] of [['toOven', cart.start], ['toTable', cart.oven], ['bake', cart.oven], ['order', cart.start]]) assert.equal(cartOf({ ...rolling, st, x }).x, at);
  assert.equal(cartOf({ ...fresh, left: 1e9 }).left, pause);
  const evil = JSON.parse('{"__proto__": {"st": "toTable"}, "benchA": {"st": "order"}, "festa": {"__proto__": {"st": "eat"}, "need": {"__proto__": {"massa": 3}}}}');
  assert.deepEqual(json(createState(room({ ...PARTY, feasts: evil })).feasts), { festa: fresh }); assert.equal({}.st, undefined);
  for (const feasts of [undefined, {}, { festa: rolling }]) assert.deepEqual(json(serialize(createState(room({ ...FARM, feasts }))).places.autumn.feasts), {}, 'no table, no cart');
  const six = { massa: 2, mussarela: 2, tomate: 2, banana: 2, calabresa: 2, cebola: 2 }, whole = { ...PARTY, ...upTo('luzes') };
  assert.deepEqual(cartOf({ ...order, need: six, has: { cebola: 1 } }, whole), { ...order, need: six, has: { cebola: 1 } }); assert.deepEqual(cartOf(order, whole), order, 'what was ordered before the bananas came stays');
});

test('coins on the long table are kept and count as earned like all others', () => {
  const S = createState(room({ ...PARTY, earned: 0, piles: { ...FARM.piles, festa: 1234 } })), sum = Object.values(PARTY.pads).reduce((a, b) => a + b, 0) + autumn.upgrades.basket.costs[0];
  assert.equal(S.piles.festa, 1234); assert.equal(S.earned, sum + PARTY.wallet + 5 + 88 + 1234); assert.equal(json(serialize(S)).places.autumn.piles.festa, 1234);
  for (const [festa, is] of [[-5, 0], ['9', 0], [2.9, 2], [null, 0]]) assert.equal(createState(room({ ...PARTY, piles: { festa } })).piles.festa, is);
  assert.equal('festa' in createState(room({ ...FARM, piles: { festa: 50 } })).piles, false);
  const p = add(S); go(S, 'spring'); assert.equal(serialize(S).places.autumn.piles.festa, 1234); go(S, 'autumn'); Object.assign(p, festa.pile); assert.ok(step(S, dt).some((e) => e.e === 'collect' && e.amount === 1234));
});

// ---- Rooms that begin in autumn ------------------------------------------------------
test('a room may begin in autumn: spring and the beach are open too, and the save alone or the room alone is enough', () => {
  const S = createState(undefined, 'autumn'); add(S);
  assert.deepEqual([S.place, S.doneIn, view(S).open, S.wallet], ['autumn', [], ['summer', 'autumn'], 0]);
  const save = json(serialize(S)), { open, place, places, ...top } = save;
  assert.deepEqual([open, place, Object.keys(places)], [['summer', 'autumn'], 'autumn', ['autumn']]);
  assert.equal(JSON.stringify(top), WRITTEN.fresh, 'the top is a whole spring nobody has touched');
  const { open: _, ...without } = save;
  for (const T of [createState(json(save)), createState(json(save), 'autumn'), createState(json(without), 'autumn'), createState({ ...json(save), open: ['autumn'] })]) {
    assert.deepEqual(json(serialize(T)), save); add(T);
    for (const to of ['summer', 'spring', 'autumn', 'spring', 'summer', 'autumn']) go(T, to);
    assert.deepEqual([T.doneIn, view(T).open], [[], ['summer', 'autumn']]);
  }
});

test('in all other rooms autumn opens only when the beach is finished', () => {
  const beach = (but) => ({ unlocked: allOf('summer', but) });
  const places = (but) => ({ summer: beach(but), autumn: FARM });
  for (const [saved, begins, open] of [[undefined, 'spring', []], [undefined, 'summer', ['summer']], [{ unlocked: allOf('spring'), places: places('castle') }, 'spring', []], [{ open: ['summer'], places: places('castle') }, 'summer', ['summer']],
    ...['autumn', { 0: 'autumn', length: 1 }, [['autumn']], ['Autumn', '__proto__', null]].map((odd) => [{ open: odd, places: places('castle') }, 'spring', []])]) {
    const S = createState(saved && json({ ...saved, place: 'autumn' }), begins); add(S);
    assert.notEqual(S.place, 'autumn'); assert.deepEqual(view(S).open, open); assert.equal(startTrip(S, 'p1', 'autumn'), false);
    if (saved) assert.deepEqual(json(serialize(S)).places.autumn, FARM, 'it waits there untouched');
  }
  const S = createState(json({ unlocked: allOf('spring'), places: places() })); add(S); assert.deepEqual([S.doneIn, view(S).open], [['spring', 'summer'], []]);
  go(S, 'autumn'); assert.equal('open' in serialize(S), false); assert.deepEqual(S.benches, KITCHEN.benches);
});

// ---- The version before ----------------------------------------------------------------
test('the version before gives feasts and a layout drawn later back unharmed, and never writes anything else for rooms without autumn', () => {
  const finished = json({ unlocked: allOf('spring'), layouts: { summer: '3.7' }, places: { summer: { unlocked: allOf('summer') } } });
  let S = createState(json(finished), 'spring', { summer: '3.7' }); add(S); go(S, 'autumn', sim, rngOf(4)); const { layouts } = S; assert.match(layouts.autumn, /^\d+\.\d+$/);
  const save = json(serialize(S)); Object.assign(save.places.autumn, json({ ...PARTY, piles: { ...PARTY.piles, festa: 1234 }, feasts: { festa: { st: 'toOven', need: three, has: three, x: -3.25, p: 0, left: 0 } } }));
  const O = old.createState(json(save), 'spring', { summer: '3.7' }); add(O, old); assert.equal(O.place, 'spring'); go(O, 'summer', old, rngOf(3)); go(O, 'spring', old, rngOf(3));
  const wrote = json(old.serialize(old.createState(json(old.serialize(O)), 'spring', { summer: '3.7' }))); assert.equal(JSON.stringify(wrote.places.autumn), JSON.stringify(save.places.autumn)); assert.deepEqual(wrote.layouts, layouts);
  S = createState(wrote, 'spring', { summer: '3.7' }); add(S); go(S, 'autumn', sim, rngOf(99)); assert.deepEqual(S.layouts, layouts); assert.deepEqual([S.feasts.festa.st, S.feasts.festa.x, S.feasts.festa.has, S.piles.festa], ['toOven', -3.25, three, 1234]);
});

test('the version before keeps autumn untouched, plays on elsewhere and gives it back', () => {
  for (const [name, save] of Object.entries({ inAutumn: room(), inSpring: room(FARM, { place: undefined }), atBeach: room(FARM, { place: 'summer' }), earned: json({ unlocked: allOf('spring'), place: 'autumn', places: { summer: { unlocked: allOf('summer') }, autumn: FARM } }) })) {
    let S = old.createState(json(save)); add(S, old);
    assert.equal(S.place, name === 'atBeach' ? 'summer' : 'spring', `${name}: it knows no autumn`); assert.equal(old.startTrip(S, 'p1', 'autumn'), false);
    for (const to of name === 'atBeach' ? ['spring', 'summer', 'spring'] : ['summer', 'spring']) go(S, to, old, rngOf(3));
    S.wallet += 40; S.earned += 40;
    const wrote = json(old.serialize(old.createState(json(old.serialize(S))))); // and once more through a restart
    assert.equal(JSON.stringify(wrote.places.autumn), JSON.stringify(save.places.autumn), name); assert.deepEqual(wrote.open, save.open, name);
    S = createState(wrote); add(S); assert.deepEqual([S.place, S.wallet], ['spring', wrote.wallet], `${name}: where it stood is all that was forgotten`);
    go(S, 'autumn'); const { ovens: { oven: { p, ...pizzas } }, ...now } = json(serialize(S)).places.autumn;
    assert.deepEqual([now.wallet, now.unlocked, now.pads, now.upgrades, now.benches], [FARM.wallet, FARM.unlocked, FARM.pads, FARM.upgrades, FARM.benches]); assert.deepEqual(pizzas, { in: [rawMa, rawMu], out: [mu, ma, mu] });
  }
});

// ---- On the disk ---------------------------------------------------------------------
async function home(t, make, dataDir) { const srv = await make({ port: 0, host: '127.0.0.1', dataDir, sim: make === oldServer ? old : sim, logger: () => {} }); const close = () => within(srv.close(), 5000, 'close'); t.after(() => close().catch(() => {})); return { port: srv.port, close }; }
async function comeIn(port, id, v = PROTOCOL) {
  const c = await connect(port); c.send({ t: 'join', v, id: 'player-ana', name: 'Ana', color: COLORS[0], room: id });
  const m = await c.until((m) => ['welcome', 'err'].includes(m.t), 'welcome'); assert.equal(m.t, 'welcome', JSON.stringify(m)); return m.S;
}

test('home: a room begun in autumn survives a restart, and a time with the version before; room.json or the save alone is enough', async (t) => {
  const dataDir = await tempDir(), at = (id, file) => path.join(dataDir, 'rooms', id, file);
  let srv = await home(t, createGameServer, dataDir);
  const res = await post(srv.port, '/api/rooms', { name: 'Fazenda', code: null, place: 'autumn' }), { id } = res.json; assert.equal(res.status, 201);
  const made = await fs.readFile(at(id, 'room.json'), 'utf8'); assert.equal(JSON.parse(made).place, 'autumn');
  let S = await comeIn(srv.port, id); assert.deepEqual([S.place, S.open, S.doneIn], ['autumn', ['summer', 'autumn'], []]); await srv.close();
  // Somebody has built a kitchen there.
  const save = await readJson(at(id, 'save.json')); assert.equal(save.state.place, 'autumn'); save.state.places.autumn = json(FARM); await fs.writeFile(at(id, 'save.json'), JSON.stringify(save));
  srv = await home(t, createGameServer, dataDir); S = await comeIn(srv.port, id); assert.deepEqual([S.place, S.benches], ['autumn', FARM.benches]); await srv.close();
  const kept = (await readJson(at(id, 'save.json'))).state.places.autumn; assert.deepEqual([kept.benches, kept.ovens.oven.in.length + kept.ovens.oven.out.length], [FARM.benches, 5]);

  srv = await home(t, oldServer, dataDir); S = await comeIn(srv.port, id, oldProtocol); assert.deepEqual([S.place, S.open], ['spring', ['summer']]); await srv.close();
  const wrote = (await readJson(at(id, 'save.json'))).state; assert.equal(wrote.place, undefined); assert.deepEqual([wrote.places.autumn, wrote.open], [kept, ['summer', 'autumn']]);
  assert.equal(await fs.readFile(at(id, 'room.json'), 'utf8'), made, 'the version before leaves room.json alone');

  // Without `open` in the save, and without `place` in the room.json: each alone is enough.
  const { open, ...without } = wrote, put = async (other, place, state) => { await fs.mkdir(path.dirname(at(other, 'x')), { recursive: true }); await fs.writeFile(at(other, 'room.json'), JSON.stringify({ version: 1, id: other, name: other, code: null, madeAt: 1, ...(place && { place }) })); await fs.writeFile(at(other, 'save.json'), JSON.stringify({ version: 1, savedAt: 1, emptySince: 1, state })); };
  await put('roomonly', 'autumn', { ...without, place: 'autumn' }); await put('saveonly', null, { ...wrote, place: 'autumn' }); await put('notopen0', null, { ...without, place: 'autumn' });
  srv = await home(t, createGameServer, dataDir);
  for (const [other, place, list] of [[id, 'spring', open], ['roomonly', 'autumn', open], ['saveonly', 'autumn', open], ['notopen0', 'spring', []]]) { S = await comeIn(srv.port, other); assert.deepEqual([S.place, S.open], [place, list], other); }
});

test('public: a room begun in autumn is found there, also after it was let go and after a restart; the owner reads its name', async (t) => {
  const first = await start(t, { sim }), res = await post(first.port, '/api/rooms', { name: (await import('../shared/names.js')).ROOM_NAMES[0], place: 'autumn' }), { id } = res.json; assert.equal(res.status, 201);
  const ana = await enter(first.port, 'player-ana', id); assert.deepEqual([ana.msg.S.place, ana.msg.S.open], ['autumn', ['summer', 'autumn']]);
  await within(first.srv.close(), 5000, 'close');
  const second = await start(t, { dataDir: first.dataDir, sim }); assert.deepEqual((await find(second.port, id)).map(({ place }) => place), ['autumn']);
  const page = await fs.readFile(path.join(root, 'server/admin-page.js'), 'utf8'), names = page.match(/const place = \{([^}]*)\}/)[1];
  for (const place in PLACES) assert.ok(names.includes(`${place}: '${PLACES[place].name} · '`), place);
});
