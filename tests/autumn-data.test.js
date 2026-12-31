import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTUMN, AUTUMN_ITEMS, AUTUMN_STATIONS, AUTUMN_UNLOCKS, AUTUMN_UPGRADES } from '../shared/autumn.js';
import { ITEMS, PAD_RADIUS, PLACES, PLAYER_RADIUS, padLimit, padPieces, padVisible } from '../shared/config.js';
import { distanceTo, resolve } from '../shared/move.js';
import { createState, step } from '../shared/sim.js';
import { problems } from '../scripts/arrange.mjs';

const box = (s) => ({ x0: s.x - s.solid.w / 2, x1: s.x + s.solid.w / 2, z0: s.z - s.solid.d / 2, z1: s.z + s.solid.d / 2 });
const point = (p) => ({ x0: p.x, x1: p.x, z0: p.z, z1: p.z });
const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const counters = ['source', 'machine', 'bench', 'oven'];
const drinks = ['sucoUva', 'pinhaoQuente'], pizzas = ['pizzaMucarela', 'pizzaMarguerita', 'pizzaBanana', 'pizzaCalabresa'];
const order = ['vine2', 'tubB', 'pinhao', 'pizza', 'gralha', 'araucaria2', 'tableB', 'tomate', 'cutia', 'festa', 'gamba', 'benchB', 'banana', 'tubC', 'burrinho', 'calabresa', 'tableC', 'gamba2', 'cutia2', 'dairy2', 'luzes', 'forno'];
const farm = ids => createState({ open: ['autumn'], place: 'autumn', places: { autumn: { unlocked: Object.fromEntries(ids.map(id => [id, true])) } } });
const staticPads = ['gralha', 'cutia', 'gamba', 'gamba2', 'cutia2', 'burrinho', 'luzes', 'forno'];

test('the whole farm has the contracted items, recipes, and equipment', () => {
  assert.equal(PLACES.autumn, AUTUMN);
  assert.deepEqual(Object.keys(AUTUMN_ITEMS), ['uva', 'sucoUva', 'pinhao', 'pinhaoQuente', 'massa', 'mussarela', 'tomate', 'cruaMucarela', 'cruaMarguerita', 'pizzaMucarela', 'pizzaMarguerita', 'banana', 'calabresa', 'cebola', 'cruaBanana', 'pizzaBanana', 'cruaCalabresa', 'pizzaCalabresa', 'pizzaGigante']);
  for (const [id, item] of Object.entries(AUTUMN_ITEMS)) assert.equal(ITEMS[id], item);
  assert.deepEqual(AUTUMN.menu, [...drinks, ...pizzas]);
  assert.deepEqual(AUTUMN.recipes, {
    pizzaMucarela: { raw: 'cruaMucarela', parts: ['massa', 'mussarela'] },
    pizzaMarguerita: { raw: 'cruaMarguerita', parts: ['massa', 'mussarela', 'tomate'] },
    pizzaBanana: { raw: 'cruaBanana', parts: ['massa', 'mussarela', 'banana'] },
    pizzaCalabresa: { raw: 'cruaCalabresa', parts: ['massa', 'mussarela', 'calabresa', 'cebola'] },
  });
  assert.deepEqual(ITEMS.pizzaGigante, { name: 'Pizza gigante', price: 0 });
  assert.ok(pizzas.every((id, i) => ITEMS[id].price > (ITEMS[pizzas[i - 1]]?.price ?? 0)));
  assert.deepEqual(Object.keys(AUTUMN_UPGRADES), ['shoes', 'basket', 'soil', 'machines', 'service', 'helpers']);
  for (const { costs } of Object.values(AUTUMN_UPGRADES)) assert.ok(costs.every((n, i) => Number.isSafeInteger(n) && n > (costs[i - 1] ?? 0)));
  assert.deepEqual(Object.keys(AUTUMN_STATIONS), ['vine1', 'vine2', 'press', 'araucaria1', 'araucaria2', 'pot', 'dough', 'dairy', 'tomatoes', 'benchA', 'oven', 'tubA', 'tubB', 'tableA', 'tableB', 'bananas', 'smokehouse', 'onions', 'dairy2', 'benchB', 'tubC', 'tableC', 'festa', 'forno', 'compost']);
  for (const [id, s] of Object.entries(AUTUMN_STATIONS)) { if (s.item) assert.ok(ITEMS[s.item], id); if (s.unlock) assert.ok(AUTUMN_UNLOCKS[s.unlock], id); }
  for (const [id, item, model, w, d] of [['bananas','banana','bananaTree',1.4,1.4], ['smokehouse','calabresa','smokehouse',2,1.8], ['onions','cebola','bed',2.2,1.4], ['dairy2','mussarela','dairy',2.4,1.8]]) {
    const s = AUTUMN_STATIONS[id];
    assert.deepEqual([s.type, s.item, s.model, s.solid, s.part, s.reach], ['source', item, model, { w, d }, true, 1.2]);
  }
  for (const recipe of Object.values(AUTUMN.recipes)) { assert.equal(ITEMS[recipe.raw].price, 0); for (const part of recipe.parts) assert.ok(Object.values(AUTUMN_STATIONS).some(s => s.part && s.item === part)); }
  for (const id of ['tubA','tubB','tubC','tableA','tableB','tableC']) {
    const s = AUTUMN_STATIONS[id], tub = id.startsWith('tub');
    assert.deepEqual([s.type, s.model, !!s.group, s.reach, s.solid, s.menu, s.seats], tub
      ? ['pool', 'tub', false, 1.3, { w: 3.8, d: 3 }, drinks, [[-1.03,-0.53],[0,-0.53],[1.03,-0.53]]]
      : ['pool', 'table', true, 1.3, { w: 3.6, d: 2.6 }, pizzas, [[-1.35,-0.72],[0,-0.88],[1.35,-0.72]]]);
  }
  const equipment = ({ x, z, unlock, ...what }) => what;
  assert.equal(AUTUMN_STATIONS.benchB.unlock, 'benchB'); assert.deepEqual(equipment(AUTUMN_STATIONS.benchB), equipment(AUTUMN_STATIONS.benchA));
  const { pile, ...festa } = AUTUMN_STATIONS.festa;
  assert.deepEqual(festa, { type: 'feast', model: 'longTable', x: 5.6, z: -2.6, solid: { w: 5.6, d: 1.8 }, reach: 1.3,
    seats: [[-2.25,-0.55],[-1.35,-0.55],[-0.45,-0.55],[0.45,-0.55],[1.35,-0.55],[2.25,-0.55]], group: true,
    menu: ['pizzaGigante'], pays: AUTUMN_STATIONS.festa.pays, pause: 80, cart: { z: 0, start: -1, oven: -6.6, table: 5.6, reach: 1.6, walk: 2.2, speed: 1.1, bake: 6 }, unlock: 'festa' });
  assert.equal(AUTUMN.prize, 'pizza');
});

test('the layout leaves walking room, the cart lane, and clear marks', () => {
  assert.deepEqual(problems(AUTUMN), []);
  const { stations, unlocks, world, spawn } = AUTUMN, solid = Object.entries(stations).map(([id, s]) => [id, box(s)]), lane = { x0: -6.6, x1: 5.6, z0: 0, z1: 0 };
  const cs = Object.entries(stations).filter(([,s]) => counters.includes(s.type));
  for (const [i, [id, b]] of solid.entries()) {
    for (const [other, c] of solid.slice(i + 1)) assert.ok(gap(b, c) >= 1 - 1e-9, `${id} ${other}: ${gap(b,c)}`);
    assert.ok(gap(b, lane) >= 1.5 - 1e-9, `${id} lane`);
    for (const free of [b.x0 - world.minX, world.maxX - b.x1, b.z0 - world.minZ, world.maxZ - b.z1]) assert.ok(free >= 1 - 1e-9 || free >= -1e-9 && free <= 0.31, `${id} wall ${free}`);
  }
  for (const [i, [id, s]] of cs.entries()) {
    assert.ok(gap(box(s), point(spawn)) > s.reach, `start ${id}`);
    for (const [other, t] of cs.slice(i + 1)) if (!s.item || s.item !== t.item) assert.ok(gap(box(s), box(t)) >= 2.4 - 1e-9, `${id} ${other}`);
  }
  for (const [id, s] of Object.entries(stations)) {
    if (s.pile) {
      assert.ok(gap(box(s), point(s.pile)) < 1.3, id);
      for (const [other, b] of solid) assert.ok(gap(b, point(s.pile)) >= PLAYER_RADIUS + 0.04, `${id} coins in ${other}`);
    }
    const [w, d] = id === 'festa' ? [3.8, 3.4] : ['araucaria','bananaTree','smokehouse'].includes(s.model) ? [1.6, 4.2] : [0, 0];
    for (const [other, t] of cs.filter(([,t]) => t.type !== 'source')) assert.ok(!(Math.abs(s.x-t.x) < w && s.z > t.z && s.z-t.z < d), `${other} behind ${id}`);
  }
  const coins = point(stations.festa.pile);
  assert.ok(gap(lane, coins) >= 0.8);
  for (const [id, s] of [...cs, ...Object.entries(stations).filter(([, s]) => s.type === 'pool')]) assert.ok(gap(box(s), coins) > s.reach, id);
  for (const id of staticPads) for (const [other, b] of solid) assert.ok(gap(b, point(unlocks[id].pad)) >= 0.7 - 1e-9, `${id} in ${other}`);
});

test('pads appear in order, on the stations or on their own free ground', () => {
  const { stations, unlocks, spawn } = AUTUMN;
  assert.deepEqual(Object.keys(unlocks), order);
  assert.deepEqual(AUTUMN.helpers, { cashier: 'gralha', picker: 'cutia', waiter: 'gamba', puller: 'burrinho' });
  for (const [id, x, z, helper] of [['gralha',0.8,10,'cashier'],['cutia',-6.2,10,'picker'],['cutia2',-6.2,10,'picker'],['gamba',3.4,10,'waiter'],['gamba2',3.4,10,'waiter'],['burrinho',6.2,10,'puller'],['forno',-3.2,11,undefined]]) {
    assert.deepEqual([unlocks[id].pad, unlocks[id].helper], [{ x, z }, helper]);
  }
  assert.equal(unlocks.luzes.tips, 0.15);
  assert.ok(!Object.values(stations).some(s => s.unlock === 'luzes'));
  assert.deepEqual(Object.keys(unlocks.forno.fills), order.slice(0, -1));
  const sum = Object.values(unlocks.forno.fills).reduce((a, b) => a + b, 0);
  assert.ok(sum < unlocks.forno.cost && Object.values(unlocks.forno.fills).every(n => Number.isSafeInteger(n) && n > 0));
  for (const [i, id] of order.entries()) {
    const u = unlocks[id], S = farm(order.slice(0, i));
    assert.ok(padVisible(S, id), id);
    const shown = order.filter(other => other !== 'forno' && padVisible(S, other));
    assert.ok(shown.length <= 3);
    for (const other of shown) assert.ok(dist(unlocks[other].pad, u.pad) >= 2 * PAD_RADIUS + 0.2 || other === id, `${other} and ${id}`);
    assert.ok(dist(u.pad, spawn) > PAD_RADIUS + 0.3, id);
    assert.ok(dist(resolve(S, u.pad.x, u.pad.z), u.pad) < 0.01, `${id} pad before purchase`);
    if (!staticPads.includes(id)) assert.ok(Object.values(stations).some(s => s.unlock === id && dist(s, u.pad) === 0), id);
    if (i < order.length - 1) assert.ok(padLimit(S, 'forno') <= sum);
  }
  assert.equal(padLimit(farm(order.slice(0, -1)), 'forno'), unlocks.forno.cost);
  assert.equal(padPieces(farm(order), 'forno'), 22);
});

test('from the start everything can be reached on foot with everything built', () => {
  const { stations, unlocks, world, spawn } = AUTUMN, S = farm(order);
  const STEP = 0.2, key = (i,j) => `${i},${j}`, grid = (p) => [Math.round((p.x+20)/STEP), Math.round((p.z+20)/STEP)], todo = [grid(spawn)], seen = new Set([key(...todo[0])]), reached = [];
  while (todo.length) {
    const [i,j] = todo.pop(), x = i*STEP-20, z = j*STEP-20; reached.push({x,z});
    for (const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const ni=i+a,nj=j+b,k=key(ni,nj), nx=ni*STEP-20,nz=nj*STEP-20;
      if (seen.has(k) || nx<world.minX || nx>world.maxX || nz<world.minZ || nz>world.maxZ) continue;
      const r=resolve(S,nx,nz);
      if (Math.hypot(r.x-nx,r.z-nz)<1e-6) { seen.add(k); todo.push([ni,nj]); }
    }
  }
  for (const [id,s] of Object.entries(stations)) { if (s.reach) assert.ok(reached.some(p => distanceTo(id,p.x,p.z,stations) <= s.reach), id); if (s.pile) assert.ok(reached.some(p => dist(p,s.pile)<0.3), id+' coins'); }
  for (const id of staticPads) assert.ok(reached.some(p => dist(p,unlocks[id].pad)<0.3), id+' pad');
});

test('festa is solid only when built, even before any guests come', () => {
  const s = AUTUMN_STATIONS.festa, young = farm(order.slice(0, order.indexOf('festa'))), built = farm(order);
  assert.deepEqual(resolve(young, s.x, s.z), { x: s.x, z: s.z });
  assert.ok(dist(resolve(built, s.x, s.z), s) > 1);
  for (const S of [young, built]) step(S, 1 / 24, () => 0.999);
  assert.ok(!built.guests.some(g => g.pool === 'festa'));
});
