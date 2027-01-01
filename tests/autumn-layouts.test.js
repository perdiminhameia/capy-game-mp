import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LATE_LAYOUTS, LAYOUTS, PAD_RADIUS, PLACES, PLAYER_RADIUS, TRIP_SECONDS, placeOf } from '../shared/config.js';
import { distanceTo, resolve } from '../shared/move.js';
import { addPlayer, createState, serialize, startTrip, step, view } from '../shared/sim.js';
import { play } from '../scripts/balance.mjs';

const { autumn } = PLACES, parts = LAYOUTS.autumn, dt = 1 / 24, eps = 1e-8;
const names = [
  ['vine1', 'vine2', 'press', 'araucaria1', 'araucaria2', 'pot', 'dough', 'dairy', 'tomatoes', 'benchA', 'tableB', 'tubC', 'tableC'],
  ['tubA', 'tubB', 'tableA', 'bananas', 'smokehouse', 'onions', 'dairy2', 'benchB'],
];
const all = parts[0].flatMap((_, i) => parts[1].map((_, j) => `${i}.${j}`));
const at = layout => placeOf({ place: 'autumn', layouts: { autumn: layout } });
const open = Object.fromEntries(Object.keys(autumn.unlocks).map(id => [id, true]));
const room = (autumnLayout, unlocked = open) => createState({ open: ['autumn'], place: 'autumn', layouts: { autumn: autumnLayout }, places: { autumn: { unlocked } } });
const { stations: base } = autumn;
const fixedPads = ['gralha', 'cutia', 'cutia2', 'gamba', 'gamba2', 'burrinho', 'forno'];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const box = ({ x, z, solid: { w = 0, d = 0 } = {} }) => ({ l: x - w / 2, r: x + w / 2, b: z - d / 2, f: z + d / 2 });
const gap = (a, b) => Math.hypot(Math.max(0, a.l - b.r, b.l - a.r), Math.max(0, a.b - b.f, b.b - a.f));
const overlaps = (a, b) => a.l < b.r && b.l < a.r && a.b < b.f && b.b < a.f;
const counter = s => ['source', 'machine', 'bench', 'oven'].includes(s.type);
const clear = PLAYER_RADIUS + 0.04;
const circuit = s => [s.dough, s.dairy, s.tomatoes, s.benchA, s.oven].reduce((n, q, i, a) => n + (i ? far(q, a[i - 1]) : 0), 0);
const { stations: _, unlocks: __, ...unchanged } = autumn;
test('each part has ten distinct entries plus the original, moving only its own stations and the lights pad', () => {
  assert.equal(parts.length, 2);
  assert.ok(all.length >= 100, `${all.length} combinations`);
  assert.deepEqual(at('0.0'), autumn);
  assert.equal(at('999.0'), autumn);
  for (const [p, list] of parts.entries()) {
    assert.ok(list.length >= 11); assert.deepEqual(list[0], {});
    for (let i = 1; i < list.length; i++) {
      const entry = list[i], layout = p === 0 ? `${i}.0` : `0.${i}`, { stations } = at(layout);
      assert.deepEqual(Object.keys(entry).sort(), [...names[p], ...(p === 1 ? ['pads'] : [])].sort(), layout);
      if (p === 1) assert.deepEqual(Object.keys(entry.pads), ['luzes']);
      for (const id of names[p]) {
        const s = stations[id], b = box(s);
        assert.ok(p === 0 ? Math.max(b.f, s.pile?.z ?? -Infinity) < -4 : Math.min(b.b, s.pile?.z ?? Infinity) > 1.5, `${layout}: ${id} in its part`);
        assert.equal(entry[id].length, base[id].pile ? 4 : 2, `${layout}: coordinates of ${id}`);
        assert.ok(entry[id].every(Number.isFinite), `${layout}: finite coordinates`);
      }
      for (let j = 0; j < i; j++) {
        const other = at(p === 0 ? `${j}.0` : `0.${j}`).stations;
        assert.ok(names[p].filter(id => far(stations[id], other[id]) > 3).length >= 4, `part ${p}: ${i} and ${j}`);
      }
    }
  }
  for (const layout of all) {
    const { stations, unlocks, ...rest } = at(layout);
    assert.deepEqual(rest, unchanged);
    assert.equal(at(layout), at(layout), 'arranged once');
    for (const [id, s] of Object.entries(stations)) {
      const { x, z, pile, ...what } = s, { x: x0, z: z0, pile: pile0, ...was } = base[id];
      assert.deepEqual(what, was, id); assert.equal(!!pile, !!pile0, id);
      const p = names.findIndex(group => group.includes(id)), i = Number(layout.split('.')[p]);
      if (p === -1 || i === 0) assert.deepEqual([x, z, pile], [x0, z0, pile0], id);
      else assert.deepEqual([x, z, ...(pile ? [pile.x, pile.z] : [])], parts[p][i][id], id);
    }
    for (const [id, { pad, ...what }] of Object.entries(unlocks)) {
      const { pad: initial, ...was } = autumn.unlocks[id]; assert.deepEqual(what, was, id);
      if (fixedPads.includes(id)) assert.deepEqual(pad, initial, id);
      else if (id === 'luzes') {
        const coordinates = parts[1][Number(layout.split('.')[1])].pads?.luzes;
        assert.deepEqual([pad.x, pad.z], coordinates ?? [initial.x, initial.z], id);
      } else assert.ok(Object.values(stations).some(s => s.unlock === id && far(s, pad) < eps), `${layout}: ${id} pad`);
    }
  }
});

test('every combination has a clear cart lane and gate, free coins and pads, and short kitchen trips', () => {
  for (const layout of all) {
    const { stations, unlocks, spawn, world, gate } = at(layout), entries = Object.entries(stations), marks = [['spawn', spawn, clear]];
    for (const id of [...fixedPads, 'luzes']) marks.push([id, unlocks[id].pad, 0.7]);
    const { cart } = stations.festa, lane = { l: cart.oven, r: cart.table, b: cart.z, f: cart.z };
    const puller = { ...lane, b: cart.z - 1, f: cart.z + 1 }, approach = { l: gate.x - 1, r: gate.x + 1, b: 6.8, f: world.maxZ };
    const inside = (p, margin) => Math.min(p.x - world.minX, world.maxX - p.x, p.z - world.minZ, world.maxZ - p.z) >= margin - eps;
    for (const [i, [id, s]] of entries.entries()) {
      const b = box(s), m = `${layout}: ${id}`;
      assert.ok(gap(b, lane) >= 1.5 - eps, `${m} in the cart lane`);
      assert.ok(!overlaps(b, puller), `${m} in the puller's way`);
      assert.ok(!overlaps(b, approach), `${m} in the gate's approach`);
      for (const d of [b.l - world.minX, world.maxX - b.r, b.b - world.minZ, world.maxZ - b.f]) assert.ok(d >= 1 - eps || d >= -eps && d <= 0.31 + eps, `${m} fence gap ${d}`);
      if (s.unlock && far(s, unlocks[s.unlock].pad) < eps) assert.ok(b.b - world.minZ >= 1 - eps && world.maxZ - b.f >= 1 - eps, `${m}: room to step off the new station`);
      for (const [other, t] of entries.slice(i + 1)) {
        const minimum = counter(s) && counter(t) && (!s.item || s.item !== t.item) ? s.reach + t.reach : 1;
        assert.ok(gap(b, box(t)) >= minimum - eps, `${m} and ${other}`);
      }
      const [w, d] = s.model === 'longTable' ? [3.8, 3.4] : ['araucaria', 'bananaTree', 'smokehouse'].includes(s.model) ? [1.6, 4.2] : [0, 0];
      for (const [other, t] of entries) if (['machine', 'bench', 'oven'].includes(t.type)) assert.ok(!(Math.abs(s.x - t.x) < w && s.z > t.z && s.z - t.z < d), `${layout}: ${other} behind ${id}`);
      for (const [name, p, margin] of marks) {
        assert.ok(gap(b, box(p)) >= (name === 'spawn' && counter(s) ? s.reach + 0.01 : margin) - eps, `${m} and ${name}`);
        assert.ok(inside(p, margin), `${layout}: ${name} by the fence`);
      }
      if (!s.pile) continue;
      const coins = box(s.pile);
      assert.ok(inside(s.pile, clear) && gap(b, coins) < 1.3, `${m}: coins beside it, inside the fence`);
      for (const [other, t] of entries) assert.ok(gap(box(t), coins) >= (id === 'festa' && (counter(t) || t.type === 'pool') ? t.reach + 0.01 : clear) - eps, `${m}: coins at ${other}`);
      if (id === 'festa') assert.ok(gap(lane, coins) >= 0.8 - eps, `${m}: coins and cart`);
    }
    const prior = id => new Set(unlocks[id].after.flatMap(p => [p, ...prior(p)]));
    const pads = Object.entries(unlocks), before = Object.fromEntries(pads.map(([id]) => [id, prior(id)]));
    for (const [i, [id, { pad }]] of pads.entries()) {
      assert.ok(far(pad, spawn) >= PAD_RADIUS + 0.3 - eps, `${layout}: start and ${id} pad`);
      for (const [other, { pad: there }] of pads.slice(i + 1)) assert.ok(before[id].has(other) || before[other].has(id) || far(pad, there) >= 2 * PAD_RADIUS + 0.2 - eps, `${layout}: ${id} and ${other} pads`);
    }
    for (const model of ['tub', 'table']) {
      const seats = entries.filter(([, s]) => s.model === model).map(([, s]) => s);
      assert.ok(seats.some(s => s.z < -4) && seats.some(s => s.z > 1.5), `${layout}: ${model} seats in both parts`);
    }
    assert.ok(circuit(stations) <= circuit(base) * 1.3 + eps, `${layout}: pizza circuit`);
    for (const id of ['bananas', 'smokehouse', 'onions', 'dairy2']) {
      const d0 = Math.min(far(base[id], base.benchA), far(base[id], base.benchB));
      assert.ok(far(stations[id], stations.benchB) <= d0 * 1.3 + eps, `${layout}: ${id} to a bench even if the back changes`);
    }
  }
});

// Flood the player-accessible ground with real collision checks. Cache each point once;
// for an attached pad, use this ground to approach it before buying its station(s).
function ground(S) {
  const { world, spawn } = placeOf(S), size = 0.25, cols = Math.floor((world.maxX - world.minX) / size) + 1;
  const rows = Math.floor((world.maxZ - world.minZ) / size) + 1;
  const grid = new Int8Array(cols * rows), pos = (i, j) => ({ x: world.minX + i * size, z: world.minZ + j * size });
  const to = p => [Math.round((p.x - world.minX) / size), Math.round((p.z - world.minZ) / size)];
  const free = (i, j) => {
    if (i < 0 || i >= cols || j < 0 || j >= rows) return false;
    const k = j * cols + i;
    if (!grid[k]) { const p = pos(i, j); grid[k] = far(p, resolve(S, p.x, p.z)) < eps ? 1 : -1; }
    return grid[k] === 1;
  };
  const todo = [to(spawn)], reached = [];
  const [sx, sz] = todo[0]; assert.ok(free(sx, sz)); grid[sz * cols + sx] = 2;
  while (todo.length) {
    const [i, j] = todo.pop(); reached.push(pos(i, j));
    for (const [x, z] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (free(x, z)) {
      grid[z * cols + x] = 2; todo.push([x, z]);
    }
  }
  return reached;
}

test('with everything built, the gate reaches every station, coin pile, seat approach and free pad on foot', () => {
  for (const layout of all) {
    const { stations, unlocks, world, gate } = at(layout), S = room(layout), reached = ground(S);
    const near = p => reached.some(q => far(p, q) < 0.22);
    assert.ok(near({ x: gate.x, z: world.maxZ - PLAYER_RADIUS - 0.15 }), `${layout}: gate`);
    for (const [id, s] of Object.entries(stations)) {
      // The decorative oven does not have a serving radius, but still has a reachable edge.
      assert.ok(reached.some(p => distanceTo(id, p.x, p.z, stations) <= (s.reach || 1)), `${layout}: ${id} on foot`);
      if (s.pile) assert.ok(near(s.pile), `${layout}: ${id} coins`);
      for (const [seat, [dx, dz]] of (s.seats ?? []).entries()) {
        const { l, r, b, f } = box(s), x = s.x + dx, z = s.z + dz, d = PLAYER_RADIUS + 0.14;
        assert.ok([{ x, z: b - d }, { x, z: f + d }, { x: l - d, z }, { x: r + d, z }].some(near), `${layout}: ${id} seat ${seat}`);
      }
    }
    for (const [id, { pad }] of Object.entries(unlocks)) {
      if ([...fixedPads, 'luzes'].includes(id)) { assert.ok(near(pad), `${layout}: ${id} pad`); continue; }
      // The station replaces its own pad. Check that the pad centre is accessible before it does.
      delete S.unlocked[id];
      const s = Object.values(stations).find(s => s.unlock === id && far(s, pad) < eps);
      const radius = Math.hypot(s.solid.w, s.solid.d) / 2 + 0.75;
      const nearPad = reached.filter(p => far(p, pad) <= radius).some(p => {
        const n = Math.ceil(far(p, pad) / 0.14);
        for (let i = 1; i <= n; i++) {
          const x = p.x + (pad.x - p.x) * i / n, z = p.z + (pad.z - p.z) * i / n;
          if (far({ x, z }, resolve(S, x, z)) > eps) return false;
        }
        return true;
      });
      S.unlocked[id] = true;
      assert.ok(nearPad, `${layout}: ${id} pad before buying`);
    }
  }
});

function outside(layout, who, stations) {
  for (const id in stations) assert.ok(distanceTo(id, who.x, who.z, stations) > 0, `${layout}: ${who.id} inside ${id}`);
}

test('the regular guests occupy all seats and the cashiers, pickers and waiters work in every combination', () => {
  for (const layout of all) {
    const S = room(layout), { stations } = at(layout), rng = () => 0.75, arrived = new Set(), worked = new Set();
    // Seed a pile at each ordinary seating station to give the cashier real destinations.
    for (const [id, s] of Object.entries(stations)) if (s.type === 'pool') S.piles[id] = 1;
    for (let i = 0; i < 60 * 24; i++) {
      for (const e of step(S, dt, rng)) {
        if (e.hid && e.e === 'collect') worked.add(`cashier:${e.pool}`);
        if (e.hid && e.e === 'put') worked.add(`picker:${e.hid}`);
        if (e.hid && e.e === 'serve') worked.add(`waiter:${e.hid}`);
      }
      for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') outside(layout, g, stations); else arrived.add(`${g.pool}:${g.seat}`);
      for (const h of S.helpers) if (h.role === 'picker' || h.role === 'waiter') outside(layout, h, stations);
      if (arrived.size === 18 && worked.size === 10) break;
    }
    for (const [id, s] of Object.entries(stations)) if (s.type === 'pool') {
      for (let i = 0; i < 3; i++) assert.ok(arrived.has(`${id}:${i}`), `${layout}: occupied ${id} seat ${i}`);
      assert.ok(worked.has(`cashier:${id}`), `${layout}: cash collected at ${id}`);
    }
    for (const h of S.helpers.filter(h => h.role === 'picker' || h.role === 'waiter')) assert.ok(worked.has(`${h.role}:${h.id}`), `${layout}: ${h.id} finished a job`);
  }
});

test('at the bell six guests find their seats, eat and find the way back in every combination', () => {
  for (const layout of all) {
    const S = room(layout), { stations, gate } = at(layout), { festa } = stations, f = S.feasts.festa;
    S._arrival = Infinity; S.guests.length = 0; f.left = 0; step(S, dt, () => 0.75);
    const guests = [...S.guests]; assert.equal(guests.length, 6, `${layout}: the bell`);
    for (let i = 0; i < 18 * 24 && !guests.some(g => g.want); i++) {
      step(S, dt, () => 0.75);
      for (const g of guests) if (g.st === 'walk') outside(layout, g, stations);
    }
    for (const g of guests) assert.deepEqual([g.st, g.x, g.z], [g.id === g.group ? 'wait' : 'sit', festa.x + festa.seats[g.seat][0], festa.z + festa.seats[g.seat][1]], `${layout}: feast seat ${g.seat}`);
    f.x = festa.cart.table; f.st = 'eat';
    for (let i = 0; i < 26 * 24 && S.guests.length; i++) {
      step(S, dt, () => 0.75);
      for (const g of S.guests) if (g.st === 'leave') outside(layout, g, stations);
    }
    assert.equal(S.guests.length, 0, `${layout}: all feast guests left`); assert.ok(S.earned > 0);
    for (const g of guests) assert.deepEqual([g.x, g.z], [gate.x, gate.z], `${layout}: feast guest ${g.id} reached the gate`);
  }
});

test('a solo practice player reaches forno in about the same time with each part and with mixed ones', t => {
  const seed = 1, run = layout => play({ place: 'autumn', layout, seed, limit: 4200 });
  const first = run('0.0'); assert.ok(first.S.done, '0.0 finishes');
  const layouts = [...parts[0].slice(1).map((_, i) => `${i + 1}.0`), ...parts[1].slice(1).map((_, i) => `0.${i + 1}`), ...parts[0].slice(1).map((_, i) => `${i + 1}.${1 + (i * 3 + 6) % (parts[1].length - 1)}`)];
  const times = [first.time];
  for (const layout of layouts) {
    const { S, time } = run(layout);
    assert.ok(S.done && S.unlocked.forno, `${layout}: forno was not bought`);
    assert.ok(Math.abs(time / first.time - 1) <= 0.12, `${layout}: ${time.toFixed(1)} s vs ${first.time.toFixed(1)} s`);
    times.push(time);
  }
  t.diagnostic(`${times.length} rooms, ${Math.min(...times).toFixed(1)}–${Math.max(...times).toFixed(1)} s; 0.0: ${first.time.toFixed(1)} s`);
});

// ---- Rooms from before there was autumn ------------------------------------------------
const done = place => Object.fromEntries(Object.keys(PLACES[place].unlocks).map(id => [id, true]));
const before = (more = {}) => JSON.parse(JSON.stringify({ unlocked: done('spring'), places: { summer: { unlocked: done('summer') } }, ...more }));
function travel(S, to, rng) {
  if (!S.players.p1) addPlayer(S, { id: 'p1', name: 'Ana' });
  assert.ok(startTrip(S, 'p1', to)); const events = [];
  for (let i = 0; i < (TRIP_SECONDS + 1) * 24 && S.place !== to; i++) events.push(...step(S, dt, rng));
  assert.equal(S.place, to); return events;
}

test('a room from before autumn draws its arrangement at the first journey there, by chance, once and for good', () => {
  assert.deepEqual(LATE_LAYOUTS, ['autumn']);
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const value = (i + 0.5) / 400, S = createState(before()); travel(S, 'autumn', () => value); seen.add(S.layouts.autumn); assert.ok(all.includes(S.layouts.autumn));
  }
  assert.ok(seen.size > 9, `${seen.size}`);
  for (const layouts of [undefined, { summer: '3.7' }]) {
    let S = createState(before({ layouts }), 'spring', layouts), n = 0; const rng = () => [0.31, 0.77][n++ % 2];
    travel(S, 'summer', rng); assert.deepEqual(S.layouts, layouts ?? {}, 'never at the beach'); assert.equal(placeOf(S), layouts ? placeOf({ place: 'summer', layouts }) : PLACES.summer);
    assert.deepEqual(serialize(S).layouts, layouts, 'nothing before the first journey');
    assert.ok(travel(S, 'autumn', rng).some(e => e.e === 'arrive')); const { autumn: drawn } = S.layouts; assert.deepEqual(view(S).layouts, { ...layouts, autumn: drawn }, 'told with the arrival');
    assert.equal(placeOf(S), at(drawn)); assert.notEqual(placeOf(S), autumn);
    for (const to of ['spring', 'autumn', 'summer', 'autumn']) { travel(S, to, Math.random); assert.equal(S.layouts.autumn, drawn); }
    for (const where of ['autumn', 'spring', 'summer']) {
      if (S.place !== where) travel(S, where);
      const save = JSON.parse(JSON.stringify(serialize(S))); assert.deepEqual(save.layouts, { ...layouts, autumn: drawn });
      S = createState(save, 'spring', layouts); assert.equal(S.layouts.autumn, drawn, 'what the room was made with says nothing about autumn');
    }
  }
});

test('no room that has a layout or progress on the farm draws another', () => {
  const never = () => 0.99;
  for (const farm of [{}, { wallet: 7, earned: 900, unlocked: { vine2: true } }]) {
    const S = createState(before({ places: { summer: { unlocked: done('summer') }, autumn: farm } })); travel(S, 'autumn', never);
    assert.deepEqual(S.layouts, {}); assert.equal(placeOf(S), autumn, 'the test game stands as ever'); assert.equal('layouts' in serialize(S), false);
  }
  const begun = createState(undefined, 'autumn'); addPlayer(begun, { id: 'p1' }); travel(begun, 'summer', never); travel(begun, 'autumn', never); assert.deepEqual(begun.layouts, {});
  for (const layout of ['0.0', '4.2', '99.99']) { const S = createState(before(), 'spring', { summer: '1.1', autumn: layout }); travel(S, 'autumn', never); assert.equal(S.layouts.autumn, layout); }
  // Nonsense in what the room was made with is not a layout, and doesn't take away the one in the save.
  for (const odd of [7, null, '', 'a b', {}]) { const S = createState(before({ layouts: { autumn: '4.2' } }), 'spring', { summer: '1.1', autumn: odd }); assert.deepEqual(S.layouts, { autumn: '4.2', summer: '1.1' }); }
});
