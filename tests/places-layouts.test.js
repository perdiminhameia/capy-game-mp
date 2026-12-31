// The beach stands differently from room to room (LAYOUTS in shared/config.js): every combination has to work, and a room keeps its own for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { COLORS, HELPER_REST, LAYOUTS, PAD_RADIUS, PLACES, PLAYER_RADIUS, SHADE, UNLOCKS, isOpen, newLayouts, placeOf } from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import * as sim from '../shared/sim.js';
import { createGameServer } from '../server/app.js';
import { play } from '../scripts/balance.mjs';
import { ROOM, enter, post, readJson, start as startPublic, tempDir, within } from './public-helpers.js';

const { addPlayer, createState, serialize, startTrip, step, view } = sim;
const dt = 1 / 24, { summer } = PLACES, [WATER, KITCHEN] = LAYOUTS.summer, json = (x) => JSON.parse(JSON.stringify(x));
const ALL = WATER.flatMap((_, w) => KITCHEN.map((_, k) => `${w}.${k}`)), at = (layout) => placeOf({ place: 'summer', layouts: { summer: layout } });
const AUTUMN = LAYOUTS.autumn[0].flatMap((_, b) => LAYOUTS.autumn[1].map((_, f) => `${b}.${f}`));
const SPRING = Object.fromEntries(Object.keys(UNLOCKS).map((id) => [id, true])), OPEN = Object.fromEntries(Object.keys(summer.unlocks).map((id) => [id, true]));
const room = (layout, beach = {}) => createState(json({ unlocked: SPRING, place: 'summer', places: { summer: beach }, layouts: { summer: layout } }));
const add = (S, id, p) => { addPlayer(S, { id, name: id, color: COLORS[0] }); return Object.assign(S.players[id], { x: p.x, z: p.z }); };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function rngOf(seed) { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const box = (s) => ({ x0: s.x - s.solid.w / 2, x1: s.x + s.solid.w / 2, z0: s.z - s.solid.d / 2, z1: s.z + s.solid.d / 2 });
const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

async function startHome(t, { dataDir } = {}) {
  dataDir ??= await tempDir(); const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir, sim, logger: () => {} });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {})); return { port: srv.port, dataDir };
}

test('there are many, each its own, and only the stations meant to move do', () => {
  assert.ok(ALL.length >= 100, `${ALL.length}`); assert.equal(at('0.0').stations.tideA.x, summer.stations.tideA.x); assert.deepEqual([WATER[0], KITCHEN[0]], [{}, {}]);
  const places = ALL.map((layout) => JSON.stringify([at(layout).stations, at(layout).unlocks])); assert.equal(new Set(places).size, ALL.length);
  const moves = new Set(['palm1', 'palm2', 'palm3', 'opener', 'freezer', 'acaiBar', 'toppings', 'skewer', 'grill', 'fryer', 'breading', 'tideA', 'tideB', 'tideC', 'chairsA', 'chairsB']);
  for (const layout of ALL) {
    const { stations, unlocks, ...rest } = at(layout);
    for (const id in stations) { const { x, z, pile, ...what } = stations[id], { x: x0, z: z0, pile: pile0, ...was } = summer.stations[id]; assert.deepEqual(what, was, id); if (!moves.has(id)) assert.deepEqual([x, z, pile], [x0, z0, pile0], id); assert.equal(!!pile, !!pile0); }
    for (const id in unlocks) { const { pad, ...what } = unlocks[id], { pad: pad0, ...was } = summer.unlocks[id]; assert.deepEqual(what, was); if (['net', 'castle', 'arara', 'mico', 'caramelo', 'onca', 'caramela'].includes(id)) assert.deepEqual(pad, pad0, id);
      else if (id !== 'vendor') assert.ok(Object.values(stations).some((s) => s.unlock === id && s.x === pad.x && s.z === pad.z), `${layout}: the pad of ${id} lies where it will stand`); }
    assert.deepEqual(rest, Object.fromEntries(Object.entries(summer).filter(([key]) => !['stations', 'unlocks'].includes(key))));
    assert.equal(at(layout), at(layout), 'made once');
  }
});

test('everywhere there is room to walk, and marks, coins, pads and the start lie free', () => {
  const wide = 2 * PLAYER_RADIUS + 0.1;
  for (const layout of ALL) {
    const { stations, unlocks, world, spawn } = at(layout), solid = Object.entries(stations).filter(([, s]) => s.solid && s.type !== 'truck').map(([id, s]) => [id, box(s)]), point = (x, z) => ({ x0: x, x1: x, z0: z, z1: z });
    const says = (what) => `${layout}: ${what}`, spots = [];
    for (const [i, [a, b]] of solid.entries()) {
      for (const [c, d] of solid.slice(i + 1)) if (!a.startsWith('sea') || !c.startsWith('sea')) assert.ok(gap(b, d) >= wide - 1e-9 || c === 'net' || a === 'net', says(`${a} and ${c}`));
      if (!a.startsWith('sea') && a !== 'net') assert.ok(gap(b, { x0: -7.6, x1: 7.6, z0: -3.9, z1: -3.9 }) >= 1.5, says(`${a} on the vendor's way`));
      if (['sea', 'net', 'compost'].some((x) => a.startsWith(x))) continue;
      // Beside a wall one can pass, or nobody gets in at all.
      for (const free of [b.x0 - world.minX, world.maxX - b.x1]) assert.ok(free >= wide || free >= 0 && free <= 0.31, says(`${a} beside the fence: ${free}`));
      assert.ok(gap(b, { x0: 4.2, x1: 7, z0: -15.6, z1: -14.5 }) > 0, says(`${a} before the pier`));
    }
    for (const [id, s] of Object.entries(stations)) {
      if (s.shade) for (const mark of [-SHADE.swing, 0, SHADE.swing]) spots.push([`the mark of ${id}`, { x: s.x + mark, z: s.z - s.solid.d / 2 - SHADE.back }]);
      if (s.pile) { spots.push([`the coins of ${id}`, s.pile]); assert.ok(gap(box(s), point(s.pile.x, s.pile.z)) < 1.3, says(`the coins of ${id} lie beside it`)); }
    }
    for (const [name, p] of [...spots, ['the start', spawn], ...Object.entries(unlocks).filter(([id]) => ['vendor', 'castle', 'arara', 'mico', 'caramelo'].includes(id)).map(([id, u]) => [`the pad of ${id}`, u.pad])]) {
      const near = solid.find(([, b]) => gap(b, point(p.x, p.z)) < PLAYER_RADIUS + 0.04); assert.equal(near, undefined, says(`${name} and ${near?.[0]}`));
      assert.ok(p.x > world.minX + PLAYER_RADIUS && p.x < world.maxX - PLAYER_RADIUS && p.z > world.minZ && p.z < world.maxZ, says(name));
    }
    // Two pads never lie on each other while both are there.
    const before = (id, list = new Set()) => { for (const other of unlocks[id].after) { list.add(other); before(other, list); } return list; };
    const pads = Object.entries(unlocks).map(([id, u]) => [id, u.pad]);
    for (const [i, [a, p]] of pads.entries()) { for (const [c, q] of pads.slice(i + 1)) assert.ok(before(a).has(c) || before(c).has(a) || far(p, q) >= 2 * PAD_RADIUS + 0.2, says(`the pads of ${a} and ${c}`)); assert.ok(far(p, spawn) > PAD_RADIUS + 0.3, says(`nobody starts on the pad of ${a}`)); }
    // Counters one can tell apart: beside one there is room out of reach of every other.
    const counters = Object.entries(stations).filter(([, s]) => ['source', 'machine'].includes(s.type));
    for (const [i, [a, s]] of counters.entries()) for (const [c, t] of counters.slice(i + 1)) if (s.item !== t.item || !s.item) assert.ok(gap(box(s), box(t)) >= s.reach + t.reach, says(`${a} and ${c}`));
    for (const [id, s] of counters) assert.ok(gap(box(s), point(spawn.x, spawn.z)) > s.reach, says(`one starts beside ${id}`));
    // The camera looks from the south: nothing one has to read stands right behind a palm.
    for (const [a, s] of counters) if (s.model === 'palm') for (const [c, t] of counters) if (t.type === 'machine') assert.ok(!(Math.abs(s.x - t.x) < 1.6 && s.z > t.z && s.z - t.z < 4.2), says(`${c} behind ${a}`));
  }
});

test('from the start everything can be reached on foot, with everything built', () => {
  const STEP = 0.2;
  for (const layout of ALL) {
    const S = room(layout, { unlocked: OPEN }), { stations, unlocks, world, spawn } = at(layout), seen = new Set(), key = (i, j) => i * 1000 + j;
    const free = (i, j) => { const x = i * STEP - 20, z = j * STEP - 20, r = resolve(S, x, z); return x >= world.minX && x <= world.maxX && z >= world.minZ && z <= world.maxZ && Math.hypot(r.x - x, r.z - z) < 1e-6; };
    const grid = (p) => [Math.round((p.x + 20) / STEP), Math.round((p.z + 20) / STEP)], todo = [grid(spawn)]; seen.add(key(...todo[0]));
    while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!seen.has(key(i + a, j + b)) && free(i + a, j + b)) { seen.add(key(i + a, j + b)); todo.push([i + a, j + b]); } }
    const reached = [...seen].map((k) => ({ x: Math.floor(k / 1000) * STEP - 20, z: (k % 1000) * STEP - 20 }));
    for (const [id, s] of Object.entries(stations)) { if (s.reach && s.solid && s.type !== 'truck') assert.ok(reached.some((p) => distanceTo(id, p.x, p.z, stations) <= s.reach), `${layout}: ${id}`); if (s.pile) assert.ok(reached.some((p) => far(p, s.pile) < 0.3), `${layout}: coins of ${id}`); if (s.shade) for (const mark of [-SHADE.swing, SHADE.swing]) assert.ok(reached.some((p) => far(p, { x: s.x + mark, z: s.z - s.solid.d / 2 - SHADE.back }) < 0.3), `${layout}: mark of ${id}`); }
    for (const id of ['net', 'castle', 'vendor']) assert.ok(reached.some((p) => far(p, unlocks[id].pad) < 0.3), `${layout}: pad of ${id}`);
  }
});

test('guests and helpers find their way in every combination', () => {
  for (const layout of ALL) {
    const S = room(layout, { unlocked: OPEN }), rng = rngOf(7), { stations } = at(layout), what = (id) => `${layout}: ${id}`;
    add(S, 'p1', { x: 0, z: 9 }); for (const s of Object.values(S.shades)) s.x = s.mark - 1.3; const before = {}, came = new Set();
    for (let i = 0; i < 24 * 24; i++) {
      step(S, dt, rng);
      for (const g of S.guests) if (g.st === 'walk' || g.st === 'leave') { for (const id in stations) if (stations[id].solid && stations[id].type !== 'truck') assert.ok(distanceTo(id, g.x, g.z, stations) > 0 || g.st === 'leave' && id === g.pool, what(`a guest in ${id}`)); } else came.add(`${g.pool}:${g.seat}`);
      for (const h of S.helpers) if (h.role !== 'cashier') { for (const id in stations) if (stations[id].solid) assert.ok(distanceTo(id, h.x, h.z, stations) > 0, what(`${h.id} in ${id}`)); if (before[h.id]) assert.ok(far(before[h.id], h) < 0.2); before[h.id] = { x: h.x, z: h.z }; }
    }
    assert.equal(came.size, 15, what(`seats taken: ${[...came].sort()}`));
    const h = S.helpers.find((x) => x.role === 'shader'); for (let i = 0; i < 60 * 24 && !Object.values(S.shades).every((s) => s.ok); i++) step(S, dt, rng);
    assert.ok(Object.values(S.shades).every((s) => s.ok), what('the jaguar')); assert.ok(h.rest || S.time > HELPER_REST[0]);
    // A player on the mark, too.
    S.helpers = []; for (const id in S.shades) { const s = S.shades[id]; s.x = s.mark - 1.2; Object.assign(S.players.p1, resolve(S, stations[id].x + s.mark, stations[id].z - stations[id].solid.d / 2 - SHADE.back)); step(S, 2, rng); assert.equal(s.x, s.mark, what(id)); }
  }
});

// ---- A room's own -----------------------------------------------------------------------
test('a room keeps its layout over saves and journeys; one from before layouts stands as ever', () => {
  const S = createState(undefined, 'spring', { summer: '3.2' }); add(S, 'p1', PLACES.spring.spawn);
  assert.deepEqual([S.place, S.layouts, view(S).layouts], ['spring', { summer: '3.2' }, { summer: '3.2' }]); assert.equal(placeOf(S), PLACES.spring);
  const save = json(serialize(S)); assert.deepEqual(save.layouts, { summer: '3.2' }); assert.deepEqual(json(serialize(createState(save))), save);
  assert.deepEqual(createState(save, 'spring', { summer: '1.1' }).layouts, { summer: '1.1' }, 'what the room was made with counts'); assert.deepEqual(createState({ unlocked: SPRING }, 'spring', { summer: '1.1' }).layouts, { summer: '1.1' }, 'also after an older version saved without it');
  for (const id in UNLOCKS) S.unlocked[id] = true; S.doneIn = ['spring']; assert.ok(startTrip(S, 'p1', 'summer')); while (S.place !== 'summer') step(S, dt);
  assert.equal(placeOf(S), at('3.2')); step(S, 5); const g = S.guests.find((q) => q.st === 'wait'), pool = at('3.2').stations.tideA; assert.ok(Math.abs(g.x - pool.x) < 2 && Math.abs(g.z - pool.z) < 1, 'guests sit where the pool is');
  const back = createState(json(serialize(S))); assert.equal(placeOf(back), at('3.2')); assert.deepEqual(back.layouts, S.layouts);
  const old = { unlocked: SPRING, place: 'summer', places: { summer: { unlocked: { palm2: true }, wallet: 7, earned: 200 } } };
  for (const never of [old, { unlocked: SPRING }, undefined]) { const O = createState(never && json(never)); assert.deepEqual(O.layouts, {}); assert.equal(placeOf({ ...O, place: 'summer' }), summer); assert.equal('layouts' in serialize(O), false); }
});

test('a layout nobody knows stands as ever and stays in the save; nonsense goes', () => {
  for (const layout of ['99.0', '1', '1.2.3', 'x', '1.', '', '-1.0', '01.1e1']) assert.equal(at(layout), summer, layout);
  for (const layouts of [null, 5, [], 'summer', { summer: 7 }, { summer: null }, { summer: { toString: 1 } }]) assert.equal(placeOf({ place: 'summer', layouts }), summer);
  assert.equal(placeOf({ place: 'summer', layouts: { summer: '__proto__' } }), summer);
  const S = createState(json({ unlocked: SPRING, layouts: { summer: '99.99', autumn: '4', Bad: 'x', winter: 3, spring: 'a b' } })); assert.deepEqual(serialize(S).layouts, { summer: '99.99', autumn: '4' });
  for (const layouts of [7, 'abc', [], null, ['x']]) { const T = createState(json({ unlocked: SPRING, layouts })); assert.equal(T.unlocked.tree2, true); assert.deepEqual(T.layouts, {}); }
});

test('new rooms get one of all of them by chance', () => {
  const seen = { summer: new Set(), autumn: new Set() }, rng = rngOf(5);
  for (let i = 0; i < 6000; i++) for (const [id, layout] of Object.entries(newLayouts(rng))) seen[id].add(layout);
  for (const [id, list] of [['summer', ALL], ['autumn', AUTUMN]]) {
    assert.deepEqual([...seen[id]].sort(), [...list].sort());
    assert.equal(newLayouts(() => 0)[id], '0.0');
    assert.ok(list.includes(newLayouts(() => 1 - 1e-12)[id]));
  }
  assert.deepEqual(Object.keys(newLayouts()), ['summer', 'autumn']);
});

test('both servers give a room its layout when they make it, before anybody is in, and nothing changes it; older rooms stay as they were', async (t) => {
  for (const start of [startHome, startPublic]) {
    const srv = await start(t, { sim }), ids = [], infos = [];
    for (let i = 0; i < 4; i++) { const res = await post(srv.port, '/api/rooms', { name: ROOM, ...(start === startHome && { code: null }), place: i % 2 ? 'summer' : 'spring' }); assert.equal(res.status, 201, res.text); ids.push(res.json.id); infos.push(await readJson(srv.dataDir, 'rooms', ids[i], 'room.json')); }
    for (const info of infos) {
      assert.ok(ALL.includes(info.layouts.summer), JSON.stringify(info));
      assert.ok(AUTUMN.includes(info.layouts.autumn), JSON.stringify(info));
    }
    assert.ok(new Set(infos.map((info) => info.layouts.summer)).size > 1);
    const old = path.join(srv.dataDir, 'rooms', ids[3]), { layouts: _, ...before } = infos[3]; await fs.writeFile(path.join(old, 'room.json'), JSON.stringify(before)); // made by the version before, never played
    const again = await start(t, { dataDir: srv.dataDir, sim });
    for (const [i, id] of ids.entries()) { const { msg: { S } } = await enter(again.port, `player-number-${i}`, id); assert.deepEqual(S.layouts, i === 3 ? {} : infos[i].layouts); }
  }
});

test('walking against what stands elsewhere: the phone and the server agree about it', () => {
  const layout = '3.2', S = room(layout, {}), { tideA } = at(layout).stations; let p = { x: tideA.x, z: tideA.z + 5 };
  for (let i = 0; i < 100; i++) p = walk(S, p, { x: 0, z: -1 }, 4, dt); assert.ok(Math.abs(p.z - (tideA.z + tideA.solid.d / 2 + PLAYER_RADIUS)) < 0.01); assert.ok(isOpen(S, 'tideA'));
});

for (let i = 0; i < Math.max(WATER.length, KITCHEN.length); i++) test(`practice players get through as well as ever: layout ${i % WATER.length}.${i % KITCHEN.length}`, (t) => {
  const run = play({ place: 'summer', layout: `${i % WATER.length}.${i % KITCHEN.length}`, seed: 1, limit: 3600 }), first = run.purchases.find((p) => p.e === 'unlock').time;
  assert.equal(run.S.done, true); assert.ok(run.time <= 48 * 60, `${run.time}`); assert.ok(first <= 75, `first unlock ${first}`); t.diagnostic(`${(run.time / 60).toFixed(1)} min, first unlock after ${first.toFixed(0)} s`);
});
