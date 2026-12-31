// What a save keeps of autumn (docs/SPEC.md, Places): benches and ovens, rooms that begin there, and the way back to the version before it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as sim from '../shared/sim.js';
import { COLORS, PLACES, PROTOCOL, TRIP_SECONDS } from '../shared/config.js';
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
assert.equal((await load('shared/config.js')).PLACES.autumn, undefined, 'really the version before');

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
  machines: { press: { in: 3, out: 2, p: 0.5 }, pot: { in: 1, out: 4, p: 0.25 } }, piles: { tubA: 5, tubB: 0, tableA: 88, tableB: 0 }, time: 700.5, done: false, ...KITCHEN,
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
async function comeIn(port, id) {
  const c = await connect(port); c.send({ t: 'join', v: PROTOCOL, id: 'player-ana', name: 'Ana', color: COLORS[0], room: id });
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

  srv = await home(t, oldServer, dataDir); S = await comeIn(srv.port, id); assert.deepEqual([S.place, S.open], ['spring', ['summer']]); await srv.close();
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
