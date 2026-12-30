import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTUMN, AUTUMN_ITEMS, AUTUMN_STATIONS, AUTUMN_UNLOCKS, AUTUMN_UPGRADES } from '../shared/autumn.js';
import { ITEMS, PAD_RADIUS, PLACES, PLAYER_RADIUS } from '../shared/config.js';
import { distanceTo, resolve } from '../shared/move.js';
import { createState, step } from '../shared/sim.js';

const box = (s) => ({ x0: s.x - s.solid.w / 2, x1: s.x + s.solid.w / 2, z0: s.z - s.solid.d / 2, z1: s.z + s.solid.d / 2 });
const point = (p) => ({ x0: p.x, x1: p.x, z0: p.z, z1: p.z });
const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const counters = ['source', 'machine', 'bench', 'oven'];

test('taste data has the contracted ids, recipes, and equipment', () => {
  assert.equal(PLACES.autumn, AUTUMN);
  assert.deepEqual(Object.keys(AUTUMN_ITEMS), ['uva', 'sucoUva', 'pinhao', 'pinhaoQuente', 'massa', 'mussarela', 'tomate', 'cruaMucarela', 'cruaMarguerita', 'pizzaMucarela', 'pizzaMarguerita']);
  for (const [id, item] of Object.entries(AUTUMN_ITEMS)) assert.equal(ITEMS[id], item);
  assert.deepEqual(Object.keys(AUTUMN_UNLOCKS), ['vine2', 'tubB', 'pinhao', 'pizza', 'gralha', 'araucaria2', 'tableB', 'tomate', 'cutia', 'forno']);
  assert.deepEqual(Object.keys(AUTUMN_UPGRADES), ['shoes', 'basket', 'soil', 'machines', 'service', 'helpers']);
  assert.deepEqual(Object.keys(AUTUMN_STATIONS), ['vine1', 'vine2', 'press', 'araucaria1', 'araucaria2', 'pot', 'dough', 'dairy', 'tomatoes', 'benchA', 'oven', 'tubA', 'tubB', 'tableA', 'tableB', 'forno', 'compost']);
  for (const [id, recipe] of Object.entries(AUTUMN.recipes)) { assert.ok(AUTUMN.menu.includes(id)); assert.ok(ITEMS[recipe.raw]); for (const part of recipe.parts) assert.ok(Object.values(AUTUMN_STATIONS).some((s) => s.part && s.item === part)); }
  for (const [id, s] of Object.entries(AUTUMN_STATIONS)) { if (s.item) assert.ok(ITEMS[s.item], id); if (s.unlock) assert.ok(AUTUMN_UNLOCKS[s.unlock], id); }
  assert.deepEqual(AUTUMN_STATIONS.tubA.seats, [[-1.03,-0.53],[0,-0.53],[1.03,-0.53]]);
  assert.deepEqual(AUTUMN_STATIONS.tableA.seats, [[-1.35,-0.72],[0,-0.88],[1.35,-0.72]]);
  assert.equal(AUTUMN.prize, undefined);
});

test('the layout leaves walking room, the lane, and clear marks', () => {
  const { stations, unlocks, world, spawn } = AUTUMN, solid = Object.entries(stations).map(([id, s]) => [id, box(s)]), lane = { x0: -6.6, x1: 5.6, z0: 0, z1: 0 };
  for (const [i, [id, b]] of solid.entries()) {
    for (const [other, c] of solid.slice(i + 1)) assert.ok(gap(b, c) >= 1 - 1e-9, `${id} ${other}: ${gap(b,c)}`);
    assert.ok(gap(b, lane) >= 1.5 - 1e-9, `${id} lane`);
    if (id !== 'compost') for (const free of [b.x0 - world.minX, world.maxX - b.x1]) assert.ok(free >= 1 - 1e-9 || free >= -1e-9 && free <= 0.31, `${id} wall ${free}`);
  }
  const cs = Object.entries(stations).filter(([,s]) => counters.includes(s.type));
  for (const [i, [id, s]] of cs.entries()) {
    assert.ok(gap(box(s), point(spawn)) > s.reach, `start ${id}`);
    for (const [other, t] of cs.slice(i + 1)) if (!s.item || s.item !== t.item) assert.ok(gap(box(s), box(t)) >= s.reach + t.reach - 1e-9, `${id} ${other}`);
  }
  for (const [id, s] of cs.filter(([,s]) => s.model === 'araucaria')) for (const [other, t] of cs.filter(([,t]) => ['machine','bench','oven'].includes(t.type))) assert.ok(!(Math.abs(s.x-t.x) < 1.6 && s.z > t.z && s.z-t.z < 4.2), `${other} behind ${id}`);
  for (const [name, p] of [['spawn', spawn], ...Object.entries(stations).filter(([,s]) => s.pile).map(([id,s]) => [id, s.pile]), ...['gralha','cutia','forno'].map((id) => [id, unlocks[id].pad])]) {
    for (const [id, b] of solid) assert.ok(gap(b, point(p)) >= PLAYER_RADIUS + 0.04, `${name} in ${id}`);
    assert.ok(p.x > world.minX + PLAYER_RADIUS && p.x < world.maxX - PLAYER_RADIUS && p.z > world.minZ && p.z < world.maxZ, name);
  }
  for (const [id, s] of Object.entries(stations)) if (s.pile) assert.ok(gap(box(s), point(s.pile)) < 1.3, id);
  for (const [id, u] of Object.entries(unlocks)) {
    assert.ok(dist(u.pad, spawn) > PAD_RADIUS + 0.3, id);
    const ancestors = new Set(), visit = (name) => { for (const prior of unlocks[name].after) if (!ancestors.has(prior)) { ancestors.add(prior); visit(prior); } }; visit(id);
    const before = createState({ open: ['autumn'], place: 'autumn', places: { autumn: { unlocked: Object.fromEntries([...ancestors].map((x) => [x, true])) } } });
    const r = resolve(before, u.pad.x, u.pad.z);
    assert.ok(dist(r, u.pad) < 0.01, `${id} pad before purchase`);
    for (const [other, v] of Object.entries(unlocks)) if (other !== id) {
      const prior = new Set(), walk = (name) => { for (const a of unlocks[name].after) if (!prior.has(a)) { prior.add(a); walk(a); } }; walk(other);
      if (!ancestors.has(other) && !prior.has(id)) assert.ok(dist(u.pad, v.pad) >= 2 * PAD_RADIUS + 0.2, `${id} and ${other} pads`);
    }
  }
  const festa = { x: 5.6, z: -2.6, solid: { w: 5.6, d: 1.8 } };
  for (const [id, b] of solid) assert.ok(gap(b, box(festa)) >= 1 - 1e-9, `${id} and future festa`);
});

test('the later things have reserved room without blocking the taste', () => {
  const future = {
    benchB: { x: -7, z: -18, solid: { w: 2.2, d: 1.4 }, counter: true },
    smokehouse: { x: -2, z: -10.5, solid: { w: 2, d: 1.8 }, counter: true },
    onions: { x: -7, z: 8.6, solid: { w: 2.2, d: 1.4 }, counter: true },
    tubC: { x: 2.7, z: -16.5, solid: { w: 3.8, d: 3 } },
    tableC: { x: -3, z: -18, solid: { w: 3.6, d: 2.6 } },
    banana: { x: 5.5, z: 8.5, solid: { w: 1.4, d: 1.4 }, counter: true },
    festa: { x: 5.6, z: -2.6, solid: { w: 5.6, d: 1.8 } },
  };
  const existing = Object.entries(AUTUMN.stations), added = Object.entries(future);
  for (const [i, [id, s]] of added.entries()) {
    const b = box(s), w = AUTUMN.world;
    assert.ok(b.x0 >= w.minX && b.x1 <= w.maxX && b.z0 >= w.minZ && b.z1 <= w.maxZ, id);
    assert.ok(gap(b, { x0: -6.6, x1: 5.6, z0: 0, z1: 0 }) >= 1.5 - 1e-9, id + ' lane');
    for (const [other, t] of existing) assert.ok(gap(b, box(t)) >= (s.counter && counters.includes(t.type) ? 2 : 1) - 1e-9, `${id} and ${other}`);
    for (const [other, t] of added.slice(i + 1)) assert.ok(gap(b, box(t)) >= (s.counter && t.counter ? 2 : 1) - 1e-9, `${id} and ${other}`);
    for (const [other, u] of Object.entries(AUTUMN.unlocks)) assert.ok(gap(b, point(u.pad)) >= PLAYER_RADIUS + 0.04, `${id} and ${other} pad`);
    for (const [other, t] of existing) if (t.pile) assert.ok(gap(b, point(t.pile)) >= PLAYER_RADIUS + 0.04, `${id} and ${other} pile`);
  }
});

test('everything can be reached on foot with all stations built', () => {
  const { stations, unlocks, world, spawn } = AUTUMN, unlocked = Object.fromEntries(Object.keys(unlocks).map((id) => [id, true]));
  const S = createState({ open: ['autumn'], place: 'autumn', places: { autumn: { unlocked } } });
  const STEP = 0.2, key = (i,j) => `${i},${j}`, grid = (p) => [Math.round((p.x+20)/STEP), Math.round((p.z+20)/STEP)], todo = [grid(spawn)], seen = new Set([key(...todo[0])]), reached = [];
  while (todo.length) { const [i,j] = todo.pop(), x = i*STEP-20, z = j*STEP-20; reached.push({x,z}); for (const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]) { const ni=i+a,nj=j+b,k=key(ni,nj), nx=ni*STEP-20,nz=nj*STEP-20; if (seen.has(k) || nx<world.minX || nx>world.maxX || nz<world.minZ || nz>world.maxZ) continue; const r=resolve(S,nx,nz); if (Math.hypot(r.x-nx,r.z-nz)<1e-6) { seen.add(k); todo.push([ni,nj]); } } }
  for (const [id,s] of Object.entries(stations)) { if (s.reach) assert.ok(reached.some((p) => distanceTo(id,p.x,p.z,stations) <= s.reach), id); if (s.pile) assert.ok(reached.some((p) => dist(p,s.pile)<0.3), id+' coins'); }
  for (const id of ['forno','gralha','cutia']) assert.ok(reached.some((p) => dist(p,unlocks[id].pad)<0.3), id+' pad');
});

test('the present simulation can step a fresh autumn for thirty seconds', () => {
  const S = createState(undefined, 'autumn');
  for (let i = 0; i < 720; i++) step(S, 1/24);
});
